import { createCachedDynamicImport } from '@zimic/utils/import';
import { excludeNonPathParams } from '@zimic/utils/url';
import { WEB_SOCKET_CLOSE_CODES } from '@zimic/utils/ws';
import { WebSocketMessageData, WebSocketMessageSchema, WebSocketSchema, WebSocketSchemaMessage } from '@zimic/ws';
import {
  AnyHandler as MSWHandler,
  http,
  SharedOptions as MSWWorkerSharedOptions,
  WebSocketHandler as MSWWebSocketHandler,
  ws,
} from 'msw';

import LocalMSWWorkerStore from '@/interceptor/LocalMSWWorkerStore';
import type { MSWWorker } from '@/interceptor/types/msw';
import { removeArrayElement } from '@/utils/arrays';
import { isWebSocketUpgradeRequest } from '@/utils/http';
import { isURLUnderBaseURL } from '@/utils/urls';
import {
  convertWebSocketMessageDataToBinaryType,
  serializeWebSocketMessageDataForSocket,
} from '@/ws/utils/messageData';

import NotRunningWebSocketInterceptorError from '../interceptor/errors/NotRunningWebSocketInterceptorError';
import UnknownWebSocketInterceptorPlatformError from '../interceptor/errors/UnknownWebSocketInterceptorPlatformError';
import {
  createWebSocketInterceptorClient,
  InternalWebSocketInterceptorClient,
} from '../interceptor/WebSocketInterceptorHandle';
import WebSocketInterceptorImplementation, {
  AnyWebSocketInterceptorImplementation,
} from '../interceptor/WebSocketInterceptorImplementation';
import { LocalWebSocketInterceptorWorkerOptions } from './types/options';
import WebSocketInterceptorWorker from './WebSocketInterceptorWorker';

const importMSWNode = createCachedDynamicImport(() => import('msw/node'));
const importMSWBrowser = createCachedDynamicImport(() => import('msw/browser'));

interface LocalWebSocketClientConnection {
  url: URL;
  socket: Pick<WebSocket, 'CONNECTING' | 'readyState' | 'binaryType' | 'addEventListener' | 'dispatchEvent'>;
  send: (data: string | ArrayBufferLike | Blob | ArrayBufferView) => void;
  close: (code?: number, reason?: string) => void;
  addEventListener: ((
    type: 'message',
    listener: (event: MessageEvent<string | ArrayBufferLike | Blob | ArrayBufferView>) => void,
  ) => void) &
    ((type: 'close', listener: () => void, options?: AddEventListenerOptions | boolean) => void);
  removeEventListener: ((
    type: 'message',
    listener: (event: MessageEvent<string | ArrayBufferLike | Blob | ArrayBufferView>) => void,
  ) => void) &
    ((type: 'close', listener: () => void, options?: EventListenerOptions | boolean) => void);
}

interface LocalWebSocketConnectionHolder {
  registeredInterceptor: RegisteredWebSocketInterceptor;
  client: InternalWebSocketInterceptorClient;
}

interface LocalWebSocketConnectionQueues {
  connection: LocalWebSocketClientConnection;
  // Converting a `Blob` to the binary type of the client is asynchronous, so server messages and closes run in order
  // through this chain.
  deliveries: Promise<void>;
}

interface WebSocketClientRegistration extends LocalWebSocketConnectionQueues {
  // Kept in the order the interceptors started, so the last holder is the newest.
  holders: LocalWebSocketConnectionHolder[];
  messageListener: (event: MessageEvent<string | ArrayBufferLike | Blob | ArrayBufferView>) => void;
  closeListener: () => void;
}

interface RegisteredWebSocketInterceptor {
  interceptor: AnyWebSocketInterceptorImplementation;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  clients: Map<InternalWebSocketInterceptorClient<any>, WebSocketClientRegistration>;
}

interface PendingLocalWebSocketConnection {
  connection: LocalWebSocketClientConnection;
  protocols: string[];
  // Kept in the order the interceptors started. Interceptors cleared while the connection is decided are removed.
  holders: RegisteredWebSocketInterceptor[];
}

