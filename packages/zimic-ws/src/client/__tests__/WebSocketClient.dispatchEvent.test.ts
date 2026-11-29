import { afterEach, describe, expect, it, vi } from 'vitest';

import { WebSocketSchema } from '@/types/schema';

import { WebSocketClient } from '../WebSocketClient';
import { useWebSocketClientTestInterceptor, WebSocketClientTestSchema as Schema } from './utils';

describe('WebSocketClient > Dispatch event', () => {
  const { baseURL, cleanUpTest } = useWebSocketClientTestInterceptor();

  let webSocketClient: WebSocketClient<Schema> | undefined;

  afterEach(async () => {
    await cleanUpTest(webSocketClient);
    webSocketClient = undefined;
  });

  it('should return false when dispatching with no socket', () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    const errorListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'error'>>();
    webSocketClient.addEventListener('error', errorListener);

    const dispatched = webSocketClient.dispatchEvent(new Event('error'));
    expect(dispatched).toBe(false);

    expect(errorListener).toHaveBeenCalledTimes(0);
  });

  it('should dispatch events through the underlying socket when open', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    const errorListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'error'>>();
    webSocketClient.addEventListener('error', errorListener);

    await webSocketClient.open();

    const dispatched = webSocketClient.dispatchEvent(new Event('error'));
    expect(dispatched).toBe(true);

    expect(errorListener).toHaveBeenCalledTimes(1);
  });
});
