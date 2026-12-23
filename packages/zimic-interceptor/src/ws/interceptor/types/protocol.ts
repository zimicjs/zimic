import type { PossiblePromise } from '@zimic/utils/types';
import type { WebSocketSchema, WebSocketSchemaMessage } from '@zimic/ws';

import type { WebSocketInterceptorType } from './options';

/** A raw WebSocket frame handled by a protocol. */
export type WebSocketInterceptorProtocolFrame = string | ArrayBuffer;

/** A WebSocket connection to an interceptor, offered to its protocol to claim. */
export interface WebSocketInterceptorProtocolConnection {
  /** The URL of the connection, including its search params. */
  url: string;

  /** Sends a raw frame to the client. */
  send: (frame: WebSocketInterceptorProtocolFrame) => void;

  /** Closes the connection. */
  close: (code?: number, reason?: string) => void;
}

/** Receives the events of a connection claimed by a protocol. */
export interface WebSocketInterceptorProtocolConnectionClaim {
  /** Called with each raw frame sent by the client. */
  onFrame: (frame: WebSocketInterceptorProtocolFrame) => void;

  /** Called when the connection closes. */
  onClose: () => void;
}

/** The interceptor using a protocol. Each start of the interceptor gives its protocol a new object, which identifies it. */
export interface WebSocketInterceptorProtocolInterceptor {
  /** The type of the interceptor. */
  type: WebSocketInterceptorType;

  /** The base URL of the interceptor. */
  baseURL: string;

  /**
   * Interceptors can share connections only if they have the same worker, compared by identity. Interceptors with
   * different authentication tokens have different ones.
   */
  worker: object;
}

/** A client opened by a protocol and accepted by the interceptors holding it. */
export interface WebSocketInterceptorProtocolOpenedClient {
  /**
   * Delivers a message decoded by the protocol to the message handlers of the interceptors holding the client, as sent
   * by this client.
   */
  receive: (message: unknown) => void;
}

/** The payload a client authenticates with. */
export type WebSocketInterceptorProtocolClientAuth = Record<string, unknown>;

/** The options to open a client on a transport served by a protocol. */
export interface WebSocketInterceptorProtocolClientOptions<ServerMessage> {
  /** Matched by connection handlers and exposed as `client.url`. */
  url: string;

  /** Matched by connection handlers and exposed as `client.auth`. */
  auth: WebSocketInterceptorProtocolClientAuth;

  /** The namespace the client joins, if the protocol has them. Shown in the log of an unhandled connection. */
  namespace?: string;

  /**
   * The interceptors that would hold the client, as their protocols received them in `start`, in the order they
   * started. All of them must have the worker of the interceptor opening the client.
   */
  interceptors: WebSocketInterceptorProtocolInterceptor[];

  /** Aborted by the protocol when the client leaves, which removes it from the `interceptor.clients` of its holders. */
  signal: AbortSignal;

  /**
   * Called with each message sent to the client by a handler, `client.send`, or `server.send`, as given. These senders
   * also accept the JSON text of a message, and user code may bypass their types, so the protocol validates each
   * message before sending it.
   */
  send: (message: ServerMessage) => void;

  /** Called by `client.close()`. The client stays in `interceptor.clients` until the protocol aborts the signal. */
  close: (code?: number, reason?: string) => void;

  /**
   * Called once the interceptors accept and list the client, before connection effects run. The protocol sends
   * handshake replies here, because the promise returned by `openClient` settles only after the effects.
   */
  onOpen: (client: WebSocketInterceptorProtocolOpenedClient) => void;

  /**
   * Called when the last interceptor holding the client is cleared or stopped, even while the client is being decided.
   * The protocol disconnects the client and logs its own errors, because clearing and stopping do not fail on them.
   */
  onRelease: () => void;
}

/** The result is `aborted` if the client left, or if no interceptor holds it, before it was decided. */
export type WebSocketInterceptorProtocolOpenClientResult =
  { result: 'accepted' } | { result: 'rejected'; error?: unknown } | { result: 'aborted' };

/** What a protocol receives from its interceptor when it starts. */
export interface WebSocketInterceptorProtocolContext<ServerMessage> {
  /** The interceptor that started the protocol. */
  interceptor: WebSocketInterceptorProtocolInterceptor;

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
   * interceptor has already let its clients go. The protocol closes the connections that no other interceptor uses.
   * Errors reject the `interceptor.stop()` or `interceptor.start()` call that stopped the protocol.
   */
  stop: () => PossiblePromise<void>;

  /**
   * Called when the interceptor is cleared or stopped, after it let its clients go. The protocol handles the
   * connections that have not opened a client, and logs its own errors, because clearing and stopping do not fail on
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
