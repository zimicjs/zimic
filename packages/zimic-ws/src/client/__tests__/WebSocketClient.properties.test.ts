import { createWebSocketInterceptor } from '@zimic/interceptor/experimental/ws';
import { waitFor } from '@zimic/utils/time';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { WebSocketSchema } from '@/types/schema';

import { WebSocketClient } from '../WebSocketClient';
import { interceptor } from './interceptor';
import { WebSocketClientTestSchema as Schema } from './utils';

describe('WebSocketClient > Properties', () => {
  type BinarySchema = WebSocketSchema<{
    '/': {
      message: Blob | ArrayBuffer;
    };
  }>;

  let webSocketClient: WebSocketClient<Schema> | undefined;

  afterEach(async () => {
    await webSocketClient?.close();
    webSocketClient = undefined;
  });

  it('should inherit all ready states from the native WebSocket class', () => {
    expect(WebSocketClient.CONNECTING).toBe(WebSocket.CONNECTING);
    expect(WebSocketClient.OPEN).toBe(WebSocket.OPEN);
    expect(WebSocketClient.CLOSING).toBe(WebSocket.CLOSING);
    expect(WebSocketClient.CLOSED).toBe(WebSocket.CLOSED);

    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

    expect(webSocketClient.CONNECTING).toBe(WebSocket.CONNECTING);
    expect(webSocketClient.OPEN).toBe(WebSocket.OPEN);
    expect(webSocketClient.CLOSING).toBe(WebSocket.CLOSING);
    expect(webSocketClient.CLOSED).toBe(WebSocket.CLOSED);
  });

  it('should expose the protocol of the socket being opened to open listeners', async () => {
    const protocols = ['protocol1', 'protocol2'];
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL, protocols);

    let protocolWhileOpening: string | undefined;

    webSocketClient.addEventListener('open', () => {
      protocolWhileOpening = webSocketClient!.protocol;
    });

    await webSocketClient.open();

    expect(protocolWhileOpening).toBe(protocols[0]);
  });

  it('should expose URL, protocol, extensions, state, and buffer correctly', async () => {
    const protocols = ['protocol1', 'protocol2'];
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL, protocols);

    expect(webSocketClient.url).toBe(interceptor.baseURL);
    expect(webSocketClient.protocol).toBe('');
    expect(webSocketClient.extensions).toBe('');
    expect(webSocketClient.readyState).toBe(webSocketClient.CONNECTING);
    expect(webSocketClient.bufferedAmount).toBe(0);

    await webSocketClient.open();

    expect(webSocketClient.protocol).toBe(protocols[0]);
    expect(webSocketClient.extensions).toBe('');
    expect(webSocketClient.readyState).toBe(webSocketClient.OPEN);
    expect(webSocketClient.bufferedAmount).toBe(0);
  });

  it('should support setting binary type before and after opening', async () => {
    webSocketClient = new WebSocketClient<Schema>(interceptor.baseURL);

    expect(webSocketClient.binaryType).toBe('blob');

    webSocketClient.binaryType = 'arraybuffer';
    expect(webSocketClient.binaryType).toBe('arraybuffer');

    await webSocketClient.open();
    expect(webSocketClient.binaryType).toBe('arraybuffer');

    webSocketClient.binaryType = 'blob';
    expect(webSocketClient.binaryType).toBe('blob');
  });

  it('should apply the binary type set while connecting to received messages', async () => {
    const binaryInterceptor = createWebSocketInterceptor<BinarySchema>({
      type: 'remote',
      baseURL: interceptor.baseURL,
    });
    const binaryWebSocketClient = new WebSocketClient<BinarySchema>(interceptor.baseURL);

    let readyStateWhileSettingBinaryType: WebSocketClient.ReadyState | undefined;

    try {
      await binaryInterceptor.start();

      // The interceptor decides the connection before finishing its handshake, so this sets the binary type while
      // the client is still opening.
      await binaryInterceptor.connection().respond(() => {
        readyStateWhileSettingBinaryType = binaryWebSocketClient.readyState;
        binaryWebSocketClient.binaryType = 'arraybuffer';
        return { action: 'accept' };
      });

      await binaryInterceptor.message().respond((message) => message);

      expect(binaryWebSocketClient.binaryType).toBe('blob');

      const messageListener = vi.fn<WebSocketClient.EventListener<BinarySchema, 'message'>>();
      binaryWebSocketClient.addEventListener('message', messageListener);

      await binaryWebSocketClient.open();
      expect(readyStateWhileSettingBinaryType).toBe(binaryWebSocketClient.CONNECTING);
      expect(binaryWebSocketClient.binaryType).toBe('arraybuffer');

      binaryWebSocketClient.send(new Uint8Array([1, 2, 3]).buffer);

      await waitFor(() => {
        expect(messageListener).toHaveBeenCalledTimes(1);
      });

      const receivedData = messageListener.mock.calls[0][0].data;
      expect(receivedData).toBeInstanceOf(ArrayBuffer);
      expect(receivedData).toEqual(new Uint8Array([1, 2, 3]).buffer);
    } finally {
      await binaryWebSocketClient.close();
      await binaryInterceptor.stop();
    }
  });
});
