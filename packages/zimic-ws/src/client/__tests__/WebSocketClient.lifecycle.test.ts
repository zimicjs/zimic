import { waitFor } from '@zimic/utils/time';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { WebSocketSchema } from '@/types/schema';

import { WebSocketClient } from '../WebSocketClient';
import interceptor from './interceptor';
import { WebSocketClientTestSchema as Schema } from './utils';

const nodeMajorVersion = typeof window === 'undefined' ? Number(process.versions.node.split('.')[0]) : null;

// Node 22's native WebSocket dispatches only `error` when a connection fails before opening. Browsers and Node 24+
// follow the spec and dispatch `error`, then `close`. Remove this check when Node 22 support ends.
const isCloseDispatchedOnFailedConnection = nodeMajorVersion === null || nodeMajorVersion >= 24;

describe('WebSocketClient > Lifecycle', () => {
  let webSocketClient: WebSocketClient<Schema> | undefined;

  afterEach(async () => {
    await webSocketClient?.close();
    webSocketClient = undefined;
  });

  // Native sockets only accept the close code 1000 or codes from 3000 to 4999, and reasons up to 123 UTF-8 bytes.
  const invalidCloseArgumentCases = [
    { description: 'an invalid code', code: 1001, reason: undefined, errorName: 'InvalidAccessError' },
    { description: 'a reason that is too long', code: 1000, reason: 'a'.repeat(124), errorName: 'SyntaxError' },
  ];

  // A client created from a native socket that is still connecting waits for that socket instead of creating one.
  const connectingClientCases = [
    { source: 'a URL', createClient: () => new WebSocketClient<Schema>(interceptor.baseURL) },
    { source: 'a native socket', createClient: () => new WebSocketClient<Schema>(new WebSocket(interceptor.baseURL)) },
  ];

  async function createOpenNativeWebSocket(protocols?: string[]) {
    const nativeWebSocketClient = new WebSocket(interceptor.baseURL, protocols);

    await new Promise((resolve) => {
      nativeWebSocketClient.addEventListener('open', resolve, { once: true });
    });

    return nativeWebSocketClient;
  }

  const closingStateError = new DOMException(
    'Still in CLOSING state. Await client.close() before opening again.',
    'InvalidStateError',
  );

  describe('Opening', () => {
    it('should be open after opened', async () => {
      webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

      await webSocketClient.open();

      expect(webSocketClient.readyState).toBe(webSocketClient.OPEN);
    });

    it('should be closed after closed', async () => {
      webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);
      await webSocketClient.open();

      await webSocketClient.close();

      expect(webSocketClient.readyState).toBe(webSocketClient.CLOSED);
    });

    it('should not throw an error if opened multiple times', async () => {
      webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);
      expect(webSocketClient.readyState).toBe(webSocketClient.CONNECTING);

      await webSocketClient.open();
      await webSocketClient.open();
      await webSocketClient.open();

      expect(webSocketClient.readyState).toBe(webSocketClient.OPEN);
    });

    it('should open one socket if opened concurrently', async () => {
      webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

      await interceptor.connection().times(1);

      await Promise.all([webSocketClient.open(), webSocketClient.open()]);

      expect(webSocketClient.readyState).toBe(webSocketClient.OPEN);
    });

    it('should be connecting if the native socket is connecting when constructed', async () => {
      const nativeWebSocketClient = new WebSocket(interceptor.baseURL);
      webSocketClient = new WebSocketClient<Schema>(nativeWebSocketClient);

      expect(webSocketClient.readyState).toBe(WebSocket.CONNECTING);

      // Closing while connecting could leave a handshake in flight that a later test's interceptor would count.
      await new Promise((resolve) => {
        nativeWebSocketClient.addEventListener('open', resolve, { once: true });
      });
    });

    it('should open the wrapped native socket if opened while it connects', async () => {
      await interceptor.connection().times(1);

      const nativeWebSocketClient = new WebSocket(interceptor.baseURL);
      webSocketClient = new WebSocketClient<Schema>(nativeWebSocketClient);

      await Promise.all([webSocketClient.open(), webSocketClient.open()]);

      expect(nativeWebSocketClient.readyState).toBe(WebSocket.OPEN);
      expect(webSocketClient.readyState).toBe(WebSocket.OPEN);
    });

    it('should be open if the native socket is already open when constructed', async () => {
      const nativeWebSocketClient = await createOpenNativeWebSocket();
      webSocketClient = new WebSocketClient<Schema>(nativeWebSocketClient);

      expect(webSocketClient.readyState).toBe(WebSocket.OPEN);
    });

    it('should close without waiting if the native socket is already closed when constructed', async () => {
      const nativeWebSocketClient = await createOpenNativeWebSocket();

      nativeWebSocketClient.close();

      await new Promise((resolve) => {
        nativeWebSocketClient.addEventListener('close', resolve, { once: true });
      });

      webSocketClient = new WebSocketClient<Schema>(nativeWebSocketClient);
      await webSocketClient.close();

      expect(webSocketClient.readyState).toBe(WebSocket.CLOSED);
    });

    it('should not reconnect if opened with an open native socket', async () => {
      await interceptor.connection().times(1);

      const nativeWebSocketClient = await createOpenNativeWebSocket();
      webSocketClient = new WebSocketClient<Schema>(nativeWebSocketClient);

      await webSocketClient.open();

      expect(nativeWebSocketClient.readyState).toBe(WebSocket.OPEN);
      expect(webSocketClient.readyState).toBe(WebSocket.OPEN);
    });

    it('should expose the URL and protocol of the native socket', async () => {
      const protocols = ['protocol1'];

      const nativeWebSocketClient = await createOpenNativeWebSocket(protocols);
      webSocketClient = new WebSocketClient<Schema>(nativeWebSocketClient);

      expect(webSocketClient.url).toBe(nativeWebSocketClient.url);
      expect(webSocketClient.protocol).toBe(protocols[0]);
    });

    it('should set the binary type of the native socket', async () => {
      const nativeWebSocketClient = await createOpenNativeWebSocket();
      webSocketClient = new WebSocketClient<Schema>(nativeWebSocketClient);

      webSocketClient.binaryType = 'arraybuffer';

      expect(nativeWebSocketClient.binaryType).toBe('arraybuffer');
    });

    it('should close the native socket', async () => {
      const nativeWebSocketClient = await createOpenNativeWebSocket();
      webSocketClient = new WebSocketClient<Schema>(nativeWebSocketClient);

      await webSocketClient.close();

      expect(nativeWebSocketClient.readyState).toBe(WebSocket.CLOSED);
      expect(webSocketClient.readyState).toBe(WebSocket.CLOSED);
    });
  });

  describe('Closing while connecting', () => {
    it.each(connectingClientCases)(
      'should fail opening if closed while connecting from $source',
      async ({ createClient }) => {
        webSocketClient = createClient();

        const openPromise = webSocketClient.open();
        // Node 22 rejects the open before closing finishes, so the rejection is handled before awaiting the close.
        const openExpectation = expect(openPromise).rejects.toHaveProperty('type', 'error');
        expect(webSocketClient.readyState).toBe(webSocketClient.CONNECTING);

        await webSocketClient.close();
        expect(webSocketClient.readyState).toBe(webSocketClient.CLOSED);

        await openExpectation;
      },
    );

    it.each(connectingClientCases)(
      'should wait for the socket to close on every close called while connecting from $source',
      async ({ createClient }) => {
        webSocketClient = createClient();

        const openPromise = webSocketClient.open();
        // Node 22 rejects the open before closing finishes, so the rejection is handled before awaiting the close.
        const openExpectation = expect(openPromise).rejects.toHaveProperty('type', 'error');
        const firstClosePromise = webSocketClient.close();

        await webSocketClient.close();
        expect(webSocketClient.readyState).toBe(webSocketClient.CLOSED);

        await firstClosePromise;
        await openExpectation;
      },
    );

    /* istanbul ignore else -- @preserve
     * Ignoring because each test run covers only the behavior of its Node.js version. */
    if (isCloseDispatchedOnFailedConnection) {
      it('should dispatch the close event before closing finishes if closed while connecting', async () => {
        webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

        const closeListener = vi.fn();
        webSocketClient.addEventListener('close', closeListener);

        const openPromise = webSocketClient.open();
        // The open rejects a task before closing finishes, so the rejection is handled before awaiting the close.
        const openExpectation = expect(openPromise).rejects.toHaveProperty('type', 'error');
        await webSocketClient.close();

        expect(closeListener).toHaveBeenCalledTimes(1);

        await openExpectation;
      });
    }

    it('should open a new socket if opened after closed while connecting', async () => {
      webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

      const openPromise = webSocketClient.open();
      // Node 22 rejects the open before closing finishes, so the rejection is handled before awaiting the close.
      const openExpectation = expect(openPromise).rejects.toHaveProperty('type', 'error');
      await webSocketClient.close();
      await openExpectation;

      await webSocketClient.open();
      expect(webSocketClient.readyState).toBe(webSocketClient.OPEN);
    });

    it.each(invalidCloseArgumentCases)(
      'should keep opening if closed with $description while connecting',
      async ({ code, reason, errorName }) => {
        webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

        const openPromise = webSocketClient.open();

        await expect(webSocketClient.close(code, reason)).rejects.toHaveProperty('name', errorName);

        await openPromise;
        expect(webSocketClient.readyState).toBe(webSocketClient.OPEN);
      },
    );
  });

  describe('Closing from an open listener', () => {
    it('should resolve every pending open if closed from an open listener', async () => {
      webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

      let closePromise: Promise<void> | undefined;

      webSocketClient.addEventListener('open', () => {
        closePromise = webSocketClient!.close();
      });

      await Promise.all([webSocketClient.open(), webSocketClient.open()]);

      expect(closePromise).toBeDefined();
      await closePromise;
      expect(webSocketClient.readyState).toBe(webSocketClient.CLOSED);
    });

    it('should throw an invalid state error if reopened from an open listener after closing', async () => {
      webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

      let closePromise: Promise<void> | undefined;
      let reopenExpectation: Promise<void> | undefined;

      webSocketClient.addEventListener('open', () => {
        closePromise = webSocketClient!.close();
        reopenExpectation = expect(webSocketClient!.open()).rejects.toThrow(closingStateError);
      });

      await webSocketClient.open();

      expect(reopenExpectation).toBeDefined();
      await reopenExpectation;

      await closePromise;
      expect(webSocketClient.readyState).toBe(webSocketClient.CLOSED);
    });
  });

  describe('Opening while closing', () => {
    it('should throw an invalid state error if opened while closing', async () => {
      webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);
      await webSocketClient.open();

      const closePromise = webSocketClient.close();

      await expect(webSocketClient.open()).rejects.toThrow(closingStateError);

      await closePromise;
      expect(webSocketClient.readyState).toBe(webSocketClient.CLOSED);
    });

    it.each(connectingClientCases)(
      'should throw an invalid state error if opened before a close while connecting from $source finishes',
      async ({ createClient }) => {
        webSocketClient = createClient();

        const abortedOpenPromise = webSocketClient.open();
        const abortedOpenExpectation = expect(abortedOpenPromise).rejects.toHaveProperty('type', 'error');

        const closePromise = webSocketClient.close();

        await expect(webSocketClient.open()).rejects.toThrow(closingStateError);

        await abortedOpenExpectation;
        await closePromise;
        expect(webSocketClient.readyState).toBe(webSocketClient.CLOSED);
      },
    );
  });

  describe('Reopening from a close listener', () => {
    it('should open a new socket if opened from a close listener', async () => {
      webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);
      await webSocketClient.open();

      let reopenPromise: Promise<void> | undefined;

      // The listener stays on the new socket, so it reopens only once.
      webSocketClient.addEventListener('close', () => {
        reopenPromise ??= webSocketClient!.open();
      });

      await webSocketClient.close();

      expect(reopenPromise).toBeDefined();
      await reopenPromise;
      expect(webSocketClient.readyState).toBe(webSocketClient.OPEN);
    });
  });

  describe('Server-closed connections', () => {
    it('should open a new socket if opened after the server closed the connection', async () => {
      webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

      await interceptor.connection().times(2);

      await webSocketClient.open();

      await waitFor(() => {
        expect(interceptor.clients).toHaveLength(1);
      });

      const [serverWebSocketClient] = interceptor.clients;
      serverWebSocketClient.close();

      await waitFor(() => {
        expect(webSocketClient!.readyState).toBe(webSocketClient!.CLOSED);
      });

      await webSocketClient.open();

      expect(webSocketClient.readyState).toBe(webSocketClient.OPEN);
    });

    it('should fail opening if closed while connecting after the server closed the connection', async () => {
      webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

      await webSocketClient.open();

      await waitFor(() => {
        expect(interceptor.clients).toHaveLength(1);
      });

      const [serverWebSocketClient] = interceptor.clients;
      serverWebSocketClient.close();

      await waitFor(() => {
        expect(webSocketClient!.readyState).toBe(webSocketClient!.CLOSED);
      });

      const openPromise = webSocketClient.open();
      // Node 22 rejects the open before closing finishes, so the rejection is handled before awaiting the close.
      const openExpectation = expect(openPromise).rejects.toHaveProperty('type', 'error');
      expect(webSocketClient.readyState).toBe(webSocketClient.CONNECTING);

      await webSocketClient.close();
      expect(webSocketClient.readyState).toBe(webSocketClient.CLOSED);

      await openExpectation;
    });
  });

  describe('Closing', () => {
    // Unlike native sockets, a client without a socket does not validate the code and reason.
    it.each(invalidCloseArgumentCases)(
      'should be closed if closed with $description before opened',
      async ({ code, reason }) => {
        webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

        await webSocketClient.close(code, reason);

        expect(webSocketClient.readyState).toBe(webSocketClient.CLOSED);
      },
    );

    it.each(invalidCloseArgumentCases)(
      'should be closed if closed with $description after closed',
      async ({ code, reason }) => {
        webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);
        await webSocketClient.open();
        await webSocketClient.close();

        await webSocketClient.close(code, reason);

        expect(webSocketClient.readyState).toBe(webSocketClient.CLOSED);
      },
    );

    it.each([
      {
        source: 'a URL',
        createOpenClient: async () => {
          const client = new WebSocketClient<Schema>(interceptor.baseURL);
          await client.open();
          return client;
        },
      },
      {
        source: 'an open native socket',
        createOpenClient: async () => new WebSocketClient<Schema>(await createOpenNativeWebSocket()),
      },
    ])(
      'should wait for the close event if an error was dispatched on a client from $source',
      async ({ createOpenClient }) => {
        webSocketClient = await createOpenClient();

        const closeListener = vi.fn();
        webSocketClient.addEventListener('close', closeListener);

        webSocketClient.dispatchEvent(new Event('error'));
        await webSocketClient.close();

        expect(closeListener).toHaveBeenCalledTimes(1);
        expect(webSocketClient.readyState).toBe(webSocketClient.CLOSED);
      },
    );

    it('should be closed if closed before opened', async () => {
      webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

      await webSocketClient.close();

      expect(webSocketClient.readyState).toBe(webSocketClient.CLOSED);
    });

    it('should not throw an error if closed multiple times', async () => {
      webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);
      await webSocketClient.open();

      await webSocketClient.close();
      await webSocketClient.close();
      await webSocketClient.close();

      expect(webSocketClient.readyState).toBe(webSocketClient.CLOSED);
    });

    it('should close with code and reason', async () => {
      webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

      const closeListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'close'>>();
      webSocketClient.addEventListener('close', closeListener);

      await webSocketClient.open();

      const closeCode = 4000;
      const closeReason = 'test-close-reason';
      await webSocketClient.close(closeCode, closeReason);

      expect(closeListener).toHaveBeenCalledTimes(1);
      expect(closeListener).toHaveBeenCalledWith(
        expect.objectContaining({
          code: closeCode,
          reason: closeReason,
        }),
      );
    });

    it.each(invalidCloseArgumentCases)(
      'should stay open if closed with $description',
      async ({ code, reason, errorName }) => {
        webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);
        await webSocketClient.open();

        await expect(webSocketClient.close(code, reason)).rejects.toHaveProperty('name', errorName);

        expect(webSocketClient.readyState).toBe(webSocketClient.OPEN);
      },
    );
  });
});
