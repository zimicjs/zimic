import { PossiblePromise } from '@zimic/utils/types';
import { WebSocketMessageSchema } from '@zimic/ws';

import { WebSocketInterceptorMessageData } from '@/ws/interceptor/types/messages';

/**
 * WebSocket interceptors are experimental. The API is subject to change without a major version bump. Use with caution.
 *
 * @see {@link https://zimic.dev/docs/interceptor/api/websocket-message-handler#handlerdelay `handler.delay()` API reference}
 */
export type WebSocketMessageHandlerDelayFactory<Message extends WebSocketMessageSchema> = (
  message: WebSocketInterceptorMessageData<Message>,
) => PossiblePromise<number>;
