import { PossiblePromise } from '@zimic/utils/types';
import { WebSocketMessageSchema } from '@zimic/ws';

import { WebSocketInterceptorMessageData } from '@/ws/interceptor/types/messages';

/**
 * WebSocket interceptors are experimental. The API is subject to change without a major version bump. Use with caution.
 *
 * A function declared with `handler.delay()` that computes the delay in milliseconds for each matched message. Binary
 * messages arrive as `ArrayBuffer`.
 */
export type WebSocketMessageHandlerDelayFactory<Message extends WebSocketMessageSchema> = (
  message: WebSocketInterceptorMessageData<Message>,
) => PossiblePromise<number>;
