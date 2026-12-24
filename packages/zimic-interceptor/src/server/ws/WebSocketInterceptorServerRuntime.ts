import { excludeNonPathParams } from '@zimic/utils/url';
import { closeWebSocketClient, WEB_SOCKET_CLOSE_CODES } from '@zimic/utils/ws';
import type { WebSocketMessageData, WebSocketMessageSchema } from '@zimic/ws';
import type { IncomingMessage } from 'http';
import type { WebSocket as Socket } from 'isomorphic-ws';
import { WebSocket as ClientSocket } from 'ws';
import * as z from 'zod';

import { prepareUnhandledConnectionLog } from '@/utils/logging';
import { isURLUnderBaseURL } from '@/utils/urls';
import { WebSocketMessageAbortError } from '@/utils/webSocket';
import InvalidWebSocketMessageError from '@/utils/webSocket/errors/InvalidWebSocketMessageError';
import type { WebSocketEventMessage } from '@/utils/webSocket/types';
import type WebSocketServer from '@/utils/webSocket/WebSocketServer';
import { isUserCloseCode, MAX_CLOSE_REASON_BYTE_LENGTH } from '@/ws/interceptor/WebSocketInterceptorHandle';
import {
  deserializeWebSocketMessageDataFromTransport,
  serializeWebSocketMessageDataForTransport,
} from '@/ws/utils/messageData';

import type {
  InterceptorServerWebSocketSchema,
  WebSocketClientConnectionReply,
  WebSocketClientDisconnection,
  WebSocketInterceptorRegistration,
  WebSocketWorkerReset,
} from '../types/schema';
import { parseInterceptorServerRPCData } from '../utils/rpc';

const webSocketInterceptorRegistrationSchema = z.object({
  id: z.string(),
  baseURL: z.url({ protocol: /^wss?$/ }),
}) satisfies z.ZodType<WebSocketInterceptorRegistration>;

const webSocketWorkerResetSchema = z.object({
  interceptors: z.array(webSocketInterceptorRegistrationSchema),
  clearedInterceptorIds: z.array(z.string()).optional(),
}) satisfies z.ZodType<WebSocketWorkerReset>;

const webSocketMessageSendSchema = z.object({
  clientId: z.string(),
  data: z.discriminatedUnion('type', [
    z.object({ type: z.literal('text'), data: z.string() }),
    z.object({ type: z.literal('binary'), data: z.base64() }),
  ]),
});

const webSocketClientDisconnectionSchema = z.object({
  clientId: z.string(),
  code: z
    .int()
    .refine(isUserCloseCode, { error: 'Close codes must be either 1000, or between 3000 and 4999.' })
    .optional(),
  reason: z
    .string()
    .refine((reason) => Buffer.byteLength(reason) <= MAX_CLOSE_REASON_BYTE_LENGTH, {
      error: `Close reasons must not be greater than ${MAX_CLOSE_REASON_BYTE_LENGTH} UTF-8 bytes.`,
    })
    .optional(),
}) satisfies z.ZodType<WebSocketClientDisconnection>;

const clientConnectionReplySchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('accept'), acceptedInterceptorIds: z.array(z.string()) }),
  z.object({ action: z.literal('claim') }),
  z.object({ action: z.literal('reject') }),
]) satisfies z.ZodType<WebSocketClientConnectionReply>;

interface RegisteredWebSocketInterceptor {
  id: string;
  baseURL: string;
  socket: Socket;
}

interface WebSocketWorker {
  socket: Socket;
  interceptors: RegisteredWebSocketInterceptor[];
  numberOfResets: number;
}

interface UserWebSocketConnection {
  clientId: string;
  worker: WebSocketWorker;
  // Kept in the order of the worker's interceptors, so the last holder is the newest.
  holders: RegisteredWebSocketInterceptor[];
  // Closes only when the worker closes it or disconnects, not when its holders let it go.
  isClaimedByProtocol: boolean;
}

