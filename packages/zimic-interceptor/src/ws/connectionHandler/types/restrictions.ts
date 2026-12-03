import { HttpSearchParams, HttpSearchParamsSchema } from '@zimic/utils/http';
import { DeepPartial, IfNever, PossiblePromise } from '@zimic/utils/types';
import { WebSocketSchema } from '@zimic/ws';

import {
  WebSocketInterceptorConnectionAuth,
  WebSocketInterceptorConnectionProtocol,
  WebSocketInterceptorConnectionRequest,
  WebSocketInterceptorConnectionSearchParamsSchema,
} from '@/ws/interceptor/types/messages';
import { WebSocketInterceptorProtocolClientAuth } from '@/ws/interceptor/types/protocol';

type PartialHttpSearchParamsOrSchema<Schema extends HttpSearchParamsSchema.Loose> = IfNever<
  Schema,
  never,
  Partial<Schema> | HttpSearchParams<Partial<Schema>> | HttpSearchParams<Schema>
>;

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference} */
export interface WebSocketConnectionHandlerStaticRestriction<
  Schema extends WebSocketSchema = WebSocketSchema,
  Path extends string = string,
> {
  /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference} */
  searchParams?: PartialHttpSearchParamsOrSchema<WebSocketInterceptorConnectionSearchParamsSchema<Schema, Path>>;

  /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference} */
  protocols?: readonly WebSocketInterceptorConnectionProtocol<Schema, Path>[];

  /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference} */
  auth?: DeepPartial<WebSocketInterceptorConnectionAuth<Schema, Path>>;

  /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference} */
  exact?: boolean;

  /**
   * Not a restriction field. Present so that connection requests and clients are not accepted as static restrictions.
   *
   * @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference}
   */
  url?: never;

  /**
   * Not a restriction field. Present so that connection requests are not accepted as static restrictions.
   *
   * @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference}
   */
  pathParams?: never;
}

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference} */
export type WebSocketConnectionHandlerComputedRestriction<
  Schema extends WebSocketSchema = WebSocketSchema,
  Path extends string = string,
> = (request: WebSocketInterceptorConnectionRequest<Schema, Path>) => PossiblePromise<boolean>;

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference} */
export type WebSocketConnectionHandlerRestriction<
  Schema extends WebSocketSchema = WebSocketSchema,
  Path extends string = string,
> =
  | WebSocketConnectionHandlerStaticRestriction<Schema, Path>
  | WebSocketConnectionHandlerComputedRestriction<Schema, Path>;

/** The handshake of a connection. */
export interface WebSocketConnectionHandshake {
  searchParams: HttpSearchParams;
  protocols: readonly string[];
  auth?: WebSocketInterceptorProtocolClientAuth;
}

export interface WebSocketConnectionHandlerRestrictionDiff<Value> {
  expected: Value;
  received: Value;
}

export interface WebSocketConnectionHandlerStaticRestrictionDiffs {
  searchParams?: WebSocketConnectionHandlerRestrictionDiff<HttpSearchParams>;
  protocols?: WebSocketConnectionHandlerRestrictionDiff<readonly string[]>;
  auth?: WebSocketConnectionHandlerRestrictionDiff<WebSocketInterceptorProtocolClientAuth | undefined>;
}

export interface WebSocketConnectionHandlerRestrictionDiffs extends WebSocketConnectionHandlerStaticRestrictionDiffs {
  computed?: WebSocketConnectionHandlerRestrictionDiff<boolean>;
}

export type WebSocketConnectionHandlerRestrictionMatch =
  { success: true } | { success: false; diff: WebSocketConnectionHandlerRestrictionDiffs };

export interface UnmatchedWebSocketInterceptorConnectionGroup {
  request: WebSocketInterceptorConnectionRequest;
  diff: WebSocketConnectionHandlerRestrictionDiffs;
}