// MSW passes the `protocols` argument of the `WebSocket` constructor as given, so arrays are copied to keep later
// changes by the caller out of the client.
function normalizeRequestedProtocols(protocols: string | string[] | undefined) {
  if (protocols === undefined) {
    return [];
  }

  return typeof protocols === 'string' ? [protocols] : [...protocols];
}

// Resolves once a connection still opening opens or closes, so deliveries waiting on it never stall.
async function waitForConnectionToSettle(connection: LocalWebSocketClientConnection) {
  if (connection.socket.readyState !== connection.socket.CONNECTING) {
    return;
  }

  await new Promise<void>((resolve) => {
    connection.socket.addEventListener('open', () => resolve(), { once: true });
    connection.socket.addEventListener('close', () => resolve(), { once: true });
  });
}

class LocalWebSocketInterceptorWorker extends WebSocketInterceptorWorker {
  private store = new LocalMSWWorkerStore();

  private mswHandlers: MSWHandler[] = [this.createMSWConnectionHandler(), this.createMSWUpgradeHandler()];

  private registeredInterceptors: RegisteredWebSocketInterceptor[] = [];
  private pendingConnections = new Set<PendingLocalWebSocketConnection>();

  constructor(_options: LocalWebSocketInterceptorWorkerOptions) {
    super();
  }

  get mswWorkerOrThrow() {
    /* istanbul ignore if -- @preserve
     * The shared MSW worker is process-static; after any local worker starts, this guard is order-dependent in tests. */
    if (!this.store.mswWorker) {
      throw new NotRunningWebSocketInterceptorError();
    }
    return this.store.mswWorker;
  }

  async getMSWWorkerOrCreate() {
    return this.store.getMSWWorkerOrCreate({
      importMSWNode,
      importMSWBrowser,
      createUnknownPlatformError:
        /* istanbul ignore next -- @preserve
         * Unknown runtime platforms are not part of the package test matrix. */
        () => new UnknownWebSocketInterceptorPlatformError(),
    });
  }

  async start() {
    await super.sharedStart(async () => {
      const mswWorker = await this.getMSWWorkerOrCreate();

      const sharedOptions: MSWWorkerSharedOptions = {
        onUnhandledRequest: 'bypass',
      };

      if (this.isInternalBrowserWorker(mswWorker)) {
        this.platform = 'browser';
      } else {
        this.platform = 'node';
      }

      await this.store.startMSWWorker(mswWorker, sharedOptions);

      // An earlier reset may have restored the handlers of this worker. MSW runs every connection handler, so adding them
      // again would handle each connection twice.
      mswWorker.resetHandlers(...this.mswHandlers, ...this.listOtherMSWHandlers(mswWorker));

      this.store.applyWebSocketInterception();
      this.isRunning = true;
    });
  }

  async stop() {
    await super.sharedStop(async () => {
      const mswWorker = await this.getMSWWorkerOrCreate();

      this.clearHandlers();

      // A reset without handlers makes MSW restore the ones of an earlier reset. If they include the handlers of this
      // worker, they match nothing, because it no longer has interceptors.
      mswWorker.resetHandlers(...this.listOtherMSWHandlers(mswWorker));

      this.store.restoreNativeWebSocket();
      this.store.stopMSWWorker(mswWorker);
      this.isRunning = false;
    });
  }

  private isInternalBrowserWorker(worker: MSWWorker) {
    /* istanbul ignore next -- @preserve
     * The test matrix runs on one platform at a time, so only one branch can be exercised in a given coverage run. */
    return this.store.isInternalBrowserWorker(worker);
  }

  hasInternalBrowserWorker() {
    const mswWorker = this.mswWorkerOrThrow;

    /* istanbul ignore next -- @preserve
     * The test matrix runs on one platform at a time, so only one branch can be exercised in a given coverage run. */
    return this.isInternalBrowserWorker(mswWorker);
  }

