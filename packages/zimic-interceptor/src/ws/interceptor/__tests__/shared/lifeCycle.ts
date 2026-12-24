import { createPromiseWithResolvers } from '@zimic/utils/data';
import { waitFor, waitForNot } from '@zimic/utils/time';
import { WEB_SOCKET_CLOSE_CODES } from '@zimic/utils/ws';
import { WebSocketClient, WebSocketSchema } from '@zimic/ws';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import WebSocketInterceptorWorker from '@/ws/interceptorWorker/WebSocketInterceptorWorker';
import { usingIgnoredConsole } from '@tests/utils/console';
import {
  createInternalWebSocketInterceptor,
  usingHttpInterceptor,
  usingWebSocketInterceptor,
} from '@tests/utils/interceptors';
import { promiseIfRemote } from '@tests/utils/promises';
import {
  createBinaryMessage,
  expectWebSocketAttemptToBeRefused,
  expectWebSocketConnectionToBeRefused,
  expectWebSocketConnectionToOpen,
  openWebSocketUntilSettled,
  readBytes,
  usingWebSocketClient,
  waitForWebSocketClientClose,
  waitForWebSocketClientMessage,
} from '@tests/utils/webSocket';

import {
  LocalWebSocketConnectionHandler,
  SyncedRemoteWebSocketConnectionHandler,
} from '../../../connectionHandler/types/public';
import {
  LocalWebSocketMessageHandler,
  SyncedRemoteWebSocketMessageHandler,
} from '../../../messageHandler/types/public';
import NotRunningWebSocketInterceptorError from '../../errors/NotRunningWebSocketInterceptorError';
import { UnhandledConnectionStrategy, UnhandledMessageStrategy } from '../../types/options';
import WebSocketInterceptorStore from '../../WebSocketInterceptorStore';
import { RuntimeSharedWebSocketInterceptorTestsOptions, WebSocketInterceptorOptionsWithoutProtocol } from './utils';

type Message = { type: 'client'; index: number } | { type: 'server'; index: number };

type MessageSchema = WebSocketSchema<{
  '/': {
    message: Message;
  };
}>;
type BinaryMessageSchema = WebSocketSchema<{
  '/': {
    message: ArrayBuffer;
  };
}>;

