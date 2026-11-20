import { DeepPartial, PossiblePromise } from '@zimic/utils/types';
import { WebSocketMessageSchema, WebSocketSchema } from '@zimic/ws';

import { WebSocketInterceptorMessageData, UnparsedWebSocketJSONPrimitive } from '@/ws/interceptor/types/messages';
import { WebSocketInterceptorPathMessage } from '@/ws/interceptor/types/schema';

import { WebSocketMessageHandlerMessageContext } from './public';

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-message-handler#handlerwith `handler.with()` API reference} */
export type WebSocketMessageHandlerStaticRestriction<Message extends WebSocketMessageSchema> = Message extends
  Blob | BufferSource
  ? Blob | BufferSource
  : Message extends UnparsedWebSocketJSONPrimitive | string
    ? WebSocketInterceptorMessageData<Message>
    : DeepPartial<Message>;

// Unlike HTTP, where `exact` is a field of the static restriction, a WebSocket static restriction is the partial
// message itself, so a field would be ambiguous with message data.
/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-message-handler#handlerwith `handler.with()` API reference} */
export interface WebSocketMessageHandlerStaticRestrictionOptions {
  /** @see {@link https://zimic.dev/docs/interceptor/api/websocket-message-handler#handlerwith `handler.with()` API reference} */
  exact?: boolean;
}

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-message-handler#handlerwith `handler.with()` API reference} */
type WebSocketMessageHandlerComputedBooleanRestriction<
  Schema extends WebSocketSchema,
  Path extends string = string,
  Message extends WebSocketMessageSchema = WebSocketInterceptorPathMessage<Schema, Path>,
> = (
  message: WebSocketInterceptorMessageData<Message>,
  context: WebSocketMessageHandlerMessageContext<Schema, Path>,
) => PossiblePromise<boolean>;

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-message-handler#handlerwith `handler.with()` API reference} */
export type WebSocketMessageHandlerComputedTypeGuardRestriction<
  Schema extends WebSocketSchema,
  Path extends string = string,
  Message extends WebSocketMessageSchema = WebSocketInterceptorPathMessage<Schema, Path>,
  PredicateMessage extends WebSocketInterceptorMessageData<Message> = WebSocketInterceptorMessageData<Message>,
> = (
  message: WebSocketInterceptorMessageData<Message>,
  context: WebSocketMessageHandlerMessageContext<Schema, Path>,
) => message is PredicateMessage;

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-message-handler#handlerwith `handler.with()` API reference} */
export type WebSocketMessageHandlerComputedRestriction<
  Schema extends WebSocketSchema,
  Path extends string = string,
  Message extends WebSocketMessageSchema = WebSocketInterceptorPathMessage<Schema, Path>,
  PredicateMessage extends WebSocketInterceptorMessageData<Message> = WebSocketInterceptorMessageData<Message>,
> =
  | WebSocketMessageHandlerComputedBooleanRestriction<Schema, Path, Message>
  | WebSocketMessageHandlerComputedTypeGuardRestriction<Schema, Path, Message, PredicateMessage>;

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-message-handler#handlerwith `handler.with()` API reference} */
export type WebSocketMessageHandlerRestriction<
  Schema extends WebSocketSchema,
  Path extends string = string,
  Message extends WebSocketMessageSchema = WebSocketInterceptorPathMessage<Schema, Path>,
> =
  WebSocketMessageHandlerStaticRestriction<Message> | WebSocketMessageHandlerComputedRestriction<Schema, Path, Message>;

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-message-handler#handlerwith `handler.with()` API reference} */
export type WebSocketMessageHandlerRestrictionOptionsArguments<
  Schema extends WebSocketSchema,
  Path extends string,
  Message extends WebSocketMessageSchema,
  Restriction,
> =
  Restriction extends WebSocketMessageHandlerComputedRestriction<Schema, Path, Message>
    ? []
    : [options?: WebSocketMessageHandlerStaticRestrictionOptions];

export interface WebSocketMessageHandlerRestrictionDiff<Value> {
  expected: Value;
  received: Value;
}

export interface WebSocketMessageHandlerRestrictionDiffs<
  Message extends WebSocketMessageSchema = WebSocketMessageSchema,
> {
  sender?: WebSocketMessageHandlerRestrictionDiff<boolean>;
  computed?: WebSocketMessageHandlerRestrictionDiff<boolean>;
  data?: WebSocketMessageHandlerRestrictionDiff<
    WebSocketMessageHandlerStaticRestriction<Message> | WebSocketInterceptorMessageData<Message>
  >;
}

export type WebSocketMessageHandlerRestrictionMatch<Message extends WebSocketMessageSchema = WebSocketMessageSchema> =
  { success: true } | { success: false; diff: WebSocketMessageHandlerRestrictionDiffs<Message> };

export interface UnmatchedWebSocketInterceptorMessageGroup<
  Message extends WebSocketMessageSchema = WebSocketMessageSchema,
> {
  message: WebSocketInterceptorMessageData<Message>;
  diff: WebSocketMessageHandlerRestrictionDiffs<Message>;
}