  hasInternalNodeWorker() {
    /* istanbul ignore next -- @preserve
     * The test matrix runs on one platform at a time, so only one branch can be exercised in a given coverage run. */
    return !this.hasInternalBrowserWorker();
  }

  use<Schema extends WebSocketSchema>(interceptor: WebSocketInterceptorImplementation<Schema>) {
    if (!this.isRunning) {
      throw new NotRunningWebSocketInterceptorError();
    }

    this.registeredInterceptors.push({ interceptor, clients: new Map() });
  }

  // `ws.link` creates equivalent handlers, but each link also adds a `BroadcastChannel` listener that MSW never removes.
  private createMSWConnectionHandler() {
    const mswHandler = new MSWWebSocketHandler('*');

    // MSW does not wait for connection listeners, but it awaits `run` before opening a mocked socket, so a connection
    // decided here does not open before its decision.
    mswHandler.run = async (connection) => {
      const isIntercepted = await this.interceptConnection(
        connection.client,
        normalizeRequestedProtocols(connection.info.protocols),
      );

      // MSW passes through connections that no handler matches.
      return isIntercepted ? { ...connection, params: {} } : null;
    };

    return mswHandler;
  }

  // Resolves once the connection is decided, to whether an interceptor took it.
  private async interceptConnection(connection: LocalWebSocketClientConnection, protocols: string[]) {
    const routing = this.routeLocalConnectionToHolders(connection, this.findConnectionHolders(connection.url));

    if (routing.claim) {
      return true;
    }

    if (routing.holders.length === 0) {
      return false;
    }

    const pendingConnection: PendingLocalWebSocketConnection = { connection, protocols, holders: routing.holders };
    this.pendingConnections.add(pendingConnection);

    await this.decideConnection(pendingConnection);

    return true;
  }

  private createMSWUpgradeHandler() {
    return http.get(({ request }) => {
      const connectionURL = new URL(request.url.replace(/^http/, 'ws'));

      return isWebSocketUpgradeRequest(request) && this.findConnectionHolders(connectionURL).length > 0;
    }, ws.onUpgrade);
  }

  private listOtherMSWHandlers(mswWorker: MSWWorker) {
    return mswWorker.listHandlers().filter((handler) => !this.mswHandlers.includes(handler));
  }

  private sendToClient<Schema extends WebSocketSchema>(
    client: InternalWebSocketInterceptorClient<Schema>,
    data: WebSocketMessageData<WebSocketSchemaMessage.Server<Schema>>,
  ) {
    const registration = this.findRegisteredInterceptorByClient(client)?.clients.get(client);

    if (registration) {
      this.deliverMessage(registration, data);
    }
  }

  // MSW dispatches server messages as sent, ignoring the `binaryType` of the client.
  private deliverMessage(queues: LocalWebSocketConnectionQueues, data: string | Blob | BufferSource) {
    const { connection } = queues;

    this.enqueueDelivery(queues, async () => {
      // A real socket applies its `binaryType` when a message arrives, which is never before the socket opens.
      await waitForConnectionToSettle(connection);
      connection.send(await convertWebSocketMessageDataToBinaryType(data, connection.socket.binaryType));
    });
  }

  // The close listener of the connection removes the client from every interceptor holding it.
  private closeClient<Schema extends WebSocketSchema>(
    client: InternalWebSocketInterceptorClient<Schema>,
    code?: number,
    reason?: string,
  ) {
    const registration = this.findRegisteredInterceptorByClient(client)?.clients.get(client);

    if (registration) {
      this.closeConnection(registration, code, reason);
    }
  }

  private closeConnection(queues: LocalWebSocketConnectionQueues, code?: number, reason?: string) {
    const { connection } = queues;

    // MSW closes with 1000 when no code is given, unlike a server sending a close frame without a code.
    const closeCode = code ?? WEB_SOCKET_CLOSE_CODES.NO_STATUS_RECEIVED;

    // MSW delivers server messages in a later microtask and drops them once the connection is closing, and it never
    // opens a connection closed while opening. A real server opens the connection and delivers earlier messages before
    // closing it, so the close waits for both.
    this.enqueueDelivery(queues, async () => {
      await waitForConnectionToSettle(connection);
      queueMicrotask(() => connection.close(closeCode, reason));
    });
  }

