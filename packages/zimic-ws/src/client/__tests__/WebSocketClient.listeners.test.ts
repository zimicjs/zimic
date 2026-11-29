import { waitFor, waitForNot } from '@zimic/utils/time';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { WebSocketSchema } from '@/types/schema';

import { WebSocketClient } from '../WebSocketClient';
import { useWebSocketClientTestInterceptor, WebSocketClientTestSchema as Schema } from './utils';

describe('WebSocketClient > Listeners', () => {
  const { baseURL, interceptor, cleanUpTest } = useWebSocketClientTestInterceptor();

  let webSocketClient: WebSocketClient<Schema> | undefined;

  afterEach(async () => {
    await cleanUpTest(webSocketClient);
    webSocketClient = undefined;
  });

  it('should support adding and removing non-unitary listeners', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    const onOpen = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'open'>>();
    const onMessage = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'message'>>();
    const onClose = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'close'>>();
    const onError = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'error'>>();

    await interceptor.connection().effect((serverClient) => {
      serverClient.send(
        JSON.stringify({
          type: 'message',
          data: 'hello',
        }),
      );
    });

    webSocketClient.addEventListener('open', onOpen);
    webSocketClient.addEventListener('message', onMessage);
    webSocketClient.addEventListener('close', onClose);
    webSocketClient.addEventListener('error', onError);

    expect(webSocketClient.onopen).toBe(null);
    expect(webSocketClient.onmessage).toBe(null);
    expect(webSocketClient.onclose).toBe(null);
    expect(webSocketClient.onerror).toBe(null);

    await webSocketClient.open();

    await waitFor(() => {
      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(onMessage).toHaveBeenCalledTimes(1);
    });
    expect(onError).toHaveBeenCalledTimes(0);
    expect(onClose).toHaveBeenCalledTimes(0);

    webSocketClient.dispatchEvent(new Event('error'));

    await waitFor(() => {
      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(onMessage).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledTimes(1);
    });
    expect(onClose).toHaveBeenCalledTimes(0);

    await webSocketClient.close();

    await waitFor(() => {
      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(onMessage).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    webSocketClient.removeEventListener('open', onOpen);
    webSocketClient.removeEventListener('message', onMessage);
    webSocketClient.removeEventListener('close', onClose);
    webSocketClient.removeEventListener('error', onError);

    expect(webSocketClient.onopen).toBe(null);
    expect(webSocketClient.onmessage).toBe(null);
    expect(webSocketClient.onclose).toBe(null);
    expect(webSocketClient.onerror).toBe(null);

    await webSocketClient.open();
    webSocketClient.dispatchEvent(new Event('error'));
    await webSocketClient.close();

    await waitForNot(() => {
      expect(onOpen.mock.calls.length).toBeGreaterThan(1);
    });
    await waitForNot(() => {
      expect(onMessage.mock.calls.length).toBeGreaterThan(1);
    });
    await waitForNot(() => {
      expect(onError.mock.calls.length).toBeGreaterThan(1);
    });
    await waitForNot(() => {
      expect(onClose.mock.calls.length).toBeGreaterThan(1);
    });
  });

  it('should support setting and removing unitary listeners', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    const onOpen = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'open'>>();
    const onMessage = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'message'>>();
    const onClose = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'close'>>();
    const onError = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'error'>>();

    await interceptor.connection().effect((serverClient) => {
      serverClient.send(
        JSON.stringify({
          type: 'message',
          data: 'hello',
        }),
      );
    });

    webSocketClient.onopen = onOpen;
    webSocketClient.onmessage = onMessage;
    webSocketClient.onclose = onClose;
    webSocketClient.onerror = onError;

    expect(webSocketClient.onopen).toBe(onOpen);
    expect(webSocketClient.onmessage).toBe(onMessage);
    expect(webSocketClient.onclose).toBe(onClose);
    expect(webSocketClient.onerror).toBe(onError);

    await webSocketClient.open();

    await waitFor(() => {
      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(onMessage).toHaveBeenCalledTimes(1);
    });
    expect(onError).toHaveBeenCalledTimes(0);
    expect(onClose).toHaveBeenCalledTimes(0);

    webSocketClient.dispatchEvent(new Event('error'));

    await waitFor(() => {
      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(onMessage).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledTimes(1);
    });
    expect(onClose).toHaveBeenCalledTimes(0);

    await webSocketClient.close();

    await waitFor(() => {
      expect(onOpen).toHaveBeenCalledTimes(1);
      expect(onMessage).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    await webSocketClient.open();

    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);

    webSocketClient.onopen = null;
    webSocketClient.onmessage = null;
    webSocketClient.onclose = null;
    webSocketClient.onerror = null;

    expect(webSocketClient.onopen).toBe(null);
    expect(webSocketClient.onmessage).toBe(null);
    expect(webSocketClient.onclose).toBe(null);
    expect(webSocketClient.onerror).toBe(null);

    webSocketClient.dispatchEvent(new Event('error'));
    await webSocketClient.close();

    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('should replace previous unitary listeners if reassigned', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    const openListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'open'>>();
    const otherOpenListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'open'>>();

    webSocketClient.onopen = openListener;
    webSocketClient.onopen = otherOpenListener;

    await webSocketClient.open();

    expect(openListener).not.toHaveBeenCalled();
    expect(otherOpenListener).toHaveBeenCalledTimes(1);

    const closeListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'close'>>();
    const otherCloseListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'close'>>();

    webSocketClient.onclose = closeListener;
    webSocketClient.onclose = otherCloseListener;

    await webSocketClient.close();

    expect(closeListener).not.toHaveBeenCalled();
    expect(otherCloseListener).toHaveBeenCalledTimes(1);
  });

  it('should not replace non-unitary listeners when assigning unitary listeners', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    const onOpen = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'open'>>();
    const openListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'open'>>();

    webSocketClient.onopen = onOpen;
    webSocketClient.addEventListener('open', openListener);

    await webSocketClient.open();

    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(openListener).toHaveBeenCalledTimes(1);
  });

  it('should not replace non-unitary listeners when multiple are added', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    const openListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'open'>>();
    const otherOpenListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'open'>>();

    webSocketClient.addEventListener('open', openListener);
    webSocketClient.addEventListener('open', otherOpenListener);

    await webSocketClient.open();

    expect(openListener).toHaveBeenCalledTimes(1);
    expect(otherOpenListener).toHaveBeenCalledTimes(1);
  });

  it('should not throw when removing non-unitary listeners multiple times', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    const openListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'open'>>();

    webSocketClient.addEventListener('open', openListener);

    webSocketClient.removeEventListener('open', openListener);
    webSocketClient.removeEventListener('open', openListener);
    webSocketClient.removeEventListener('open', openListener);

    await webSocketClient.open();

    expect(openListener).not.toHaveBeenCalled();
  });

  it('should not throw when clearing unitary listeners multiple times', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    const onOpen = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'open'>>();

    webSocketClient.onopen = onOpen;
    webSocketClient.onopen = null;
    webSocketClient.onopen = null;
    webSocketClient.onopen = null;

    await webSocketClient.open();

    expect(onOpen).not.toHaveBeenCalled();
  });

  it('should allow non-unitary listeners added after opened', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    await webSocketClient.open();

    const closeListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'close'>>();
    webSocketClient.addEventListener('close', closeListener);

    await webSocketClient.close();

    expect(closeListener).toHaveBeenCalledTimes(1);
  });

  it('should allow unitary listeners added after opened', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    await webSocketClient.open();

    const onClose = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'close'>>();
    webSocketClient.onclose = onClose;

    await webSocketClient.close();

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([
    {
      method: 'onmessage',
      addMessageListener: (
        client: WebSocketClient<Schema>,
        listener: WebSocketClient.EventListener<Schema, 'message'>,
      ) => {
        client.onmessage = listener;
      },
    },
    {
      method: 'addEventListener()',
      addMessageListener: (
        client: WebSocketClient<Schema>,
        listener: WebSocketClient.EventListener<Schema, 'message'>,
      ) => {
        client.addEventListener('message', listener);
      },
    },
  ])('should call listeners added while connecting with $method', async ({ addMessageListener }) => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    const message = JSON.stringify({ type: 'message' as const, data: 'hello' });

    await interceptor.connection().effect((serverClient) => {
      serverClient.send(message);
    });

    const openPromise = webSocketClient.open();
    expect(webSocketClient.readyState).toBe(webSocketClient.CONNECTING);

    const messageListener = vi.fn<WebSocketClient.EventListener<Schema, 'message'>>();
    addMessageListener(webSocketClient, messageListener);

    await openPromise;

    await waitFor(() => {
      expect(messageListener).toHaveBeenCalledTimes(1);
    });
    expect(messageListener).toHaveBeenCalledWith(expect.objectContaining({ data: message }));
  });

  it('should not call listeners removed while connecting', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    const message = JSON.stringify({ type: 'message' as const, data: 'hello' });

    await interceptor.connection().effect((serverClient) => {
      serverClient.send(message);
    });

    const openPromise = webSocketClient.open();
    expect(webSocketClient.readyState).toBe(webSocketClient.CONNECTING);

    const removedMessageListener = vi.fn<WebSocketClient.EventListener<Schema, 'message'>>();
    webSocketClient.addEventListener('message', removedMessageListener);
    webSocketClient.removeEventListener('message', removedMessageListener);

    // A listener kept on the socket shows when the message arrives, so the removed one could have been called.
    const messageListener = vi.fn<WebSocketClient.EventListener<Schema, 'message'>>();
    webSocketClient.addEventListener('message', messageListener);

    await openPromise;

    await waitFor(() => {
      expect(messageListener).toHaveBeenCalledTimes(1);
    });
    expect(removedMessageListener).not.toHaveBeenCalled();
  });
});
