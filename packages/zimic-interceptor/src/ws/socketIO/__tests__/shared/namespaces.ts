import { createPromiseWithResolvers } from '@zimic/utils/data';
import { waitFor } from '@zimic/utils/time';
import color from 'picocolors';
import { PacketType } from 'socket.io-parser';
import { beforeEach, describe, expect, it } from 'vitest';

import { formatValueToLog } from '@/utils/logging';
import { usingIgnoredConsole } from '@tests/utils/console';
import { usingWebSocketInterceptor } from '@tests/utils/interceptors';
import {
  usingSocket,
  usingSocketManager,
  waitForSocketConnection,
  waitForSocketDisconnection,
  waitForSocketManagerClose,
  waitForSocketManagerOpen,
} from '@tests/utils/socketIO';

import type { WebSocketInterceptorClient } from '../../../interceptor/types/messages';
import type { SocketIOProtocolOptions } from '../../types/options';
import {
  AnySchema,
  AnySocketIOInterceptor,
  createSocketIOInterceptorOptions,
  createSocketIOPollingInterceptor,
  getSocketIOBaseURL,
  getSocketIOTransportCases,
  SharedSocketIOProtocolTestsOptions,
  SocketIOPollingInterceptor,
  SocketIOTestInterceptor,
  SocketIOTestSavingOptions,
  usingSocketIONamespaceInterceptors,
} from './utils';

