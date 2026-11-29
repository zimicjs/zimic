import { createPromiseWithResolvers } from '@zimic/utils/data';
import { vi } from 'vitest';

import { WebSocketSchema } from '@/types/schema';

export type WebSocketClientTestSchema = WebSocketSchema<{
  '/': {
    message: { type: 'message'; data: string } | { type: 'count'; data: number };
  };
}>;

// Holds the events of a type until released, but only for listeners added while delaying. The sockets still change
// state natively.
export function delayWebSocketEvent(type: keyof WebSocketEventMap) {
  const originalWebSocketAddEventListener = WebSocket.prototype.addEventListener;
  const releasePromise = createPromiseWithResolvers<void>();

  vi.spyOn(WebSocket.prototype, 'addEventListener').mockImplementation(function (
    this: WebSocket,
    listenerType,
    listener,
    listenerOptions,
  ) {
    const delayedListener =
      listenerType === type
        ? (event: Event) => {
            void releasePromise.then(() => {
              (listener as EventListener)(event);
            });
          }
        : listener;

    originalWebSocketAddEventListener.call(this, listenerType, delayedListener, listenerOptions);
  });

  return {
    release() {
      releasePromise.resolve();
    },
  };
}
