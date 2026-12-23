import type { PossiblePromise } from '@zimic/utils/types';
import type { WebSocketSchema, WebSocketSchemaMessage } from '@zimic/ws';

import type { WebSocketInterceptorType } from './options';

/** A raw WebSocket frame handled by a protocol. */
export type WebSocketInterceptorProtocolFrame = string | ArrayBuffer;

/** A WebSocket connection to an interceptor, offered to its protocol to claim. */
export interface WebSocketInterceptorProtocolConnection {
  /** The URL of the connection, including its search params. */
  url: string;

  send: (frame: WebSocketInterceptorProtocolFrame) => void;

  close: (code?: number, reason?: string) => void;
}

/** Receives the events of a connection claimed by a protocol. */
export interface WebSocketInterceptorProtocolConnectionClaim {
  onFrame: (frame: WebSocketInterceptorProtocolFrame) => void;

  onClose: () => void;
}

/** An interceptor that would hold a client opened by its protocol. */
export interface WebSocketInterceptorProtocolClientHolder {
  /** The protocol of the interceptor, which identifies it. */
  protocol: WebSocketInterceptorProtocol<never>;

  /** Aborting it makes the interceptor let the client go, at any time, removing it from `interceptor.clients`. */
  signal: AbortSignal;
}

/** A client opened by a protocol and accepted by the interceptors holding it. */
export interface WebSocketInterceptorProtocolOpenedClient {
  /**
   * The protocols of the interceptors that list the client. Interceptors cleared after the client asked to connect do
   * not list it, even if their signals were not aborted.
   */
  holderProtocols: WebSocketInterceptorProtocol<never>[];

  /**
   * Delivers a message decoded by the protocol to the message handlers of the interceptors holding the client, as sent
   * by this client.
   */
  receive: (message: unknown) => void;
}

/** The payload a client authenticates with. */
export type WebSocketInterceptorProtocolClientAuth = Record<string, unknown>;

export interface WebSocketInterceptorProtocolClientOptions<ServerMessage> {
  /** Matched by connection handlers and exposed as `client.url`. */
  url: string;

  auth: WebSocketInterceptorProtocolClientAuth;

  /**
   * The interceptors that would hold the client, in the order they started. All of them must have the connection scope
   * of the interceptor opening the client.
   */
  holders: WebSocketInterceptorProtocolClientHolder[];

  /**
   * Called with each message sent to the client by a handler, `client.send`, or `server.send`, as given. These senders
   * also accept the JSON text of a message, and user code may bypass their types, so the protocol validates each
   * message before sending it.
   */
  send: (message: ServerMessage) => void;

  /**
   * Called by `client.close()`. Unlike aborting the signals of the holders, it keeps the client in
   * `interceptor.clients`.
   */
  close: (code?: number, reason?: string) => void;

  /**
   * Called once the interceptors accept and list the client, before connection effects run. The protocol sends
   * handshake replies here, because the promise returned by `openClient` settles only after the effects.
   */
  onOpen: (client: WebSocketInterceptorProtocolOpenedClient) => void;
}

export type WebSocketInterceptorProtocolOpenClientResult =
  { result: 'accepted' } | { result: 'rejected'; error?: unknown } | { result: 'aborted' };

export interface WebSocketInterceptorProtocolContext<ServerMessage> {
  interceptor: {
    type: WebSocketInterceptorType;
    baseURL: string;

    /**
     * Interceptors can share connections only if they have the same connection scope, compared by identity.
     * Interceptors with different authentication tokens have different ones.
     */
    connectionScope: object;
  };

  /**
   * Opens a client on a transport served by the protocol, running the connection handlers of its holders together to
   * decide it. Each holder lists its own client. The promise settles after the connection effects of an accepted client
   * run.
   */
  openClient: (
    options: WebSocketInterceptorProtocolClientOptions<ServerMessage>,
  ) => Promise<WebSocketInterceptorProtocolOpenClientResult>;
}

/** @see {@link https://zimic.dev/docs/interceptor/guides/ws/socket-io#enabling-socketio-in-a-websocket-interceptor Enabling Socket.IO in a WebSocket interceptor} */
export interface WebSocketInterceptorProtocol<ServerMessage> {
  /**
   * Called when the interceptor starts, before connections reach it. On an error, the protocol undoes the work it
   * started, because the interceptor does not call `stop` after it, and `interceptor.start()` rejects with the error.
   */
  start: (context: WebSocketInterceptorProtocolContext<ServerMessage>) => PossiblePromise<void>;

  /**
   * Called when the interceptor stops, or when a later step of `interceptor.start()` fails after `start` resolved. The
   * protocol aborts the signals of the interceptor and closes the connections that no other interceptor uses. Errors
   * reject the `interceptor.stop()` or `interceptor.start()` call that stopped the protocol.
   */
  stop: () => PossiblePromise<void>;

  /**
   * Called when the interceptor is cleared or stopped. The protocol aborts the signals of the interceptor, disconnects
   * the clients that no other interceptor holds, and logs its own errors, because clearing and stopping do not fail on
   * them.
   */
  clear: () => void;

  /**
   * Returns a claim to take the connection. The protocol closes the connections it claims, because the interceptor
   * never closes them. Errors are logged.
   */
  claimConnection: (
    connection: WebSocketInterceptorProtocolConnection,
  ) => WebSocketInterceptorProtocolConnectionClaim | undefined;
}

/** A protocol that translates the messages of a schema. */
export type WebSocketInterceptorSchemaProtocol<Schema extends WebSocketSchema> = WebSocketInterceptorProtocol<
  WebSocketSchemaMessage.Server<Schema>
>;
