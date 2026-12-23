import { createPromiseWithResolvers } from '@zimic/utils/data';
import { waitFor } from '@zimic/utils/time';
import type { Manager, ManagerOptions } from 'socket.io-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import WebSocketInterceptorStore from '@/ws/interceptor/WebSocketInterceptorStore';
import { usingIgnoredConsole } from '@tests/utils/console';
import {
  InterceptorServerEventMessage,
  usingHeldInterceptorWorkerMessages,
  usingWebSocketInterceptor,
} from '@tests/utils/interceptors';
import {
  usingSocket,
  usingSocketManager,
  waitForSocketConnection,
  waitForSocketDisconnection,
  waitForSocketManagerClose,
  waitForSocketManagerOpen,
} from '@tests/utils/socketIO';

import type { SocketIOProtocolOptions } from '../../types/options';
import {
  AnySchema,
  createSocketIOInterceptorOptions,
  createSocketIOPollingInterceptor,
  getSocketIOBaseURL,
  getSocketIOTransportCases,
  SharedSocketIOProtocolTestsOptions,
  SocketIOPollingInterceptor,
  SocketIOTestInterceptor,
  SocketIOTestSavingOptions,
  usingSharedSocketIONamespaceInterceptors,
  usingSocketIONamespaceInterceptors,
} from './utils';

const PING_INTERVAL = 25000;

