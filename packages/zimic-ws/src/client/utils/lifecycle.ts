import { DEFAULT_WEB_SOCKET_LIFECYCLE_TIMEOUT, WebSocketOpenTimeoutError } from '@zimic/utils/ws';

/** @see {@link https://zimic.dev/docs/ws/api/websocket-client#clientopen `client.open()` API reference} */
export interface WebSocketClientOpenOptions {
  /** @see {@link https://zimic.dev/docs/ws/api/websocket-client#clientopen `client.open()` API reference} */
  timeout?: number;
}

export async function openWebSocketClient(socket: WebSocket, options: WebSocketClientOpenOptions) {
  const { timeout: timeoutDuration = DEFAULT_WEB_SOCKET_LIFECYCLE_TIMEOUT } = options;

  await new Promise<void>((resolve, reject) => {
    const openTimeout = setTimeout(() => {
      const timeoutError = new WebSocketOpenTimeoutError(timeoutDuration);
      handleError(timeoutError); // eslint-disable-line @typescript-eslint/no-use-before-define
    }, timeoutDuration);

    function removeListenersAndTimeout() {
      clearTimeout(openTimeout);

      socket.removeEventListener('open', handleOpenSuccess); // eslint-disable-line @typescript-eslint/no-use-before-define
      socket.removeEventListener('error', handleError); // eslint-disable-line @typescript-eslint/no-use-before-define
      socket.removeEventListener('close', handleError); // eslint-disable-line @typescript-eslint/no-use-before-define
    }

    function handleError(error: unknown) {
      removeListenersAndTimeout();
      reject(error);
    }

    function handleOpenSuccess() {
      removeListenersAndTimeout();
      resolve();
    }

    socket.addEventListener('open', handleOpenSuccess);
    socket.addEventListener('error', handleError);
    socket.addEventListener('close', handleError);
  });
}

/** @see {@link https://zimic.dev/docs/ws/api/websocket-client#clientclose `client.close()` API reference} */
export type WebSocketClientCloseOptions = WebSocketClientOpenOptions;

// Uses a message channel because browsers run microtasks between the listeners of one event, and timers may be faked by
// callers.
async function waitForNextTask() {
  const channel = new MessageChannel();

  await new Promise((resolve) => {
    channel.port1.onmessage = resolve;
    channel.port2.postMessage(undefined);
  });

  channel.port1.close();
}

// Settles in the task after the socket closes, so every close listener runs first, including listeners added after
// this one.
export function waitForSocketClose(socket: WebSocket) {
  return new Promise<void>((resolve) => {
    async function resolveAfterListeners() {
      await waitForNextTask();
      resolve();
    }

    socket.addEventListener('close', resolveAfterListeners, { once: true });

    // Node 22 dispatches only `error`, without `close`, when a connection fails before opening. Other runtimes
    // dispatch `close` in the same task. Remove this listener when Node 22 support ends.
    if (socket.readyState === WebSocket.CONNECTING) {
      socket.addEventListener('error', resolveAfterListeners, { once: true });
      socket.addEventListener('open', () => socket.removeEventListener('error', resolveAfterListeners), { once: true });
    }
  });
}

export interface TimeoutPromise extends Promise<void> {
  clear: () => void;
}

export function createTimeoutPromise(duration: number): TimeoutPromise {
  let timeout: ReturnType<typeof setTimeout> | undefined;

  const promise = new Promise<void>((resolve) => {
    timeout = setTimeout(resolve, duration);
  });

  return Object.assign(promise, {
    clear() {
      clearTimeout(timeout);
    },
  });
}