// A connection that cannot be set up is rejected, as HTTP requests with no interceptor to handle them fail. A
// connection whose last holder lets it go during setup completes its handshake and closes right after, so the client
// receives the messages and closes its connection effects sent.
type PendingUserWebSocketConnectionTermination = 'reject' | 'close';

// A connection is pending from its upgrade request until its handshake completes, so it has no socket yet.
interface PendingUserWebSocketConnection extends UserWebSocketConnection {
  requestSocketCloseListener: () => void;
  // Server messages and closes the worker sends before the handshake completes, such as from connection effects, are
  // delivered in order once it does.
  queuedDeliveries: ((socket: Socket) => void)[];
  // Set when the connection can no longer be activated.
  termination?: PendingUserWebSocketConnectionTermination;
}

interface WebSocketInterceptorServerRuntimeOptions {
  webSocketServer: WebSocketServer<InterceptorServerWebSocketSchema>;
  isWebSocketWorkerSocket: (socket: Socket) => boolean;
  shouldLogUnhandledConnections: () => boolean;
}

class WebSocketInterceptorServerRuntime {
  private webSocketServer: WebSocketInterceptorServerRuntimeOptions['webSocketServer'];
  private isWebSocketWorkerSocket: WebSocketInterceptorServerRuntimeOptions['isWebSocketWorkerSocket'];
  private shouldLogUnhandledConnections: WebSocketInterceptorServerRuntimeOptions['shouldLogUnhandledConnections'];

  // Workers are kept in the order of their first reset, which registers their first interceptor and decides the worker
  // that holds a connection. Each worker keeps that position until its socket disconnects, even if all of its
  // interceptors stop.
  private webSocketWorkersBySocket = new Map<Socket, WebSocketWorker>();
  private pendingUserWebSocketConnections = new Map<IncomingMessage, PendingUserWebSocketConnection>();
  private activeUserWebSocketConnections = new Map<Socket, UserWebSocketConnection>();

  constructor(options: WebSocketInterceptorServerRuntimeOptions) {
    this.webSocketServer = options.webSocketServer;
    this.isWebSocketWorkerSocket = options.isWebSocketWorkerSocket;
    this.shouldLogUnhandledConnections = options.shouldLogUnhandledConnections;

    this.webSocketServer.onChannel('event', 'interceptors/ws/workers/reset', this.resetWorker);
    this.webSocketServer.onChannel('event', 'interceptors/ws/messages/send', this.sendMessage);
    this.webSocketServer.onChannel('event', 'interceptors/ws/clients/disconnect', this.disconnectClient);
  }

  private assertWebSocketWorkerSocket(socket: Socket) {
    if (!this.isWebSocketWorkerSocket(socket)) {
      throw new InvalidWebSocketMessageError('WebSocket RPC received from a non-WebSocket worker.');
    }
  }

  private resetWorker = (
    message: WebSocketEventMessage<InterceptorServerWebSocketSchema, 'interceptors/ws/workers/reset'>,
    socket: Socket,
  ) => {
    this.assertWebSocketWorkerSocket(socket);

    // Setting a socket already in the map keeps its position.
    const worker = this.webSocketWorkersBySocket.get(socket) ?? { socket, interceptors: [], numberOfResets: 0 };
    this.webSocketWorkersBySocket.set(socket, worker);

    // Counted before parsing, so the count matches the resets the worker sent even if one is invalid.
    worker.numberOfResets++;

    const reset = parseInterceptorServerRPCData(webSocketWorkerResetSchema, message.data);
    const clearedInterceptorIds = new Set(reset.clearedInterceptorIds);

    const existingInterceptorsById = new Map(
      worker.interceptors.map((interceptor) => [interceptor.id, interceptor] as const),
    );

    const resetInterceptors = reset.interceptors.map((registration): RegisteredWebSocketInterceptor => {
      const existingInterceptor = existingInterceptorsById.get(registration.id);

      if (!existingInterceptor) {
        return { ...registration, socket };
      }

      existingInterceptor.baseURL = registration.baseURL;
      existingInterceptorsById.delete(registration.id);

      // A cleared interceptor keeps its registration, which decides the holders of new connections, but loses its
      // connections.
      if (clearedInterceptorIds.has(registration.id)) {
        this.detachWebSocketInterceptorConnections(existingInterceptor);
      }

      return existingInterceptor;
    });

    for (const removedInterceptor of existingInterceptorsById.values()) {
      this.detachWebSocketInterceptorConnections(removedInterceptor);
    }

    worker.interceptors = resetInterceptors;

    return {};
  };

