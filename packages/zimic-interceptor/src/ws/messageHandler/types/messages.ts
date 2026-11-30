import { PossiblePromise } from '@zimic/utils/types';
import { WebSocketMessageSchema } from '@zimic/ws';

import { WebSocketInterceptorMessageData } from '@/ws/interceptor/types/messages';

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-message-handler#handlerdelay `handler.delay()` API reference} */
export type WebSocketMessageHandlerDelayFactory<Message extends WebSocketMessageSchema> = (
  message: WebSocketInterceptorMessageData<Message>,
) => PossiblePromise<number>;
