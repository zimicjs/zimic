import { HttpSearchParams, InferPathParams } from '@zimic/utils/http';
import { IfNever, Replace, UnionHasMoreThanOneType, UnionToIntersection } from '@zimic/utils/types';
import {
  WebSocketConnectionProtocolSchema,
  WebSocketConnectionSearchParamsSchema,
  WebSocketMessageData,
  WebSocketMessageSchema,
  WebSocketPathSchema,
  WebSocketSchema,
  WebSocketSchemaMessage,
  WebSocketSchemaPath,
} from '@zimic/ws';

import { DeclaredWebSocketInterceptorPath, WebSocketInterceptorPathMessage } from './schema';

/** @see {@link https://zimic.dev/docs/interceptor/guides/ws/messages#default-message-parsing Default message parsing} */
export type WebSocketInterceptorMessageData<Message extends WebSocketMessageSchema> =
  Message extends UnparsedWebSocketJSONPrimitive
    ? UnparsedWebSocketJSONPrimitiveText<Message>
    : Replace<Message, Blob | ArrayBufferView, ArrayBuffer>;

/**
 * The top-level JSON values that text messages keep as text, because only objects and arrays are parsed. Top-level
 * `null` is absent because a `WebSocketMessageSchema` cannot be `null`.
 */
export type UnparsedWebSocketJSONPrimitive = number | boolean;

// Each kind maps to its text explicitly, so numeric literal members widen to any numeric text.
type UnparsedWebSocketJSONPrimitiveText<Message extends UnparsedWebSocketJSONPrimitive> = Message extends true
  ? 'true'
  : Message extends false
    ? 'false'
    : `${number}`;

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-message-handler#handlermessages `handler.messages` API reference} */
export interface InterceptedWebSocketInterceptorMessage<
  Schema extends WebSocketSchema,
  Path extends string = string,
  RestrictedMessage extends WebSocketInterceptorPathMessage.Client<Schema, Path> =
    WebSocketInterceptorPathMessage.Client<Schema, Path>,
> {
  /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-message-handler#handlermessages `handler.messages` API reference} */
  sender: WebSocketInterceptorClient<Schema, Path>;

  /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-message-handler#handlermessages `handler.messages` API reference} */
  receiver: WebSocketInterceptorServer<Schema>;

  /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-message-handler#handlermessages `handler.messages` API reference} */
  data: WebSocketInterceptorMessageData<RestrictedMessage>;
}

/** Whether a handler declares no path in a schema with more than one, so its connections may go to any of them. */
type IsWebSocketInterceptorHandlerOfMultiplePaths<Schema extends WebSocketSchema, Path extends string> =
  Path extends WebSocketSchemaPath.Literal<Schema>
    ? false
    : UnionHasMoreThanOneType<WebSocketSchemaPath.Literal<Schema>>;

type DeclaredWebSocketInterceptorSearchParamsSchema<
  Schema extends WebSocketSchema,
  Path extends string,
> = WebSocketConnectionSearchParamsSchema<Schema[DeclaredWebSocketInterceptorPath<Schema, Path>]>;

/**
 * The search params declared for connections to a handler path. A handler without a path in a schema with more than one
 * receives connections to any of them, so the search params of all paths are optional. `never` if the schema declares
 * none.
 */
export type WebSocketInterceptorConnectionSearchParamsSchema<Schema extends WebSocketSchema, Path extends string> =
  IsWebSocketInterceptorHandlerOfMultiplePaths<Schema, Path> extends true
    ? IfNever<
        DeclaredWebSocketInterceptorSearchParamsSchema<Schema, Path>,
        never,
        Partial<UnionToIntersection<DeclaredWebSocketInterceptorSearchParamsSchema<Schema, Path>>>
      >
    : DeclaredWebSocketInterceptorSearchParamsSchema<Schema, Path>;

/** The subprotocols declared for connections to a handler path. `never` if the schema declares none. */
export type WebSocketInterceptorConnectionProtocol<
  Schema extends WebSocketSchema,
  Path extends string,
> = WebSocketConnectionProtocolSchema<Schema[DeclaredWebSocketInterceptorPath<Schema, Path>]>;

type WebSocketPathSchemaConnectionMember<
  PathSchema extends WebSocketPathSchema,
  Key extends 'auth' | 'error',
> = PathSchema extends { connection: Record<Key, infer Member> } ? Member : undefined;

/** Whether a schema declares its paths as literals, unlike `any` or the default `WebSocketSchema`. */
type HasDeclaredWebSocketPaths<Schema extends WebSocketSchema> =
  string extends WebSocketSchemaPath.Literal<Schema> ? false : true;

/** A connection member declared for a handler path. `undefined` if the path declares none. */
type WebSocketInterceptorConnectionMember<
  Schema extends WebSocketSchema,
  Path extends string,
  Key extends 'auth' | 'error',
> =
  // Schemas without declared paths resolve to `unknown`, so that they accept the members of any schema.
  HasDeclaredWebSocketPaths<Schema> extends true
    ? WebSocketPathSchemaConnectionMember<Schema[DeclaredWebSocketInterceptorPath<Schema, Path>], Key>
    : unknown;

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-interceptor-client#clientauth `client.auth` API reference} */
export type WebSocketInterceptorConnectionAuth<
  Schema extends WebSocketSchema,
  Path extends string,
