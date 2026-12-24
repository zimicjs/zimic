import type { PossiblePromise } from '@zimic/utils/types';
import type { WebSocketMessageData, WebSocketMessageSchema, WebSocketSchema, WebSocketSchemaMessage } from '@zimic/ws';

import {
  INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER,
  INTERCEPTOR_SERVER_RPC_VERSION,
  INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER,
} from '@/interceptor/constants';
import RemoteClearTracker from '@/interceptor/RemoteClearTracker';
import {
  InterceptorServerWebSocketSchema,
  WebSocketClientConnectionReply,
  WebSocketWorkerReset,
} from '@/server/types/schema';
import { isClientSide, isServerSide } from '@/utils/environment';
import { logUnexpectedServerDisconnection } from '@/utils/logging';
import { WebSocketMessageAbortError } from '@/utils/webSocket';
import { WebSocketEventMessage } from '@/utils/webSocket/types';
import WebSocketClient from '@/utils/webSocket/WebSocketClient';

import type { AnyWebSocketConnectionHandlerImplementation } from '../connectionHandler/WebSocketConnectionHandlerImplementation';
import NotRunningWebSocketInterceptorError from '../interceptor/errors/NotRunningWebSocketInterceptorError';
import UnknownWebSocketInterceptorPlatformError from '../interceptor/errors/UnknownWebSocketInterceptorPlatformError';
import { WebSocketInterceptorPlatform } from '../interceptor/types/options';
import type { WebSocketInterceptorProtocolConnectionClaim } from '../interceptor/types/protocol';
import {
  createWebSocketInterceptorClient,
  InternalWebSocketInterceptorClient,
} from '../interceptor/WebSocketInterceptorHandle';
import { AnyWebSocketInterceptorImplementation } from '../interceptor/WebSocketInterceptorImplementation';
import type { AnyWebSocketMessageHandlerImplementation } from '../messageHandler/WebSocketMessageHandlerImplementation';
import {
  deserializeWebSocketMessageDataFromTransport,
  serializeWebSocketMessageDataForSocket,
  serializeWebSocketMessageDataForTransport,
} from '../utils/messageData';
import { RemoteWebSocketInterceptorWorkerOptions } from './types/options';
import WebSocketInterceptorWorker, { WebSocketClearTarget } from './WebSocketInterceptorWorker';

interface RegisteredWebSocketInterceptor {
  id: string;
  interceptor: AnyWebSocketInterceptorImplementation;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  clients: Map<string, InternalWebSocketInterceptorClient<any>>;
}

class RemoteWebSocketInterceptorWorker extends WebSocketInterceptorWorker {
  private registeredInterceptors = new Map<RegisteredWebSocketInterceptor['id'], RegisteredWebSocketInterceptor>();
  private decidingClientIds = new Set<string>();
  private claimedConnections = new Map<string, WebSocketInterceptorProtocolConnectionClaim>();
  private clearTracker = new RemoteClearTracker<WebSocketClearTarget>();
  private sendQueue = Promise.resolve();
  private auth?: RemoteWebSocketInterceptorWorkerOptions['auth'];

  webSocketClient: WebSocketClient<InterceptorServerWebSocketSchema>;

  constructor(options: RemoteWebSocketInterceptorWorkerOptions) {
    super();

    this.webSocketClient = new WebSocketClient({
      url: options.serverURL.toString(),
      onUnexpectedClose: () => {
        // The server refused the connections still being decided and can no longer report their close.
        this.decidingClientIds.clear();
        this.releaseClaimedConnections();
        logUnexpectedServerDisconnection(options.serverURL);
      },
    });

    this.auth = options.auth;
  }

