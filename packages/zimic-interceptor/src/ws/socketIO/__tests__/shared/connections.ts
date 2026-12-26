import { createPromiseWithResolvers } from '@zimic/utils/data';
import { waitFor } from '@zimic/utils/time';
import type { WebSocketSchema } from '@zimic/ws';
import color from 'picocolors';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { usingIgnoredConsole } from '@tests/utils/console';
import { usingWebSocketInterceptor } from '@tests/utils/interceptors';
import { usingSocket, waitForSocketConnection } from '@tests/utils/socketIO';
import { expectWebSocketTimesCheckError } from '@tests/utils/webSocket';

import { verifyUnhandledConnectionMessage } from '../../../interceptor/__tests__/shared/utils';
import type { UnhandledConnectionStrategy } from '../../../interceptor/types/options';
import type { SocketIOProtocolOptions } from '../../types/options';
import {
  AnySchema,
  createSocketIOInterceptorOptions,
  createSocketIOPollingInterceptor,
  getSocketIOBaseURL,
  getSocketIOTransportCases,
  SharedSocketIOProtocolTestsOptions,
  SocketIOPollingInterceptor,
  SocketIOTestSavingOptions,
} from './utils';

export function declareConnectionsSocketIOProtocolTests(options: SharedSocketIOProtocolTestsOptions) {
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

  describe.each(getSocketIOTransportCases(options))('Transport: $transportName', ({ transports }) => {
    const socketAuthCases = [
      { sentAuthDescription: 'an auth', sentAuth: { token: 'abc' }, exposedAuth: { token: 'abc' } },
      { sentAuthDescription: 'no auth', sentAuth: undefined, exposedAuth: {} },
    ];

    it.each(socketAuthCases)(
      'should expose the auth of a socket that sends $sentAuthDescription on its connection request',
      async ({ sentAuth, exposedAuth }) => {
        const receivedAuths: unknown[] = [];

        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
          await interceptor
            .connection()
            .with((request) => {
              receivedAuths.push(request.auth);
              return true;
            })
            .respond((request) => {
              receivedAuths.push(request.auth);
              return { action: 'accept' };
            })
            .effect((_client, request) => {
              receivedAuths.push(request.auth);
            });

          await usingSocket(baseURL, { transports, auth: sentAuth }, async (socket) => {
            await waitForSocketConnection(socket);

            await waitFor(() => expect(receivedAuths).toEqual([exposedAuth, exposedAuth, exposedAuth]));
          });
        });
      },
    );

    it.each(socketAuthCases)(
      'should expose the auth of a socket that sends $sentAuthDescription on its client',
      async ({ sentAuth, exposedAuth }) => {
        const effectClientAuthPromise = createPromiseWithResolvers<unknown>();

        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
          await interceptor.connection().effect((client) => {
            effectClientAuthPromise.resolve(client.auth);
          });

          await usingSocket(baseURL, { transports, auth: sentAuth }, async (socket) => {
            await waitForSocketConnection(socket);

            expect(await effectClientAuthPromise).toEqual(exposedAuth);
            expect(interceptor.clients[0].auth).toEqual(exposedAuth);
          });
        });
      },
    );

    it.each(socketAuthCases)(
      'should expose the auth of a socket that sends $sentAuthDescription to the unhandled connection factory',
      async ({ sentAuth, exposedAuth }) => {
        const onUnhandledConnection = vi.fn<UnhandledConnectionStrategy.DeclarationFactory>(() => ({
          action: 'accept',
        }));

        await usingWebSocketInterceptor<AnySchema>(
          { ...getSocketIOInterceptorOptions(), onUnhandledConnection },
          async () => {
            await usingSocket(baseURL, { transports, auth: sentAuth }, async (socket) => {
              await waitForSocketConnection(socket);

              expect(onUnhandledConnection).toHaveBeenCalledTimes(1);
              expect(onUnhandledConnection.mock.calls[0][0].auth).toEqual(exposedAuth);
            });
          },
        );
      },
    );

    it.each(socketAuthCases)(
      'should show an error with the auth of a socket that sends $sentAuthDescription if it is unhandled and rejected',
      async ({ sentAuth, exposedAuth }) => {
        await usingWebSocketInterceptor<AnySchema>(
          { ...getSocketIOInterceptorOptions(), onUnhandledConnection: { action: 'reject' } },
          async (interceptor) => {
            await usingIgnoredConsole(['error'], async (console) => {
              await usingSocket(baseURL, { transports, auth: sentAuth }, async (socket) => {
                await expect(waitForSocketConnection(socket)).rejects.toThrow('Connection rejected');
              });

              expect(interceptor.clients).toHaveLength(0);
              expect(console.error).toHaveBeenCalledTimes(1);

              // Polling clients add a random cache-busting parameter to the URL.
              const loggedURL = new URL(console.error.mock.calls[0][2] as string);
              expect(`${loggedURL.origin}${loggedURL.pathname}`).toBe(`${baseURL}/`);

              await verifyUnhandledConnectionMessage(console.error.mock.calls[0], {
                url: loggedURL.href,
                searchParams: Object.fromEntries(loggedURL.searchParams),
                protocols: [],
                auth: exposedAuth,
                namespace: '/',
                type: 'reject',
              });
            });
          },
        );
      },
    );

    it('should save the auth of a socket in the connections of its handler', async () => {
      const auth = { token: 'abc' };

      await usingWebSocketInterceptor<AnySchema>(
        getSocketIOInterceptorOptions({}, { connectionSaving: { enabled: true } }),
        async (interceptor) => {
          const handler = await interceptor.connection().times(1);

          await usingSocket(baseURL, { transports, auth }, async (socket) => {
            await waitForSocketConnection(socket);

            expect(handler.connections).toHaveLength(1);
            expect(handler.connections[0].auth).toEqual(auth);
          });
        },
      );
    });

    it.each([{ exact: true }])(
      'should match only specific connections if contains a declared response, a static auth restriction, and exact $exact',
      async ({ exact }) => {
        await usingWebSocketInterceptor<AnySchema>(
          getSocketIOInterceptorOptions({}, { connectionSaving: { enabled: true } }),
          async (interceptor) => {
            const handler = await interceptor
              .connection()
              .with({ auth: { token: 'abc' }, exact })
              .respond({ action: 'reject' });

            await usingSocket(baseURL, { transports, auth: { token: 'abc' } }, async (socket) => {
              await expect(waitForSocketConnection(socket)).rejects.toThrow('Connection rejected');
            });

            expect(handler.connections).toHaveLength(1);
            expect(handler.connections[0].auth).toEqual({ token: 'abc' });

            await usingSocket(baseURL, { transports, auth: { token: 'abc', user: 'u' } }, async (socket) => {
              await waitForSocketConnection(socket);
            });

            await usingSocket(baseURL, { transports, auth: { token: 'xyz' } }, async (socket) => {
              await waitForSocketConnection(socket);
            });

            await usingSocket(baseURL, { transports, auth: {} }, async (socket) => {
              await waitForSocketConnection(socket);
            });

            expect(handler.connections).toHaveLength(1);
          },
        );
      },
    );

    it.each([{ exact: false }, { exact: undefined }])(
      'should match only specific connections if contains a declared response, a static auth restriction, and exact $exact',
      async ({ exact }) => {
        await usingWebSocketInterceptor<AnySchema>(
          getSocketIOInterceptorOptions({}, { connectionSaving: { enabled: true } }),
          async (interceptor) => {
            const handler = await interceptor
              .connection()
              .with({ auth: { token: 'abc' }, exact })
              .respond({ action: 'reject' });

            await usingSocket(baseURL, { transports, auth: { token: 'abc' } }, async (socket) => {
              await expect(waitForSocketConnection(socket)).rejects.toThrow('Connection rejected');
            });

            await usingSocket(baseURL, { transports, auth: { token: 'abc', user: 'u' } }, async (socket) => {
              await expect(waitForSocketConnection(socket)).rejects.toThrow('Connection rejected');
            });

            expect(handler.connections.map((connection) => connection.auth)).toEqual([
              { token: 'abc' },
              { token: 'abc', user: 'u' },
            ]);

            await usingSocket(baseURL, { transports, auth: { token: 'xyz' } }, async (socket) => {
              await waitForSocketConnection(socket);
            });

            await usingSocket(baseURL, { transports, auth: {} }, async (socket) => {
              await waitForSocketConnection(socket);
            });

            expect(handler.connections).toHaveLength(2);
          },
        );
      },
    );

    it('should consider connections unmatched due to auth restrictions in times check errors', async () => {
      await usingWebSocketInterceptor<AnySchema>(
        getSocketIOInterceptorOptions({}, { connectionSaving: { enabled: true } }),
        async (interceptor) => {
          const handler = await interceptor
            .connection()
            .with({ auth: { token: 'abc' } })
            .respond({ action: 'reject' })
            .times(1);

          await usingSocket(baseURL, { transports, auth: { token: 'xyz' } }, async (socket) => {
            await waitForSocketConnection(socket);

            await expectWebSocketTimesCheckError(() => handler.checkTimes(), {
              handler: 'connection',
              message: [
                'Expected exactly 1 matching connection, but got 0.',
                '',
                'Connections evaluated by this handler:',
                '',
                `  ${color.green('- Expected')}`,
                `  ${color.red('+ Received')}`,
                '',
                `1: ${interceptor.clients[0].url}`,
                '     Auth:',
                `       ${color.green('- { "token": "abc" }')}`,
                `       ${color.red('+ { "token": "xyz" }')}`,
              ].join('\n'),
              expectedNumberOfMatches: 1,
            });
          });
        },
      );
    });

    it('should serialize non-string auth values without quotes in times check errors', async () => {
      await usingWebSocketInterceptor<AnySchema>(
        getSocketIOInterceptorOptions({}, { connectionSaving: { enabled: true } }),
        async (interceptor) => {
          const handler = await interceptor
            .connection()
            .with({ auth: { token: 1 } })
            .respond({ action: 'reject' })
            .times(1);

          await usingSocket(baseURL, { transports, auth: { token: '1' } }, async (socket) => {
            await waitForSocketConnection(socket);

            await expectWebSocketTimesCheckError(() => handler.checkTimes(), {
              handler: 'connection',
              message: [
                'Expected exactly 1 matching connection, but got 0.',
                '',
                'Connections evaluated by this handler:',
                '',
                `  ${color.green('- Expected')}`,
                `  ${color.red('+ Received')}`,
                '',
                `1: ${interceptor.clients[0].url}`,
                '     Auth:',
                `       ${color.green('- { "token": 1 }')}`,
                `       ${color.red('+ { "token": "1" }')}`,
              ].join('\n'),
              expectedNumberOfMatches: 1,
            });
          });
        },
      );
    });

    it.each([{ exact: true }])(
      'should match only messages from a restricted sender if contains a static auth restriction and exact $exact',
      async ({ exact }) => {
        await usingWebSocketInterceptor<AnySchema>(
          getSocketIOInterceptorOptions({}, { messageSaving: { enabled: true } }),
          async (interceptor) => {
            const fallbackHandler = await interceptor.message().times(0, Infinity);
            const handler = await interceptor.message().from({ auth: { token: 'abc' }, exact });

            await usingSocket(baseURL, { transports, auth: { token: 'abc' } }, async (socket) => {
              await waitForSocketConnection(socket);
              socket.emit('event', 'data');

              await waitFor(() => {
                expect(handler.messages.length + fallbackHandler.messages.length).toBe(1);
              });
            });

            await usingSocket(baseURL, { transports, auth: { token: 'abc', user: 'u' } }, async (socket) => {
              await waitForSocketConnection(socket);
              socket.emit('event', 'data');

              await waitFor(() => {
                expect(handler.messages.length + fallbackHandler.messages.length).toBe(2);
              });
            });

            await usingSocket(baseURL, { transports, auth: { token: 'xyz' } }, async (socket) => {
              await waitForSocketConnection(socket);
              socket.emit('event', 'data');

              await waitFor(() => {
                expect(handler.messages.length + fallbackHandler.messages.length).toBe(3);
              });
            });

            await usingSocket(baseURL, { transports, auth: {} }, async (socket) => {
              await waitForSocketConnection(socket);
              socket.emit('event', 'data');

              await waitFor(() => {
                expect(handler.messages.length + fallbackHandler.messages.length).toBe(4);
              });
            });

            expect(handler.messages.map((message) => message.sender.auth)).toEqual([{ token: 'abc' }]);
            expect(fallbackHandler.messages.map((message) => message.sender.auth)).toEqual([
              { token: 'abc', user: 'u' },
              { token: 'xyz' },
              {},
            ]);
          },
        );
      },
    );

    it.each([{ exact: false }, { exact: undefined }])(
      'should match only messages from a restricted sender if contains a static auth restriction and exact $exact',
      async ({ exact }) => {
        await usingWebSocketInterceptor<AnySchema>(
          getSocketIOInterceptorOptions({}, { messageSaving: { enabled: true } }),
          async (interceptor) => {
            const fallbackHandler = await interceptor.message().times(0, Infinity);
            const handler = await interceptor.message().from({ auth: { token: 'abc' }, exact });

            await usingSocket(baseURL, { transports, auth: { token: 'abc' } }, async (socket) => {
              await waitForSocketConnection(socket);
              socket.emit('event', 'data');

              await waitFor(() => {
                expect(handler.messages.length + fallbackHandler.messages.length).toBe(1);
              });
            });

            await usingSocket(baseURL, { transports, auth: { token: 'abc', user: 'u' } }, async (socket) => {
              await waitForSocketConnection(socket);
              socket.emit('event', 'data');

              await waitFor(() => {
                expect(handler.messages.length + fallbackHandler.messages.length).toBe(2);
              });
            });

            await usingSocket(baseURL, { transports, auth: { token: 'xyz' } }, async (socket) => {
              await waitForSocketConnection(socket);
              socket.emit('event', 'data');

              await waitFor(() => {
                expect(handler.messages.length + fallbackHandler.messages.length).toBe(3);
              });
            });

            await usingSocket(baseURL, { transports, auth: {} }, async (socket) => {
              await waitForSocketConnection(socket);
              socket.emit('event', 'data');

              await waitFor(() => {
                expect(handler.messages.length + fallbackHandler.messages.length).toBe(4);
              });
            });

            expect(handler.messages.map((message) => message.sender.auth)).toEqual([
              { token: 'abc' },
              { token: 'abc', user: 'u' },
            ]);
            expect(fallbackHandler.messages.map((message) => message.sender.auth)).toEqual([{ token: 'xyz' }, {}]);
          },
        );
      },
    );

    it('should match only messages from a restricted sender if contains multiple static sender restrictions', async () => {
      // `SocketIOSchema` declares no search params, so this schema adds the one the restriction checks.
      type SearchParamsSchema = WebSocketSchema<{
        '/': {
          connection: AnySchema['/']['connection'] & { searchParams: { room?: string } };
          message: AnySchema['/']['message'];
        };
      }>;

      await usingWebSocketInterceptor<SearchParamsSchema>(
        getSocketIOInterceptorOptions({}, { messageSaving: { enabled: true } }),
        async (interceptor) => {
          const fallbackHandler = await interceptor.message().times(0, Infinity);
          const handler = await interceptor
            .message()
            .from({ searchParams: { room: 'general' } })
            .from({ auth: { token: 'abc' } });

          await usingSocket(
            baseURL,
            { transports, query: { room: 'general' }, auth: { token: 'abc' } },
            async (socket) => {
              await waitForSocketConnection(socket);
              socket.emit('event', 'data');

              await waitFor(() => {
                expect(handler.messages.length + fallbackHandler.messages.length).toBe(1);
              });
            },
          );

          await usingSocket(
            baseURL,
            { transports, query: { room: 'general' }, auth: { token: 'xyz' } },
            async (socket) => {
              await waitForSocketConnection(socket);
              socket.emit('event', 'data');

              await waitFor(() => {
                expect(handler.messages.length + fallbackHandler.messages.length).toBe(2);
              });
            },
          );

          await usingSocket(
            baseURL,
            { transports, query: { room: 'random' }, auth: { token: 'abc' } },
            async (socket) => {
              await waitForSocketConnection(socket);
              socket.emit('event', 'data');

              await waitFor(() => {
                expect(handler.messages.length + fallbackHandler.messages.length).toBe(3);
              });
            },
          );

          expect(
            handler.messages.map((message) => ({
              room: message.sender.searchParams.get('room'),
              auth: message.sender.auth,
            })),
          ).toEqual([{ room: 'general', auth: { token: 'abc' } }]);
          expect(
            fallbackHandler.messages.map((message) => ({
              room: message.sender.searchParams.get('room'),
              auth: message.sender.auth,
            })),
          ).toEqual([
            { room: 'general', auth: { token: 'xyz' } },
            { room: 'random', auth: { token: 'abc' } },
          ]);
        },
      );
    });

    it('should consider messages unmatched due to static sender auth restrictions in times check errors', async () => {
      await usingWebSocketInterceptor<AnySchema>(
        getSocketIOInterceptorOptions({}, { messageSaving: { enabled: true } }),
        async (interceptor) => {
          const handler = await interceptor
            .message()
            .from({ auth: { token: 'abc' } })
            .times(1);

          await usingSocket(baseURL, { transports, auth: { token: 'xyz' } }, async (socket) => {
            await waitForSocketConnection(socket);

            socket.emit('event', 'data');

            await waitFor(() =>
              expectWebSocketTimesCheckError(() => handler.checkTimes(), {
                handler: 'message',
                message: [
                  'Expected exactly 1 matching message, but got 0.',
                  '',
                  'Messages evaluated by this handler:',
                  '',
                  `  ${color.green('- Expected')}`,
                  `  ${color.red('+ Received')}`,
                  '',
                  '1: { "type": "event", "data": "data" }',
                  '     Sender:',
                  '       Auth:',
                  `         ${color.green('- { "token": "abc" }')}`,
                  `         ${color.red('+ { "token": "xyz" }')}`,
                ].join('\n'),
                expectedNumberOfMatches: 1,
              }),
            );
          });
        },
      );
    });

    const rejectionMessage = 'Token has expired';
    const rejectionData = { code: 'EXPIRED' };

    it.each([
      {
        errorDescription: 'with data, static',
        declaration: { action: 'reject' as const, error: { message: rejectionMessage, data: rejectionData } },
        expectedData: rejectionData,
      },
      {
        errorDescription: 'with data, computed',
        declaration: () => ({ action: 'reject' as const, error: { message: rejectionMessage, data: rejectionData } }),
        expectedData: rejectionData,
      },
      {
        errorDescription: 'without data, static',
        declaration: { action: 'reject' as const, error: { message: rejectionMessage } },
        expectedData: undefined,
      },
      {
        errorDescription: 'without data, computed',
        declaration: () => ({ action: 'reject' as const, error: { message: rejectionMessage } }),
        expectedData: undefined,
      },
    ])(
      'should fail with connect_error of the rejection error message and data the sockets whose connection handler rejects them with an error ($errorDescription)',
      async ({ declaration, expectedData }) => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
          await interceptor.connection().respond(declaration);

          await usingSocket(baseURL, { transports }, async (socket) => {
            // As in `socket.io-client`, the error of `connect_error` carries the data of the rejection.
            const expectedConnectError = Object.assign(new Error(rejectionMessage), { data: expectedData });

            await expect(waitForSocketConnection(socket)).rejects.toThrow(expectedConnectError);
          });
        });
      },
    );
  });
}
