import { createPromiseWithResolvers } from '@zimic/utils/data';
import { waitFor, waitForNot } from '@zimic/utils/time';
import color from 'picocolors';
import { PacketType } from 'socket.io-parser';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
import type { UnhandledConnectionStrategy, UnhandledMessageStrategy } from '../../../interceptor/types/options';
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
  usingSharedSocketIONamespaceInterceptors,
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

  async function usingSharedNamespaceInterceptors(
    savingOptions: SocketIOTestSavingOptions,
    callback: (olderInterceptor: AnySocketIOInterceptor, newerInterceptor: AnySocketIOInterceptor) => Promise<void>,
  ) {
    await usingSharedSocketIONamespaceInterceptors({ type, baseURL, polling }, savingOptions, callback);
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

          // The decision may still be finishing when the marker arrives, so wait for no other packet after it.
          await waitForNot(() => {
            expect(receivedPackets.filter((packet) => packet.nsp === '/admin').length).toBeGreaterThan(1);
          });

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
      'should disconnect only the namespace whose interceptor is $lifecycleAction while computing its unhandled connection strategy',
      async ({ letGo }) => {
        const strategyStartedPromise = createPromiseWithResolvers<void>();
        const strategyReleasedPromise = createPromiseWithResolvers<void>();

        await usingNamespaceInterceptors({}, async (rootInterceptor, adminInterceptor) => {
          adminInterceptor.onUnhandledConnection = async () => {
            strategyStartedPromise.resolve();
            await strategyReleasedPromise;
            return { action: 'reject', log: false };
          };

          await usingSocketManager(baseURL, { transports }, async (manager) => {
            const rootSocket = manager.socket('/');
            await waitForSocketConnection(rootSocket);

            const receivedPackets: { nsp: string; type: PacketType }[] = [];
            manager.on('packet', (packet) => {
              receivedPackets.push({ nsp: packet.nsp, type: packet.type });
            });

            manager.socket('/admin');
            await strategyStartedPromise;

            await letGo(adminInterceptor);
            strategyReleasedPromise.resolve();

            const markerPromise = new Promise<void>((resolve) => {
              rootSocket.once('marker', () => resolve());
            });
            rootInterceptor.server.send({ type: 'marker', data: 'root' });

            await markerPromise;

            // The strategy may still be finishing when the marker arrives, so wait for no other packet after it.
            await waitForNot(() => {
              expect(receivedPackets.filter((packet) => packet.nsp === '/admin').length).toBeGreaterThan(1);
            });

            expect(receivedPackets.filter((packet) => packet.nsp === '/admin')).toEqual([
              { nsp: '/admin', type: PacketType.DISCONNECT },
            ]);
            expect(rootSocket.connected).toBe(true);
          });
        });
      },
    );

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

    it('should keep a socket connected to another interceptor when the one that rejected it before is cleared', async () => {
      await usingNamespaceInterceptors({}, async (_rootInterceptor, rejectingInterceptor) => {
        await rejectingInterceptor.connection().respond({ action: 'reject' }).times(1);

        await usingSocketManager(baseURL, { transports }, async (manager) => {
          // The connected root socket keeps the Engine.IO session open, so the admin socket reconnects in it.
          await waitForSocketConnection(manager.socket('/'));

          const adminSocket = manager.socket('/admin');
          await expect(waitForSocketConnection(adminSocket)).rejects.toThrow('Connection rejected');

          await usingWebSocketInterceptor<AnySchema>(
            getSocketIOInterceptorOptions({ namespace: '/admin' }),
            async (otherInterceptor) => {
              adminSocket.disconnect();
              adminSocket.connect();
              await waitForSocketConnection(adminSocket);

              await rejectingInterceptor.clear();
              expect(otherInterceptor.clients).toHaveLength(1);

              const markerPromise = new Promise<void>((resolve) => {
                adminSocket.once('marker', () => resolve());
              });
              otherInterceptor.server.send({ type: 'marker' });

              // Packets arrive in order, so receiving the marker proves that the socket was not disconnected before it.
              await markerPromise;
              expect(adminSocket.connected).toBe(true);
            },
          );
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

    it('should log an error for connections to a namespace without an interceptor even if the unhandled connection strategy disables logging', async () => {
      const onUnhandledConnection = vi
        .fn<UnhandledConnectionStrategy.DeclarationFactory>()
        .mockReturnValue({ action: 'accept', log: false });

      await usingIgnoredConsole(['error'], async (console) => {
        await usingWebSocketInterceptor<AnySchema>(
          { ...getSocketIOInterceptorOptions(), onUnhandledConnection },
          async () => {
            await usingSocket(baseURL, { transports, nsp: '/unknown' }, async (socket) => {
              await expect(waitForSocketConnection(socket)).rejects.toThrow('Invalid namespace');

              await waitFor(() => {
                expect(console.error).toHaveBeenCalledTimes(1);
              });
            });
          },
        );
      });

      expect(onUnhandledConnection).not.toHaveBeenCalled();
    });

    it('should log the namespace of each unhandled connection sharing an Engine.IO connection', async () => {
      await usingNamespaceInterceptors({}, async (rootInterceptor, adminInterceptor) => {
        rootInterceptor.onUnhandledConnection = { action: 'reject' };
        adminInterceptor.onUnhandledConnection = { action: 'reject' };

        await usingIgnoredConsole(['error'], async (console) => {
          await usingSocketManager(baseURL, { transports }, async (manager) => {
            await Promise.all([
              expect(waitForSocketConnection(manager.socket('/'))).rejects.toThrow('Connection rejected'),
              expect(waitForSocketConnection(manager.socket('/admin'))).rejects.toThrow('Connection rejected'),
            ]);
          });

          expect(console.error).toHaveBeenCalledTimes(2);

          const loggedNamespaces = console.error.mock.calls.map((logArguments) => {
            return logArguments[logArguments.indexOf('\n    Namespace:') + 1] as unknown;
          });

          expect(loggedNamespaces).toEqual(
            expect.arrayContaining([await formatValueToLog('/'), await formatValueToLog('/admin')]),
          );
        });
      });
    });

    describe('Shared namespaces', () => {
      it('should share namespace connections between running interceptors', async () => {
        await usingSharedNamespaceInterceptors({}, async (olderInterceptor, newerInterceptor) => {
          await usingSocket(baseURL, { transports }, async (socket) => {
            await waitForSocketConnection(socket);

            expect(olderInterceptor.clients).toHaveLength(1);
            expect(newerInterceptor.clients).toHaveLength(1);

            const receivedData: string[] = [];
            socket.on('event', (data: string) => receivedData.push(data));

            olderInterceptor.server.send({ type: 'event', data: 'older' });
            newerInterceptor.server.send({ type: 'event', data: 'newer' });

            await waitFor(() => expect(receivedData).toEqual(['older', 'newer']));
          });
        });
      });

      it.each([
        { slashedInterceptor: 'newer', olderSuffix: '', newerSuffix: '/' },
        { slashedInterceptor: 'older', olderSuffix: '/', newerSuffix: '' },
      ])(
        'should share namespace connections between interceptors whose base URLs differ by a trailing slash ($slashedInterceptor with slash)',
        async ({ olderSuffix, newerSuffix }) => {
          await usingWebSocketInterceptor<AnySchema>(
            { ...getSocketIOInterceptorOptions(), baseURL: `${baseURL}${olderSuffix}` },
            async (olderInterceptor) => {
              await usingWebSocketInterceptor<AnySchema>(
                { ...getSocketIOInterceptorOptions(), baseURL: `${baseURL}${newerSuffix}` },
                async (newerInterceptor) => {
                  await usingSocket(baseURL, { transports }, async (socket) => {
                    await waitForSocketConnection(socket);

                    expect(olderInterceptor.clients).toHaveLength(1);
                    expect(newerInterceptor.clients).toHaveLength(1);
                  });
                },
              );
            },
          );
        },
      );

      it('should intercept messages with an older interceptor if the handlers of the newer one do not match them', async () => {
        await usingSharedNamespaceInterceptors(
          { messageSaving: { enabled: true } },
          async (olderInterceptor, newerInterceptor) => {
            const olderHandler = await olderInterceptor.message().with({ type: 'join' });
            const newerHandler = await newerInterceptor.message().with({ type: 'leave' });

            await usingSocket(baseURL, { transports }, async (socket) => {
              await waitForSocketConnection(socket);

              socket.emit('join', 'data');

              await waitFor(() => expect(olderHandler.messages).toHaveLength(1));
              expect(newerHandler.messages).toHaveLength(0);
            });
          },
        );
      });

      it('should intercept connections with an older interceptor if the handlers of the newer one do not match them', async () => {
        await usingSharedNamespaceInterceptors(
          { connectionSaving: { enabled: true } },
          async (olderInterceptor, newerInterceptor) => {
            const auth = { token: 'older' };

            const olderHandler = await olderInterceptor.connection().with({ auth });
            const newerHandler = await newerInterceptor.connection().with({ auth: { token: 'newer' } });

            await usingSocket(baseURL, { transports, auth }, async (socket) => {
              await waitForSocketConnection(socket);

              expect(olderHandler.connections).toHaveLength(1);
              expect(newerHandler.connections).toHaveLength(0);
            });
          },
        );
      });

      it('should apply connection effects with the client of the interceptor whose handler accepts the connection', async () => {
        await usingSharedNamespaceInterceptors({}, async (_olderInterceptor, newerInterceptor) => {
          const effect = vi.fn();
          await newerInterceptor.connection().effect(effect);

          await usingSocket(baseURL, { transports }, async (socket) => {
            await waitForSocketConnection(socket);

            await waitFor(() => expect(effect).toHaveBeenCalledTimes(1));
            expect(effect.mock.calls[0][0]).toBe(newerInterceptor.clients[0]);
          });
        });
      });

      it('should intercept messages with the newest handler even if its interceptor started first', async () => {
        await usingSharedNamespaceInterceptors(
          { messageSaving: { enabled: true } },
          async (olderInterceptor, newerInterceptor) => {
            const olderHandler = await newerInterceptor.message().with({ type: 'event' });
            const newestHandler = await olderInterceptor.message().with({ type: 'event' });

            await usingSocket(baseURL, { transports }, async (socket) => {
              await waitForSocketConnection(socket);

              socket.emit('event', 'data');

              await waitFor(() => expect(newestHandler.messages).toHaveLength(1));
              expect(olderHandler.messages).toHaveLength(0);
            });
          },
        );
      });

      it('should apply the unhandled message strategy of the last started interceptor', async () => {
        const olderStrategy = vi.fn<UnhandledMessageStrategy.DeclarationFactory>();
        const newerStrategy = vi.fn(() => ({ log: false }));

        await usingSharedNamespaceInterceptors({}, async (olderInterceptor, newerInterceptor) => {
          olderInterceptor.onUnhandledMessage = olderStrategy;
          newerInterceptor.onUnhandledMessage = newerStrategy;

          await usingSocket(baseURL, { transports }, async (socket) => {
            await waitForSocketConnection(socket);

            socket.emit('event', 'data');

            await waitFor(() => expect(newerStrategy).toHaveBeenCalledTimes(1));
            expect(newerStrategy).toHaveBeenCalledWith({ type: 'event', data: 'data' });
            expect(olderStrategy).not.toHaveBeenCalled();
          });
        });
      });

      it('should apply the unhandled message strategy of the last started interceptor that was not cleared', async () => {
        const remainingStrategy = vi.fn(() => ({ log: false }));
        const clearedStrategy = vi.fn<UnhandledMessageStrategy.DeclarationFactory>();

        await usingSharedNamespaceInterceptors({}, async (remainingInterceptor, clearedInterceptor) => {
          remainingInterceptor.onUnhandledMessage = remainingStrategy;
          clearedInterceptor.onUnhandledMessage = clearedStrategy;

          await usingSocket(baseURL, { transports }, async (socket) => {
            await waitForSocketConnection(socket);

            await clearedInterceptor.clear();

            socket.emit('event', 'data');

            await waitFor(() => expect(remainingStrategy).toHaveBeenCalledTimes(1));
            expect(remainingStrategy).toHaveBeenCalledWith({ type: 'event', data: 'data' });
            expect(clearedStrategy).not.toHaveBeenCalled();
          });
        });
      });

      it('should apply the unhandled connection strategy of the last started interceptor', async () => {
        const olderStrategy = vi.fn<UnhandledConnectionStrategy.DeclarationFactory>();
        const newerStrategy = vi.fn<UnhandledConnectionStrategy.DeclarationFactory>(() => ({
          action: 'reject',
          log: false,
        }));

        await usingSharedNamespaceInterceptors({}, async (olderInterceptor, newerInterceptor) => {
          olderInterceptor.onUnhandledConnection = olderStrategy;
          newerInterceptor.onUnhandledConnection = newerStrategy;

          await usingSocket(baseURL, { transports }, async (socket) => {
            await expect(waitForSocketConnection(socket)).rejects.toThrow('Connection rejected');

            expect(newerStrategy).toHaveBeenCalledTimes(1);
            expect(olderStrategy).not.toHaveBeenCalled();
          });
        });
      });

      it('should apply the unhandled connection strategy of an older interceptor if the last started one is cleared while computing its strategy', async () => {
        const strategyStartedPromise = createPromiseWithResolvers<void>();
        const strategyReleasedPromise = createPromiseWithResolvers<void>();

        await usingSharedNamespaceInterceptors({}, async (olderInterceptor, newerInterceptor) => {
          olderInterceptor.onUnhandledConnection = { action: 'reject', log: false };
          newerInterceptor.onUnhandledConnection = async () => {
            strategyStartedPromise.resolve();
            await strategyReleasedPromise;
            return { action: 'accept' };
          };

          await usingSocket(baseURL, { transports }, async (socket) => {
            const connectionExpectation = expect(waitForSocketConnection(socket)).rejects.toThrow(
              'Connection rejected',
            );
            await strategyStartedPromise;

            await newerInterceptor.clear();
            strategyReleasedPromise.resolve();

            await connectionExpectation;
          });
        });
      });

      describe.each([
        { releasedName: 'older', releasedIndex: 0, remainingIndex: 1 },
        { releasedName: 'newer', releasedIndex: 1, remainingIndex: 0 },
      ])('Released interceptor: $releasedName', ({ releasedIndex, remainingIndex }) => {
        it.each([
          { lifecycleAction: 'cleared', letGo: (interceptor: SocketIOTestInterceptor) => interceptor.clear() },
          { lifecycleAction: 'stopped', letGo: (interceptor: SocketIOTestInterceptor) => interceptor.stop() },
        ])(
          'should keep namespace connections shared with another interceptor open after $lifecycleAction',
          async ({ letGo }) => {
            await usingSharedNamespaceInterceptors({ messageSaving: { enabled: true } }, async (...interceptors) => {
              const releasedInterceptor = interceptors[releasedIndex];
              const remainingInterceptor = interceptors[remainingIndex];

              const remainingHandler = await remainingInterceptor
                .message()
                .with({ type: 'event' })
                .respond({ type: 'reply', data: 'reply' });

              await usingSocket(baseURL, { transports }, async (socket) => {
                await waitForSocketConnection(socket);

                await letGo(releasedInterceptor);

                expect(releasedInterceptor.clients).toHaveLength(0);
                expect(remainingInterceptor.clients).toHaveLength(1);

                const replyPromise = new Promise<unknown>((resolve) => {
                  socket.once('reply', resolve);
                });
                socket.emit('event', 'data');

                expect(await replyPromise).toBe('reply');
                expect(remainingHandler.messages).toHaveLength(1);
                expect(socket.connected).toBe(true);
              });
            });
          },
        );

        it.each([
          { lifecycleAction: 'cleared', letGo: (interceptor: SocketIOTestInterceptor) => interceptor.clear() },
          { lifecycleAction: 'stopped', letGo: (interceptor: SocketIOTestInterceptor) => interceptor.stop() },
        ])(
          'should keep namespace connections open for the remaining interceptor if the other one is $lifecycleAction while a connection handler decides them',
          async ({ letGo }) => {
            const decisionStartedPromise = createPromiseWithResolvers<void>();
            const decisionReleasedPromise = createPromiseWithResolvers<void>();

            await usingSharedNamespaceInterceptors({}, async (...interceptors) => {
              const releasedInterceptor = interceptors[releasedIndex];
              const remainingInterceptor = interceptors[remainingIndex];

              // Declared first, so it would reject the connection if handlers were still tried after the release.
              await remainingInterceptor.connection().respond({ action: 'reject' });

              await releasedInterceptor.connection().with(async () => {
                decisionStartedPromise.resolve();
                await decisionReleasedPromise;
                return true;
              });

              await usingSocket(baseURL, { transports }, async (socket) => {
                const connectionPromise = waitForSocketConnection(socket);
                await decisionStartedPromise;

                await letGo(releasedInterceptor);
                decisionReleasedPromise.resolve();

                await connectionPromise;

                expect(remainingInterceptor.clients).toHaveLength(1);
                expect(releasedInterceptor.clients).toHaveLength(0);
              });
            });
          },
        );
      });

      it('should not share namespace connections with interceptors started after they open', async () => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (olderInterceptor) => {
          await usingSocket(baseURL, { transports }, async (socket) => {
            await waitForSocketConnection(socket);

            await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (newerInterceptor) => {
              expect(olderInterceptor.clients).toHaveLength(1);
              expect(newerInterceptor.clients).toHaveLength(0);

              await usingSocket(baseURL, { transports }, async (nextSocket) => {
                await waitForSocketConnection(nextSocket);

                expect(olderInterceptor.clients).toHaveLength(2);
                expect(newerInterceptor.clients).toHaveLength(1);
              });
            });
          });
        });
      });

      it('should keep sockets connected when an interceptor started after they connected is cleared', async () => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (olderInterceptor) => {
          await usingSocket(baseURL, { transports }, async (socket) => {
            await waitForSocketConnection(socket);

            await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (newerInterceptor) => {
              await newerInterceptor.clear();

              const markerPromise = new Promise<void>((resolve) => {
                socket.once('marker', () => resolve());
              });
              olderInterceptor.server.send({ type: 'marker' });

              // Packets arrive in order, so receiving the marker proves that the socket was not disconnected before it.
              await markerPromise;

              expect(socket.connected).toBe(true);
              expect(olderInterceptor.clients).toHaveLength(1);
            });
          });
        });
      });

      it('should remove the clients of a socket from every interceptor when one of them is closed', async () => {
        await usingSharedNamespaceInterceptors({}, async (olderInterceptor, newerInterceptor) => {
          await usingSocket(baseURL, { transports }, async (socket) => {
            await waitForSocketConnection(socket);

            const disconnectionPromise = waitForSocketDisconnection(socket);

            olderInterceptor.clients[0].close();

            expect(await disconnectionPromise).toBe('io server disconnect');
            expect(olderInterceptor.clients).toHaveLength(0);
            expect(newerInterceptor.clients).toHaveLength(0);
          });
        });
      });

      it('should not list a client in any interceptor if a connection handler rejects it', async () => {
        await usingSharedNamespaceInterceptors({}, async (olderInterceptor, newerInterceptor) => {
          await olderInterceptor.connection().respond({ action: 'reject' });

          await usingSocket(baseURL, { transports }, async (socket) => {
            await expect(waitForSocketConnection(socket)).rejects.toThrow('Connection rejected');

            expect(olderInterceptor.clients).toHaveLength(0);
            expect(newerInterceptor.clients).toHaveLength(0);
          });
        });
      });

      it('should not share namespace connections with an interceptor cleared before a socket joins', async () => {
        await usingSharedNamespaceInterceptors({}, async (remainingInterceptor, clearedInterceptor) => {
          // A manager without sockets opens its Engine.IO connection without joining any namespace.
          await usingSocketManager(baseURL, { transports }, async (manager) => {
            await waitForSocketManagerOpen(manager);

            await clearedInterceptor.clear();

            await waitForSocketConnection(manager.socket('/'));

            expect(remainingInterceptor.clients).toHaveLength(1);
            expect(clearedInterceptor.clients).toHaveLength(0);
          });
        });
      });

      it('should share a socket that joins again with an interceptor cleared before it first joined', async () => {
        await usingSharedNamespaceInterceptors({}, async (remainingInterceptor, clearedInterceptor) => {
          await usingWebSocketInterceptor<AnySchema>(
            getSocketIOInterceptorOptions({ namespace: '/admin' }),
            async () => {
              // A manager without sockets opens its Engine.IO connection without joining any namespace.
              await usingSocketManager(baseURL, { transports }, async (manager) => {
                await waitForSocketManagerOpen(manager);

                await clearedInterceptor.clear();

                const socket = manager.socket('/');
                await waitForSocketConnection(socket);
                expect(clearedInterceptor.clients).toHaveLength(0);

                // The admin namespace keeps the Engine.IO connection open after the socket disconnects.
                await waitForSocketConnection(manager.socket('/admin'));

                socket.disconnect();
                await waitFor(() => expect(remainingInterceptor.clients).toHaveLength(0));

                socket.connect();
                await waitForSocketConnection(socket);

                expect(remainingInterceptor.clients).toHaveLength(1);
                expect(clearedInterceptor.clients).toHaveLength(1);
              });
            },
          );
        });
      });

      // Local interceptors do not connect to an interceptor server, so they do not authenticate.
      if (type === 'remote') {
        it('should connect sockets to an interceptor using a newer authentication token after an interceptor using an older one starts later', async () => {
          const olderAuth = { token: 'older' };
          const newerAuth = { token: 'newer' };

          const olderPolling = createSocketIOPollingInterceptor(type, baseURL, olderAuth);
          const newerPolling = createSocketIOPollingInterceptor(type, baseURL, newerAuth);

          await usingWebSocketInterceptor<AnySchema>(
            { ...getSocketIOInterceptorOptions({ polling: olderPolling }), type, auth: olderAuth },
            async (firstOlderInterceptor) => {
              await usingWebSocketInterceptor<AnySchema>(
                { ...getSocketIOInterceptorOptions({ polling: newerPolling }), type, auth: newerAuth },
                async (newerInterceptor) => {
                  // Starting last does not move connections to a token that connected earlier.
                  await usingWebSocketInterceptor<AnySchema>(
                    { ...getSocketIOInterceptorOptions({ polling: olderPolling }), type, auth: olderAuth },
                    async (lastOlderInterceptor) => {
                      await usingSocket(baseURL, { transports }, async (socket) => {
                        await waitForSocketConnection(socket);

                        expect(newerInterceptor.clients).toHaveLength(1);
                        expect(firstOlderInterceptor.clients).toHaveLength(0);
                        expect(lastOlderInterceptor.clients).toHaveLength(0);
                      });
                    },
                  );
                },
              );
            },
          );
        });

        it('should fail with connect_error the connections to a namespace handled only by interceptors with an older authentication token', async () => {
          const olderAuth = { token: 'older' };
          const newerAuth = { token: 'newer' };

          const olderPolling = createSocketIOPollingInterceptor(type, baseURL, olderAuth);
          const newerPolling = createSocketIOPollingInterceptor(type, baseURL, newerAuth);

          await usingIgnoredConsole(['error'], async () => {
            await usingWebSocketInterceptor<AnySchema>(
              {
                ...getSocketIOInterceptorOptions({ namespace: '/admin', polling: olderPolling }),
                type,
                auth: olderAuth,
              },
              async (adminInterceptor) => {
                await usingWebSocketInterceptor<AnySchema>(
                  { ...getSocketIOInterceptorOptions({ polling: newerPolling }), type, auth: newerAuth },
                  async (rootInterceptor) => {
                    await usingSocket(baseURL, { transports, nsp: '/admin' }, async (socket) => {
                      await expect(waitForSocketConnection(socket)).rejects.toThrow('Invalid namespace');

                      expect(adminInterceptor.clients).toHaveLength(0);
                      expect(rootInterceptor.clients).toHaveLength(0);
                    });
                  },
                );
              },
            );
          });
        });
      }
    });
  });
}
