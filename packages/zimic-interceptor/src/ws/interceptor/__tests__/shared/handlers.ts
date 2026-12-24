import { waitFor } from '@zimic/utils/time';
import { WebSocketClient, WebSocketSchema } from '@zimic/ws';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { usingIgnoredConsole } from '@tests/utils/console';
import { usingWebSocketInterceptor } from '@tests/utils/interceptors';
import { promiseIfRemote } from '@tests/utils/promises';
import {
  expectWebSocketAttemptToBeRefused,
  expectWebSocketConnectionToOpen,
  openWebSocketUntilSettled,
  usingWebSocketClient,
  waitForWebSocketClientMessage,
} from '@tests/utils/webSocket';

import {
  RuntimeSharedWebSocketInterceptorTestsOptions,
  WebSocketInterceptorOptionsWithoutProtocol,
  verifyUnhandledConnectionMessage,
  verifyUnhandledMessageWarning,
} from './utils';

type Message = { type: 'client'; index: number } | { type: 'server'; index: number };

type MessageSchema = WebSocketSchema<{
  '/': {
    message: Message;
  };
}>;

export function declareHandlerWebSocketInterceptorTests(options: RuntimeSharedWebSocketInterceptorTestsOptions) {
  const { platform, getBaseURL, getInterceptorOptions } = options;

  let baseURL: string;
  let interceptorOptions: WebSocketInterceptorOptionsWithoutProtocol;

  beforeEach(() => {
    baseURL = getBaseURL();
    interceptorOptions = getInterceptorOptions();
  });

  // No WebSocket counterpart for "should intercept requests with the handler of their method if a handler of another
  // method is declared later": WebSocket messages have no method.

  // No WebSocket counterpart for the HTTP method groups: WebSocket messages have no method.

  it('should support intercepting messages with a static response', async () => {
    await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (interceptor) => {
      await promiseIfRemote(interceptor.message().respond({ type: 'server', index: 1 }), interceptor);

      await usingWebSocketClient<MessageSchema>(baseURL, async (client) => {
        const messagePromise = waitForWebSocketClientMessage(client);

        client.send(JSON.stringify({ type: 'client', index: 1 }));

        await expect(messagePromise).resolves.toBe(JSON.stringify({ type: 'server', index: 1 }));
      });
    });
  });

  it('should support intercepting messages with a computed response', async () => {
    await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (interceptor) => {
      const responseFactory = vi.fn((message: Message) => ({ type: 'server' as const, index: message.index }));

      await promiseIfRemote(interceptor.message().respond(responseFactory), interceptor);

      await usingWebSocketClient<MessageSchema>(baseURL, async (client) => {
        const messagePromise = waitForWebSocketClientMessage(client);

        client.send(JSON.stringify({ type: 'client', index: 2 }));

        await expect(messagePromise).resolves.toBe(JSON.stringify({ type: 'server', index: 2 }));
        expect(responseFactory).toHaveBeenCalledTimes(1);
      });
    });
  });

  it('should log an error if a message is intercepted with a computed response and the handler throws', async () => {
    await usingWebSocketInterceptor<MessageSchema>(
      { ...interceptorOptions, onUnhandledMessage: { log: true } },
      async (interceptor) => {
        const error = new Error('An error occurred.');

        await promiseIfRemote(
          interceptor
            .message()
            .with({ type: 'client', index: 1 })
            .respond(() => {
              throw error;
            }),
          interceptor,
        );

        await promiseIfRemote(
          interceptor.message().with({ type: 'client', index: 2 }).respond({ type: 'server', index: 2 }),
          interceptor,
        );

        await usingWebSocketClient<MessageSchema>(baseURL, async (client) => {
          await usingIgnoredConsole(['error', 'warn'], async (console) => {
            const message: Message = { type: 'client', index: 1 };
            client.send(JSON.stringify(message));

            // The message logs the handler error and the unhandled message.
            await waitFor(() => {
              expect(console.warn).toHaveBeenCalledTimes(1);
            });

            expect(console.error).toHaveBeenCalledTimes(1);
            expect(console.error.mock.calls[0]).toEqual([error]);

            await verifyUnhandledMessageWarning(console.warn.mock.calls[0], {
              data: message,
              url: client.url,
              platform,
            });
          });

          const messagePromise = waitForWebSocketClientMessage(client);

          client.send(JSON.stringify({ type: 'client', index: 2 }));

          await expect(messagePromise).resolves.toBe(JSON.stringify({ type: 'server', index: 2 }));
        });
      },
    );
  });

  // No WebSocket counterparts for the HTTP cases intercepting requests having headers or search params: WebSocket
  // messages carry neither.

  // Unlike HTTP requests, a message needs no reply, so a handler without a registered response still intercepts it.
  it('should intercept messages without a registered response', async () => {
    await usingWebSocketInterceptor<MessageSchema>(
      { ...interceptorOptions, messageSaving: { enabled: true } },
      async (interceptor) => {
        const handler = await promiseIfRemote(
          interceptor.message().with({ type: 'client', index: 1 }).times(1),
          interceptor,
        );

        await promiseIfRemote(
          interceptor.message().with({ type: 'client', index: 2 }).respond({ type: 'server', index: 2 }),
          interceptor,
        );

        await usingWebSocketClient<MessageSchema>(baseURL, async (client) => {
          const firstMessagePromise = waitForWebSocketClientMessage(client);

          client.send(JSON.stringify({ type: 'client', index: 1 }));

          await waitFor(() => {
            expect(handler.messages).toHaveLength(1);
          });

          // Messages on a socket are delivered in order, so the probe response arriving first means that handling the
          // message without a registered response sent nothing.
          client.send(JSON.stringify({ type: 'client', index: 2 }));

          await expect(firstMessagePromise).resolves.toBe(JSON.stringify({ type: 'server', index: 2 }));

          await handler.checkTimes();
        });
      },
    );
  });

  it('should consider only the last declared response when intercepting messages', async () => {
    await usingWebSocketInterceptor<MessageSchema>(
      { ...interceptorOptions, messageSaving: { enabled: true } },
      async (interceptor) => {
        const handler = await promiseIfRemote(interceptor.message().respond({ type: 'server', index: 1 }), interceptor);

        await usingWebSocketClient<MessageSchema>(baseURL, async (client) => {
          let messagePromise = waitForWebSocketClientMessage(client);
          client.send(JSON.stringify({ type: 'client', index: 1 }));
          await expect(messagePromise).resolves.toBe(JSON.stringify({ type: 'server', index: 1 }));

          expect(handler.messages).toHaveLength(1);

          const otherHandler = await promiseIfRemote(
            interceptor.message().respond({ type: 'server', index: 2 }),
            interceptor,
          );

          expect(otherHandler.messages).toHaveLength(0);

          messagePromise = waitForWebSocketClientMessage(client);
          client.send(JSON.stringify({ type: 'client', index: 2 }));
          await expect(messagePromise).resolves.toBe(JSON.stringify({ type: 'server', index: 2 }));

          expect(handler.messages).toHaveLength(1);
          expect(otherHandler.messages).toHaveLength(1);
          expect(otherHandler.messages[0].data).toEqual({ type: 'client', index: 2 });
        });
      },
    );
  });

  // No WebSocket counterpart for the HTTP case about access-control headers in browsers: WebSocket handshakes do not
  // use CORS.

  it('should reply only to the sender of an intercepted message', async () => {
    await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (interceptor) => {
      await promiseIfRemote(
        interceptor.message().respond((message) => ({ type: 'server', index: message.index })),
        interceptor,
      );

      await usingWebSocketClient<MessageSchema>(baseURL, async (firstClient) => {
        await usingWebSocketClient<MessageSchema>(baseURL, async (secondClient) => {
          const firstMessagePromise = waitForWebSocketClientMessage(firstClient);
          const secondMessagePromise = waitForWebSocketClientMessage(secondClient);

          await waitFor(() => {
            expect(interceptor.clients).toHaveLength(2);
          });

          firstClient.send(JSON.stringify({ type: 'client', index: 1 }));

          await expect(firstMessagePromise).resolves.toBe(JSON.stringify({ type: 'server', index: 1 }));

          // Messages on a socket are delivered in order, so the second client receiving the response to its own message
          // first means that the response to the first client was not sent to it.
          secondClient.send(JSON.stringify({ type: 'client', index: 2 }));

          await expect(secondMessagePromise).resolves.toBe(JSON.stringify({ type: 'server', index: 2 }));
        });
      });
    });
  });

  describe('Connections', () => {
    it('should support intercepting connections with a static response', async () => {
      await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (interceptor) => {
        await promiseIfRemote(interceptor.connection().respond({ action: 'reject' }), interceptor);

        expectWebSocketAttemptToBeRefused(await openWebSocketUntilSettled(baseURL));

        expect(interceptor.clients).toHaveLength(0);
      });
    });

    it('should accept connections accepted by a connection handler', async () => {
      await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (interceptor) => {
        await promiseIfRemote(interceptor.connection().respond({ action: 'accept' }), interceptor);

        await expectWebSocketConnectionToOpen(baseURL);
      });
    });

    it('should log an error if a connection is intercepted with a computed response and the handler throws', async () => {
      const error = new Error('Response failed.');

      await usingWebSocketInterceptor<MessageSchema>(
        { ...interceptorOptions, onUnhandledConnection: { action: 'accept', log: true } },
        async (interceptor) => {
          await promiseIfRemote(
            interceptor.connection().respond(() => {
              throw error;
            }),
            interceptor,
          );

          await usingIgnoredConsole(['error', 'warn'], async (console) => {
            const { socket, eventTypes } = await openWebSocketUntilSettled(baseURL);
            socket.close();

            expect(eventTypes).toEqual(['open']);

            // The connection logs the handler error and the unhandled connection.
            expect(console.error).toHaveBeenCalledTimes(1);
            expect(console.error).toHaveBeenCalledWith(error);

            expect(console.warn).toHaveBeenCalledTimes(1);

            await verifyUnhandledConnectionMessage(console.warn.mock.calls[0], {
              url: socket.url,
              searchParams: {},
              protocols: [],
              type: 'accept',
            });
          });
        },
      );
    });

    // Unlike HTTP requests, a connection opens by default, so a handler without a registered response still intercepts
    // it.
    it('should intercept connections without a registered response', async () => {
      await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (interceptor) => {
        await promiseIfRemote(interceptor.connection().times(1), interceptor);

        await usingWebSocketClient<MessageSchema>(baseURL, async (client) => {
          expect(client.readyState).toBe(WebSocketClient.OPEN);

          await waitFor(() => {
            expect(interceptor.clients).toHaveLength(1);
          });

          const message = JSON.stringify({ type: 'server', index: 1 } satisfies Message);
          const messagePromise = waitForWebSocketClientMessage(client);
          interceptor.server.send(message);
          await expect(messagePromise).resolves.toBe(message);
        });

        await promiseIfRemote(interceptor.checkTimes(), interceptor);
      });
    });
  });
}
