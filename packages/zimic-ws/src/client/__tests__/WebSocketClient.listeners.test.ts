import { waitFor } from '@zimic/utils/time';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WebSocketSchema } from '@/types/schema';

import { WebSocketClient } from '../WebSocketClient';
import { interceptor } from './interceptor';
import { WebSocketClientTestSchema as Schema } from './utils';

describe('WebSocketClient > Listeners', () => {
  let webSocketClient: WebSocketClient<Schema> | undefined;

  afterEach(async () => {
    await webSocketClient?.close();
    webSocketClient = undefined;
  });

  beforeEach(async () => {
    await interceptor.message().respond((message) => message);
  });

  // Each case opens the client and makes it receive one event of its type.
  const listenerEventCases: {
    type: WebSocketClient.EventType;
    receiveEvent: (client: WebSocketClient<Schema>) => Promise<void>;
  }[] = [
    {
      type: 'open',
      receiveEvent: async (client) => {
        await client.open();
      },
    },
    {
      type: 'message',
      receiveEvent: async (client) => {
        await client.open();
        client.send(JSON.stringify({ type: 'message', data: 'hello' }));
      },
    },
    {
      type: 'error',
      receiveEvent: async (client) => {
        await client.open();
        client.dispatchEvent(new Event('error'));
      },
    },
    {
      type: 'close',
      receiveEvent: async (client) => {
        await client.open();
        await client.close();
      },
    },
  ];

  it.each(listenerEventCases)('should call non-unitary $type listeners', async ({ type, receiveEvent }) => {
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

    const listener = vi.fn();
    webSocketClient.addEventListener(type, listener);

    await receiveEvent(webSocketClient);

    await waitFor(() => {
      expect(listener).toHaveBeenCalledTimes(1);
    });
  });

  it.each(listenerEventCases)('should not expose non-unitary $type listeners as unitary', ({ type }) => {
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

    webSocketClient.addEventListener(type, vi.fn());

    expect(webSocketClient[`on${type}`]).toBe(null);
  });

  it.each(listenerEventCases)(
    'should not call non-unitary $type listeners removed before opened',
    async ({ type, receiveEvent }) => {
      webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

      const removedListener = vi.fn();
      webSocketClient.addEventListener(type, removedListener);
      webSocketClient.removeEventListener(type, removedListener);

      // A listener kept on the client shows when the event arrives, so the removed one could have been called.
      const keptListener = vi.fn();
      webSocketClient.addEventListener(type, keptListener);

      await receiveEvent(webSocketClient);

      await waitFor(() => {
        expect(keptListener).toHaveBeenCalledTimes(1);
      });
      expect(removedListener).not.toHaveBeenCalled();
    },
  );

  it.each(listenerEventCases)('should call unitary $type listeners', async ({ type, receiveEvent }) => {
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

    const listener = vi.fn();
    webSocketClient[`on${type}`] = listener;
    expect(webSocketClient[`on${type}`]).toBe(listener);

    await receiveEvent(webSocketClient);

    await waitFor(() => {
      expect(listener).toHaveBeenCalledTimes(1);
    });
  });

  it.each(listenerEventCases)(
    'should not call unitary $type listeners cleared while open',
    async ({ type, receiveEvent }) => {
      webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

      const clearedListener = vi.fn();
      webSocketClient[`on${type}`] = clearedListener;

      await webSocketClient.open();

      webSocketClient[`on${type}`] = null;
      expect(webSocketClient[`on${type}`]).toBe(null);

      await webSocketClient.close();
      clearedListener.mockClear();

      // A listener kept on the client shows when the event arrives, so the cleared one could have been called.
      const keptListener = vi.fn();
      webSocketClient.addEventListener(type, keptListener);

      await receiveEvent(webSocketClient);

      await waitFor(() => {
        expect(keptListener).toHaveBeenCalledTimes(1);
      });
      expect(clearedListener).not.toHaveBeenCalled();
    },
  );

  it('should call unitary listeners on every open', async () => {
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

    const onOpen = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'open'>>();
    webSocketClient.onopen = onOpen;

    await webSocketClient.open();
    await webSocketClient.close();
    await webSocketClient.open();

    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('should replace previous unitary listeners if reassigned', async () => {
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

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
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

    const onOpen = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'open'>>();
    const openListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'open'>>();

    webSocketClient.onopen = onOpen;
    webSocketClient.addEventListener('open', openListener);

    await webSocketClient.open();

    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(openListener).toHaveBeenCalledTimes(1);
  });

  it('should not replace non-unitary listeners when multiple are added', async () => {
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

    const openListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'open'>>();
    const otherOpenListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'open'>>();

    webSocketClient.addEventListener('open', openListener);
    webSocketClient.addEventListener('open', otherOpenListener);

    await webSocketClient.open();

    expect(openListener).toHaveBeenCalledTimes(1);
    expect(otherOpenListener).toHaveBeenCalledTimes(1);
  });

  it('should not throw when removing non-unitary listeners multiple times', async () => {
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

    const openListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'open'>>();

    webSocketClient.addEventListener('open', openListener);

    webSocketClient.removeEventListener('open', openListener);
    webSocketClient.removeEventListener('open', openListener);
    webSocketClient.removeEventListener('open', openListener);

    await webSocketClient.open();

    expect(openListener).not.toHaveBeenCalled();
  });

  it('should not throw when clearing unitary listeners multiple times', async () => {
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

    const onOpen = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'open'>>();

    webSocketClient.onopen = onOpen;
    webSocketClient.onopen = null;
    webSocketClient.onopen = null;
    webSocketClient.onopen = null;

    await webSocketClient.open();

    expect(onOpen).not.toHaveBeenCalled();
  });

  it('should allow non-unitary listeners added after opened', async () => {
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

    await webSocketClient.open();

    const closeListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'close'>>();
    webSocketClient.addEventListener('close', closeListener);

    await webSocketClient.close();

    expect(closeListener).toHaveBeenCalledTimes(1);
  });

  it('should allow unitary listeners added after opened', async () => {
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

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
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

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
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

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