  async start() {
    await super.sharedStart(async () => {
      // The server counts resets per worker socket, so a new socket starts the count again.
      this.clearTracker = new RemoteClearTracker();

      await this.webSocketClient.start({
        parameters: {
          [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
          [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
          ...(this.auth ? { token: this.auth.token } : {}),
        },
        waitForAuthentication: true,
      });

      this.webSocketClient.onChannel('event', 'interceptors/ws/clients/connect', this.connectClient);
      this.webSocketClient.onChannel('event', 'interceptors/ws/clients/close', this.removeClosedClient);
      this.webSocketClient.onChannel('event', 'interceptors/ws/messages/handle', this.handleMessage);

      this.platform = this.readPlatform();
      this.isRunning = true;
    });
  }

  private readPlatform(): WebSocketInterceptorPlatform {
    if (isServerSide()) {
      return 'node';
    }
    /* istanbul ignore else -- @preserve */
    if (isClientSide()) {
      return 'browser';
    }
    /* istanbul ignore next -- @preserve
     * Ignoring because checking unknown platforms is not configured in our test setup. */
    throw new UnknownWebSocketInterceptorPlatformError();
  }

  async stop() {
    await super.sharedStop(async () => {
      this.webSocketClient.offChannel('event', 'interceptors/ws/clients/connect', this.connectClient);
      this.webSocketClient.offChannel('event', 'interceptors/ws/clients/close', this.removeClosedClient);
      this.webSocketClient.offChannel('event', 'interceptors/ws/messages/handle', this.handleMessage);

      // Queued sends and closes need the worker socket, so they finish before it stops.
      await this.sendQueue;

      // Stopped interceptors already reset their registrations, so a reset is only needed for ones still registered.
      if (this.registeredInterceptors.size > 0) {
        await this.clearHandlers();
      }

      await this.webSocketClient.stop();

      this.isRunning = false;
      this.platform = null;
    });
  }

  async use<Schema extends WebSocketSchema>(interceptor: AnyWebSocketInterceptorImplementation<Schema>) {
    if (!this.isRunning) {
      throw new NotRunningWebSocketInterceptorError();
    }

    const registeredInterceptor: RegisteredWebSocketInterceptor = {
      id: crypto.randomUUID(),
      interceptor,
      clients: new Map(),
    };

    this.registeredInterceptors.set(registeredInterceptor.id, registeredInterceptor);

    try {
      await this.resetServerWorker();
    } catch (error) {
      this.registeredInterceptors.delete(registeredInterceptor.id);
      throw error;
    }
  }

  private async sendToClient<Schema extends WebSocketSchema>(
    client: InternalWebSocketInterceptorClient<Schema>,
    data: WebSocketMessageData<WebSocketSchemaMessage.Server<Schema>>,
  ) {
    const clientId = this.findClientId(client);

    if (clientId) {
      await this.enqueueSend(clientId, data);
    }
  }

  private async closeClient<Schema extends WebSocketSchema>(
    client: InternalWebSocketInterceptorClient<Schema>,
    code?: number,
    reason?: string,
  ) {
    const clientId = this.findClientId(client);

    if (clientId) {
      await this.disconnectClient(clientId, code, reason);
    }
  }

  // Queued after earlier sends, so the client receives them before the connection closes, as in local mode.
  private disconnectClient(clientId: string, code?: number, reason?: string) {
    return this.enqueueServerEvent(() => {
      this.webSocketClient.send('interceptors/ws/clients/disconnect', { clientId, code, reason });
    });
  }

  private enqueueSend<Message extends WebSocketMessageSchema>(clientId: string, data: WebSocketMessageData<Message>) {
    return this.enqueueServerEvent(async () => {
      this.webSocketClient.send('interceptors/ws/messages/send', {
        clientId,
        data: await serializeWebSocketMessageDataForTransport(data),
      });
    });
  }

  // Serializing a Blob is asynchronous, so sends and closes are chained to reach the server in call order, as in local
  // mode. Failures are logged because the public send and close methods return nothing to reject, as native
  // `WebSocket.send` and `WebSocket.close`.
  private enqueueServerEvent(sendEvent: () => PossiblePromise<void>) {
    this.sendQueue = this.sendQueue.then(async () => {
      try {
        await sendEvent();
      } catch (error) {
        console.error(error);
      }
    });

    return this.sendQueue;
  }

  private routeClientToHolders(clientId: string, url: string, holders: RegisteredWebSocketInterceptor[]) {
    // Protocols may close a connection while handling its close, when the server no longer has it.
    let isClosed = false;

    const routing = this.routeConnectionToHolders(
      {
        url,
        send: (frame) => {
          void this.enqueueSend(clientId, frame);
        },
        close: (code, reason) => {
          if (!isClosed) {
            void this.disconnectClient(clientId, code, reason);
          }
        },
      },
      holders,
    );

    if (routing.claim) {
      this.claimedConnections.set(clientId, {
        onFrame: routing.claim.onFrame,
        onClose: () => {
          isClosed = true;
          routing.claim.onClose();
        },
      });
    }

    return routing;
  }

  // The server no longer reports the close of claimed connections once the worker disconnects.
  private releaseClaimedConnections() {
    for (const claim of this.claimedConnections.values()) {
      claim.onClose();
    }

    this.claimedConnections.clear();
  }

  private connectClient = async ({
    data: connection,
  }: WebSocketEventMessage<
    InterceptorServerWebSocketSchema,
    'interceptors/ws/clients/connect'
  >): Promise<WebSocketClientConnectionReply> => {
    const wasCleared = this.clearTracker.createClearCheck(connection.numberOfResets);

    // A removed interceptor, or one cleared after the server sent the connection, does not accept it, as a local
    // interceptor cleared while a connection opens lets it go. The reset of that interceptor reaches the server before
    // this reply, so the server no longer counts it as a holder.
    const isHolding = (registeredInterceptor: RegisteredWebSocketInterceptor) => {
      return (
        this.registeredInterceptors.get(registeredInterceptor.id) === registeredInterceptor &&
        !wasCleared(registeredInterceptor.interceptor)
      );
    };

    const holderCandidates = connection.interceptorIds.flatMap((interceptorId) => {
      const registeredInterceptor = this.registeredInterceptors.get(interceptorId);
      return registeredInterceptor && isHolding(registeredInterceptor) ? [registeredInterceptor] : [];
    });

    const routing = this.routeClientToHolders(connection.clientId, connection.url, holderCandidates);

    if (routing.claim) {
      return { action: 'claim' };
    }

    const holderInterceptors = routing.holders;

    this.decidingClientIds.add(connection.clientId);

    // The client closed while the connection was decided, or the server stopped waiting for the decision and closed it.
    const wasClosedWhileDeciding = () => !this.decidingClientIds.has(connection.clientId);

    const handling = await this.handleConnection(
      { url: connection.url, protocols: connection.protocols },
      (interceptor) => {
        return holderInterceptors.some((registeredInterceptor) => {
          return registeredInterceptor.interceptor === interceptor && isHolding(registeredInterceptor);
        });
      },
      { wasCleared, wasClosedWhileDeciding },
    );

    const shouldReject = handling.action === 'reject' || wasClosedWhileDeciding();
    this.decidingClientIds.delete(connection.clientId);

    if (shouldReject) {
      return { action: 'reject' };
    }

    const holders: {
      registeredInterceptor: RegisteredWebSocketInterceptor;
      client: InternalWebSocketInterceptorClient;
    }[] = [];

    for (const registeredInterceptor of holderInterceptors) {
      if (!isHolding(registeredInterceptor)) {
        continue;
      }

      const client = createWebSocketInterceptorClient({
        url: connection.url,
        protocols: connection.protocols,
        // Serialize now so errors throw from send, as in local mode.
        send: (data) => this.sendToClient(client, serializeWebSocketMessageDataForSocket<WebSocketMessageSchema>(data)),
        close: async (code, reason) => {
          await this.closeClient(client, code, reason);
        },
      });

      // The registry is intentionally schema-erased because one remote worker registers interceptors for any schema.
      registeredInterceptor.clients.set(connection.clientId, client);
      registeredInterceptor.interceptor.addClient(client);
      holders.push({ registeredInterceptor, client });
    }

    // Every holder lists the client before the effects run, so an effect that clears another holder makes it let the
    // connection go, as in local mode. Sends issued by effects before the server receives this reply are kept by the
    // server until the handshake completes.
    void this.applyConnectionEffect(handling, holders);

    return {
      action: 'accept',
      acceptedInterceptorIds: holders.map(({ registeredInterceptor }) => registeredInterceptor.id),
    };
  };

  private removeClosedClient = ({
    data: connection,
  }: WebSocketEventMessage<InterceptorServerWebSocketSchema, 'interceptors/ws/clients/close'>) => {
    this.decidingClientIds.delete(connection.clientId);

    this.claimedConnections.get(connection.clientId)?.onClose();
    this.claimedConnections.delete(connection.clientId);

    // A connection shared by several interceptors has one client in each of them.
    for (const registeredInterceptor of this.registeredInterceptors.values()) {
      const client = registeredInterceptor.clients.get(connection.clientId);

      if (client) {
        registeredInterceptor.clients.delete(connection.clientId);
        registeredInterceptor.interceptor.removeClient(client);
      }
    }
  };

  private handleMessage = async ({
    data: message,
  }: WebSocketEventMessage<InterceptorServerWebSocketSchema, 'interceptors/ws/messages/handle'>) => {
    const wasCleared = this.clearTracker.createClearCheck(message.numberOfResets);
    const claim = this.claimedConnections.get(message.clientId);

    if (claim) {
      // Messages and clients a protocol opens after this call, such as from an asynchronous parser, are not checked. The
      // ones it opens from polling requests are not checked either, because those requests reach the server through
      // another worker connection, so their order relative to the resets of this one is unknown.
      this.wasClearedAfterClaimedFrame = wasCleared;

      try {
        claim.onFrame(deserializeWebSocketMessageDataFromTransport(message.data));
      } finally {
        this.wasClearedAfterClaimedFrame = undefined;
      }

      return;
    }

    // Holders removed or cleared after the server sent the message no longer hold the connection.
    const holders = message.interceptorIds.flatMap((interceptorId) => {
      const registeredInterceptor = this.registeredInterceptors.get(interceptorId);
      const client = registeredInterceptor?.clients.get(message.clientId);

      if (!registeredInterceptor || !client) {
        return [];
      }

      const { interceptor } = registeredInterceptor;

      return [
        {
          interceptor,
          client,
          clearGeneration: interceptor.clearGeneration,
        },
      ];
    });

    const deserializedMessageData = deserializeWebSocketMessageDataFromTransport(message.data);

    await this.handleRawMessageWithHandlers(deserializedMessageData, holders, { wasCleared });
  };

  private findClientId<Schema extends WebSocketSchema>(client: InternalWebSocketInterceptorClient<Schema>) {
    for (const registeredInterceptor of this.registeredInterceptors.values()) {
      for (const [clientId, interceptorClient] of registeredInterceptor.clients) {
        if (interceptorClient === client) {
          return clientId;
        }
      }
    }

    return undefined;
  }

  async clearHandlers<Schema extends WebSocketSchema>(
    options: {
      interceptor?: AnyWebSocketInterceptorImplementation<Schema>;
      preserveInterceptorRegistration?: boolean;
    } = {},
  ) {
    if (!this.isRunning) {
      throw new NotRunningWebSocketInterceptorError();
    }

    this.clearInterceptorHandlers(options.interceptor);

    const selectedInterceptors = Array.from(this.registeredInterceptors.values()).filter((registeredInterceptor) => {
      return options.interceptor === undefined || registeredInterceptor.interceptor === options.interceptor;
    });

    for (const registeredInterceptor of selectedInterceptors) {
      for (const client of registeredInterceptor.clients.values()) {
        registeredInterceptor.interceptor.removeClient(client);
      }

      if (options.preserveInterceptorRegistration) {
        registeredInterceptor.clients.clear();
      } else {
        this.registeredInterceptors.delete(registeredInterceptor.id);
      }
    }

    // Clears do not wait for the server. Stops do, so the server no longer routes connections to stopped interceptors.
    if (options.preserveInterceptorRegistration) {
      this.resetServerWorkerInBackground(selectedInterceptors.map(({ interceptor }) => interceptor));
    } else {
      await this.resetServerWorker();
    }
  }

  reportClearedHandler(
    handler: AnyWebSocketMessageHandlerImplementation | AnyWebSocketConnectionHandlerImplementation,
  ) {
    this.resetServerWorkerInBackground([handler]);
  }

  private resetServerWorkerInBackground(clearedTargets: WebSocketClearTarget[]) {
    this.resetServerWorker(clearedTargets).catch(
      /* istanbul ignore next -- @preserve
       * Clears return nothing to reject, so failures other than aborts are logged. They happen only if the server stops
       * replying, which tests do not simulate. */
      (error: unknown) => {
        console.error(error);
      },
    );
  }

  private async resetServerWorker(clearedTargets: WebSocketClearTarget[] = []) {
    if (!this.webSocketClient.isRunning) {
      return;
    }

    this.clearTracker.recordReset(clearedTargets);

    const registeredInterceptors = Array.from(this.registeredInterceptors.values());

    const reset: WebSocketWorkerReset = {
      interceptors: registeredInterceptors.map(({ id, interceptor }) => ({
        id,
        baseURL: interceptor.baseURLAsString,
      })),
      clearedInterceptorIds: registeredInterceptors
        .filter(({ interceptor }) => clearedTargets.includes(interceptor))
        .map(({ id }) => id),
    };

    try {
      await this.webSocketClient.request('interceptors/ws/workers/reset', reset);
      /* istanbul ignore next -- @preserve
       * Reset aborts only occur when the RPC socket closes during a reset request. */
    } catch (error) {
      /* istanbul ignore next -- @preserve */
      const isMessageAbortError = error instanceof WebSocketMessageAbortError;

      /* istanbul ignore next -- @preserve */
      if (!isMessageAbortError) {
        throw error;
      }
    }
  }
}

export default RemoteWebSocketInterceptorWorker;
