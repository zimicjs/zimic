import { createPromiseWithResolvers } from '@zimic/utils/data';
import { waitFor } from '@zimic/utils/time';
import { WebSocketCloseTimeoutError, WebSocketOpenTimeoutError } from '@zimic/utils/ws';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { WebSocketClient } from '../WebSocketClient';
import { interceptor } from './interceptor';
import { delayWebSocketEvent, WebSocketClientTestSchema as Schema } from './utils';

describe('WebSocketClient > Timeouts', () => {
  let webSocketClient: WebSocketClient<Schema> | undefined;

  afterEach(async () => {
    vi.useRealTimers();

    await webSocketClient?.close();
    webSocketClient = undefined;
  });

  it('should close the socket if opening times out', async () => {
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

    const delayedWebSocketOpen = delayWebSocketEvent('open');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const timeoutDuration = 5;

    const openPromise = webSocketClient.open({ timeout: timeoutDuration });
    const openExpectation = expect(openPromise).rejects.toThrow(new WebSocketOpenTimeoutError(timeoutDuration));

    await vi.advanceTimersByTimeAsync(timeoutDuration);
    await openExpectation;

    delayedWebSocketOpen.release();
    vi.useRealTimers();

    await waitFor(() => {
      expect(webSocketClient!.readyState).toBe(webSocketClient!.CLOSED);
    });
  });

  it('should keep the original open connecting if a joined open times out', async () => {
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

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

  it('should open a new socket if opened after closing a timed out open', async () => {
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

    const delayedWebSocketOpen = delayWebSocketEvent('open');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    const timeoutDuration = 5;

    const openPromise = webSocketClient.open({ timeout: timeoutDuration });
    const openExpectation = expect(openPromise).rejects.toThrow(new WebSocketOpenTimeoutError(timeoutDuration));

    await vi.advanceTimersByTimeAsync(timeoutDuration);
    await openExpectation;

    vi.useRealTimers();

    // The socket of the timed out open may still be closing, so the test awaits its close before opening again.
    await webSocketClient.close();
    delayedWebSocketOpen.release();

    await webSocketClient.open();
    expect(webSocketClient.readyState).toBe(webSocketClient.OPEN);
  });

  it('should be closing until the socket closes if closing times out', async () => {
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

    // The interceptor always finishes the closing handshake, so a slow server is simulated by delaying the close
    // events of the socket, including the one the client waits for, and reporting the socket as closing.
    const delayedWebSocketClose = delayWebSocketEvent('close');

    await webSocketClient.open();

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
});