  // Failures are logged because the public send and close methods return nothing to reject, as native
  // `WebSocket.send` and `WebSocket.close`.
  private enqueueDelivery(queues: LocalWebSocketConnectionQueues, deliver: () => Promise<void>) {
    queues.deliveries = queues.deliveries.then(async () => {
      try {
        await deliver();
      } catch (error) {
        console.error(error);
      }
    });
  }

  private routeLocalConnectionToHolders(
    connection: LocalWebSocketClientConnection,
    holders: RegisteredWebSocketInterceptor[],
  ) {
    const queues: LocalWebSocketConnectionQueues = { connection, deliveries: Promise.resolve() };

    // Local interceptors with the Socket.IO protocol serve polling only and close the WebSockets they claim without
    // sending to them, so the frames and close of a claim are not read.
    return this.routeConnectionToHolders(
      {
        url: connection.url.href,
        send: this.deliverMessage.bind(this, queues),
        close: (code, reason) => this.closeConnection(queues, code, reason),
      },
      holders,
    );
  }

  private async decideConnection(pendingConnection: PendingLocalWebSocketConnection) {
    const { connection, protocols } = pendingConnection;

    // The client closed while the connection was decided, or its last holder let it go.
    function wasClosedWhileDeciding() {
      return connection.socket.readyState !== connection.socket.CONNECTING;
    }

    const handling = await this.handleConnection(
      { url: connection.url.href, protocols },
      (interceptor) => pendingConnection.holders.some((holder) => holder.interceptor === interceptor),
      { wasClosedWhileDeciding },
    );

    this.pendingConnections.delete(pendingConnection);

    if (wasClosedWhileDeciding()) {
      return;
    }

    if (handling.action === 'reject') {
      this.rejectConnection(connection);
      return;
    }

    const registration = this.acceptConnection(pendingConnection);

    // Every holder lists the client before the effects run, so an effect that clears another holder makes it let the
    // connection go, as in remote mode.
    void this.applyConnectionEffect(handling, registration.holders);
  }

  // A real server refusing the handshake fails the connection, so the client receives `error` and then `close` with
  // 1006, without opening. MSW closes mocked sockets cleanly and keeps them closing until the close event, unlike a
  // failed native connection, which is already closed and not clean when both events fire.
  private rejectConnection(connection: LocalWebSocketClientConnection) {
    connection.close(WEB_SOCKET_CLOSE_CODES.ABNORMAL_CLOSURE);
    connection.socket.dispatchEvent(new Event('error'));
  }

  private acceptConnection({ connection, protocols, holders }: PendingLocalWebSocketConnection) {
    // A connection is shared by every interceptor matching it when it opens, so each of them lists the client and can
    // send to it. Interceptors started later do not hold it, because they never decided its connection attempt.
    const registration: WebSocketClientRegistration = {
      connection,
      holders: holders.map((registeredInterceptor) => {
        // Sending through the holder lookup makes the client stop sending once its interceptor lets the connection go.
        const client: InternalWebSocketInterceptorClient = createWebSocketInterceptorClient({
          url: connection.url.href,
          protocols,
          send: (data) => {
            this.sendToClient(client, serializeWebSocketMessageDataForSocket<WebSocketMessageSchema>(data));
          },
          close: (code, reason) => {
            this.closeClient(client, code, reason);
          },
        });
        return { registeredInterceptor, client };
      }),
      messageListener: (event) => {
        event.preventDefault();
        this.handleConnectionMessage(registration, event.data as WebSocketMessageData<WebSocketMessageSchema>);
      },
      closeListener: () => {
        this.removeConnectionFromHolders(registration);
      },
      deliveries: Promise.resolve(),
    };

    for (const { registeredInterceptor, client } of registration.holders) {
      registeredInterceptor.clients.set(client, registration);
      registeredInterceptor.interceptor.addClient(client);
    }

    connection.addEventListener('message', registration.messageListener);
    connection.addEventListener('close', registration.closeListener, { once: true });

    return registration;
  }