export function declareNamespacesSocketIOProtocolTests(options: SharedSocketIOProtocolTestsOptions) {
  const { type, getBaseURL: getServerBaseURL } = options;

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

  async function usingNamespaceInterceptors(
    savingOptions: SocketIOTestSavingOptions,
    callback: (rootInterceptor: AnySocketIOInterceptor, adminInterceptor: AnySocketIOInterceptor) => Promise<void>,
  ) {
    await usingSocketIONamespaceInterceptors({ type, baseURL, polling }, savingOptions, callback);
  }

  describe.each(getSocketIOTransportCases(options))('Transport: $transportName', ({ transportName, transports }) => {
    it('should handle each namespace with its own interceptor', async () => {
      await usingNamespaceInterceptors(
        { messageSaving: { enabled: true } },
        async (rootInterceptor, adminInterceptor) => {
          const rootHandler = await rootInterceptor
            .message()
            .with({ type: 'event' })
            .respond({ type: 'reply', data: 'root' });
          const adminHandler = await adminInterceptor
            .message()
            .with({ type: 'event' })
            .respond({ type: 'reply', data: 'admin' });

          await usingSocket(baseURL, { transports, nsp: '/admin' }, async (adminSocket) => {
            await waitForSocketConnection(adminSocket);

            const replyPromise = new Promise<string>((resolve) => {
              adminSocket.once('reply', resolve);
            });
            adminSocket.emit('event', 'data');

            expect(await replyPromise).toBe('admin');
            expect(adminHandler.messages).toHaveLength(1);
            expect(rootHandler.messages).toHaveLength(0);
          });
        },
      );
    });

    it('should list a client only in the interceptors of the namespaces it joined', async () => {
      await usingNamespaceInterceptors({}, async (rootInterceptor, adminInterceptor) => {
        await usingSocketManager(baseURL, { transports }, async (manager) => {
          await waitForSocketConnection(manager.socket('/'));

          expect(rootInterceptor.clients).toHaveLength(1);
          expect(adminInterceptor.clients).toHaveLength(0);

          await waitForSocketConnection(manager.socket('/admin'));

          expect(rootInterceptor.clients).toHaveLength(1);
          expect(adminInterceptor.clients).toHaveLength(1);
        });
      });
    });

    it('should run connection handlers only for the namespaces a client joined', async () => {
      await usingNamespaceInterceptors(
        { connectionSaving: { enabled: true } },
        async (rootInterceptor, adminInterceptor) => {
          const rootHandler = await rootInterceptor.connection().times(1);
          const adminHandler = await adminInterceptor.connection().times(1);

          await usingSocketManager(baseURL, { transports }, async (manager) => {
            await waitForSocketConnection(manager.socket('/'));

            expect(rootHandler.connections).toHaveLength(1);
            expect(adminHandler.connections).toHaveLength(0);

            await waitForSocketConnection(manager.socket('/admin'));

            expect(rootHandler.connections).toHaveLength(1);
            expect(adminHandler.connections).toHaveLength(1);
          });
        },
      );
    });

    it('should expose the auth of each namespace on its own client', async () => {
      const rootAuth = { token: 'root' };
      const adminAuth = { token: 'admin' };

      await usingNamespaceInterceptors({}, async (rootInterceptor, adminInterceptor) => {
        await usingSocketManager(baseURL, { transports }, async (manager) => {
          await Promise.all([
            waitForSocketConnection(manager.socket('/', { auth: rootAuth })),
            waitForSocketConnection(manager.socket('/admin', { auth: adminAuth })),
          ]);

          expect(rootInterceptor.clients[0].auth).toEqual(rootAuth);
          expect(adminInterceptor.clients[0].auth).toEqual(adminAuth);
        });
      });
    });

    it('should open one Engine.IO connection for the namespaces of a manager', async () => {
      await usingNamespaceInterceptors({}, async () => {
        await usingSocketManager(baseURL, { transports }, async (manager) => {
          let numberOfOpenPackets = 0;

          manager.engine.on('packet', (packet) => {
            if (packet.type === 'open') {
              numberOfOpenPackets++;
            }
          });

          await Promise.all([
            waitForSocketConnection(manager.socket('/')),
            waitForSocketConnection(manager.socket('/admin')),
          ]);

          expect(numberOfOpenPackets).toBe(1);
        });
      });
    });

    it('should remove only the client of the namespace a socket disconnects from', async () => {
      await usingNamespaceInterceptors(
        { messageSaving: { enabled: true } },
        async (rootInterceptor, adminInterceptor) => {
          const rootHandler = await rootInterceptor.message().with({ type: 'event' }).times(1);

          await usingSocketManager(baseURL, { transports }, async (manager) => {
            const rootSocket = manager.socket('/');
            const adminSocket = manager.socket('/admin');

            await Promise.all([waitForSocketConnection(rootSocket), waitForSocketConnection(adminSocket)]);

            adminSocket.disconnect();

            await waitFor(() => expect(adminInterceptor.clients).toHaveLength(0));
            expect(rootInterceptor.clients).toHaveLength(1);

            rootSocket.emit('event', 'data');
            await waitFor(() => expect(rootHandler.messages).toHaveLength(1));
          });
        },
      );
    });

    it('should keep other namespaces connected when the interceptor of one namespace is cleared', async () => {
      await usingNamespaceInterceptors(
        { messageSaving: { enabled: true } },
        async (rootInterceptor, adminInterceptor) => {
          const rootHandler = await rootInterceptor.message().with({ type: 'event' }).times(1);

          await usingSocketManager(baseURL, { transports }, async (manager) => {
            const rootSocket = manager.socket('/');
            const adminSocket = manager.socket('/admin');

            await Promise.all([waitForSocketConnection(rootSocket), waitForSocketConnection(adminSocket)]);

            const adminDisconnectionPromise = waitForSocketDisconnection(adminSocket);

            await adminInterceptor.clear();
            await adminDisconnectionPromise;

            expect(rootSocket.connected).toBe(true);

            rootSocket.emit('event', 'data');
            await waitFor(() => expect(rootHandler.messages).toHaveLength(1));
          });
        },
      );
    });

    it('should disconnect only the namespace whose interceptor is cleared while its connection is decided', async () => {
      const decisionStartedPromise = createPromiseWithResolvers<void>();
      const decisionReleasedPromise = createPromiseWithResolvers<void>();

      await usingNamespaceInterceptors({}, async (rootInterceptor, adminInterceptor) => {
        await adminInterceptor.connection().with(async () => {
          decisionStartedPromise.resolve();
          await decisionReleasedPromise;
          return true;
        });

        await usingSocketManager(baseURL, { transports }, async (manager) => {
          const rootSocket = manager.socket('/');
          await waitForSocketConnection(rootSocket);

          const receivedPackets: { nsp: string; type: PacketType }[] = [];
          manager.on('packet', (packet) => {
            receivedPackets.push({ nsp: packet.nsp, type: packet.type });
          });

          manager.socket('/admin');
          await decisionStartedPromise;

          await adminInterceptor.clear();
          decisionReleasedPromise.resolve();

          const markerPromise = new Promise<void>((resolve) => {
            rootSocket.once('marker', () => resolve());
          });
          rootInterceptor.server.send({ type: 'marker', data: 'root' });

          await markerPromise;

          // Packets arrive in order, so receiving the marker proves the admin namespace received nothing else before it.
          expect(receivedPackets.filter((packet) => packet.nsp === '/admin')).toEqual([
            { nsp: '/admin', type: PacketType.DISCONNECT },
          ]);
          expect(adminInterceptor.clients).toHaveLength(0);
          expect(rootSocket.connected).toBe(true);
        });
      });
    });

    it.each([
      { lifecycleAction: 'cleared', letGo: (interceptor: SocketIOTestInterceptor) => interceptor.clear() },
      { lifecycleAction: 'stopped', letGo: (interceptor: SocketIOTestInterceptor) => interceptor.stop() },
    ])(
      'should keep namespaces joined after the connection opened when the interceptor that held it is $lifecycleAction',
      async ({ letGo }) => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (rootInterceptor) => {
          await usingSocketManager(baseURL, { transports }, async (manager) => {
            const rootSocket = manager.socket('/');
            await waitForSocketConnection(rootSocket);

            // Started after the connection opened, so the root interceptor was its only holder when it connected.
            await usingWebSocketInterceptor<AnySchema>(
              getSocketIOInterceptorOptions({ namespace: '/admin' }, { messageSaving: { enabled: true } }),
              async (adminInterceptor) => {
                const adminHandler = await adminInterceptor.message().with({ type: 'event' }).times(1);

                const adminSocket = manager.socket('/admin');
                await waitForSocketConnection(adminSocket);

                const rootDisconnectionPromise = waitForSocketDisconnection(rootSocket);

                await letGo(rootInterceptor);
                await rootDisconnectionPromise;

                adminSocket.emit('event', 'data');
                await waitFor(() => expect(adminHandler.messages).toHaveLength(1));

                expect(adminSocket.connected).toBe(true);
              },
            );
          });
        });
      },
    );

    it('should disconnect only the namespace cleared after the connection opened when a socket joins it', async () => {
      await usingNamespaceInterceptors(
        { messageSaving: { enabled: true } },
        async (rootInterceptor, adminInterceptor) => {
          const rootHandler = await rootInterceptor.message().with({ type: 'event' }).times(1);

          // A manager without sockets opens its Engine.IO connection without joining any namespace.
          await usingSocketManager(baseURL, { transports }, async (manager) => {
            await waitForSocketManagerOpen(manager);

            await adminInterceptor.clear();

            const rootSocket = manager.socket('/');
            await waitForSocketConnection(rootSocket);

            const adminSocket = manager.socket('/admin');
            await waitForSocketDisconnection(adminSocket);

            expect(adminInterceptor.clients).toHaveLength(0);

            rootSocket.emit('event', 'data');
            await waitFor(() => expect(rootHandler.messages).toHaveLength(1));
            expect(rootSocket.connected).toBe(true);
          });
        },
      );
    });

    it('should connect a namespace cleared after the connection opened when a socket joins it again', async () => {
      await usingNamespaceInterceptors({}, async (_rootInterceptor, adminInterceptor) => {
        // A manager without sockets opens its Engine.IO connection without joining any namespace.
        await usingSocketManager(baseURL, { transports }, async (manager) => {
          await waitForSocketManagerOpen(manager);

          await adminInterceptor.clear();

          // The root namespace keeps the connection open after the admin one disconnects.
          const rootSocket = manager.socket('/');
          await waitForSocketConnection(rootSocket);

          const adminSocket = manager.socket('/admin');
          await waitForSocketDisconnection(adminSocket);

          adminSocket.connect();
          await waitForSocketConnection(adminSocket);

          expect(adminInterceptor.clients).toHaveLength(1);
        });
      });
    });

    it('should connect namespaces joined right after a namespace cleared after the connection opened', async () => {
      await usingNamespaceInterceptors({}, async (rootInterceptor, adminInterceptor) => {
        // A manager without sockets opens its Engine.IO connection without joining any namespace.
        await usingSocketManager(baseURL, { transports, reconnection: false }, async (manager) => {
          await waitForSocketManagerOpen(manager);

          await adminInterceptor.clear();

          const adminSocket = manager.socket('/admin');
          const adminDisconnectionPromise = waitForSocketDisconnection(adminSocket);

          const rootSocket = manager.socket('/');
          await waitForSocketConnection(rootSocket);
          await adminDisconnectionPromise;

          expect(rootSocket.connected).toBe(true);
          expect(rootInterceptor.clients).toHaveLength(1);
          expect(adminInterceptor.clients).toHaveLength(0);
        });
      });
    });

    it('should close connections that joined no namespace when the last interceptor stops', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        // A manager without sockets opens its Engine.IO connection without joining any namespace.
        await usingSocketManager(baseURL, { transports }, async (manager) => {
          await waitForSocketManagerOpen(manager);

          const closePromise = waitForSocketManagerClose(manager);

          await interceptor.stop();
          await closePromise;

          expect(manager.engine.readyState).toBe('closed');
        });
      });
    });

    it.each([
      {
        method: 'send',
        callRetainedClient: (client: WebSocketInterceptorClient<AnySchema>) => {
          client.send({ type: 'event', data: 'retained' });
        },
      },
      {
        method: 'close',
        callRetainedClient: (client: WebSocketInterceptorClient<AnySchema>) => {
          client.close();
        },
      },
    ])(
      'should ignore $method calls of a client retained after its interceptor is cleared',
      async ({ callRetainedClient }) => {
        await usingNamespaceInterceptors({}, async (_rootInterceptor, adminInterceptor) => {
          // The root namespace keeps the connection open after the admin namespace is cleared.
          await usingSocketManager(baseURL, { transports }, async (manager) => {
            const rootSocket = manager.socket('/');
            const adminSocket = manager.socket('/admin');

            await Promise.all([waitForSocketConnection(rootSocket), waitForSocketConnection(adminSocket)]);

            const retainedClient = adminInterceptor.clients[0];

            const adminDisconnectionPromise = waitForSocketDisconnection(adminSocket);

            await adminInterceptor.clear();
            await adminDisconnectionPromise;

            adminSocket.connect();
            await waitForSocketConnection(adminSocket);

            const receivedEventTypes: string[] = [];
            adminSocket.onAny((eventType: string) => receivedEventTypes.push(eventType));

            callRetainedClient(retainedClient);

            const markerPromise = new Promise<void>((resolve) => {
              adminSocket.once('marker', () => resolve());
            });
            adminInterceptor.server.send({ type: 'marker', data: 'admin' });

            await markerPromise;

            // Packets arrive in order, so receiving only the marker proves the retained client sent nothing.
            expect(receivedEventTypes).toEqual(['marker']);
            expect(adminSocket.connected).toBe(true);
          });
        });
      },
    );

    it('should fail with connect_error only the namespace whose connection handler rejects it', async () => {
      await usingNamespaceInterceptors({}, async (_rootInterceptor, adminInterceptor) => {
        await adminInterceptor.connection().respond({ action: 'reject' }).times(1);

        await usingSocketManager(baseURL, { transports }, async (manager) => {
          const rootSocket = manager.socket('/');
          const adminSocket = manager.socket('/admin');

          await Promise.all([
            expect(waitForSocketConnection(rootSocket)).resolves.toBeUndefined(),
            expect(waitForSocketConnection(adminSocket)).rejects.toThrow('Connection rejected'),
          ]);

          expect(adminInterceptor.clients).toHaveLength(0);
          expect(rootSocket.connected).toBe(true);
        });
      });
    });

    it('should accept new connections to a namespace after a rejection', async () => {
      await usingNamespaceInterceptors({}, async (_rootInterceptor, adminInterceptor) => {
        await adminInterceptor.connection().respond({ action: 'reject' }).times(1);

        await usingSocketManager(baseURL, { transports }, async (manager) => {
          // The connected root socket keeps the Engine.IO session open, so the admin socket reconnects in it.
          const rootSocket = manager.socket('/');
          await waitForSocketConnection(rootSocket);

          const adminSocket = manager.socket('/admin');
          await expect(waitForSocketConnection(adminSocket)).rejects.toThrow('Connection rejected');

          // The handler matches only once, so the new connection falls through and is accepted.
          adminSocket.disconnect();
          adminSocket.connect();
          await waitForSocketConnection(adminSocket);

          expect(adminSocket.connected).toBe(true);
          expect(adminInterceptor.clients).toHaveLength(1);
        });
      });
    });

    it('should fail with connect_error the connections to a namespace without an interceptor', async () => {
      await usingIgnoredConsole(['error'], async () => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
          await usingSocket(baseURL, { transports, nsp: '/unknown' }, async (socket) => {
            await expect(waitForSocketConnection(socket)).rejects.toThrow('Invalid namespace');
            expect(interceptor.clients).toHaveLength(0);
          });
        });
      });
    });

    it('should log an error for connections to a namespace without an interceptor', async () => {
      const namespace = '/unknown';
      const openingTransport = transportName === 'websocket' ? 'websocket' : 'polling';

      await usingIgnoredConsole(['error'], async (console) => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async () => {
          await usingSocket(baseURL, { transports, nsp: namespace }, async (socket) => {
            await expect(waitForSocketConnection(socket)).rejects.toThrow('Invalid namespace');

            await waitFor(() => {
              expect(console.error).toHaveBeenCalledTimes(1);
            });
          });
        });

        const loggedURL = new URL(console.error.mock.calls[0][2] as string);
        expect(`${loggedURL.origin}${loggedURL.pathname}`).toBe(`${baseURL}/`);

        // Polling clients add a random cache-busting parameter to the URL.
        const cacheBustingParameter = loggedURL.searchParams.get('t');
        const searchParams = {
          EIO: '4',
          transport: openingTransport,
          ...(openingTransport === 'polling' && { t: cacheBustingParameter }),
        };
        expect(Object.fromEntries(loggedURL.searchParams)).toEqual(searchParams);

        expect(console.error.mock.calls[0]).toEqual([
          color.cyan('[@zimic/interceptor]'),
          `Error: Socket.IO namespace connection was not handled and was ${color.red('rejected')}.\n\n `,
          loggedURL.href,
          '\n    Search params:',
          await formatValueToLog(searchParams),
          '\n    Namespace:',
          await formatValueToLog(namespace),
          '\n\nLearn more: https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections',
        ]);
      });
    });
  });
}
