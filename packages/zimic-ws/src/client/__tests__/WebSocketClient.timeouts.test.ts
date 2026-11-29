import { createPromiseWithResolvers } from '@zimic/utils/data';
import { waitFor } from '@zimic/utils/time';
import { WebSocketCloseTimeoutError, WebSocketOpenTimeoutError } from '@zimic/utils/ws';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { WebSocketClient } from '../WebSocketClient';
import {
  delayNextWebSocketListenerRegistration,
  delayWebSocketEvent,
  useWebSocketClientTestInterceptor,
  WebSocketClientTestSchema as Schema,
} from './utils';

describe('WebSocketClient > Timeouts', () => {
  const { baseURL, interceptor, cleanUpTest } = useWebSocketClientTestInterceptor();

  let webSocketClient: WebSocketClient<Schema> | undefined;

  afterEach(async () => {
    await cleanUpTest(webSocketClient);
    webSocketClient = undefined;
  });

  it('should close the socket if opening times out', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    const delayedListenerRegistration = delayNextWebSocketListenerRegistration();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const timeoutDuration = 5;

    const openPromise = webSocketClient.open({ timeout: timeoutDuration });
    const openExpectation = expect(openPromise).rejects.toThrow(new WebSocketOpenTimeoutError(timeoutDuration));

    await vi.advanceTimersByTimeAsync(timeoutDuration);
    await openExpectation;

    delayedListenerRegistration.release();
    vi.useRealTimers();

    await waitFor(() => {
      expect(webSocketClient!.readyState).toBe(webSocketClient!.CLOSED);
    });
  });

  it('should keep the original open connecting if a joined open times out', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    const connectionReleasedPromise = createPromiseWithResolvers<void>();

    // The interceptor decides the connection before finishing its handshake, so the client keeps connecting until
    // the connection is released.
    await interceptor.connection().respond(async () => {
      await connectionReleasedPromise;
      return { action: 'accept' };
    });

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const openPromise = webSocketClient.open();

    const timeoutDuration = 5;

    const joinedOpenPromise = webSocketClient.open({ timeout: timeoutDuration });
    const joinedOpenExpectation = expect(joinedOpenPromise).rejects.toThrow(
      new WebSocketOpenTimeoutError(timeoutDuration),
    );

    await vi.advanceTimersByTimeAsync(timeoutDuration);
    await joinedOpenExpectation;

    expect(webSocketClient.readyState).toBe(webSocketClient.CONNECTING);

    connectionReleasedPromise.resolve();

    await openPromise;
    expect(webSocketClient.readyState).toBe(webSocketClient.OPEN);
  });

  it('should open a new socket if opened after opening timed out', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    const delayedListenerRegistration = delayNextWebSocketListenerRegistration();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const timeoutDuration = 5;

    const openPromise = webSocketClient.open({ timeout: timeoutDuration });
    const openExpectation = expect(openPromise).rejects.toThrow(new WebSocketOpenTimeoutError(timeoutDuration));

    await vi.advanceTimersByTimeAsync(timeoutDuration);
    await openExpectation;

    delayedListenerRegistration.release();

    // Reopening right after the rejection runs before the socket of the timed out open emits its close event.
    await webSocketClient.open();
    expect(webSocketClient.readyState).toBe(webSocketClient.OPEN);
  });

  it('should throw an open timeout error if reopening while closing does not close the previous socket before the timeout', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);
    await webSocketClient.open();

    const closePromise = webSocketClient.close();

    // Never releasing the close listeners added to the closing socket keeps its close from finishing for the reopen.
    delayWebSocketEvent('close', { when: (socket) => socket.readyState === WebSocket.CLOSING });

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const timeoutDuration = 5;

    const openPromise = webSocketClient.open({ timeout: timeoutDuration });
    const openExpectation = expect(openPromise).rejects.toThrow(new WebSocketOpenTimeoutError(timeoutDuration));

    await vi.advanceTimersByTimeAsync(timeoutDuration);
    await openExpectation;

    vi.useRealTimers();

    await closePromise;
  });

  it('should be closing until the socket closes if closing times out', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    await webSocketClient.open();

    // The interceptor always finishes the closing handshake, so a slow server is simulated by reporting closed
    // sockets as closing and delaying their close events.
    const delayedWebSocketClose = delayWebSocketEvent('close');

    const nativeReadyStateGetter = Object.getOwnPropertyDescriptor(WebSocket.prototype, 'readyState')!.get!;

    const readyStateSpy = vi.spyOn(WebSocket.prototype, 'readyState', 'get').mockImplementation(function (
      this: WebSocket,
    ) {
      const readyState = nativeReadyStateGetter.call(this) as WebSocket['readyState'];
      return readyState === WebSocket.CLOSED ? WebSocket.CLOSING : readyState;
    });

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const timeoutDuration = 5;

    const closePromise = webSocketClient.close(undefined, undefined, { timeout: timeoutDuration });
    const closeExpectation = expect(closePromise).rejects.toThrow(new WebSocketCloseTimeoutError(timeoutDuration));

    await vi.advanceTimersByTimeAsync(timeoutDuration);
    await closeExpectation;

    expect(webSocketClient.readyState).toBe(webSocketClient.CLOSING);

    readyStateSpy.mockRestore();
    delayedWebSocketClose.release();
    vi.useRealTimers();

    await waitFor(() => {
      expect(webSocketClient!.readyState).toBe(webSocketClient!.CLOSED);
    });
  });

  it('should throw a close timeout error if closing from an open listener times out', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    const timeoutDuration = 5;
    const socketOpenedPromise = createPromiseWithResolvers<void>();
    let closePromise: Promise<void> | undefined;

    // An open listener closes the client before `open()` takes over its socket.
    webSocketClient.addEventListener('open', () => {
      closePromise = webSocketClient!.close(undefined, undefined, { timeout: timeoutDuration });
      socketOpenedPromise.resolve();
    });

    const delayedWebSocketClose = delayWebSocketEvent('close');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const openPromise = webSocketClient.open();
    const openExpectation = expect(openPromise).rejects.toHaveProperty('type', 'close');

    await socketOpenedPromise;

    const closeExpectation = expect(closePromise).rejects.toThrow(new WebSocketCloseTimeoutError(timeoutDuration));

    await vi.advanceTimersByTimeAsync(timeoutDuration);
    await closeExpectation;

    delayedWebSocketClose.release();

    await openExpectation;
    expect(webSocketClient.readyState).toBe(webSocketClient.CLOSED);
  });

  it('should throw an open timeout error if a close from an open listener does not finish before the timeout', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    const socketOpenedPromise = createPromiseWithResolvers<void>();
    let closePromise: Promise<void> | undefined;

    // An open listener closes the client before `open()` takes over its socket.
    webSocketClient.addEventListener('open', () => {
      closePromise = webSocketClient!.close();
      socketOpenedPromise.resolve();
    });

    const delayedWebSocketClose = delayWebSocketEvent('close');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const timeoutDuration = 5;

    const openPromise = webSocketClient.open({ timeout: timeoutDuration });
    const openExpectation = expect(openPromise).rejects.toThrow(new WebSocketOpenTimeoutError(timeoutDuration));

    await socketOpenedPromise;

    await vi.advanceTimersByTimeAsync(timeoutDuration);
    await openExpectation;

    delayedWebSocketClose.release();

    await closePromise;
    expect(webSocketClient.readyState).toBe(webSocketClient.CLOSED);
  });
});
