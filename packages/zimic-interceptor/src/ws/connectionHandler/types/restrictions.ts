import { HttpSearchParams, HttpSearchParamsSchema } from '@zimic/utils/http';
import { DeepPartial, IfNever, PossiblePromise } from '@zimic/utils/types';
import { WebSocketSchema } from '@zimic/ws';

import {
  WebSocketInterceptorConnectionAuth,
  WebSocketInterceptorConnectionProtocol,
  WebSocketInterceptorConnectionRequest,
  WebSocketInterceptorConnectionSearchParamsSchema,
} from '@/ws/interceptor/types/messages';

type PartialHttpSearchParamsOrSchema<Schema extends HttpSearchParamsSchema.Loose> = IfNever<
  Schema,
  never,
  Partial<Schema> | HttpSearchParams<Partial<Schema>> | HttpSearchParams<Schema>
>;

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference} */
export type WebSocketConnectionHandlerStaticRestriction<
  Schema extends WebSocketSchema = WebSocketSchema,
  Path extends string = string,
> = IfNever<
  WebSocketInterceptorConnectionAuth<Schema, Path>,
  BaseWebSocketConnectionHandlerStaticRestriction<Schema, Path>,
  BaseWebSocketConnectionHandlerStaticRestriction<Schema, Path> & {
    /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference} */
    auth?: DeepPartial<WebSocketInterceptorConnectionAuth<Schema, Path>>;
  }
>;

/**
 * The members of {@link WebSocketConnectionHandlerStaticRestriction} present in every schema.
 *
 * @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference}
 */
export interface BaseWebSocketConnectionHandlerStaticRestriction<Schema extends WebSocketSchema, Path extends string> {
  /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference} */
  searchParams?: PartialHttpSearchParamsOrSchema<WebSocketInterceptorConnectionSearchParamsSchema<Schema, Path>>;

  /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference} */
  protocols?: readonly WebSocketInterceptorConnectionProtocol<Schema, Path>[];

  /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference} */
  exact?: boolean;

  /**
   * Not a restriction field. Present so that connection requests are not accepted as static restrictions.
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

export interface WebSocketConnectionHandlerRestrictionDiff<Value> {
  expected: Value;
  received: Value;
}

export interface WebSocketConnectionStaticRestrictionDiffs {
  searchParams?: WebSocketConnectionHandlerRestrictionDiff<HttpSearchParams>;
  protocols?: WebSocketConnectionHandlerRestrictionDiff<readonly string[]>;
  auth?: WebSocketConnectionHandlerRestrictionDiff<Record<string, unknown> | undefined>;
}

export interface WebSocketConnectionHandlerRestrictionDiffs extends WebSocketConnectionStaticRestrictionDiffs {
  computed?: WebSocketConnectionHandlerRestrictionDiff<boolean>;
}

export type WebSocketConnectionHandlerRestrictionMatch =
  { success: true } | { success: false; diff: WebSocketConnectionHandlerRestrictionDiffs };

export interface UnmatchedWebSocketInterceptorConnectionGroup {
  request: WebSocketInterceptorConnectionRequest;
  diff: WebSocketConnectionHandlerRestrictionDiffs;
}