  removeWorkerBySocket(socket: Socket) {
    for (const interceptor of this.webSocketWorkersBySocket.get(socket)?.interceptors ?? []) {
      this.detachWebSocketInterceptorConnections(interceptor, { pendingTermination: 'reject' });
    }

    this.closeClaimedConnections(socket);

    this.webSocketWorkersBySocket.delete(socket);
  }

  // Only active connections need scanning, because a claimed connection becomes active in the same task as its claim
  // reply, before its worker can disconnect.
  private closeClaimedConnections(workerSocket: Socket) {
    for (const [userSocket, userConnection] of this.activeUserWebSocketConnections) {
      if (userConnection.isClaimedByProtocol && userConnection.worker.socket === workerSocket) {
        this.activeUserWebSocketConnections.delete(userSocket);
        userSocket.close(WEB_SOCKET_CLOSE_CODES.DEFAULT);
      }
    }
  }

  // Clearing or stopping one interceptor must not affect the others, so a shared connection stays open until its last
  // holder lets it go, whether or not the connection is still being set up.
  private detachWebSocketInterceptorConnections(
    interceptor: RegisteredWebSocketInterceptor,
    options: { pendingTermination?: PendingUserWebSocketConnectionTermination } = {},
  ) {
    for (const userConnection of this.pendingUserWebSocketConnections.values()) {
      if (!userConnection.isClaimedByProtocol && userConnection.holders.includes(interceptor)) {
        userConnection.holders = userConnection.holders.filter((holder) => holder !== interceptor);

        if (userConnection.holders.length === 0) {
          this.webSocketServer.emitSocket('abortRequests', userConnection.worker.socket, {
            shouldAbortRequest: (request) =>
              this.webSocketServer.isChannelEvent(request, 'interceptors/ws/clients/connect') &&
              request.data.clientId === userConnection.clientId,
          });

          userConnection.termination ??= options.pendingTermination ?? 'close';
        }
      }
    }

    for (const [userSocket, userConnection] of this.activeUserWebSocketConnections) {
      if (!userConnection.isClaimedByProtocol && userConnection.holders.includes(interceptor)) {
        userConnection.holders = userConnection.holders.filter((holder) => holder !== interceptor);

        if (userConnection.holders.length === 0) {
          this.activeUserWebSocketConnections.delete(userSocket);
          userSocket.close(WEB_SOCKET_CLOSE_CODES.DEFAULT);
        }
      }
    }
  }

