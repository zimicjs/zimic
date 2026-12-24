import { PossiblePromise } from '@zimic/utils/types';
import { WebSocketMessageSchema, WebSocketSchema } from '@zimic/ws';

import type { UnhandledWebSocketInterceptorConnectionRequest, WebSocketInterceptorMessageData } from './messages';
import type { WebSocketInterceptorSchemaProtocol } from './protocol';
import { WebSocketInterceptorConnectionSaving, WebSocketInterceptorMessageSaving } from './public';

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-interceptor#interceptortype `interceptor.type` API reference} */
export type WebSocketInterceptorType = 'local' | 'remote';

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-interceptor#interceptorplatform `interceptor.platform` API reference} */
export type WebSocketInterceptorPlatform = 'node' | 'browser';

export const UNHANDLED_CONNECTION_ACTIONS = Object.freeze(['accept', 'reject'] as const);

/** @see {@link https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections Unhandled connections} */
export namespace UnhandledConnectionStrategy {
  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections Unhandled connections} */
  export type Action = (typeof UNHANDLED_CONNECTION_ACTIONS)[number];

  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections Unhandled connections} */
  export interface Declaration {
    /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections Unhandled connections} */
    action: Action;

    /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections Unhandled connections} */
    log?: boolean;
  }

  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections Unhandled connections} */
  export type DeclarationFactory = (
    request: UnhandledWebSocketInterceptorConnectionRequest,
  ) => PossiblePromise<Declaration>;
}

/** @see {@link https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections Unhandled connections} */
export type UnhandledConnectionStrategy =
  UnhandledConnectionStrategy.Declaration | UnhandledConnectionStrategy.DeclarationFactory;

/** @see {@link https://zimic.dev/docs/interceptor/guides/ws/unhandled-messages Unhandled messages} */
export namespace UnhandledMessageStrategy {
  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/unhandled-messages Unhandled messages} */
  export interface Declaration {
    /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/unhandled-messages Unhandled messages} */
    log?: boolean;
  }

  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/unhandled-messages Unhandled messages} */
  export type DeclarationFactory = (
    message: WebSocketInterceptorMessageData<WebSocketMessageSchema>,
  ) => PossiblePromise<Declaration>;
}

/** @see {@link https://zimic.dev/docs/interceptor/guides/ws/unhandled-messages Unhandled messages} */
export type UnhandledMessageStrategy =
  UnhandledMessageStrategy.Declaration | UnhandledMessageStrategy.DeclarationFactory;

/** @see {@link https://zimic.dev/docs/interceptor/api/create-websocket-interceptor `createWebSocketInterceptor()` API reference} */
export interface SharedWebSocketInterceptorOptions<Schema extends WebSocketSchema = WebSocketSchema> {
  /** @see {@link https://zimic.dev/docs/interceptor/api/create-websocket-interceptor `createWebSocketInterceptor()` API reference} */
  type?: WebSocketInterceptorType;

  /** @see {@link https://zimic.dev/docs/interceptor/api/create-websocket-interceptor `createWebSocketInterceptor()` API reference} */
  baseURL: string;

  /** @see {@link https://zimic.dev/docs/interceptor/api/create-websocket-interceptor `createWebSocketInterceptor()` API reference} */
  messageSaving?: Partial<WebSocketInterceptorMessageSaving>;

  /** @see {@link https://zimic.dev/docs/interceptor/api/create-websocket-interceptor `createWebSocketInterceptor()` API reference} */
  connectionSaving?: Partial<WebSocketInterceptorConnectionSaving>;

  /**
   * @see {@link https://zimic.dev/docs/interceptor/api/create-websocket-interceptor `createWebSocketInterceptor()` API reference}
   * @see {@link https://zimic.dev/docs/interceptor/guides/ws/socket-io Mocking Socket.IO servers}
   */
  protocol?: WebSocketInterceptorSchemaProtocol<Schema>;

  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections Unhandled connections} */
  onUnhandledConnection?: UnhandledConnectionStrategy;

  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/unhandled-messages Unhandled messages} */
  onUnhandledMessage?: UnhandledMessageStrategy;
}

/**
 * @see {@link https://zimic.dev/docs/interceptor/guides/ws/local-interceptors#creating-a-local-websocket-interceptor Creating a local WebSocket interceptor}
 * @see {@link https://zimic.dev/docs/interceptor/api/create-websocket-interceptor `createWebSocketInterceptor()` API reference}
 */
export interface LocalWebSocketInterceptorOptions<
  Schema extends WebSocketSchema = WebSocketSchema,
> extends SharedWebSocketInterceptorOptions<Schema> {
  /** @see {@link https://zimic.dev/docs/interceptor/api/create-websocket-interceptor `createWebSocketInterceptor()` API reference} */
  type?: 'local';
}

/** @see {@link https://zimic.dev/docs/interceptor/guides/ws/remote-interceptors#interceptor-server-authentication Interceptor server authentication} */
export interface WebSocketInterceptorAuthOptions {
  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/remote-interceptors#interceptor-server-authentication Interceptor server authentication} */
  token: string;
}

/**
 * @see {@link https://zimic.dev/docs/interceptor/guides/ws/remote-interceptors#creating-a-remote-websocket-interceptor Creating a remote WebSocket interceptor}
 * @see {@link https://zimic.dev/docs/interceptor/api/create-websocket-interceptor `createWebSocketInterceptor()` API reference}
 */
export interface RemoteWebSocketInterceptorOptions<
  Schema extends WebSocketSchema = WebSocketSchema,
> extends SharedWebSocketInterceptorOptions<Schema> {
  /** @see {@link https://zimic.dev/docs/interceptor/api/create-websocket-interceptor `createWebSocketInterceptor()` API reference} */
  type: 'remote';

  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/remote-interceptors#interceptor-server-authentication Interceptor server authentication} */
  auth?: WebSocketInterceptorAuthOptions;
}

/** @see {@link https://zimic.dev/docs/interceptor/api/create-websocket-interceptor `createWebSocketInterceptor()` API reference} */
export type WebSocketInterceptorOptions<Schema extends WebSocketSchema = WebSocketSchema> =
  LocalWebSocketInterceptorOptions<Schema> | RemoteWebSocketInterceptorOptions<Schema>;