export function declareLifeCycleWebSocketInterceptorTests(options: RuntimeSharedWebSocketInterceptorTestsOptions) {
  const { platform, type, getBaseURL, getInterceptorOptions, startServer, stopServer } = options;

  const store = new WebSocketInterceptorStore();

  // Local HTTP interceptors reject unhandled requests under their base URL, so one sharing the origin of the interceptor
  // server would reject the WebSocket handshakes with it.
  const httpBaseURL = 'http://localhost:3000';

  let baseURL: string;
  let interceptorOptions: WebSocketInterceptorOptionsWithoutProtocol;

  beforeEach(() => {
    baseURL = getBaseURL();
    interceptorOptions = getInterceptorOptions();
  });

  it('should ignore all handlers after restarted when intercepting messages', async () => {
    await usingWebSocketInterceptor<MessageSchema>(
      { ...interceptorOptions, messageSaving: { enabled: true } },
      async (interceptor) => {
        const handler = await promiseIfRemote(interceptor.message().respond({ type: 'server', index: 1 }), interceptor);
        expect(handler.messages).toHaveLength(0);

        await usingWebSocketClient<MessageSchema>(baseURL, async (client) => {
          const messagePromise = waitForWebSocketClientMessage(client);
          client.send(JSON.stringify({ type: 'client', index: 1 }));
          await expect(messagePromise).resolves.toBe(JSON.stringify({ type: 'server', index: 1 }));
        });

        expect(handler.messages).toHaveLength(1);

        expect(interceptor.isRunning).toBe(true);
        await interceptor.stop();
        expect(interceptor.isRunning).toBe(false);

        expect(handler.messages).toHaveLength(0);

        await interceptor.start();
        expect(interceptor.isRunning).toBe(true);

        await promiseIfRemote(
          interceptor.message().with({ type: 'client', index: 0 }).respond({ type: 'server', index: 0 }),
          interceptor,
        );

        await usingWebSocketClient<MessageSchema>(baseURL, async (client) => {
          const probeResponse = waitForWebSocketClientMessage(client);

          client.send(JSON.stringify({ type: 'client', index: 2 }));

          // Messages on a socket are delivered in order, so the probe response arriving first means that the handler
          // declared before the restart sent no response.
          client.send(JSON.stringify({ type: 'client', index: 0 }));

          await expect(probeResponse).resolves.toBe(JSON.stringify({ type: 'server', index: 0 }));
        });

        expect(handler.messages).toHaveLength(0);
      },
    );
  });

  it('should ignore all handlers after restarted when intercepting messages, even if another interceptor is still running', async () => {
    await usingWebSocketInterceptor<MessageSchema>(
      { ...interceptorOptions, messageSaving: { enabled: true } },
      async (interceptor) => {
        const handler = await promiseIfRemote(interceptor.message().respond({ type: 'server', index: 1 }), interceptor);
        expect(handler.messages).toHaveLength(0);

        await usingWebSocketClient<MessageSchema>(baseURL, async (client) => {
          const messagePromise = waitForWebSocketClientMessage(client);
          client.send(JSON.stringify({ type: 'client', index: 1 }));
          await expect(messagePromise).resolves.toBe(JSON.stringify({ type: 'server', index: 1 }));
        });

        expect(handler.messages).toHaveLength(1);

        await usingWebSocketInterceptor<MessageSchema>(
          { ...interceptorOptions, baseURL: `${baseURL}/other` },
          async (otherInterceptor) => {
            expect(interceptor.isRunning).toBe(true);
            expect(otherInterceptor.isRunning).toBe(true);

            await interceptor.stop();
            expect(interceptor.isRunning).toBe(false);
            expect(otherInterceptor.isRunning).toBe(true);

            expect(handler.messages).toHaveLength(0);

            await interceptor.start();
            expect(interceptor.isRunning).toBe(true);
            expect(otherInterceptor.isRunning).toBe(true);

            await promiseIfRemote(
              interceptor.message().with({ type: 'client', index: 0 }).respond({ type: 'server', index: 0 }),
              interceptor,
            );

            await usingWebSocketClient<MessageSchema>(baseURL, async (client) => {
              const probeResponse = waitForWebSocketClientMessage(client);

              client.send(JSON.stringify({ type: 'client', index: 2 }));

              // Messages on a socket are delivered in order, so the probe response arriving first means that the
              // handler declared before the restart sent no response.
              client.send(JSON.stringify({ type: 'client', index: 0 }));

              await expect(probeResponse).resolves.toBe(JSON.stringify({ type: 'server', index: 0 }));
            });

            expect(handler.messages).toHaveLength(0);
          },
        );
      },
    );
  });

  it('should intercept messages with the newest handler if a restarted interceptor with the same base URL declares an older one', async () => {
    await usingWebSocketInterceptor<MessageSchema>(
      { ...interceptorOptions, messageSaving: { enabled: true } },
      async (interceptor) => {
        await usingWebSocketInterceptor<MessageSchema>(
          { ...interceptorOptions, messageSaving: { enabled: true } },
          async (otherInterceptor) => {
            await interceptor.stop();
            await interceptor.start();

            const handler = await promiseIfRemote(
              interceptor.message().respond({ type: 'server', index: 2 }),
              interceptor,
            );

            const otherHandler = await promiseIfRemote(
              otherInterceptor.message().respond({ type: 'server', index: 1 }),
              otherInterceptor,
            );

            await usingWebSocketClient<MessageSchema>(baseURL, async (client) => {
              const messagePromise = waitForWebSocketClientMessage(client);
              client.send(JSON.stringify({ type: 'client', index: 1 }));

              await expect(messagePromise).resolves.toBe(JSON.stringify({ type: 'server', index: 1 }));
            });

            expect(handler.messages).toHaveLength(0);
            expect(otherHandler.messages).toHaveLength(1);
          },
        );
      },
    );
  });

  it('should not log a warning when stopped', async () => {
    await usingIgnoredConsole(['warn'], async (console) => {
      await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (interceptor) => {
        await interceptor.stop();
        expect(interceptor.isRunning).toBe(false);
      });

      expect(console.warn).not.toHaveBeenCalled();
    });
  });

  it('should not add broadcast channel listeners', async () => {
    // Listeners of a shared channel are not observable publicly until enough of them leak for Node.js to log a warning.
    const addListenerSpy = vi.spyOn(BroadcastChannel.prototype, 'addEventListener');

    try {
      await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (interceptor) => {
        await usingWebSocketClient<MessageSchema>(baseURL, async () => {
          await waitFor(() => {
            expect(interceptor.clients).toHaveLength(1);
          });
        });
      });

      expect(addListenerSpy).not.toHaveBeenCalled();
    } finally {
      addListenerSpy.mockRestore();
    }
  });

  // Only remote interceptors connect to an interceptor server, and browser tests cannot stop their shared server.
  if (type === 'remote' && platform === 'node') {
    it('should log a warning once if the interceptor server stops while running', async () => {
      await usingIgnoredConsole(['warn'], async (console) => {
        // Interceptors with the same server share one connection, so they should log a single warning.
        await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async () => {
          await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async () => {
            await stopServer?.();

            try {
              await waitFor(() => {
                expect(console.warn).toHaveBeenCalledTimes(1);
              });

              expect(console.warn).toHaveBeenCalledWith(
                expect.stringContaining('[@zimic/interceptor]'),
                `Warning: The connection to the interceptor server ${new URL(baseURL).origin} was closed. ` +
                  'Restart your interceptors to reconnect.',
              );
            } finally {
              await startServer?.();
            }
          });
        });
      });
    });
  }

  it('should not handle messages from existing clients after stopped', async () => {
    await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (interceptor) => {
      await promiseIfRemote(interceptor.message().respond({ type: 'server', index: 1 }), interceptor);

      await usingWebSocketClient<MessageSchema>(baseURL, async (client) => {
        await waitFor(() => {
          expect(interceptor.clients).toHaveLength(1);
        });

        const closeEventPromise = waitForWebSocketClientClose(client);

        await interceptor.stop();
        expect(interceptor.clients).toHaveLength(0);

        const closeEvent = await closeEventPromise;
        expect(closeEvent.code).toBe(WEB_SOCKET_CLOSE_CODES.DEFAULT);

        const messageListener = vi.fn();
        client.addEventListener('message', messageListener);

        client.send(JSON.stringify({ type: 'client', index: 2 }));

        // A closed socket receives no further messages, so none can arrive after the close event.
        expect(messageListener).not.toHaveBeenCalled();

        expect(interceptor.clients).toHaveLength(0);
      });
    });
  });

  it('should not apply the unhandled message strategy after stopped while a message from a closed client is being handled', async () => {
    const restrictionStartedPromise = createPromiseWithResolvers<void>();
    const restrictionReleasedPromise = createPromiseWithResolvers<void>();

    const restriction = vi.fn(async () => {
      restrictionStartedPromise.resolve();
      await restrictionReleasedPromise;
      return false;
    });

    const onUnhandledMessage = vi.fn<UnhandledMessageStrategy.DeclarationFactory>(() => ({ log: false }));

    await usingWebSocketInterceptor<MessageSchema>(
      { ...interceptorOptions, onUnhandledMessage },
      async (interceptor) => {
        await promiseIfRemote(interceptor.message().with(restriction), interceptor);

        await usingWebSocketClient<MessageSchema>(baseURL, async (client) => {
          client.send(JSON.stringify({ type: 'client', index: 1 }));
          await restrictionStartedPromise;

          await client.close();
          await waitFor(() => {
            expect(interceptor.clients).toHaveLength(0);
          });
        });

        const stopPromise = interceptor.stop();
        restrictionReleasedPromise.resolve();
        await stopPromise;

        expect(restriction).toHaveBeenCalledTimes(1);

        await interceptor.start();

        // The message of the closed client finishes being handled once its restriction is released, so the strategy
        // being applied only to a message from a new client means that it was not applied to the first one.
        await usingWebSocketClient<MessageSchema>(baseURL, async (client) => {
          client.send(JSON.stringify({ type: 'client', index: 2 }));

          await waitFor(() => {
            expect(onUnhandledMessage).toHaveBeenCalled();
          });
          expect(onUnhandledMessage.mock.calls).toEqual([[{ type: 'client', index: 2 }]]);
        });
      },
    );
  });

  it('should apply the unhandled message strategy of an older interceptor if the last started one is stopped while messages are being handled', async () => {
    const restrictionStartedPromise = createPromiseWithResolvers<void>();
    const restrictionReleasedPromise = createPromiseWithResolvers<void>();

    const restriction = vi.fn(async () => {
      restrictionStartedPromise.resolve();
      await restrictionReleasedPromise;
      return false;
    });

    const onUnhandledMessage = vi.fn<UnhandledMessageStrategy.DeclarationFactory>(() => ({ log: false }));
    const otherOnUnhandledMessage = vi.fn<UnhandledMessageStrategy.DeclarationFactory>();

    await usingWebSocketInterceptor<MessageSchema>(
      { ...interceptorOptions, onUnhandledMessage },
      async (interceptor) => {
        await promiseIfRemote(interceptor.message().with(restriction), interceptor);

        await usingWebSocketInterceptor<MessageSchema>(
          { ...interceptorOptions, onUnhandledMessage: otherOnUnhandledMessage },
          async (otherInterceptor) => {
            await usingWebSocketClient<MessageSchema>(baseURL, async (client) => {
              await waitFor(() => {
                expect(interceptor.clients).toHaveLength(1);
                expect(otherInterceptor.clients).toHaveLength(1);
              });

              client.send(JSON.stringify({ type: 'client', index: 1 }));
              await restrictionStartedPromise;

              await otherInterceptor.stop();
              restrictionReleasedPromise.resolve();

              await waitFor(() => {
                expect(onUnhandledMessage).toHaveBeenCalledTimes(1);
              });

              expect(restriction).toHaveBeenCalledTimes(1);
              expect(otherOnUnhandledMessage).not.toHaveBeenCalled();
            });
          },
        );
      },
    );
  });

  it('should not accept connections opened while stopping', async () => {
    await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (stoppingInterceptor) => {
      await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (otherInterceptor) => {
        const worker: WebSocketInterceptorWorker | undefined =
          type === 'local' ? store.localWorker : store.getRemoteWorker(new URL(baseURL), { auth: undefined });
        expect(worker).toBeDefined();

        const clearStartedPromise = createPromiseWithResolvers<void>();
        const clearGatePromise = createPromiseWithResolvers<void>();

        // No public path holds a stop while it is pending, so the worker clear of the stop is held after it completes.
        const originalClearHandlers = worker!.clearHandlers.bind(worker);

        vi.spyOn(worker!, 'clearHandlers').mockImplementationOnce(async (options) => {
          await originalClearHandlers(options);
          clearStartedPromise.resolve();
          await clearGatePromise;
        });

        const stopPromise = stoppingInterceptor.stop();

        try {
          await clearStartedPromise;

          await usingWebSocketClient<MessageSchema>(baseURL, async () => {
            // Every holder receives a connection in the same pass, so the other interceptor listing the client means
            // that the stopping interceptor already let it go.
            await waitFor(() => {
              expect(otherInterceptor.clients).toHaveLength(1);
            });

            expect(stoppingInterceptor.clients).toHaveLength(0);
          });
        } finally {
          clearGatePromise.resolve();
          await stopPromise;
        }

        expect(stoppingInterceptor.isRunning).toBe(false);
      });
    });
  });

  it('should keep connections shared with another interceptor open after stopped', async () => {
    await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (firstInterceptor) => {
      await promiseIfRemote(firstInterceptor.message().respond({ type: 'server', index: 1 }), firstInterceptor);

      await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (secondInterceptor) => {
        await promiseIfRemote(secondInterceptor.message().respond({ type: 'server', index: 2 }), secondInterceptor);

        await usingWebSocketClient<MessageSchema>(baseURL, async (client) => {
          await waitFor(() => {
            expect(firstInterceptor.clients).toHaveLength(1);
            expect(secondInterceptor.clients).toHaveLength(1);
          });

          await secondInterceptor.stop();

          expect(secondInterceptor.clients).toHaveLength(0);
          expect(firstInterceptor.clients).toHaveLength(1);
          expect(client.readyState).toBe(WebSocketClient.OPEN);

          const handledMessagePromise = waitForWebSocketClientMessage(client);
          client.send(JSON.stringify({ type: 'client', index: 1 }));
          await expect(handledMessagePromise).resolves.toBe(JSON.stringify({ type: 'server', index: 1 }));

          const sentMessage = JSON.stringify({ type: 'server', index: 3 } satisfies Message);

          const sentMessagePromise = waitForWebSocketClientMessage(client);
          firstInterceptor.server.send(sentMessage);
          await expect(sentMessagePromise).resolves.toBe(sentMessage);
        });
      });
    });
  });

  it('should close connections shared with other interceptors after all of them are stopped', async () => {
    await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (firstInterceptor) => {
      await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (secondInterceptor) => {
        await usingWebSocketClient<MessageSchema>(baseURL, async (client) => {
          await waitFor(() => {
            expect(firstInterceptor.clients).toHaveLength(1);
            expect(secondInterceptor.clients).toHaveLength(1);
          });

          const closeEventPromise = waitForWebSocketClientClose(client);

          await secondInterceptor.stop();
          expect(client.readyState).toBe(WebSocketClient.OPEN);

          await firstInterceptor.stop();

          const closeEvent = await closeEventPromise;
          expect(closeEvent.code).toBe(WEB_SOCKET_CLOSE_CODES.DEFAULT);
          expect(firstInterceptor.clients).toHaveLength(0);
          expect(secondInterceptor.clients).toHaveLength(0);
        });
      });
    });
  });

  it('should apply the binary type set after open to intercepted messages after a local interceptor is stopped', async () => {
    await usingWebSocketInterceptor<BinaryMessageSchema>({ type: 'local', baseURL }, (localInterceptor) => {
      expect(localInterceptor.isRunning).toBe(true);
    });

    await usingWebSocketInterceptor<BinaryMessageSchema>(interceptorOptions, async (interceptor) => {
      await promiseIfRemote(interceptor.message().respond(createBinaryMessage(0x00, 0xff)), interceptor);

      await usingWebSocketClient<BinaryMessageSchema>(baseURL, async (client) => {
        expect(client.readyState).toBe(WebSocketClient.OPEN);
        client.binaryType = 'arraybuffer';

        const messagePromise = waitForWebSocketClientMessage(client);
        client.send(createBinaryMessage(0xff, 0x00));

        const message = await messagePromise;
        expect(message).toBeInstanceOf(ArrayBuffer);
        expect(await readBytes(message)).toEqual([0x00, 0xff]);
      });
    });
  });

  it('should apply the binary type set after open to intercepted messages while a restarted local HTTP interceptor is running', async () => {
    await usingHttpInterceptor({ type: 'local', baseURL: httpBaseURL }, async (httpInterceptor) => {
      await httpInterceptor.stop();
      await httpInterceptor.start();
      expect(httpInterceptor.isRunning).toBe(true);

      await usingWebSocketInterceptor<BinaryMessageSchema>(interceptorOptions, async (interceptor) => {
        await promiseIfRemote(interceptor.message().respond(createBinaryMessage(0x00, 0xff)), interceptor);

        await usingWebSocketClient<BinaryMessageSchema>(baseURL, async (client) => {
          expect(client.readyState).toBe(WebSocketClient.OPEN);
          client.binaryType = 'arraybuffer';

          const messagePromise = waitForWebSocketClientMessage(client);
          client.send(createBinaryMessage(0xff, 0x00));

          const message = await messagePromise;
          expect(message).toBeInstanceOf(ArrayBuffer);
          expect(await readBytes(message)).toEqual([0x00, 0xff]);
        });
      });
    });
  });

  // No WebSocket message counterpart for "should apply the unhandled connection strategy of an older interceptor if the
  // last started one is stopped while computing its strategy": a message strategy only decides whether to log.

  // No WebSocket message counterpart for "should close connections if their only interceptor is stopped while computing
  // its unhandled connection strategy": a message strategy does not decide whether the connection stays open.

  // No WebSocket message counterpart for "should not log unhandled connections if the interceptor server stops while
  // their strategy is being computed": a message log states no outcome that the server stopping could make false.

  it('should keep intercepting messages after a local HTTP interceptor is restarted', async () => {
    await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (interceptor) => {
      await promiseIfRemote(interceptor.message().respond({ type: 'server', index: 1 }), interceptor);

      await usingHttpInterceptor({ type: 'local', baseURL: httpBaseURL }, async (httpInterceptor) => {
        await httpInterceptor.stop();
        await httpInterceptor.start();
        expect(httpInterceptor.isRunning).toBe(true);

        await usingWebSocketClient<MessageSchema>(baseURL, async (client) => {
          const messagePromise = waitForWebSocketClientMessage(client);
          client.send(JSON.stringify({ type: 'client', index: 1 }));
          await expect(messagePromise).resolves.toBe(JSON.stringify({ type: 'server', index: 1 }));
        });
      });
    });
  });

  it('should throw an error when trying to create a message handler if not running', () => {
    const interceptor = createInternalWebSocketInterceptor<MessageSchema>(interceptorOptions);
    expect(interceptor.isRunning).toBe(false);

    expect(() => interceptor.message()).toThrow(new NotRunningWebSocketInterceptorError());
  });

  it('should throw an error when trying to create a message handler while stopping', async () => {
    await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (interceptor) => {
      const stopPromise = interceptor.stop();

      expect(() => interceptor.message()).toThrow(new NotRunningWebSocketInterceptorError());

      await stopPromise;
    });
  });

  it('should throw an error when trying to create a connection handler if not running', () => {
    const interceptor = createInternalWebSocketInterceptor<MessageSchema>(interceptorOptions);
    expect(interceptor.isRunning).toBe(false);

    expect(() => interceptor.connection()).toThrow(new NotRunningWebSocketInterceptorError());
  });

  it('should throw an error when trying to create a connection handler while stopping', async () => {
    await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (interceptor) => {
      const stopPromise = interceptor.stop();

      expect(() => interceptor.connection()).toThrow(new NotRunningWebSocketInterceptorError());

      await stopPromise;
    });
  });

  type DeclaredMessageHandler =
    LocalWebSocketMessageHandler<MessageSchema> | SyncedRemoteWebSocketMessageHandler<MessageSchema>;

  const redeclarations = [
    ['respond', (handler: DeclaredMessageHandler) => handler.respond({ type: 'server', index: 2 })],
    ['effect', (handler: DeclaredMessageHandler) => handler.effect(vi.fn())],
  ] as const;

  it.each(redeclarations)(
    'should throw an error when trying to redeclare a message handler while stopping (%s)',
    async (_method, redeclare) => {
      await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (interceptor) => {
        const handler = await promiseIfRemote(interceptor.message().respond({ type: 'server', index: 1 }), interceptor);

        const stopPromise = interceptor.stop();

        expect(() => redeclare(handler)).toThrow(new NotRunningWebSocketInterceptorError());

        await stopPromise;
      });
    },
  );

  it.each(redeclarations)(
    'should throw an error when trying to redeclare a message handler after stopped (%s)',
    async (_method, redeclare) => {
      await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (interceptor) => {
        const handler = await promiseIfRemote(interceptor.message().respond({ type: 'server', index: 1 }), interceptor);

        await interceptor.stop();

        expect(() => redeclare(handler)).toThrow(new NotRunningWebSocketInterceptorError());
      });
    },
  );

  describe('Connections', () => {
    it('should ignore all handlers after restarted when intercepting connections', async () => {
      await usingWebSocketInterceptor<MessageSchema>(
        { ...interceptorOptions, connectionSaving: { enabled: true } },
        async (interceptor) => {
          const handler = await promiseIfRemote(interceptor.connection().respond({ action: 'reject' }), interceptor);
          expect(handler.connections).toHaveLength(0);

          await expectWebSocketConnectionToBeRefused(baseURL);

          expect(handler.connections).toHaveLength(1);

          expect(interceptor.isRunning).toBe(true);
          await interceptor.stop();
          expect(interceptor.isRunning).toBe(false);

          expect(handler.connections).toHaveLength(0);

          await interceptor.start();
          expect(interceptor.isRunning).toBe(true);

          await expectWebSocketConnectionToOpen(baseURL);

          expect(handler.connections).toHaveLength(0);
        },
      );
    });

    it('should ignore all handlers after restarted when intercepting connections, even if another interceptor is still running', async () => {
      await usingWebSocketInterceptor<MessageSchema>(
        { ...interceptorOptions, connectionSaving: { enabled: true } },
        async (interceptor) => {
          const handler = await promiseIfRemote(interceptor.connection().respond({ action: 'reject' }), interceptor);
          expect(handler.connections).toHaveLength(0);

          await expectWebSocketConnectionToBeRefused(baseURL);

          expect(handler.connections).toHaveLength(1);

          await usingWebSocketInterceptor<MessageSchema>(
            { ...interceptorOptions, baseURL: `${baseURL}/other` },
            async (otherInterceptor) => {
              expect(interceptor.isRunning).toBe(true);
              expect(otherInterceptor.isRunning).toBe(true);

              await interceptor.stop();
              expect(interceptor.isRunning).toBe(false);
              expect(otherInterceptor.isRunning).toBe(true);

              expect(handler.connections).toHaveLength(0);

              await interceptor.start();
              expect(interceptor.isRunning).toBe(true);
              expect(otherInterceptor.isRunning).toBe(true);

              await expectWebSocketConnectionToOpen(baseURL);

              expect(handler.connections).toHaveLength(0);
            },
          );
        },
      );
    });

    it('should intercept connections with the newest handler if a restarted interceptor with the same base URL declares an older one', async () => {
      await usingWebSocketInterceptor<MessageSchema>(
        { ...interceptorOptions, connectionSaving: { enabled: true } },
        async (interceptor) => {
          await usingWebSocketInterceptor<MessageSchema>(
            { ...interceptorOptions, connectionSaving: { enabled: true } },
            async (otherInterceptor) => {
              await interceptor.stop();
              await interceptor.start();

              const handler = await promiseIfRemote(
                interceptor.connection().respond({ action: 'accept' }),
                interceptor,
              );

              const otherHandler = await promiseIfRemote(
                otherInterceptor.connection().respond({ action: 'reject' }),
                otherInterceptor,
              );

              await expectWebSocketConnectionToBeRefused(baseURL);

              expect(handler.connections).toHaveLength(0);
              expect(otherHandler.connections).toHaveLength(1);
            },
          );
        },
      );
    });

    // No WebSocket connection counterpart for "should not apply the unhandled message strategy after stopped while a
    // message from a closed client is being handled": no strategy applies to a connection closed by its client, which gets
    // no answer.

    it('should apply the unhandled connection strategy of an older interceptor if the last started one is stopped while connections are being handled', async () => {
      const restrictionStartedPromise = createPromiseWithResolvers<void>();
      const restrictionReleasedPromise = createPromiseWithResolvers<void>();

      const otherOnUnhandledConnection = vi.fn<UnhandledConnectionStrategy.DeclarationFactory>();

      await usingWebSocketInterceptor<MessageSchema>(
        { ...interceptorOptions, onUnhandledConnection: { action: 'reject', log: false } },
        async (interceptor) => {
          await promiseIfRemote(
            interceptor.connection().with(async () => {
              restrictionStartedPromise.resolve();
              await restrictionReleasedPromise;
              return false;
            }),
            interceptor,
          );

          await usingWebSocketInterceptor<MessageSchema>(
            { ...interceptorOptions, onUnhandledConnection: otherOnUnhandledConnection },
            async (otherInterceptor) => {
              const attemptPromise = openWebSocketUntilSettled(baseURL);
              await restrictionStartedPromise;

              await otherInterceptor.stop();
              restrictionReleasedPromise.resolve();

              expectWebSocketAttemptToBeRefused(await attemptPromise);
              expect(otherOnUnhandledConnection).not.toHaveBeenCalled();
            },
          );
        },
      );
    });

    it('should apply the unhandled connection strategy of an older interceptor if the last started one is stopped while computing its strategy', async () => {
      const strategyStartedPromise = createPromiseWithResolvers<void>();
      const strategyReleasedPromise = createPromiseWithResolvers<void>();

      await usingWebSocketInterceptor<MessageSchema>(
        { ...interceptorOptions, onUnhandledConnection: { action: 'reject', log: false } },
        async () => {
          await usingWebSocketInterceptor<MessageSchema>(
            {
              ...interceptorOptions,
              onUnhandledConnection: async () => {
                strategyStartedPromise.resolve();
                await strategyReleasedPromise;
                return { action: 'accept' };
              },
            },
            async (stoppedInterceptor) => {
              const attemptPromise = openWebSocketUntilSettled(baseURL);
              await strategyStartedPromise;

              await stoppedInterceptor.stop();
              strategyReleasedPromise.resolve();

              expectWebSocketAttemptToBeRefused(await attemptPromise);
            },
          );
        },
      );
    });

    it('should close connections if their only interceptor is stopped while computing its unhandled connection strategy', async () => {
      const strategyStartedPromise = createPromiseWithResolvers<void>();
      const strategyReleasedPromise = createPromiseWithResolvers<void>();

      const onUnhandledConnection = vi
        .fn<UnhandledConnectionStrategy.DeclarationFactory>(() => ({ action: 'accept' }))
        .mockImplementationOnce(async () => {
          strategyStartedPromise.resolve();
          await strategyReleasedPromise;
          return { action: 'reject', log: true };
        });

      await usingWebSocketInterceptor<MessageSchema>(
        { ...interceptorOptions, onUnhandledConnection },
        async (interceptor) => {
          await usingIgnoredConsole(['error'], async (console) => {
            const client = new WebSocketClient<MessageSchema, '/'>(baseURL);
            const closeEventPromise = waitForWebSocketClientClose(client);

            // The interceptor server completes the handshake of connections let go while they are decided and then closes
            // them, so only remote clients open before closing. The close event is the outcome in both modes.
            const openPromise = client.open().catch(() => undefined);

            try {
              await strategyStartedPromise;

              await interceptor.stop();
              strategyReleasedPromise.resolve();

              const closeEvent = await closeEventPromise;
              expect(closeEvent.code).toBe(WEB_SOCKET_CLOSE_CODES.DEFAULT);

              // The closed connection finishes being decided before the next one opens.
              await interceptor.start();
              await expectWebSocketConnectionToOpen(baseURL);

              expect(onUnhandledConnection).toHaveBeenCalledTimes(2);
              expect(console.error).not.toHaveBeenCalled();
            } finally {
              await openPromise;
              await client.close();
            }
          });
        },
      );
    });

    // Only remote interceptors connect to an interceptor server, and browser tests cannot stop their shared server.
    if (type === 'remote' && platform === 'node') {
      it('should not log unhandled connections if the interceptor server stops while their strategy is being computed', async () => {
        const strategyStartedPromise = createPromiseWithResolvers<void>();
        const strategyReleasedPromise = createPromiseWithResolvers<void>();

        await usingWebSocketInterceptor<MessageSchema>(
          {
            ...interceptorOptions,
            onUnhandledConnection: async () => {
              strategyStartedPromise.resolve();
              await strategyReleasedPromise;
              return { action: 'accept', log: true };
            },
          },
          async (interceptor) => {
            await usingIgnoredConsole(['warn'], async (console) => {
              const attemptPromise = openWebSocketUntilSettled(baseURL);
              await strategyStartedPromise;

              await stopServer?.();

              try {
                expectWebSocketAttemptToBeRefused(await attemptPromise);

                // The interceptor logs a warning when it detects that the server stopped.
                await waitFor(() => {
                  expect(console.warn).toHaveBeenCalledTimes(1);
                });

                strategyReleasedPromise.resolve();

                await waitForNot(() => {
                  expect(console.warn).toHaveBeenCalledTimes(2);
                });

                expect(interceptor.clients).toHaveLength(0);
              } finally {
                await startServer?.();
              }
            });
          },
        );
      });
    }

    type DeclaredConnectionHandler =
      LocalWebSocketConnectionHandler<MessageSchema> | SyncedRemoteWebSocketConnectionHandler<MessageSchema>;

    const connectionRedeclarations = [
      { method: 'respond', redeclare: (handler: DeclaredConnectionHandler) => handler.respond({ action: 'accept' }) },
      { method: 'effect', redeclare: (handler: DeclaredConnectionHandler) => handler.effect(vi.fn()) },
    ];

    it.each(connectionRedeclarations)(
      'should throw an error when trying to redeclare a connection handler while stopping ($method)',
      async ({ redeclare }) => {
        await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (interceptor) => {
          const handler = await promiseIfRemote(interceptor.connection().respond({ action: 'reject' }), interceptor);

          const stopPromise = interceptor.stop();

          expect(() => redeclare(handler)).toThrow(new NotRunningWebSocketInterceptorError());

          await stopPromise;
        });
      },
    );

    it.each(connectionRedeclarations)(
      'should throw an error when trying to redeclare a connection handler after stopped ($method)',
      async ({ redeclare }) => {
        await usingWebSocketInterceptor<MessageSchema>(interceptorOptions, async (interceptor) => {
          const handler = await promiseIfRemote(interceptor.connection().respond({ action: 'reject' }), interceptor);

          await interceptor.stop();

          expect(() => redeclare(handler)).toThrow(new NotRunningWebSocketInterceptorError());
        });
      },
    );
  });
}
