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

// Limits from the WHATWG WebSocket `close()` method.
const NORMAL_CLOSE_CODE = 1000;
const MIN_APPLICATION_CLOSE_CODE = 3000;
const MAX_APPLICATION_CLOSE_CODE = 4999;
const MAX_CLOSE_REASON_BYTES = 123;

// Like a native socket, the code and reason are validated before checking the state of the connection.
export function validateWebSocketCloseArguments(code: number | undefined, reason: string | undefined) {
  // Unlike a native socket, a code that is not an integer is rejected. Runtimes convert such codes differently, such
  // as Node rounding 2999.6 to 3000 and Chromium truncating it to 2999, so the client never accepts a code that the
  // socket would reject.
  const isValidCode =
    code === undefined ||
    (Number.isInteger(code) &&
      (code === NORMAL_CLOSE_CODE || (code >= MIN_APPLICATION_CLOSE_CODE && code <= MAX_APPLICATION_CLOSE_CODE)));

  if (!isValidCode) {
    throw new DOMException(
      `The close code must be an integer that is either ${NORMAL_CLOSE_CODE}, or between ` +
        `${MIN_APPLICATION_CLOSE_CODE} and ${MAX_APPLICATION_CLOSE_CODE}. ${code} is neither.`,
      'InvalidAccessError',
    );
  }

  const isValidReason = reason === undefined || new TextEncoder().encode(reason).byteLength <= MAX_CLOSE_REASON_BYTES;

  if (!isValidReason) {
    throw new DOMException(
      `The close reason must not be greater than ${MAX_CLOSE_REASON_BYTES} UTF-8 bytes.`,
      'SyntaxError',
    );
  }
}

// Uses a message channel because a microtask can run between the `error` and `close` listeners of one task, and timers
// may be faked by callers.
async function waitForNextTask() {
  const channel = new MessageChannel();

  await new Promise((resolve) => {
    channel.port1.onmessage = resolve;
    channel.port2.postMessage(undefined);
  });

  channel.port1.close();
}

export function waitForSocketClose(socket: WebSocket) {
  return new Promise<Event>((resolve) => {
    socket.addEventListener('close', resolve, { once: true });

    // Node 22 dispatches only `error`, without `close`, when a connection fails before opening. Other runtimes
    // dispatch `close` in the same task, so the promise settles on `error` only if no `close` followed it. Remove
    // this listener when Node 22 support ends.
    async function resolveIfCloseDoesNotFollow(event: Event) {
      await waitForNextTask();
      resolve(event);
    }

    socket.addEventListener('error', resolveIfCloseDoesNotFollow, { once: true });

    socket.addEventListener('open', () => socket.removeEventListener('error', resolveIfCloseDoesNotFollow), {
      once: true,
    });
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