  // Resolves with whether to complete the handshake of a user connection. The worker decides it first, so a connection
  // its handlers reject never opens. Connections with no running interceptor to hold them are rejected as well, as HTTP
  // requests in the same case fail.
  verifyUpgrade = async (request: IncomingMessage) => {
    const connectionTarget = this.findConnectionTargetByRequest(request);

    if (!connectionTarget) {
      await this.logUnhandledConnectionIfNecessary(request, 'reject');
      return false;
    }

    const connection: PendingUserWebSocketConnection = {
      clientId: crypto.randomUUID(),
      worker: connectionTarget.worker,
      holders: connectionTarget.holders,
      isClaimedByProtocol: false,
      queuedDeliveries: [],
      requestSocketCloseListener: () => {
        this.removePendingUserWebSocketConnection(request, connection);
        this.notifyUserWebSocketClose(connection);
      },
    };

    // A socket with no reader does not report its peer closing, so it is read while the worker decides the connection.
    // Clients send no frames before the handshake completes, so nothing is lost. HTTP server sockets stay half-open
    // after the peer ends, so its end also counts as closing.
    request.socket.once('close', connection.requestSocketCloseListener);
    request.socket.once('end', connection.requestSocketCloseListener);
    request.socket.resume();

    this.pendingUserWebSocketConnections.set(request, connection);

    try {
      // One request connects every holder, so the worker lists the client in all of them before any connection
      // listener runs, as in local mode.
      const rawReply = await this.webSocketServer.request(
        'interceptors/ws/clients/connect',
        {
          interceptorIds: connection.holders.map((holder) => holder.id),
          clientId: connection.clientId,
          url: this.getWebSocketRequestURL(request).href,
          protocols: this.getWebSocketRequestProtocols(request),
          // Lets the worker tell which clears the server has not processed yet. Those holders let the connection go
          // before holding it, and the server drops them when their reset arrives, before the reply.
          numberOfResets: connectionTarget.worker.numberOfResets,
        },
        { sockets: [connection.worker.socket] },
      );

      const reply = parseInterceptorServerRPCData(clientConnectionReplySchema, rawReply);

      if (reply.action === 'reject') {
        this.removePendingUserWebSocketConnection(request, connection);
        return false;
      }

      if (reply.action === 'claim') {
        connection.isClaimedByProtocol = true;
      } else {
        // Interceptors decide whether to log the unhandled connections that reach them, so the server logs only the ones
        // that no interceptor holds.
        connection.holders = connection.holders.filter((holder) => reply.acceptedInterceptorIds.includes(holder.id));

        // Local interceptors let connections that no holder accepts pass through to the network, but the interceptor
        // server is the endpoint of remote connections, so it rejects them as if no interceptor were running.
        if (connection.holders.length === 0) {
          connection.termination ??= 'reject';
        }
      }
    } catch (error) {
      // Aborts are expected when the last holder lets the connection go or the worker disconnects.
      if (!(error instanceof WebSocketMessageAbortError)) {
        console.error(error);
      }

      // The reply was not received or cannot be trusted, so the connection is treated as if no interceptor held it.
      connection.termination ??= 'reject';
    }

    // A client that goes away has already removed the pending connection and told the worker to forget it.
    const isClientStillWaiting = () => this.pendingUserWebSocketConnections.get(request) === connection;

    if (connection.termination && isClientStillWaiting()) {
      await this.logUnhandledConnectionIfNecessary(request, connection.termination);
    }

    // The client may also leave while the log is being formatted.
    if (!isClientStillWaiting()) {
      return false;
    }

    if (connection.termination === 'reject') {
      this.removePendingUserWebSocketConnection(request, connection);

      // Some holders may have accepted the connection, so the worker is told to forget the client.
      this.notifyUserWebSocketClose(connection);
      return false;
    }

    return true;
  };

  handleConnection = (socket: Socket, request: IncomingMessage) => {
    const connection = this.pendingUserWebSocketConnections.get(request);

    /* istanbul ignore if -- @preserve
     * Handshakes complete only for connections still pending when their upgrade is verified, and no socket event can
     * remove them before this runs. */
    if (!connection) {
      throw new Error('No pending WebSocket connection found for the completed handshake.');
    }

    this.removePendingUserWebSocketConnection(request, connection);

    // Rejected connections never complete their handshake, so a termination here comes from the last holder letting the
    // connection go during setup.
    if (connection.termination) {
      socket.resume();
      this.deliverQueuedUserWebSocketDeliveries(socket, connection);
      socket.close(WEB_SOCKET_CLOSE_CODES.DEFAULT);
      this.notifyUserWebSocketClose(connection);
      return;
    }

    const messageListener = this.createUserWebSocketMessageListener(connection);

    socket.addEventListener('close', () => {
      this.activeUserWebSocketConnections.delete(socket);
      socket.removeEventListener('message', messageListener);
      this.notifyUserWebSocketClose(connection);
    });

    socket.addEventListener('message', messageListener);

    this.activeUserWebSocketConnections.set(socket, connection);

    socket.resume();
    this.deliverQueuedUserWebSocketDeliveries(socket, connection);
  };

