import { createWebSocketInterceptor } from '@zimic/interceptor/experimental/ws';
import { createPromiseWithResolvers } from '@zimic/utils/data';
import { joinURL } from '@zimic/utils/url';
import { afterAll, beforeAll, beforeEach, expect, vi } from 'vitest';

import { WebSocketSchema } from '@/types/schema';
import { INTERCEPTOR_SERVER_URL } from '@tests/constants';

import { WebSocketClient } from '../WebSocketClient';

export type WebSocketClientTestSchema = WebSocketSchema<{
  '/': {
    message: { type: 'message'; data: string } | { type: 'count'; data: number };
  };
}>;

// Starts a remote interceptor for the tests of the current suite and returns the cleanup to run after each test.
export function useWebSocketClientTestInterceptor() {
  // Remote interceptors serve sockets through a real server in both Node and browsers, so the clients use native
  // sockets. The Node and browser runs share the server, so each run uses its own path.
  const baseURL = joinURL(INTERCEPTOR_SERVER_URL, `path-${crypto.randomUUID()}`).replace(/^http/, 'ws');
  const interceptor = createWebSocketInterceptor<WebSocketClientTestSchema>({ type: 'remote', baseURL });

  beforeAll(async () => {
    await interceptor.start();
    expect(interceptor.isRunning).toBe(true);
  });

  beforeEach(async () => {
    await interceptor.clear();
  });

  afterAll(async () => {
    await interceptor.stop();
  });

  // Spies are restored before closing the client, so delayed socket events do not hold the close.
  async function cleanUpTest(webSocketClient: WebSocketClient<WebSocketClientTestSchema> | undefined) {
    vi.restoreAllMocks();
    vi.useRealTimers();

    await webSocketClient?.close();

    await interceptor.checkTimes();
  }

  return { baseURL, interceptor, cleanUpTest };
}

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