> = WebSocketInterceptorConnectionMember<Schema, Path, 'auth'>;

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerrespond `handler.respond()` API reference} */
export type WebSocketInterceptorConnectionError<
  Schema extends WebSocketSchema,
  Path extends string,
> = WebSocketInterceptorConnectionMember<Schema, Path, 'error'>;

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference} */
export interface WebSocketInterceptorConnectionRequest<
  Schema extends WebSocketSchema = WebSocketSchema,
  Path extends string = string,
> {
  /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference} */
  url: string;

  /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference} */
  protocols: readonly WebSocketInterceptorConnectionProtocol<Schema, Path>[];

  /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference} */
  searchParams: HttpSearchParams<WebSocketInterceptorConnectionSearchParamsSchema<Schema, Path>>;

  /** @see {@link https://zimic.dev/docs/ws/api/websocket-schema#inferpathparams `InferPathParams` API reference} */
  pathParams: InferPathParams<Path>;

  /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-connection-handler#handlerwith `handler.with()` API reference} */
  auth: WebSocketInterceptorConnectionAuth<Schema, Path>;
}

/** @see {@link https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections#dynamically-accepting-or-rejecting-unhandled-connections Dynamically accepting or rejecting unhandled connections} */
export interface UnhandledWebSocketInterceptorConnectionRequest {
  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections#dynamically-accepting-or-rejecting-unhandled-connections Dynamically accepting or rejecting unhandled connections} */
  url: string;

  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections#dynamically-accepting-or-rejecting-unhandled-connections Dynamically accepting or rejecting unhandled connections} */
  protocols: readonly string[];

  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections#dynamically-accepting-or-rejecting-unhandled-connections Dynamically accepting or rejecting unhandled connections} */
  searchParams: HttpSearchParams<Record<string, string | string[]>>;

  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections#dynamically-accepting-or-rejecting-unhandled-connections Dynamically accepting or rejecting unhandled connections} */
  auth: Record<string, unknown> | undefined;
}

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-interceptor-client `WebSocketInterceptorClient` API reference} */
export interface WebSocketInterceptorClient<
  Schema extends WebSocketSchema = WebSocketSchema,
  Path extends string = string,
> {
  /**
   * @readonly
   * @see {@link https://zimic.dev/docs/interceptor/api/websocket-interceptor-client#clienturl `client.url` API reference}
   */
  url: string;

  /**
   * @readonly
   * @see {@link https://zimic.dev/docs/interceptor/api/websocket-interceptor-client#clientprotocols `client.protocols` API reference}
   */
  protocols: readonly WebSocketInterceptorConnectionProtocol<Schema, Path>[];

  /**
   * @readonly
   * @see {@link https://zimic.dev/docs/interceptor/api/websocket-interceptor-client#clientsearchparams `client.searchParams` API reference}
   */
  searchParams: HttpSearchParams<WebSocketInterceptorConnectionSearchParamsSchema<Schema, Path>>;

  /**
   * @readonly
   * @see {@link https://zimic.dev/docs/interceptor/api/websocket-interceptor-client#clientauth `client.auth` API reference}
   */
  auth: WebSocketInterceptorConnectionAuth<Schema, Path>;

  /**
   * @readonly
   * @see {@link https://zimic.dev/docs/interceptor/api/websocket-interceptor-client#clientmessages `client.messages` API reference}
   */
  messages: readonly InterceptedWebSocketInterceptorMessage<Schema, Path>[];

  /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-interceptor-client#clientsend `client.send()` API reference} */
  send: (
    data:
      | WebSocketInterceptorPathMessage.Server<Schema, Path>
      | WebSocketMessageData<WebSocketInterceptorPathMessage.Server<Schema, Path>>,
  ) => void;

  /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-interceptor-client#clientclose `client.close()` API reference} */
  close: (code?: number, reason?: string) => void;
}

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-interceptor#interceptorserver `interceptor.server` API reference} */
export interface WebSocketInterceptorServerSendOptions<Schema extends WebSocketSchema> {
  /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-interceptor#interceptorserver `interceptor.server` API reference} */
  to?: WebSocketInterceptorClient<Schema> | readonly WebSocketInterceptorClient<Schema>[];
}

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-interceptor#interceptorserver `interceptor.server` API reference} */
export interface WebSocketInterceptorServer<Schema extends WebSocketSchema = WebSocketSchema> {
  /**
   * @readonly
   * @see {@link https://zimic.dev/docs/interceptor/api/websocket-interceptor#interceptorserver `interceptor.server` API reference}
   */
  url: string;

  /**
   * @readonly
   * @see {@link https://zimic.dev/docs/interceptor/api/websocket-interceptor#interceptorserver `interceptor.server` API reference}
   */
  messages: readonly InterceptedWebSocketInterceptorMessage<Schema>[];

  /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-interceptor#interceptorserver `interceptor.server` API reference} */
  send: (
    data: WebSocketSchemaMessage.Server<Schema> | WebSocketMessageData<WebSocketSchemaMessage.Server<Schema>>,
    options?: WebSocketInterceptorServerSendOptions<Schema>,
  ) => void;
}
