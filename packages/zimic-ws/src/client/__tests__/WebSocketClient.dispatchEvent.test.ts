import { afterEach, describe, expect, it, vi } from 'vitest';

import { WebSocketSchema } from '@/types/schema';

import { WebSocketClient } from '../WebSocketClient';
import { interceptor } from './interceptor';
import { WebSocketClientTestSchema as Schema } from './utils';

describe('WebSocketClient > Dispatch event', () => {
  let webSocketClient: WebSocketClient<Schema> | undefined;

  afterEach(async () => {
    await webSocketClient?.close();
    webSocketClient = undefined;
  });

  it('should return false when dispatching with no socket', () => {
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

    const errorListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'error'>>();
    webSocketClient.addEventListener('error', errorListener);

    const dispatched = webSocketClient.dispatchEvent(new Event('error'));
    expect(dispatched).toBe(false);

    expect(errorListener).toHaveBeenCalledTimes(0);
  });

  it('should dispatch events through the underlying socket when open', async () => {
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

    const errorListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'error'>>();
    webSocketClient.addEventListener('error', errorListener);

    await webSocketClient.open();

    const dispatched = webSocketClient.dispatchEvent(new Event('error'));
    expect(dispatched).toBe(true);

    expect(errorListener).toHaveBeenCalledTimes(1);
  });
});