export function declareClientsSocketIOProtocolTests(options: SharedSocketIOProtocolTestsOptions) {
  const { type, getBaseURL: getServerBaseURL, PollingTransport, WebSocketTransport } = options;

  const store = new WebSocketInterceptorStore();

  let baseURL: string;
  let polling: SocketIOPollingInterceptor;

  beforeEach(() => {
    baseURL = getSocketIOBaseURL(getServerBaseURL());
    polling = createSocketIOPollingInterceptor(type, baseURL);
  });

  function getSocketIOInterceptorOptions(
    protocolOptions?: SocketIOProtocolOptions,
    savingOptions?: SocketIOTestSavingOptions,
  ) {
    return createSocketIOInterceptorOptions({ type, baseURL, polling }, protocolOptions, savingOptions);
  }

  // `socket.io-client` hangs until its ping timeout if its upgrading WebSocket closes, so tests let go only after it.
  async function waitForSocketTransportUpgrade(manager: Manager, transports: ManagerOptions['transports']) {
    if (transports?.some((transport) => transport === WebSocketTransport)) {
      await waitFor(() => expect(manager.engine.transport.name).toBe('websocket'));
    }
  }

  // Local interceptors receive connections in the same process, so a connection sent before a clear cannot arrive after
  // it. Only connections sent over WebSocket are checked, because polling requests reach the server through another
  // worker connection.
  if (type === 'remote') {
    it('should not intercept connections with a handler cleared and redeclared after they were sent', async () => {
      // Clients send their namespace connection in the first message after the WebSocket handshake.
      function isClientMessage(message: InterceptorServerEventMessage) {
        return message.channel === 'interceptors/ws/messages/handle';
      }

      await usingHeldInterceptorWorkerMessages(isClientMessage, async (messages) => {
        await usingWebSocketInterceptor<AnySchema>(
          getSocketIOInterceptorOptions({}, { connectionSaving: { enabled: true } }),
          async (interceptor) => {
            const olderHandler = await interceptor.connection().respond({ action: 'accept' });
            const handler = await interceptor.connection().respond({ action: 'accept' });

            await usingSocket(baseURL, { transports: [WebSocketTransport] }, async (socket) => {
              const connectionPromise = waitForSocketConnection(socket);
              await messages.heldPromise;

              await handler.clear().respond({ action: 'accept' });

              messages.release();

              await connectionPromise;

              expect(handler.connections).toHaveLength(0);
              expect(olderHandler.connections).toHaveLength(1);
            });
          },
        );
      });
    });

    it('should not intercept connections sent before a clear with handlers declared after it', async () => {
      // The namespace connection of the root socket arrives in the same channel.
      function isAdminConnectionMessage(message: InterceptorServerEventMessage) {
        return message.channel === 'interceptors/ws/messages/handle' && message.data.data.data.includes('/admin');
      }

      await usingHeldInterceptorWorkerMessages(isAdminConnectionMessage, async (messages) => {
        await usingSocketIONamespaceInterceptors(
          { type, baseURL, polling },
          { connectionSaving: { enabled: true } },
          async (_rootInterceptor, adminInterceptor) => {
            await usingSocketManager(baseURL, { transports: [WebSocketTransport] }, async (manager) => {
              const rootSocket = manager.socket('/');
              await waitForSocketConnection(rootSocket);

              const adminSocket = manager.socket('/admin');
              await messages.heldPromise;

              await adminInterceptor.clear();
              const adminHandler = await adminInterceptor.connection().respond({ action: 'accept' });

              const adminDisconnectionPromise = waitForSocketDisconnection(adminSocket);
              messages.release();
              await adminDisconnectionPromise;

              expect(adminInterceptor.clients).toHaveLength(0);
              expect(adminHandler.connections).toHaveLength(0);
              expect(rootSocket.connected).toBe(true);
            });
          },
        );
      });
    });

    it('should intercept connections sent before another interceptor is cleared', async () => {
      // The namespace connection of the root socket arrives in the same channel.
      function isAdminConnectionMessage(message: InterceptorServerEventMessage) {
        return message.channel === 'interceptors/ws/messages/handle' && message.data.data.data.includes('/admin');
      }

      await usingHeldInterceptorWorkerMessages(isAdminConnectionMessage, async (messages) => {
        await usingSocketIONamespaceInterceptors(
          { type, baseURL, polling },
          { connectionSaving: { enabled: true } },
          async (_rootInterceptor, remainingInterceptor) => {
            const remainingHandler = await remainingInterceptor.connection().respond({ action: 'accept' });

            await usingWebSocketInterceptor<AnySchema>(
              getSocketIOInterceptorOptions({ namespace: '/admin' }),
              async (clearedInterceptor) => {
                await usingSocketManager(baseURL, { transports: [WebSocketTransport] }, async (manager) => {
                  // The connected root socket makes the clear apply to the connection still on its way, instead of to
                  // the first time a socket joins the namespace.
                  await waitForSocketConnection(manager.socket('/'));

                  const adminSocket = manager.socket('/admin');
                  const adminConnectionPromise = waitForSocketConnection(adminSocket);
                  await messages.heldPromise;

                  await clearedInterceptor.clear();

                  messages.release();
                  await adminConnectionPromise;

                  expect(remainingHandler.connections).toHaveLength(1);
                  expect(remainingInterceptor.clients).toHaveLength(1);
                  expect(clearedInterceptor.clients).toHaveLength(0);
                });
              },
            );
          },
        );
      });
    });

    it('should disconnect sockets when the last interceptor holding them is cleared if another one was cleared before their connection arrived', async () => {
      // The namespace connection of the root socket arrives in the same channel.
      function isAdminConnectionMessage(message: InterceptorServerEventMessage) {
        return message.channel === 'interceptors/ws/messages/handle' && message.data.data.data.includes('/admin');
      }

      await usingHeldInterceptorWorkerMessages(isAdminConnectionMessage, async (messages) => {
        await usingSocketIONamespaceInterceptors(
          { type, baseURL, polling },
          {},
          async (_rootInterceptor, remainingInterceptor) => {
            await usingWebSocketInterceptor<AnySchema>(
              getSocketIOInterceptorOptions({ namespace: '/admin' }),
              async (clearedInterceptor) => {
                await usingSocketManager(baseURL, { transports: [WebSocketTransport] }, async (manager) => {
                  // The connected root socket makes the clear apply to the connection still on its way, instead of to
                  // the first time a socket joins the namespace.
                  await waitForSocketConnection(manager.socket('/'));

                  const adminSocket = manager.socket('/admin');
                  const adminConnectionPromise = waitForSocketConnection(adminSocket);
                  await messages.heldPromise;

                  await clearedInterceptor.clear();

                  messages.release();
                  await adminConnectionPromise;

                  const adminDisconnectionPromise = waitForSocketDisconnection(adminSocket);
                  await remainingInterceptor.clear();
                  expect(await adminDisconnectionPromise).toBe('io server disconnect');
                });
              },
            );
          },
        );
      });
    });
  }

  describe.each(getSocketIOTransportCases(options))('Transport: $transportName', ({ transports }) => {
    it.each([
      { lifecycleAction: 'cleared', letGo: (interceptor: SocketIOTestInterceptor) => interceptor.clear() },
      { lifecycleAction: 'stopped', letGo: (interceptor: SocketIOTestInterceptor) => interceptor.stop() },
    ])(
      'should not list a client whose interceptor is $lifecycleAction while its connection is decided',
      async ({ letGo }) => {
        const decisionStartedPromise = createPromiseWithResolvers<void>();
        const decisionReleasedPromise = createPromiseWithResolvers<void>();

        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
          await interceptor.connection().with(async () => {
            decisionStartedPromise.resolve();
            await decisionReleasedPromise;
            return true;
          });

          await usingSocket(baseURL, { transports }, async (socket) => {
            await decisionStartedPromise;
            await waitForSocketTransportUpgrade(socket.io, transports);
            await letGo(interceptor);
            decisionReleasedPromise.resolve();
          });

          await interceptor.start();

          await usingSocket(baseURL, { transports }, async (nextSocket) => {
            await waitForSocketConnection(nextSocket);

            // The next connection opens after the decision of the first one ends, so only its client is listed.
            expect(interceptor.clients).toHaveLength(1);
          });
        });
      },
    );

    it.each([
      { lifecycleAction: 'cleared', letGo: (interceptor: SocketIOTestInterceptor) => interceptor.clear() },
      { lifecycleAction: 'stopped', letGo: (interceptor: SocketIOTestInterceptor) => interceptor.stop() },
    ])(
      'should close connections whose only namespace is $lifecycleAction while its connection is decided',
      async ({ letGo }) => {
        const decisionStartedPromise = createPromiseWithResolvers<void>();
        const decisionReleasedPromise = createPromiseWithResolvers<void>();

        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
          await interceptor.connection().with(async () => {
            decisionStartedPromise.resolve();
            await decisionReleasedPromise;
            return true;
          });

          await usingSocket(baseURL, { transports }, async (socket) => {
            const closePromise = waitForSocketManagerClose(socket.io);

            await decisionStartedPromise;
            await waitForSocketTransportUpgrade(socket.io, transports);
            await letGo(interceptor);
            decisionReleasedPromise.resolve();

            await closePromise;

            // A disconnected client closes its connection only after its pending packets are sent.
            await waitFor(() => expect(socket.io.engine.readyState).toBe('closed'));
          });
        });
      },
    );

    it('should close connections whose only namespace is cleared before they join it', async () => {
      await usingWebSocketInterceptor<AnySchema>(
        getSocketIOInterceptorOptions({}, { connectionSaving: { enabled: true } }),
        async (interceptor) => {
          // A manager without sockets opens its Engine.IO connection without joining any namespace.
          await usingSocketManager(baseURL, { transports }, async (manager) => {
            await waitForSocketManagerOpen(manager);
            await waitForSocketTransportUpgrade(manager, transports);

            await interceptor.clear();
            const handler = await interceptor.connection().respond({ action: 'accept' });

            const closePromise = waitForSocketManagerClose(manager);
            manager.socket('/');
            await closePromise;

            expect(interceptor.clients).toHaveLength(0);
            expect(handler.connections).toHaveLength(0);
          });
        },
      );
    });

    it('should connect sockets that disconnect and connect again while their connection is decided', async () => {
      const decisionStartedPromise = createPromiseWithResolvers<void>();
      const decisionReleasedPromise = createPromiseWithResolvers<void>();

      await usingSocketIONamespaceInterceptors(
        { type, baseURL, polling },
        {},
        async (rootInterceptor, adminInterceptor) => {
          await adminInterceptor.connection().with(async () => {
            decisionStartedPromise.resolve();
            await decisionReleasedPromise;
            return true;
          });

          const reconnectionOptions = { reconnection: true, reconnectionDelay: 1 };

          await usingSocketManager(baseURL, { transports, ...reconnectionOptions }, async (manager) => {
            // The root namespace keeps the connection open after the admin socket disconnects.
            const rootSocket = manager.socket('/');
            await waitForSocketConnection(rootSocket);
            await waitForSocketTransportUpgrade(manager, transports);

            const adminSocket = manager.socket('/admin');
            await decisionStartedPromise;

            const closePromise = waitForSocketManagerClose(manager);

            adminSocket.disconnect();
            adminSocket.connect();
            await closePromise;

            const reconnectionPromises = [waitForSocketConnection(rootSocket), waitForSocketConnection(adminSocket)];
            decisionReleasedPromise.resolve();
            await Promise.all(reconnectionPromises);

            expect(rootInterceptor.clients).toHaveLength(1);
            expect(adminInterceptor.clients).toHaveLength(1);
          });
        },
      );
    });

    it('should ping clients every ping interval', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });

      try {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async () => {
          await usingSocket(baseURL, { transports }, async (socket) => {
            await waitForSocketConnection(socket);

            const pingPromise = new Promise<void>((resolve) => {
              socket.io.once('ping', () => resolve());
            });

            vi.advanceTimersByTime(PING_INTERVAL);
            await pingPromise;

            expect(socket.connected).toBe(true);
          });
        });
      } finally {
        vi.useRealTimers();
      }
    });

    it('should remove the client of a socket that disconnects', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        await usingSocket(baseURL, { transports }, async (socket) => {
          await waitForSocketConnection(socket);
          expect(interceptor.clients).toHaveLength(1);

          socket.disconnect();

          await waitFor(() => expect(interceptor.clients).toHaveLength(0));
        });
      });
    });

    it('should remove the client of a connection closed without disconnecting its socket', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        await usingSocketManager(baseURL, { transports }, async (manager) => {
          const socket = manager.socket('/');
          await waitForSocketConnection(socket);
          await waitForSocketTransportUpgrade(manager, transports);
          expect(interceptor.clients).toHaveLength(1);

          manager.engine.close();

          await waitFor(() => expect(interceptor.clients).toHaveLength(0));
        });
      });
    });

    it('should remove the clients of a shared socket from every interceptor when its connection closes without a disconnect', async () => {
      await usingSharedSocketIONamespaceInterceptors(
        { type, baseURL, polling },
        {},
        async (olderInterceptor, newerInterceptor) => {
          await usingSocketManager(baseURL, { transports }, async (manager) => {
            const socket = manager.socket('/');
            await waitForSocketConnection(socket);
            await waitForSocketTransportUpgrade(manager, transports);
            expect(olderInterceptor.clients).toHaveLength(1);
            expect(newerInterceptor.clients).toHaveLength(1);

            manager.engine.close();

            await waitFor(() => {
              expect(olderInterceptor.clients).toHaveLength(0);
              expect(newerInterceptor.clients).toHaveLength(0);
            });
          });
        },
      );
    });

    it('should disconnect a socket when its client is closed', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        await usingSocket(baseURL, { transports }, async (socket) => {
          await waitForSocketConnection(socket);

          const disconnectionPromise = waitForSocketDisconnection(socket);

          interceptor.clients[0].close();
          await disconnectionPromise;

          await waitFor(() => expect(interceptor.clients).toHaveLength(0));
        });
      });
    });

    it.each([
      { lifecycleAction: 'cleared', letGo: (interceptor: SocketIOTestInterceptor) => interceptor.clear() },
      { lifecycleAction: 'stopped', letGo: (interceptor: SocketIOTestInterceptor) => interceptor.stop() },
    ])('should disconnect sockets when the interceptor is $lifecycleAction', async ({ letGo }) => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        await usingSocket(baseURL, { transports }, async (socket) => {
          await waitForSocketConnection(socket);
          await waitForSocketTransportUpgrade(socket.io, transports);

          const disconnectionPromise = waitForSocketDisconnection(socket);

          await letGo(interceptor);

          expect(await disconnectionPromise).toBe('io server disconnect');
          expect(interceptor.clients).toHaveLength(0);
        });
      });
    });

    it.each([
      { lifecycleAction: 'cleared', letGo: (interceptor: SocketIOTestInterceptor) => interceptor.clear() },
      { lifecycleAction: 'stopped', letGo: (interceptor: SocketIOTestInterceptor) => interceptor.stop() },
    ])(
      'should disconnect sockets shared with other interceptors after all of them are $lifecycleAction',
      async ({ letGo }) => {
        await usingSharedSocketIONamespaceInterceptors(
          { type, baseURL, polling },
          {},
          async (olderInterceptor, newerInterceptor) => {
            await usingSocket(baseURL, { transports }, async (socket) => {
              await waitForSocketConnection(socket);
              await waitForSocketTransportUpgrade(socket.io, transports);

              const disconnectionPromise = waitForSocketDisconnection(socket);

              await letGo(olderInterceptor);
              expect(newerInterceptor.clients).toHaveLength(1);

              await letGo(newerInterceptor);

              expect(await disconnectionPromise).toBe('io server disconnect');
              expect(olderInterceptor.clients).toHaveLength(0);
              expect(newerInterceptor.clients).toHaveLength(0);
            });
          },
        );
      },
    );
  });

  const pollingTransports: ManagerOptions['transports'] = [PollingTransport];

  it('should run connection effects with the polling client', async () => {
    await usingWebSocketInterceptor<AnySchema>(
      getSocketIOInterceptorOptions({}, { connectionSaving: { enabled: true } }),
      async (interceptor) => {
        const handler = await interceptor
          .connection()
          .effect((client) => client.send({ type: 'welcome', data: 'hello' }))
          .times(1);

        await usingSocket(baseURL, { transports: pollingTransports }, async (socket) => {
          const welcomePromise = new Promise<string>((resolve) => {
            socket.once('welcome', resolve);
          });

          await waitForSocketConnection(socket);

          expect(await welcomePromise).toBe('hello');
          expect(handler.connections).toHaveLength(1);
        });
      },
    );
  });

  // Only remote interceptors connect to an interceptor server, through which they serve WebSocket clients.
  if (type === 'remote') {
    it('should stop pinging WebSocket clients after the connection to the interceptor server drops', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });

      try {
        await usingIgnoredConsole(['warn', 'error'], async (console) => {
          await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async () => {
            await usingSocket(baseURL, { transports: [WebSocketTransport] }, async (socket) => {
              await waitForSocketConnection(socket);

              // No public path drops only the worker socket, as a crashed server or lost network does.
              const worker = store.getRemoteWorker(new URL(baseURL), { auth: undefined });
              // eslint-disable-next-line @typescript-eslint/dot-notation
              worker?.webSocketClient['socket']?.close();

              // The worker warns once it observes the server disconnection.
              await waitFor(() => expect(console.warn).toHaveBeenCalled());

              await vi.advanceTimersByTimeAsync(PING_INTERVAL);

              expect(console.error).not.toHaveBeenCalled();
            });
          });
        });
      } finally {
        vi.useRealTimers();
      }
    });
  }
}
