import { HttpSchema, HttpSearchParams } from '@zimic/http';
import { createPromiseWithResolvers } from '@zimic/utils/data';
import { expectFetchError } from '@zimic/utils/fetch';
import { joinURL } from '@zimic/utils/url';
import color from 'picocolors';
import { beforeEach, expect, expectTypeOf, it, vi } from 'vitest';

import { expectHttpTimesCheckError } from '@/http/requestHandler/__tests__/shared/utils';
import LocalHttpRequestHandler from '@/http/requestHandler/LocalHttpRequestHandler';
import RemoteHttpRequestHandler from '@/http/requestHandler/RemoteHttpRequestHandler';
import {
  InterceptorServerEventMessage,
  usingHeldInterceptorWorkerMessages,
  usingHttpInterceptor,
} from '@tests/utils/interceptors';
import { promiseIfRemote } from '@tests/utils/promises';

import { HttpInterceptorOptions, UnhandledRequestStrategy } from '../../types/options';
import { RuntimeSharedHttpInterceptorTestsOptions } from './utils';

export function declareClearHttpInterceptorTests(options: RuntimeSharedHttpInterceptorTestsOptions) {
  const { platform, type, getBaseURL, getInterceptorOptions } = options;

  let baseURL: string;
  let interceptorOptions: HttpInterceptorOptions;

  const Handler = type === 'local' ? LocalHttpRequestHandler : RemoteHttpRequestHandler;

  beforeEach(() => {
    baseURL = getBaseURL();
    interceptorOptions = getInterceptorOptions();
  });

  type MethodSchema = HttpSchema.Method<{
    response: { 204: {} };
  }>;

  type MethodWithSearchParamsSchema = HttpSchema.Method<{
    request: { searchParams: { value?: string } };
    response: { 204: {} };
  }>;

  it('should ignore all handlers after cleared when intercepting requests', async () => {
    await usingHttpInterceptor<{
      '/users': { GET: MethodSchema };
    }>(interceptorOptions, async (interceptor) => {
      const handler = await promiseIfRemote(interceptor.get('/users').respond({ status: 204 }), interceptor);
      expect(handler.requests).toHaveLength(0);

      const response = await fetch(joinURL(baseURL, '/users'), { method: 'GET' });
      expect(response.status).toBe(204);

      expect(handler.requests).toHaveLength(1);

      await promiseIfRemote(interceptor.clear(), interceptor);

      const responsePromise = fetch(joinURL(baseURL, '/users'), { method: 'GET' });
      await expectFetchError(responsePromise);

      expect(handler.requests).toHaveLength(0);
    });
  });

  it('should support creating new handlers after cleared', async () => {
    await usingHttpInterceptor<{
      '/users': { GET: MethodSchema };
    }>(interceptorOptions, async (interceptor) => {
      await promiseIfRemote(interceptor.get('/users').respond({ status: 204 }), interceptor);

      await promiseIfRemote(interceptor.clear(), interceptor);

      const handler = await promiseIfRemote(interceptor.get('/users').respond({ status: 204 }), interceptor);
      expect(handler.requests).toHaveLength(0);

      const response = await fetch(joinURL(baseURL, '/users'), { method: 'GET' });
      expect(response.status).toBe(204);

      expect(handler.requests).toHaveLength(1);
      const request = handler.requests[0];
      expect(request).toBeInstanceOf(Request);

      expectTypeOf(request.body).toEqualTypeOf<null>();
      expect(request.body).toBe(null);

      expectTypeOf(request.response.status).toEqualTypeOf<204>();
      expect(request.response.status).toBe(204);

      expectTypeOf(request.response.body).toEqualTypeOf<null>();
      expect(request.response.body).toBe(null);
    });
  });

  it('should support reusing previous handlers after cleared', async () => {
    await usingHttpInterceptor<{
      '/users': { GET: MethodSchema };
    }>(interceptorOptions, async (interceptor) => {
      const handler = await promiseIfRemote(interceptor.get('/users'), interceptor);

      await promiseIfRemote(handler.respond({ status: 204 }), interceptor);

      await promiseIfRemote(interceptor.clear(), interceptor);

      const otherHandler = await promiseIfRemote(handler.respond({ status: 204 }), interceptor);
      expect(otherHandler).toBeInstanceOf(Handler);

      expect(handler.requests).toHaveLength(0);

      const response = await fetch(joinURL(baseURL, '/users'), { method: 'GET' });
      expect(response.status).toBe(204);

      expect(otherHandler.requests).toHaveLength(1);
      const request = otherHandler.requests[0];
      expect(request).toBeInstanceOf(Request);

      expectTypeOf(request.body).toEqualTypeOf<null>();
      expect(request.body).toBe(null);

      expectTypeOf(request.response.status).toEqualTypeOf<204>();
      expect(request.response.status).toBe(204);

      expectTypeOf(request.response.body).toEqualTypeOf<null>();
      expect(request.response.body).toBe(null);
    });
  });

  it('should not consider handlers from before cleared when multiple paths matched requests', async () => {
    const onUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>(() => ({
      action: 'reject',
      log: false,
    }));

    await usingHttpInterceptor<{
      '/users': { GET: MethodWithSearchParamsSchema };
      '/:resource': { GET: MethodSchema };
    }>({ ...interceptorOptions, type, onUnhandledRequest }, async (interceptor) => {
      await promiseIfRemote(interceptor.get('/users').respond({ status: 204 }), interceptor);
      await promiseIfRemote(interceptor.get('/:resource').respond({ status: 204 }), interceptor);

      await promiseIfRemote(interceptor.clear(), interceptor);

      const handler = await promiseIfRemote(
        interceptor
          .get('/users')
          .with({ searchParams: { value: '1' } })
          .respond({ status: 204 }),
        interceptor,
      );

      const searchParams = new HttpSearchParams({ value: 2 });

      const responsePromise = fetch(joinURL(baseURL, `/users?${searchParams.toString()}`), { method: 'GET' });
      await expectFetchError(responsePromise);

      expect(handler.requests).toHaveLength(0);
      expect(onUnhandledRequest).toHaveBeenCalledTimes(1);
    });
  });

  it('should handle requests once after cleared and redeclared when multiple paths matched requests', async () => {
    const restriction = vi.fn(() => false);

    const onUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>(() => ({
      action: 'reject',
      log: false,
    }));

    await usingHttpInterceptor<{
      '/users': { GET: MethodSchema };
      '/:resource': { GET: MethodSchema };
    }>({ ...interceptorOptions, type, onUnhandledRequest }, async (interceptor) => {
      await promiseIfRemote(interceptor.get('/users').respond({ status: 204 }), interceptor);
      await promiseIfRemote(interceptor.get('/:resource').respond({ status: 204 }), interceptor);

      await promiseIfRemote(interceptor.clear(), interceptor);

      const handler = await promiseIfRemote(
        interceptor.get('/:resource').with(restriction).respond({ status: 204 }),
        interceptor,
      );

      const responsePromise = fetch(joinURL(baseURL, '/users'), { method: 'GET' });
      await expectFetchError(responsePromise);

      expect(restriction).toHaveBeenCalledTimes(1);
      expect(handler.requests).toHaveLength(0);
      expect(onUnhandledRequest).toHaveBeenCalledTimes(1);
    });
  });

  it('should handle requests once if another interceptor is cleared while they are being handled', async () => {
    const restrictionStartedPromise = createPromiseWithResolvers<void>();
    const restrictionReleasedPromise = createPromiseWithResolvers<void>();

    const restriction = vi.fn(async () => {
      restrictionStartedPromise.resolve();
      await restrictionReleasedPromise;
      return false;
    });

    const onUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>(() => ({
      action: 'reject',
      log: false,
    }));

    await usingHttpInterceptor<{
      '/users': { GET: MethodSchema };
    }>({ ...interceptorOptions, baseURL: joinURL(baseURL, '/other') }, async (otherInterceptor) => {
      await promiseIfRemote(otherInterceptor.get('/users').respond({ status: 204 }), otherInterceptor);

      await usingHttpInterceptor<{
        '/users': { GET: MethodSchema };
      }>({ ...interceptorOptions, type, onUnhandledRequest }, async (interceptor) => {
        const handler = await promiseIfRemote(
          interceptor.get('/users').with(restriction).respond({ status: 204 }),
          interceptor,
        );

        const responsePromise = fetch(joinURL(baseURL, '/users'), { method: 'GET' });
        await restrictionStartedPromise;

        await promiseIfRemote(otherInterceptor.clear(), otherInterceptor);
        restrictionReleasedPromise.resolve();

        await expectFetchError(responsePromise);

        expect(handler.requests).toHaveLength(0);
        expect(restriction).toHaveBeenCalledTimes(1);
        expect(onUnhandledRequest).toHaveBeenCalledTimes(1);
      });
    });
  });

  it('should not consider handlers of another interceptor cleared while requests are being handled', async () => {
    const restrictionStartedPromise = createPromiseWithResolvers<void>();
    const restrictionReleasedPromise = createPromiseWithResolvers<void>();

    const restriction = vi.fn(async () => {
      restrictionStartedPromise.resolve();
      await restrictionReleasedPromise;
      return false;
    });

    const otherOnUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>();

    const onUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>(() => ({
      action: 'reject',
      log: false,
    }));

    await usingHttpInterceptor<{
      '/users': { GET: MethodSchema };
    }>({ ...interceptorOptions, type, onUnhandledRequest: otherOnUnhandledRequest }, async (otherInterceptor) => {
      await promiseIfRemote(otherInterceptor.get('/users').respond({ status: 204 }), otherInterceptor);

      await usingHttpInterceptor<{
        '/users': { GET: MethodSchema };
      }>({ ...interceptorOptions, type, onUnhandledRequest }, async (interceptor) => {
        const handler = await promiseIfRemote(
          interceptor.get('/users').with(restriction).respond({ status: 204 }),
          interceptor,
        );

        const responsePromise = fetch(joinURL(baseURL, '/users'), { method: 'GET' });
        await restrictionStartedPromise;

        await promiseIfRemote(otherInterceptor.clear(), otherInterceptor);
        restrictionReleasedPromise.resolve();

        await expectFetchError(responsePromise);

        expect(handler.requests).toHaveLength(0);
        expect(otherOnUnhandledRequest).not.toHaveBeenCalled();
        expect(onUnhandledRequest).toHaveBeenCalledTimes(1);
      });
    });
  });

  it('should intercept requests with older handlers cleared and redeclared while newer handlers are matching them', async () => {
    const restrictionStartedPromise = createPromiseWithResolvers<void>();
    const restrictionReleasedPromise = createPromiseWithResolvers<void>();

    const restriction = vi.fn(async () => {
      restrictionStartedPromise.resolve();
      await restrictionReleasedPromise;
      return false;
    });

    await usingHttpInterceptor<{
      '/users': { GET: MethodSchema };
    }>(interceptorOptions, async (interceptor) => {
      const olderHandler = await promiseIfRemote(interceptor.get('/users').respond({ status: 204 }), interceptor);

      const handler = await promiseIfRemote(
        interceptor.get('/users').with(restriction).respond({ status: 204 }),
        interceptor,
      );

      const responsePromise = fetch(joinURL(baseURL, '/users'), { method: 'GET' });
      await restrictionStartedPromise;

      await promiseIfRemote(olderHandler.clear().respond({ status: 204 }), interceptor);
      restrictionReleasedPromise.resolve();

      const response = await responsePromise;
      expect(response.status).toBe(204);

      expect(handler.requests).toHaveLength(0);
      expect(olderHandler.requests).toHaveLength(1);
    });
  });

  // Local interceptors receive requests in the same process, so a request sent before a clear cannot arrive after it.
  if (type === 'remote') {
    // Browsers may send a CORS preflight before the request, which is not held.
    function isGetRequestMessage(message: InterceptorServerEventMessage) {
      return message.channel === 'interceptors/http/requests/handle' && message.data.request.method === 'GET';
    }

    // An older interceptor handles the request, because browsers resend requests rejected on a reused connection, and
    // the resent request reaches the server after the clear.
    it('should not intercept requests sent before a clear with handlers declared after it', async () => {
      await usingHeldInterceptorWorkerMessages(isGetRequestMessage, async (messages) => {
        await usingHttpInterceptor<{
          '/users': { GET: MethodSchema };
        }>(interceptorOptions, async (olderInterceptor) => {
          const olderHandler = await promiseIfRemote(
            olderInterceptor.get('/users').respond({ status: 204 }),
            olderInterceptor,
          );

          await usingHttpInterceptor<{
            '/users': { GET: MethodSchema };
          }>(interceptorOptions, async (interceptor) => {
            const responsePromise = fetch(joinURL(baseURL, '/users'), { method: 'GET' });
            await messages.heldPromise;

            await promiseIfRemote(interceptor.clear(), interceptor);
            const handler = await promiseIfRemote(interceptor.get('/users').respond({ status: 204 }), interceptor);

            messages.release();

            const response = await responsePromise;
            expect(response.status).toBe(204);

            expect(handler.requests).toHaveLength(0);
            expect(olderHandler.requests).toHaveLength(1);
          });
        });
      });
    });

    it('should intercept requests sent before another interceptor is cleared', async () => {
      await usingHeldInterceptorWorkerMessages(isGetRequestMessage, async (messages) => {
        await usingHttpInterceptor<{
          '/users': { GET: MethodSchema };
        }>({ ...interceptorOptions, baseURL: joinURL(baseURL, '/other') }, async (otherInterceptor) => {
          await usingHttpInterceptor<{
            '/users': { GET: MethodSchema };
          }>(interceptorOptions, async (interceptor) => {
            const handler = await promiseIfRemote(interceptor.get('/users').respond({ status: 204 }), interceptor);

            const responsePromise = fetch(joinURL(baseURL, '/users'), { method: 'GET' });
            await messages.heldPromise;

            await promiseIfRemote(otherInterceptor.clear(), otherInterceptor);

            messages.release();

            const response = await responsePromise;
            expect(response.status).toBe(204);

            expect(handler.requests).toHaveLength(1);
          });
        });
      });
    });
  }

  it('should apply the unhandled request strategy of the last started interceptor if it is cleared while requests are being handled', async () => {
    const restrictionStartedPromise = createPromiseWithResolvers<void>();
    const restrictionReleasedPromise = createPromiseWithResolvers<void>();

    const restriction = vi.fn(async () => {
      restrictionStartedPromise.resolve();
      await restrictionReleasedPromise;
      return false;
    });

    const onUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>();
    const otherOnUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>(() => ({
      action: 'reject',
      log: false,
    }));

    await usingHttpInterceptor<{
      '/users': { GET: MethodSchema };
    }>({ ...interceptorOptions, type, onUnhandledRequest }, async (interceptor) => {
      await promiseIfRemote(interceptor.get('/users').with(restriction).respond({ status: 204 }), interceptor);

      await usingHttpInterceptor<{
        '/users': { GET: MethodSchema };
      }>({ ...interceptorOptions, type, onUnhandledRequest: otherOnUnhandledRequest }, async (otherInterceptor) => {
        const responsePromise = fetch(joinURL(baseURL, '/users'), { method: 'GET' });
        await restrictionStartedPromise;

        await promiseIfRemote(otherInterceptor.clear(), otherInterceptor);
        restrictionReleasedPromise.resolve();

        await expectFetchError(responsePromise);

        expect(restriction).toHaveBeenCalledTimes(1);
        expect(otherOnUnhandledRequest).toHaveBeenCalledTimes(1);
        expect(onUnhandledRequest).not.toHaveBeenCalled();
      });
    });
  });

  // No HTTP counterpart for "should apply the unhandled connection strategy of an older interceptor if the last started
  // one is cleared while connections are being handled": a cleared HTTP interceptor still responds to its pending
  // requests, while clearing a WebSocket interceptor drops its connections.

  // No HTTP counterpart for "should clear only clients held by the selected interceptor": WebSocket connections are
  // long-lived, so one can outlive the clear of an interceptor holding it.

  // No HTTP counterpart for "should clear only clients held by the selected interceptor with the same base URL":
  // WebSocket connections are long-lived, so one can outlive the clear of an interceptor holding it.

  // No HTTP counterpart for "should keep connections shared with another interceptor open after cleared": WebSocket
  // connections are long-lived, so one can outlive the clear of an interceptor holding it.

  // No HTTP counterpart for "should apply the unhandled message strategy of an older interceptor to connections shared
  // with it after the last started one is cleared": WebSocket connections are long-lived, so one can outlive the clear of
  // an interceptor holding it.

  // No HTTP counterpart for "should close connections shared with other interceptors after all of them are cleared":
  // WebSocket connections are long-lived, so one can outlive the clear of an interceptor holding it.

  // No HTTP counterpart for "should keep connections open for the remaining interceptors if another one is cleared while
  // they open": WebSocket connection effects run while a connection opens, so they can clear an interceptor sharing it.

  // No HTTP counterpart for "should keep connections open for the remaining interceptors if another one is cleared while
  // a connection handler decides them": WebSocket connections are long-lived, so one can outlive the clear of an
  // interceptor holding it.

  // No HTTP counterpart for "should keep connections open for the remaining interceptors if another one is cleared after
  // a connection handler decides them": WebSocket connections are long-lived, so one can outlive the clear of an
  // interceptor holding it.

  // No HTTP counterpart for "should close connections if their only interceptor is cleared while they open": WebSocket
  // connection effects run while a connection opens, so they can clear the interceptor holding it.

  it('should not save intercepted requests after cleared while a request is being handled', async () => {
    await usingHttpInterceptor<{
      '/users': { GET: MethodWithSearchParamsSchema };
    }>(interceptorOptions, async (interceptor) => {
      const responseStartedPromise = createPromiseWithResolvers<void>();
      const responseReleasedPromise = createPromiseWithResolvers<void>();

      const handler = await promiseIfRemote(
        interceptor.get('/users').respond(async (request) => {
          if (request.searchParams.get('value') === 'pending') {
            responseStartedPromise.resolve();
            await responseReleasedPromise;
          }
          return { status: 204 };
        }),
        interceptor,
      );

      const existingResponse = await fetch(joinURL(baseURL, '/users'), { method: 'GET' });
      expect(existingResponse.status).toBe(204);

      const handlerRequests = handler.requests;
      expect(handlerRequests).toHaveLength(1);

      const pendingSearchParams = new HttpSearchParams({ value: 'pending' });

      const pendingResponsePromise = fetch(joinURL(baseURL, `/users?${pendingSearchParams.toString()}`), {
        method: 'GET',
      });
      await responseStartedPromise;

      await promiseIfRemote(interceptor.clear(), interceptor);

      const nextHandler = await promiseIfRemote(interceptor.get('/users').respond({ status: 204 }), interceptor);

      responseReleasedPromise.resolve();

      await Promise.allSettled([pendingResponsePromise]);

      const nextResponse = await fetch(joinURL(baseURL, '/users'), { method: 'GET' });
      expect(nextResponse.status).toBe(204);

      expect(nextHandler.requests).toHaveLength(1);

      expect(handler.requests).toBe(handlerRequests);
      expect(handlerRequests).toEqual([]);
    });
  });

  it.each([{ restrictionResult: true }, { restrictionResult: false }])(
    'should not handle requests after cleared while they are being matched (restriction result: $restrictionResult)',
    async ({ restrictionResult }) => {
      const restrictionStartedPromise = createPromiseWithResolvers<void>();
      const restrictionReleasedPromise = createPromiseWithResolvers<void>();

      const restriction = vi.fn(async () => {
        restrictionStartedPromise.resolve();
        await restrictionReleasedPromise;
        return restrictionResult;
      });

      const onUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>(() => ({
        action: 'reject',
        log: false,
      }));

      await usingHttpInterceptor<{
        '/users': { GET: MethodSchema };
      }>({ ...interceptorOptions, type, onUnhandledRequest }, async (olderInterceptor) => {
        // The older interceptor is not cleared, so its handler could still respond if it were tried.
        const olderHandler = await promiseIfRemote(
          olderInterceptor.get('/users').respond({ status: 204 }),
          olderInterceptor,
        );

        await usingHttpInterceptor<{
          '/users': { GET: MethodSchema };
        }>({ ...interceptorOptions, type, onUnhandledRequest }, async (interceptor) => {
          const handler = await promiseIfRemote(
            interceptor.get('/users').with(restriction).respond({ status: 204 }),
            interceptor,
          );

          const responsePromise = fetch(joinURL(baseURL, '/users'), { method: 'GET' });
          await restrictionStartedPromise;

          await promiseIfRemote(interceptor.clear(), interceptor);

          // Redeclaring the cleared handler would apply its new response to the request being matched.
          await promiseIfRemote(handler.respond({ status: 204 }).times(1), interceptor);

          restrictionReleasedPromise.resolve();

          await expectFetchError(responsePromise);

          expect(restriction).toHaveBeenCalledTimes(1);
          expect(handler.requests).toHaveLength(0);
          expect(olderHandler.requests).toHaveLength(0);
          expect(onUnhandledRequest).toHaveBeenCalledTimes(1);

          await expectHttpTimesCheckError(() => promiseIfRemote(interceptor.checkTimes(), interceptor), {
            message: 'Expected exactly 1 request, but got 0.',
            expectedNumberOfRequests: 1,
          });
        });
      });
    },
  );

  // No HTTP counterpart for "should close connections if their only interceptor is cleared while a connection handler
  // decides them (restriction result: $restrictionResult)": HTTP requests open no connection that a cleared interceptor
  // must close.

  it('should not record unmatched requests of handlers cleared while older handlers are matching them', async () => {
    const olderRestrictionStartedPromise = createPromiseWithResolvers<void>();
    const olderRestrictionReleasedPromise = createPromiseWithResolvers<void>();

    const olderRestriction = vi.fn(async () => {
      olderRestrictionStartedPromise.resolve();
      await olderRestrictionReleasedPromise;
      return false;
    });

    const onUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>(() => ({
      action: 'reject',
      log: false,
    }));

    await usingHttpInterceptor<{
      '/users': { GET: MethodWithSearchParamsSchema };
    }>({ ...interceptorOptions, type, onUnhandledRequest }, async (olderInterceptor) => {
      const olderHandler = await promiseIfRemote(
        olderInterceptor.get('/users').with(olderRestriction).respond({ status: 204 }).times(1),
        olderInterceptor,
      );

      await usingHttpInterceptor<{
        '/users': { GET: MethodWithSearchParamsSchema };
      }>({ ...interceptorOptions, type, onUnhandledRequest }, async (interceptor) => {
        const handler = await promiseIfRemote(
          interceptor
            .get('/users')
            .with({ searchParams: { value: '1' } })
            .respond({ status: 204 })
            .times(1),
          interceptor,
        );

        // The newer handler fails to match before the older one starts matching. Redeclaring it with a restriction and
        // a times limit makes it save any unmatched request still recorded for it.
        const responsePromise = fetch(joinURL(baseURL, '/users'), { method: 'GET' });
        await olderRestrictionStartedPromise;

        await promiseIfRemote(interceptor.clear(), interceptor);

        await promiseIfRemote(
          handler
            .with({ searchParams: { value: '1' } })
            .respond({ status: 204 })
            .times(1),
          interceptor,
        );

        olderRestrictionReleasedPromise.resolve();

        await expectFetchError(responsePromise);

        expect(olderRestriction).toHaveBeenCalledTimes(1);
        expect(onUnhandledRequest).toHaveBeenCalledTimes(1);

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: 'Expected exactly 1 matching request, but got 0.',
          expectedNumberOfRequests: 1,
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(olderHandler.checkTimes(), olderHandler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: GET ${joinURL(baseURL, '/users')}`,
            '     Computed restriction:',
            `       ${color.green('- return true')}`,
            `       ${color.red('+ return false')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });
      });
    });
  });

  // No HTTP counterpart for "should not apply the unhandled connection strategy after cleared while a connection is being
  // handled": a cleared HTTP interceptor still responds to its pending requests, while clearing a WebSocket interceptor
  // drops its connections.

  it('should apply the unhandled request strategy after cleared while a request is being handled', async () => {
    const restrictionStartedPromise = createPromiseWithResolvers<void>();
    const restrictionReleasedPromise = createPromiseWithResolvers<void>();

    const restriction = vi.fn(async () => {
      restrictionStartedPromise.resolve();
      await restrictionReleasedPromise;
      return false;
    });

    const onUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>(() => ({
      action: 'reject',
      log: false,
    }));

    await usingHttpInterceptor<{
      '/users': { GET: MethodSchema };
    }>({ ...interceptorOptions, type, onUnhandledRequest }, async (interceptor) => {
      await promiseIfRemote(interceptor.get('/users').with(restriction).respond({ status: 204 }), interceptor);

      const responsePromise = fetch(joinURL(baseURL, '/users'), { method: 'GET' });
      await restrictionStartedPromise;

      await promiseIfRemote(interceptor.clear(), interceptor);
      restrictionReleasedPromise.resolve();

      await expectFetchError(responsePromise);

      expect(restriction).toHaveBeenCalledTimes(1);
      expect(onUnhandledRequest).toHaveBeenCalledTimes(1);
    });
  });

  // No HTTP counterpart for "should not apply the unhandled connection strategy after cleared while a connection is being
  // delayed": a cleared HTTP interceptor still responds to its pending requests, while clearing a WebSocket interceptor
  // drops its connections.

  it('should apply the unhandled request strategy after cleared while a request is being delayed', async () => {
    const delayStartedPromise = createPromiseWithResolvers<void>();
    const delayReleasedPromise = createPromiseWithResolvers<void>();

    const onUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>(() => ({
      action: 'reject',
      log: false,
    }));

    await usingHttpInterceptor<{
      '/users': { GET: MethodSchema };
    }>({ ...interceptorOptions, type, onUnhandledRequest }, async (interceptor) => {
      await promiseIfRemote(
        interceptor
          .get('/users')
          .delay(async () => {
            delayStartedPromise.resolve();
            await delayReleasedPromise;
            return 0;
          })
          .respond({ status: 204 }),
        interceptor,
      );

      const responsePromise = fetch(joinURL(baseURL, '/users'), { method: 'GET' });
      await delayStartedPromise;

      await promiseIfRemote(interceptor.clear(), interceptor);
      delayReleasedPromise.resolve();

      await expectFetchError(responsePromise);

      expect(onUnhandledRequest).toHaveBeenCalledTimes(1);
    });
  });

  // No HTTP counterpart for "should apply the unhandled message strategy after cleared while a message from a closed
  // client is being handled": a client that aborts an HTTP request withdraws it, while a WebSocket message stays sent
  // after its client closes.

  // Local interceptors receive requests without an interceptor server, which reports that a client disconnected. Browsers
  // may not close the connection of an aborted request if the page has a service worker, such as the one registered by
  // local interceptors.
  if (type === 'remote' && platform === 'node') {
    function isAbortMessage(message: InterceptorServerEventMessage) {
      return message.channel === 'interceptors/http/requests/abort';
    }

    it('should not intercept requests from closed clients with handlers redeclared after cleared while the requests were being matched', async () => {
      const restrictionStartedPromise = createPromiseWithResolvers<void>();
      const restrictionReleasedPromise = createPromiseWithResolvers<void>();

      const restriction = vi.fn(async () => {
        restrictionStartedPromise.resolve();
        await restrictionReleasedPromise;
        return false;
      });

      await usingHeldInterceptorWorkerMessages(isAbortMessage, async (messages) => {
        await usingHttpInterceptor<{
          '/users': { GET: MethodWithSearchParamsSchema };
        }>(interceptorOptions, async (interceptor) => {
          const olderHandler = await promiseIfRemote(interceptor.get('/users').respond({ status: 204 }), interceptor);
          await promiseIfRemote(interceptor.get('/users').with(restriction).respond({ status: 204 }), interceptor);

          const abortController = new AbortController();
          const abortedResponsePromise = fetch(joinURL(baseURL, '/users?value=aborted'), {
            method: 'GET',
            signal: abortController.signal,
          });
          await restrictionStartedPromise;

          abortController.abort();
          await expect(abortedResponsePromise).rejects.toThrow();

          await messages.heldPromise;
          messages.release();

          await promiseIfRemote(interceptor.clear(), interceptor);
          await promiseIfRemote(olderHandler.respond({ status: 204 }), interceptor);

          restrictionReleasedPromise.resolve();

          // The aborted request finishes being handled before the next one starts.
          const response = await fetch(joinURL(baseURL, '/users?value=next'), { method: 'GET' });
          expect(response.status).toBe(204);

          expect(olderHandler.requests.map((request) => request.searchParams.get('value'))).toEqual(['next']);
          expect(restriction).toHaveBeenCalledTimes(1);
        });
      });
    });
  }

  // No HTTP counterpart for "should apply the unhandled connection strategy of an older interceptor if the last started
  // one is cleared while computing its strategy": a cleared HTTP interceptor still responds to its pending requests,
  // while clearing a WebSocket interceptor drops its connections.

  // No HTTP counterpart for "should close connections if their only interceptor is cleared while computing its unhandled
  // connection strategy": HTTP requests open no connection that a cleared interceptor must close.

  it('should keep the unhandled request strategy after cleared', async () => {
    const onUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>(() => ({
      action: 'reject',
      log: false,
    }));

    await usingHttpInterceptor<{
      '/users': { GET: MethodSchema };
    }>({ ...interceptorOptions, type, onUnhandledRequest }, async (interceptor) => {
      await promiseIfRemote(interceptor.clear(), interceptor);

      await expectFetchError(fetch(joinURL(baseURL, '/users'), { method: 'GET' }));

      expect(onUnhandledRequest).toHaveBeenCalledTimes(1);
    });
  });
}