  private deliverQueuedUserWebSocketDeliveries(socket: Socket, connection: PendingUserWebSocketConnection) {
    for (const deliver of connection.queuedDeliveries) {
      deliver(socket);
    }
  }

  private removePendingUserWebSocketConnection(request: IncomingMessage, connection: PendingUserWebSocketConnection) {
    if (this.pendingUserWebSocketConnections.get(request) !== connection) {
      return;
    }

    this.pendingUserWebSocketConnections.delete(request);
    request.socket.off('close', connection.requestSocketCloseListener);
    request.socket.off('end', connection.requestSocketCloseListener);
  }

  private createUserWebSocketMessageListener(connection: UserWebSocketConnection) {
    return (message: ClientSocket.MessageEvent) => {
      void this.handleUserWebSocketMessage(connection, message).catch(
        /* istanbul ignore next -- @preserve
         * Message errors require serializing the message data to fail or the server to stop before the message
         * is sent to the worker. */
        (error: unknown) => {
          console.error(error);
        },
      );
    };
  }

  private notifyUserWebSocketClose(connection: UserWebSocketConnection) {
    // A user socket may finish closing after the server stopped waiting for it, when sending would throw.
    if (connection.worker.socket.readyState !== ClientSocket.OPEN || !this.webSocketServer.isRunning) {
      return;
    }

    this.webSocketServer.send(
      'interceptors/ws/clients/close',
      { clientId: connection.clientId },
      { sockets: [connection.worker.socket] },
    );
  }

  private async handleUserWebSocketMessage(connection: UserWebSocketConnection, message: ClientSocket.MessageEvent) {
    // Holders that let the connection go while the message is handled ignore it in the worker, which no longer lists
    // the client.
    const { holders } = connection;

    // The worker may reset while the data is serialized, and a message sent before a clear must not count as sent after
    // it.
    const { numberOfResets } = connection.worker;

    const data = await serializeWebSocketMessageDataForTransport(
      message.data as WebSocketMessageData<WebSocketMessageSchema>,
    );

    // The message is sent to the worker once with all holders, so the worker tries their handlers together by creation
    // order and applies the unhandled message strategy of the last started holder still running.
    this.webSocketServer.send(
      'interceptors/ws/messages/handle',
      {
        interceptorIds: holders.map((holder) => holder.id),
        clientId: connection.clientId,
        data,
        numberOfResets,
      },
      { sockets: [connection.worker.socket] },
    );
  }

  private sendMessage = (
    rawMessage: WebSocketEventMessage<InterceptorServerWebSocketSchema, 'interceptors/ws/messages/send'>,
    workerSocket: Socket,
  ) => {
    this.assertWebSocketWorkerSocket(workerSocket);

    const message = parseInterceptorServerRPCData(webSocketMessageSendSchema, rawMessage.data);
    const runtimeMessageData = deserializeWebSocketMessageDataFromTransport(message.data);

    this.deliverToUserWebSocketConnection(workerSocket, message.clientId, (socket) => {
      socket.send(runtimeMessageData);
    });
  };

  private disconnectClient = (
    rawMessage: WebSocketEventMessage<InterceptorServerWebSocketSchema, 'interceptors/ws/clients/disconnect'>,
    workerSocket: Socket,
  ) => {
    this.assertWebSocketWorkerSocket(workerSocket);

    const disconnection = parseInterceptorServerRPCData(webSocketClientDisconnectionSchema, rawMessage.data);

    this.deliverToUserWebSocketConnection(workerSocket, disconnection.clientId, (socket) => {
      socket.close(disconnection.code, disconnection.reason);
    });
  };