  private findConnectionHolders(connectionURL: URL) {
    const connectionURLAsString = excludeNonPathParams(new URL(connectionURL)).href;

    return this.registeredInterceptors.filter(({ interceptor }) => {
      return isURLUnderBaseURL(connectionURLAsString, interceptor.baseURLAsString);
    });
  }

  private handleConnectionMessage(
    registration: WebSocketClientRegistration,
    data: WebSocketMessageData<WebSocketMessageSchema>,
  ) {
    // Interceptors cleared before the message arrived no longer hold the connection.
    const holders = registration.holders
      .filter(({ registeredInterceptor, client }) => registeredInterceptor.clients.has(client))
      .map(({ registeredInterceptor: { interceptor }, client }) => ({
        interceptor,
        client,
        clearGeneration: interceptor.clearGeneration,
      }));

    void this.handleRawMessageWithHandlers(data, holders);
  }

  private removeConnectionFromHolders(registration: WebSocketClientRegistration) {
    for (const { registeredInterceptor, client } of registration.holders) {
      registeredInterceptor.clients.delete(client);
      registeredInterceptor.interceptor.removeClient(client);
    }
  }

  private findRegisteredInterceptorByClient<Schema extends WebSocketSchema>(
    client: InternalWebSocketInterceptorClient<Schema>,
  ) {
    return this.registeredInterceptors.find((registeredInterceptor) => registeredInterceptor.clients.has(client));
  }

  clearHandlers<Schema extends WebSocketSchema>(options?: {
    interceptor?: WebSocketInterceptorImplementation<Schema>;
    preserveInterceptorRegistration?: boolean;
  }) {
    if (!this.isRunning) {
      throw new NotRunningWebSocketInterceptorError();
    }

    this.clearInterceptorHandlers(options?.interceptor);

    const selectedInterceptors = this.registeredInterceptors.filter((registeredInterceptor) => {
      return options?.interceptor === undefined || registeredInterceptor.interceptor === options.interceptor;
    });

    // As with open connections, a connection still being decided stays pending until its last holder lets it go.
    for (const pendingConnection of this.pendingConnections) {
      pendingConnection.holders = pendingConnection.holders.filter((holder) => !selectedInterceptors.includes(holder));

      if (pendingConnection.holders.length === 0) {
        this.pendingConnections.delete(pendingConnection);
        pendingConnection.connection.close(WEB_SOCKET_CLOSE_CODES.DEFAULT);
      }
    }

    for (const registeredInterceptor of selectedInterceptors) {
      for (const [client, registration] of registeredInterceptor.clients) {
        registeredInterceptor.clients.delete(client);
        registeredInterceptor.interceptor.removeClient(client);

        // Clearing or stopping one interceptor must not affect the others, so a shared connection stays open until its
        // last holder lets it go.
        const isStillHeld = registration.holders.some((holder) =>
          holder.registeredInterceptor.clients.has(holder.client),
        );

        if (!isStillHeld) {
          registration.connection.removeEventListener('message', registration.messageListener);
          registration.connection.removeEventListener('close', registration.closeListener);
          registration.connection.close(WEB_SOCKET_CLOSE_CODES.DEFAULT);
        }
      }
    }

    if (options?.preserveInterceptorRegistration) {
      return;
    }

    for (const registeredInterceptor of selectedInterceptors) {
      removeArrayElement(this.registeredInterceptors, registeredInterceptor);
    }
  }

  reportClearedHandler() {
    // Local handlers receive messages and connections in the same process, so one sent before a clear cannot arrive
    // after it.
  }
}

export default LocalWebSocketInterceptorWorker;
