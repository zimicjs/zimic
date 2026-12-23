import { waitForNot } from '@zimic/utils/time';
import { joinURL } from '@zimic/utils/url';
import { createInvalidTypeOfCases, ValidationError } from '@zimic/utils/validation';
import { WebSocketSchema } from '@zimic/ws';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { usingIgnoredConsole } from '@tests/utils/console';
import { usingWebSocketInterceptor } from '@tests/utils/interceptors';
import { promiseIfRemote } from '@tests/utils/promises';
import { expectWebSocketConnectionToBeRefused, expectWebSocketConnectionToOpen } from '@tests/utils/webSocket';

import { UnhandledConnectionStrategy } from '../../types/options';
import {
  RuntimeSharedWebSocketInterceptorTestsOptions,
  verifyUnhandledConnectionMessage,
  WebSocketInterceptorOptionsWithoutProtocol,
} from './utils';

type Schema = WebSocketSchema<{
  '/users': {
    connection: { searchParams: { token?: string; tag?: string[] }; protocols: 'chat' };
    message: string;
  };
  '/rooms': {
    message: string;
  };
}>;

export function declareUnhandledConnectionLoggingWebSocketInterceptorTests(
  options: RuntimeSharedWebSocketInterceptorTestsOptions,
) {
  const { type, getBaseURL, getInterceptorOptions } = options;

  let baseURL: string;
  let interceptorOptions: WebSocketInterceptorOptionsWithoutProtocol;

  beforeEach(() => {
    baseURL = getBaseURL();
    interceptorOptions = getInterceptorOptions();
  });

  describe.each([{ declarationType: 'static' as const }, { declarationType: 'factory' as const }])(
    'Logging enabled and accepted (declaration type: $declarationType)',
    ({ declarationType }) => {
      const declaration: UnhandledConnectionStrategy.Declaration = { action: 'accept', log: true };

      const onUnhandledConnection: UnhandledConnectionStrategy =
        declarationType === 'static' ? declaration : () => declaration;

      it('should show a warning when logging is enabled and connections are unhandled and accepted', async () => {
        await usingWebSocketInterceptor<Schema>(
          { ...interceptorOptions, onUnhandledConnection },
          async (interceptor) => {
            expect(interceptor.onUnhandledConnection).toBe(onUnhandledConnection);

            await usingIgnoredConsole(['warn', 'error'], async (console) => {
              const url = joinURL(baseURL, '/users');
              await expectWebSocketConnectionToOpen(url);

              expect(console.warn).toHaveBeenCalledTimes(1);
              expect(console.error).toHaveBeenCalledTimes(0);

              await verifyUnhandledConnectionMessage(console.warn.mock.calls[0], {
                url,
                searchParams: {},
                protocols: [],
                type: 'accept',
              });
            });
          },
        );
      });

      // No WebSocket connection counterpart for "should show a warning when logging is enabled and requests with body are
      // unhandled and bypassed": a handshake has no body.

      // No WebSocket connection counterpart for "should show a warning when logging is enabled and binary messages are
      // unhandled": a handshake has no data.

      it('should show a warning when logging is enabled and connections are unhandled due to restrictions and accepted', async () => {
        await usingWebSocketInterceptor<Schema>(
          { ...interceptorOptions, onUnhandledConnection },
          async (interceptor) => {
            await promiseIfRemote(
              interceptor
                .connection('/users')
                .with({ searchParams: { token: 'valid' } })
                .respond({ action: 'accept' }),
              interceptor,
            );

            await usingIgnoredConsole(['warn', 'error'], async (console) => {
              const url = joinURL(baseURL, '/users');
              await expectWebSocketConnectionToOpen(`${url}?token=valid`);

              expect(console.warn).toHaveBeenCalledTimes(0);
              expect(console.error).toHaveBeenCalledTimes(0);

              await expectWebSocketConnectionToOpen(`${url}?token=invalid`);

              expect(console.warn).toHaveBeenCalledTimes(1);
              expect(console.error).toHaveBeenCalledTimes(0);

              await verifyUnhandledConnectionMessage(console.warn.mock.calls[0], {
                url: `${url}?token=invalid`,
                searchParams: { token: 'invalid' },
                protocols: [],
                type: 'accept',
              });
            });
          },
        );
      });

      it('should show a warning when logging is enabled and connections are unhandled due to unmocked path and accepted', async () => {
        await usingWebSocketInterceptor<Schema>(
          { ...interceptorOptions, onUnhandledConnection },
          async (interceptor) => {
            await promiseIfRemote(interceptor.connection('/users').respond({ action: 'accept' }), interceptor);

            await usingIgnoredConsole(['warn', 'error'], async (console) => {
              await expectWebSocketConnectionToOpen(joinURL(baseURL, '/users'));

              expect(console.warn).toHaveBeenCalledTimes(0);
              expect(console.error).toHaveBeenCalledTimes(0);

              const unmockedURL = joinURL(baseURL, '/rooms');
              await expectWebSocketConnectionToOpen(unmockedURL);

              expect(console.warn).toHaveBeenCalledTimes(1);
              expect(console.error).toHaveBeenCalledTimes(0);

              await verifyUnhandledConnectionMessage(console.warn.mock.calls[0], {
                url: unmockedURL,
                searchParams: {},
                protocols: [],
                type: 'accept',
              });
            });
          },
        );
      });

      it('should show a warning when logging is enabled and connections with array search params are unhandled and accepted', async () => {
        await usingWebSocketInterceptor<Schema>({ ...interceptorOptions, onUnhandledConnection }, async () => {
          await usingIgnoredConsole(['warn', 'error'], async (console) => {
            const url = `${joinURL(baseURL, '/users')}?tag=first&tag=second`;
            await expectWebSocketConnectionToOpen(url);

            expect(console.warn).toHaveBeenCalledTimes(1);
            expect(console.error).toHaveBeenCalledTimes(0);

            await verifyUnhandledConnectionMessage(console.warn.mock.calls[0], {
              url,
              searchParams: { tag: ['first', 'second'] },
              protocols: [],
              type: 'accept',
            });
          });
        });
      });
    },
  );

  describe.each([
    { declarationType: 'static' as const, log: undefined },
    { declarationType: 'static' as const, log: true },
    { declarationType: 'factory' as const, log: undefined },
    { declarationType: 'factory' as const, log: true },
  ])('Logging enabled and rejected (declaration type: $declarationType, log: $log)', ({ declarationType, log }) => {
    const declaration: UnhandledConnectionStrategy.Declaration = { action: 'reject', log };

    const onUnhandledConnection: UnhandledConnectionStrategy =
      declarationType === 'static' ? declaration : () => declaration;

    it('should show an error when logging is enabled and connections are unhandled and rejected', async () => {
      await usingWebSocketInterceptor<Schema>({ ...interceptorOptions, onUnhandledConnection }, async (interceptor) => {
        expect(interceptor.onUnhandledConnection).toBe(onUnhandledConnection);

        await usingIgnoredConsole(['warn', 'error'], async (console) => {
          const url = joinURL(baseURL, '/users');
          await expectWebSocketConnectionToBeRefused(url, ['chat']);

          expect(interceptor.clients).toHaveLength(0);

          expect(console.warn).toHaveBeenCalledTimes(0);
          expect(console.error).toHaveBeenCalledTimes(1);

          await verifyUnhandledConnectionMessage(console.error.mock.calls[0], {
            url,
            searchParams: {},
            protocols: ['chat'],
            type: 'reject',
          });
        });
      });
    });

    // No WebSocket connection counterpart for "should show an error when logging is enabled and requests with body are
    // unhandled and rejected": a handshake has no body.

    it('should show an error when logging is enabled and connections are unhandled due to restrictions and rejected', async () => {
      await usingWebSocketInterceptor<Schema>({ ...interceptorOptions, onUnhandledConnection }, async (interceptor) => {
        await promiseIfRemote(
          interceptor
            .connection('/users')
            .with({ searchParams: { token: 'valid' } })
            .respond({ action: 'accept' }),
          interceptor,
        );

        await usingIgnoredConsole(['warn', 'error'], async (console) => {
          const url = joinURL(baseURL, '/users');
          await expectWebSocketConnectionToOpen(`${url}?token=valid`);

          expect(console.warn).toHaveBeenCalledTimes(0);
          expect(console.error).toHaveBeenCalledTimes(0);

          await expectWebSocketConnectionToBeRefused(`${url}?token=invalid`);

          expect(console.warn).toHaveBeenCalledTimes(0);
          expect(console.error).toHaveBeenCalledTimes(1);

          await verifyUnhandledConnectionMessage(console.error.mock.calls[0], {
            url: `${url}?token=invalid`,
            searchParams: { token: 'invalid' },
            protocols: [],
            type: 'reject',
          });
        });
      });
    });

    it('should show an error when logging is enabled and connections are unhandled due to unmocked path and rejected', async () => {
      await usingWebSocketInterceptor<Schema>({ ...interceptorOptions, onUnhandledConnection }, async (interceptor) => {
        await promiseIfRemote(interceptor.connection('/users').respond({ action: 'accept' }), interceptor);

        await usingIgnoredConsole(['warn', 'error'], async (console) => {
          await expectWebSocketConnectionToOpen(joinURL(baseURL, '/users'));

          expect(console.warn).toHaveBeenCalledTimes(0);
          expect(console.error).toHaveBeenCalledTimes(0);

          const unmockedURL = joinURL(baseURL, '/rooms');
          await expectWebSocketConnectionToBeRefused(unmockedURL);

          expect(console.warn).toHaveBeenCalledTimes(0);
          expect(console.error).toHaveBeenCalledTimes(1);

          await verifyUnhandledConnectionMessage(console.error.mock.calls[0], {
            url: unmockedURL,
            searchParams: {},
            protocols: [],
            type: 'reject',
          });
        });
      });
    });

    // No WebSocket connection counterpart for "should show an error when logging is enabled and requests with an unknown
    // method are unhandled and rejected": a handshake has no method to choose.

    it('should show an error when logging is enabled and connections with array search params are unhandled and rejected', async () => {
      await usingWebSocketInterceptor<Schema>({ ...interceptorOptions, onUnhandledConnection }, async () => {
        await usingIgnoredConsole(['warn', 'error'], async (console) => {
          const url = `${joinURL(baseURL, '/users')}?tag=first&tag=second`;
          await expectWebSocketConnectionToBeRefused(url);

          expect(console.warn).toHaveBeenCalledTimes(0);
          expect(console.error).toHaveBeenCalledTimes(1);

          await verifyUnhandledConnectionMessage(console.error.mock.calls[0], {
            url,
            searchParams: { tag: ['first', 'second'] },
            protocols: [],
            type: 'reject',
          });
        });
      });
    });
  });

  // Unlike requests and messages, accepted connections are not logged by default, because tests that only mock messages
  // declare no connection handlers.
  describe.each([
    { declarationType: 'undefined' as const, log: undefined },
    { declarationType: 'static' as const, log: undefined },
    { declarationType: 'static' as const, log: false },
    { declarationType: 'factory' as const, log: undefined },
    { declarationType: 'factory' as const, log: false },
  ])('Logging disabled and accepted (declaration type: $declarationType, log: $log)', ({ declarationType, log }) => {
    const declaration: UnhandledConnectionStrategy.Declaration = { action: 'accept', log };

    const onUnhandledConnection: UnhandledConnectionStrategy | undefined =
      declarationType === 'undefined' ? undefined : declarationType === 'static' ? declaration : () => declaration;

    it('should not show a warning when logging is disabled and connections are unhandled and accepted', async () => {
      await usingWebSocketInterceptor<Schema>({ ...interceptorOptions, onUnhandledConnection }, async (interceptor) => {
        expect(interceptor.onUnhandledConnection).toBe(onUnhandledConnection);

        await promiseIfRemote(
          interceptor
            .connection('/users')
            .with({ searchParams: { token: 'valid' } })
            .respond({ action: 'accept' }),
          interceptor,
        );

        await usingIgnoredConsole(['warn', 'error'], async (console) => {
          await expectWebSocketConnectionToOpen(`${joinURL(baseURL, '/users')}?token=invalid`);

          expect(console.warn).toHaveBeenCalledTimes(0);
          expect(console.error).toHaveBeenCalledTimes(0);
        });
      });
    });
  });

  describe.each([{ declarationType: 'static' as const }, { declarationType: 'factory' as const }])(
    'Logging disabled and rejected (declaration type: $declarationType)',
    ({ declarationType }) => {
      const declaration: UnhandledConnectionStrategy.Declaration = { action: 'reject', log: false };

      const onUnhandledConnection: UnhandledConnectionStrategy =
        declarationType === 'static' ? declaration : () => declaration;

      it('should not show an error when logging is disabled and connections are unhandled and rejected', async () => {
        await usingWebSocketInterceptor<Schema>({ ...interceptorOptions, onUnhandledConnection }, async () => {
          await usingIgnoredConsole(['warn', 'error'], async (console) => {
            await expectWebSocketConnectionToBeRefused(joinURL(baseURL, '/users'));

            expect(console.warn).toHaveBeenCalledTimes(0);
            expect(console.error).toHaveBeenCalledTimes(0);
          });
        });
      });
    },
  );

  // No WebSocket connection counterpart for "should not log unhandled requests when no interceptors exist": without
  // interceptors, no strategy exists to log a connection.

  it('should not log unhandled connections when no interceptor matching the base URL of the connection was found', async () => {
    const otherBaseURL = joinURL(baseURL, 'other');

    await usingWebSocketInterceptor<Schema>(
      { ...interceptorOptions, baseURL: otherBaseURL, onUnhandledConnection: { action: 'reject', log: true } },
      async () => {
        await usingIgnoredConsole(['warn', 'error'], async (console) => {
          expect(baseURL.startsWith(otherBaseURL)).toBe(false);

          if (type === 'local') {
            const socket = new WebSocket(baseURL);

            try {
              // The connection reaches the network, where no WebSocket server accepts it. MSW does not reliably close
              // bypassed connections, so wait for no log instead of the close.
              await waitForNot(() => {
                expect(console.error).toHaveBeenCalled();
              });
            } finally {
              socket.close();
            }
          } else {
            // The interceptor server of these tests does not log unhandled connections.
            await expectWebSocketConnectionToBeRefused(baseURL);
          }

          expect(console.warn).toHaveBeenCalledTimes(0);
          expect(console.error).toHaveBeenCalledTimes(0);
        });
      },
    );
  });

  it('should not log unhandled connections when the matched interceptor is not running', async () => {
    await usingWebSocketInterceptor<Schema>(
      { ...interceptorOptions, onUnhandledConnection: { action: 'reject', log: true } },
      async (interceptor) => {
        await usingIgnoredConsole(['warn', 'error'], async (console) => {
          await expectWebSocketConnectionToBeRefused(baseURL);

          expect(console.warn).toHaveBeenCalledTimes(0);
          expect(console.error).toHaveBeenCalledTimes(1);

          console.error.mockClear();

          await interceptor.stop();

          if (type === 'local') {
            const socket = new WebSocket(baseURL);

            try {
              // The connection reaches the network, where no WebSocket server accepts it. MSW does not reliably close
              // bypassed connections, so wait for no log instead of the close.
              await waitForNot(() => {
                expect(console.error).toHaveBeenCalled();
              });
            } finally {
              socket.close();
            }
          } else {
            // The interceptor server of these tests does not log unhandled connections.
            await expectWebSocketConnectionToBeRefused(baseURL);
          }

          expect(console.warn).toHaveBeenCalledTimes(0);
          expect(console.error).toHaveBeenCalledTimes(0);
        });
      },
    );
  });

  it('should support changing the unhandled connection strategy after created', async () => {
    const initialOnUnhandledConnection: UnhandledConnectionStrategy = { action: 'accept' };

    await usingWebSocketInterceptor<Schema>(
      { ...interceptorOptions, onUnhandledConnection: initialOnUnhandledConnection },
      async (interceptor) => {
        expect(interceptor.onUnhandledConnection).toEqual(initialOnUnhandledConnection);

        const url = joinURL(baseURL, '/users');
        await expectWebSocketConnectionToOpen(url);

        const newOnUnhandledConnection: UnhandledConnectionStrategy = { action: 'reject', log: false };
        interceptor.onUnhandledConnection = newOnUnhandledConnection;
        expect(interceptor.onUnhandledConnection).toEqual(newOnUnhandledConnection);

        await expectWebSocketConnectionToBeRefused(url);
      },
    );
  });

  const invalidOnUnhandledConnections = createInvalidTypeOfCases(['object', 'function'], { optional: true });

  it.each(invalidOnUnhandledConnections)(
    'should throw an error if provided an unhandled connection strategy that is not an object or a function ($label)',
    async ({ value, actualType }) => {
      const handler = vi.fn();

      // @ts-expect-error Forcing an invalid unhandled connection strategy type.
      const invalidOnUnhandledConnection: UnhandledConnectionStrategy = value;

      await expect(async () => {
        await usingWebSocketInterceptor(
          { ...interceptorOptions, onUnhandledConnection: invalidOnUnhandledConnection },
          handler,
        );
      }).rejects.toThrow(
        new ValidationError(`Expected options.onUnhandledConnection to be object or function, but got ${actualType}.`),
      );

      expect(handler).not.toHaveBeenCalled();
    },
  );

  const invalidUnhandledConnectionActions = [
    { label: 'an unknown action', value: 'unknown' },
    { label: 'undefined', value: undefined },
  ];

  it.each(invalidUnhandledConnectionActions)(
    'should throw an error if provided an unhandled connection action that is not supported ($label)',
    async ({ value }) => {
      const handler = vi.fn();

      // @ts-expect-error Forcing an invalid unhandled connection action.
      const invalidAction: UnhandledConnectionStrategy.Action = value;

      await expect(async () => {
        await usingWebSocketInterceptor(
          { ...interceptorOptions, onUnhandledConnection: { action: invalidAction } },
          handler,
        );
      }).rejects.toThrow(
        new ValidationError(
          `Expected options.onUnhandledConnection.action to be one of accept, reject, but got ${value}.`,
        ),
      );

      expect(handler).not.toHaveBeenCalled();
    },
  );

  // No WebSocket counterpart for "should throw an error if provided a bypass unhandled request action in a remote
  // interceptor": local and remote interceptors support the same connection actions.

  const invalidUnhandledConnectionLogs = createInvalidTypeOfCases('boolean', { optional: true });

  it.each(invalidUnhandledConnectionLogs)(
    'should throw an error if provided an unhandled connection log option that is not a boolean ($label)',
    async ({ value, actualType }) => {
      const handler = vi.fn();

      // @ts-expect-error Forcing an invalid unhandled connection log option type.
      const invalidLog: boolean = value;

      await expect(async () => {
        await usingWebSocketInterceptor(
          { ...interceptorOptions, onUnhandledConnection: { action: 'accept', log: invalidLog } },
          handler,
        );
      }).rejects.toThrow(
        new ValidationError(`Expected options.onUnhandledConnection.log to be boolean, but got ${actualType}.`),
      );

      expect(handler).not.toHaveBeenCalled();
    },
  );
}
