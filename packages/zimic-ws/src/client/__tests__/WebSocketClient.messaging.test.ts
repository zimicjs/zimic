import { waitFor } from '@zimic/utils/time';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

import { WebSocketSchema, WebSocketSchemaMessage } from '@/types/schema';

import { WebSocketClient } from '../WebSocketClient';
import { useWebSocketClientTestInterceptor, WebSocketClientTestSchema as Schema } from './utils';

describe('WebSocketClient > Messaging', () => {
  const { baseURL, interceptor, cleanUpTest } = useWebSocketClientTestInterceptor();

  let webSocketClient: WebSocketClient<Schema> | undefined;

  afterEach(async () => {
    await cleanUpTest(webSocketClient);
    webSocketClient = undefined;
  });

  it('should throw an invalid state error if sending before opened', () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);
    expect(webSocketClient.readyState).toBe(webSocketClient.CONNECTING);

    expect(() => {
      webSocketClient!.send(JSON.stringify({ type: 'message', data: 'test' }));
    }).toThrow(new DOMException('Still in CONNECTING state.', 'InvalidStateError'));
  });

  it('should throw an invalid state error if sending while connecting', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    let readyStateWhileSending: WebSocketClient.ReadyState | undefined;
    let sendError: unknown;

    // The interceptor decides the connection before finishing its handshake, so the client is still connecting.
    await interceptor.connection().respond(() => {
      readyStateWhileSending = webSocketClient!.readyState;

      try {
        webSocketClient!.send(JSON.stringify({ type: 'message', data: 'test' }));
      } catch (error) {
        sendError = error;
      }

      return { action: 'accept' };
    });

    await webSocketClient.open();

    expect(readyStateWhileSending).toBe(webSocketClient.CONNECTING);
    expect(sendError).toBeInstanceOf(DOMException);
    expect(sendError).toHaveProperty('name', 'InvalidStateError');
  });

  it('should not throw if sending while closing', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);
    await webSocketClient.open();

    const closePromise = webSocketClient.close();
    expect(webSocketClient.readyState).toBe(webSocketClient.CLOSING);

    expect(() => {
      webSocketClient!.send(JSON.stringify({ type: 'message', data: 'test' }));
    }).not.toThrow();

    await closePromise;
  });

  it('should not throw if sending after closed before opened', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    await webSocketClient.close();

    expect(() => {
      webSocketClient!.send(JSON.stringify({ type: 'message', data: 'test' }));
    }).not.toThrow();
  });

  it('should send and receive messages', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    await interceptor
      .message()
      .with({ type: 'message' })
      .respond((message) => ({ type: 'message', data: `response: ${message.data}` }));

    const receivedMessages: WebSocketSchemaMessage<Schema>[] = [];

    webSocketClient.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);

      expectTypeOf(message).toEqualTypeOf<WebSocketSchemaMessage<Schema>>();
      expectTypeOf(message.type).toEqualTypeOf<'message' | 'count'>();
      expectTypeOf(message.data).toEqualTypeOf<string | number>();

      receivedMessages.push(message);
    });

    const messageListener = vi.fn<WebSocketClient.EventListener<WebSocketSchema, 'message'>>();
    webSocketClient.addEventListener('message', messageListener);

    await webSocketClient.open();
    webSocketClient.send(
      JSON.stringify({
        type: 'message',
        data: 'hello',
      }),
    );

    await waitFor(() => {
      expect(messageListener).toHaveBeenCalledTimes(1);
      expect(messageListener).toHaveBeenCalledWith(
        expect.objectContaining({
          data: JSON.stringify({
            type: 'message',
            data: 'response: hello',
          }),
        }),
      );
    });

    expect(receivedMessages).toEqual([{ type: 'message', data: 'response: hello' }]);
  });

  it('should send messages from an open listener', async () => {
    webSocketClient = new WebSocketClient<Schema>(baseURL);

    const serverMessageListener = vi.fn();
    await interceptor.message().effect(serverMessageListener);

    let readyStateWhileSending: WebSocketClient.ReadyState | undefined;

    webSocketClient.addEventListener('open', () => {
      readyStateWhileSending = webSocketClient!.readyState;
      webSocketClient!.send(JSON.stringify({ type: 'message', data: 'hello' }));
    });

    await webSocketClient.open();
    expect(readyStateWhileSending).toBe(webSocketClient.OPEN);

    await waitFor(() => {
      expect(serverMessageListener).toHaveBeenCalledTimes(1);
    });
    expect(serverMessageListener).toHaveBeenCalledWith({ type: 'message', data: 'hello' }, expect.anything());
  });
});
