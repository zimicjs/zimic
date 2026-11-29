import { createPromiseWithResolvers } from '@zimic/utils/data';
import { vi } from 'vitest';

// Holds the next listener registered on a socket, of any event type, until released.
export function delayNextWebSocketListenerRegistration() {
  const originalWebSocketAddEventListener = WebSocket.prototype.addEventListener;
  const releasePromise = createPromiseWithResolvers<void>();

  vi.spyOn(WebSocket.prototype, 'addEventListener').mockImplementationOnce(function (
    this: WebSocket,
    type,
    listener,
    options,
  ) {
    void releasePromise.then(() => {
      originalWebSocketAddEventListener.call(this, type, listener, options);
    });
  });

  return {
    release() {
      releasePromise.resolve();
    },
  };
}

interface DelayWebSocketEventOptions {
  when?: (socket: WebSocket) => boolean;
}

// Holds the events of a type until released, but only for listeners added while delaying, to sockets matching
// `when` at that moment. The sockets still change state natively.
export function delayWebSocketEvent(type: keyof WebSocketEventMap, options: DelayWebSocketEventOptions = {}) {
  const { when = () => true } = options;

  const originalWebSocketAddEventListener = WebSocket.prototype.addEventListener;
  const releasePromise = createPromiseWithResolvers<void>();

  vi.spyOn(WebSocket.prototype, 'addEventListener').mockImplementation(function (
    this: WebSocket,
    listenerType,
    listener,
    listenerOptions,
  ) {
    const delayedListener =
      listenerType === type && when(this)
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