  private deliverToUserWebSocketConnection(workerSocket: Socket, clientId: string, deliver: (socket: Socket) => void) {
    // A worker can reach only its own connections.
    function isTargetConnection(userConnection: UserWebSocketConnection) {
      return userConnection.worker.socket === workerSocket && userConnection.clientId === clientId;
    }

    for (const [socket, userConnection] of this.activeUserWebSocketConnections) {
      if (isTargetConnection(userConnection)) {
        deliver(socket);
        return;
      }
    }

    // A connection effect may send to or close a connection still being set up, after its earlier deliveries.
    for (const userConnection of this.pendingUserWebSocketConnections.values()) {
      if (isTargetConnection(userConnection)) {
        userConnection.queuedDeliveries.push(deliver);
        return;
      }
    }
  }

  private findConnectionTargetByRequest(request: IncomingMessage) {
    const requestURL = excludeNonPathParams(this.getWebSocketRequestURL(request));

    const workers = Array.from(this.webSocketWorkersBySocket.values(), (worker) => ({
      worker,
      holders: worker.interceptors.filter((interceptor) => isURLUnderBaseURL(requestURL.href, interceptor.baseURL)),
    }));

    // Only one worker holds a connection, the same one that decides the unhandled connection and message strategies.
    // Other workers belong to other processes or authentication tokens, so they do not serve each other's connections. A
    // connection goes to the newest worker with a running interceptor whose base URL is a prefix of the connection URL,
    // even if that interceptor has no handlers, as HTTP requests do.
    return workers.findLast((target) => target.holders.length > 0);
  }

  private async logUnhandledConnectionIfNecessary(
    request: IncomingMessage,
    termination: PendingUserWebSocketConnectionTermination,
  ) {
    if (!this.shouldLogUnhandledConnections()) {
      return;
    }

    const logUnhandledConnection = await prepareUnhandledConnectionLog(
      {
        url: this.getWebSocketRequestURL(request).href,
        protocols: this.getWebSocketRequestProtocols(request),
      },
      termination,
    );

    logUnhandledConnection();
  }

  private getWebSocketRequestURL(request: IncomingMessage) {
    /* istanbul ignore next -- @preserve
     * Upgrade requests always include a URL in the supported Node runtimes. */
    return new URL(request.url ?? '/', `ws://${request.headers.host}`);
  }

  // Node joins repeated `Sec-WebSocket-Protocol` headers with commas, so one list covers them in order.
  private getWebSocketRequestProtocols(request: IncomingMessage) {
    const protocols = request.headers['sec-websocket-protocol'] ?? '';

    return protocols
      .split(',')
      .map((protocol) => protocol.trim())
      .filter(Boolean);
  }

  async stop() {
    this.webSocketServer.offChannel('event', 'interceptors/ws/workers/reset', this.resetWorker);
    this.webSocketServer.offChannel('event', 'interceptors/ws/messages/send', this.sendMessage);
    this.webSocketServer.offChannel('event', 'interceptors/ws/clients/disconnect', this.disconnectClient);

    await this.closeUserWebSocketConnections();

    this.webSocketWorkersBySocket.clear();
  }

  private async closeUserWebSocketConnections() {
    // Pending connections have not completed their handshake, so there is no closing handshake to wait for.
    for (const request of this.pendingUserWebSocketConnections.keys()) {
      request.socket.destroy();
    }

    const closingPromises = Array.from(this.activeUserWebSocketConnections.keys(), (socket) =>
      closeWebSocketClient(socket, { timeout: this.webSocketServer.socketTimeout }),
    );

    await Promise.all(closingPromises);
    this.pendingUserWebSocketConnections.clear();
    this.activeUserWebSocketConnections.clear();
  }
}

export default WebSocketInterceptorServerRuntime;
