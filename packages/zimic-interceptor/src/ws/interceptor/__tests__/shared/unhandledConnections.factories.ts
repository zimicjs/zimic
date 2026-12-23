import { HttpSearchParams } from '@zimic/utils/http';
import { joinURL } from '@zimic/utils/url';
import { WebSocketSchema } from '@zimic/ws';
import { beforeEach, expect, it, vi } from 'vitest';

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
    connection: { searchParams: { value?: string; name?: string }; protocols: 'chat' };
    message: string;
  };
}>;

export function declareUnhandledConnectionFactoriesWebSocketInterceptorTests(
  options: RuntimeSharedWebSocketInterceptorTestsOptions,
) {
  const { getBaseURL, getInterceptorOptions } = options;

  let url: string;
  let interceptorOptions: WebSocketInterceptorOptionsWithoutProtocol;

  beforeEach(() => {
    url = joinURL(getBaseURL(), '/users');
    interceptorOptions = getInterceptorOptions();
  });

  it('should support a synchronous unhandled connection factory', async () => {
    const onUnhandledConnection = vi.fn<UnhandledConnectionStrategy.DeclarationFactory>((request) => ({
      action: request.searchParams.has('name') ? 'accept' : 'reject',
    }));

    await usingWebSocketInterceptor<Schema>({ ...interceptorOptions, onUnhandledConnection }, async (interceptor) => {
      await promiseIfRemote(
        interceptor
          .connection('/users')
          .with({ searchParams: { value: '1' } })
          .respond({ action: 'accept' }),
        interceptor,
      );

      await usingIgnoredConsole(['warn', 'error'], async (console) => {
        await expectWebSocketConnectionToOpen(`${url}?value=1`);
        expect(onUnhandledConnection).toHaveBeenCalledTimes(0);

        await expectWebSocketConnectionToOpen(`${url}?value=2&name=User`);
        expect(onUnhandledConnection).toHaveBeenCalledTimes(1);
        expect(console.error).toHaveBeenCalledTimes(0);

        await expectWebSocketConnectionToBeRefused(url);
        expect(onUnhandledConnection).toHaveBeenCalledTimes(2);

        expect(console.warn).toHaveBeenCalledTimes(0);
        expect(console.error).toHaveBeenCalledTimes(1);

        await verifyUnhandledConnectionMessage(console.error.mock.calls[0], {
          url,
          searchParams: {},
          protocols: [],
          type: 'reject',
        });
      });
    });
  });

  it('should support an asynchronous unhandled connection factory', async () => {
    const onUnhandledConnection = vi.fn<UnhandledConnectionStrategy.DeclarationFactory>((request) =>
      Promise.resolve({ action: request.searchParams.has('name') ? 'accept' : 'reject' }),
    );

    await usingWebSocketInterceptor<Schema>({ ...interceptorOptions, onUnhandledConnection }, async (interceptor) => {
      await promiseIfRemote(
        interceptor
          .connection('/users')
          .with({ searchParams: { value: '1' } })
          .respond({ action: 'accept' }),
        interceptor,
      );

      await usingIgnoredConsole(['warn', 'error'], async (console) => {
        await expectWebSocketConnectionToOpen(`${url}?value=1`);
        expect(onUnhandledConnection).toHaveBeenCalledTimes(0);

        await expectWebSocketConnectionToOpen(`${url}?value=2&name=User`);
        expect(onUnhandledConnection).toHaveBeenCalledTimes(1);
        expect(console.error).toHaveBeenCalledTimes(0);

        await expectWebSocketConnectionToBeRefused(url);
        expect(onUnhandledConnection).toHaveBeenCalledTimes(2);

        expect(console.warn).toHaveBeenCalledTimes(0);
        expect(console.error).toHaveBeenCalledTimes(1);

        await verifyUnhandledConnectionMessage(console.error.mock.calls[0], {
          url,
          searchParams: {},
          protocols: [],
          type: 'reject',
        });
      });
    });
  });

  it('should log an error if a synchronous unhandled connection factory throws', async () => {
    const error = new Error('Unhandled connection.');

    const onUnhandledConnection = vi.fn<UnhandledConnectionStrategy.DeclarationFactory>(() => {
      throw error;
    });

    await usingWebSocketInterceptor<Schema>({ ...interceptorOptions, onUnhandledConnection }, async () => {
      await usingIgnoredConsole(['warn', 'error'], async (console) => {
        await expectWebSocketConnectionToOpen(url);

        expect(onUnhandledConnection).toHaveBeenCalledTimes(1);
        expect(console.warn).toHaveBeenCalledTimes(0);
        expect(console.error.mock.calls).toEqual([[error]]);
      });
    });
  });

  it('should log an error if an asynchronous unhandled connection factory throws', async () => {
    const error = new Error('Unhandled connection.');

    const onUnhandledConnection = vi.fn<UnhandledConnectionStrategy.DeclarationFactory>(() => Promise.reject(error));

    await usingWebSocketInterceptor<Schema>({ ...interceptorOptions, onUnhandledConnection }, async () => {
      await usingIgnoredConsole(['warn', 'error'], async (console) => {
        await expectWebSocketConnectionToOpen(url);

        expect(onUnhandledConnection).toHaveBeenCalledTimes(1);
        expect(console.warn).toHaveBeenCalledTimes(0);
        expect(console.error.mock.calls).toEqual([[error]]);
      });
    });
  });

  it('should call an unhandled connection factory once if multiple handlers do not match a connection', async () => {
    const onUnhandledConnection = vi.fn<UnhandledConnectionStrategy.DeclarationFactory>(() => ({ action: 'accept' }));

    await usingWebSocketInterceptor<Schema>({ ...interceptorOptions, onUnhandledConnection }, async (interceptor) => {
      await promiseIfRemote(
        interceptor
          .connection('/users')
          .with({ searchParams: { value: '1' } })
          .respond({ action: 'reject' }),
        interceptor,
      );

      await promiseIfRemote(
        interceptor
          .connection()
          .with({ searchParams: { value: '1' } })
          .respond({ action: 'reject' }),
        interceptor,
      );

      await expectWebSocketConnectionToOpen(`${url}?value=2`);

      expect(onUnhandledConnection).toHaveBeenCalledTimes(1);
    });
  });

  it('should call an unhandled connection factory with the connection request', async () => {
    const onUnhandledConnection = vi.fn<UnhandledConnectionStrategy.DeclarationFactory>(() => ({ action: 'accept' }));

    await usingWebSocketInterceptor<Schema>({ ...interceptorOptions, onUnhandledConnection }, async () => {
      await expectWebSocketConnectionToOpen(`${url}?value=1`, ['chat']);

      expect(onUnhandledConnection.mock.calls).toStrictEqual([
        [
          {
            url: `${url}?value=1`,
            searchParams: new HttpSearchParams({ value: '1' }),
            protocols: ['chat'],
            auth: undefined,
          },
        ],
      ]);
    });
  });

  it('should call the unhandled connection factory of the last started interceptor if an older one declares the newest handler', async () => {
    const olderOnUnhandledConnection = vi.fn<UnhandledConnectionStrategy.DeclarationFactory>();
    const onUnhandledConnection = vi.fn<UnhandledConnectionStrategy.DeclarationFactory>(() => ({
      action: 'reject',
      log: false,
    }));

    await usingWebSocketInterceptor<Schema>(
      { ...interceptorOptions, onUnhandledConnection: olderOnUnhandledConnection },
      async (olderInterceptor) => {
        await usingWebSocketInterceptor<Schema>(
          { ...interceptorOptions, onUnhandledConnection },
          async (interceptor) => {
            await promiseIfRemote(
              interceptor
                .connection('/users')
                .with({ searchParams: { value: '1' } })
                .respond({ action: 'accept' }),
              interceptor,
            );

            await promiseIfRemote(
              olderInterceptor
                .connection('/users')
                .with({ searchParams: { value: '1' } })
                .respond({ action: 'accept' }),
              olderInterceptor,
            );

            await expectWebSocketConnectionToBeRefused(`${url}?value=2`);

            expect(onUnhandledConnection).toHaveBeenCalledTimes(1);
            expect(olderOnUnhandledConnection).not.toHaveBeenCalled();
          },
        );
      },
    );
  });

  it('should apply the default unhandled connection strategy if the last started interceptor declares none', async () => {
    const olderOnUnhandledConnection = vi.fn<UnhandledConnectionStrategy.DeclarationFactory>();

    await usingWebSocketInterceptor<Schema>(
      { ...interceptorOptions, onUnhandledConnection: olderOnUnhandledConnection },
      async () => {
        await usingWebSocketInterceptor<Schema>(interceptorOptions, async () => {
          await usingIgnoredConsole(['warn', 'error'], async (console) => {
            await expectWebSocketConnectionToOpen(url);

            expect(olderOnUnhandledConnection).not.toHaveBeenCalled();

            expect(console.warn).not.toHaveBeenCalled();
            expect(console.error).not.toHaveBeenCalled();
          });
        });
      },
    );
  });
}
