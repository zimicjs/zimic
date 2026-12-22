import { HttpRequest, HttpResponse, HttpSchema, StrictFormData } from '@zimic/http';
import { createPromiseWithResolvers } from '@zimic/utils/data';
import { expectFetchError } from '@zimic/utils/fetch';
import { joinURL } from '@zimic/utils/url';
import { expectTypeOf, expect, vi, it, beforeAll, afterAll, describe, beforeEach, afterEach } from 'vitest';

import { SharedHttpInterceptorImplementation } from '@/http/interceptor/HttpInterceptorImplementation';
import LocalHttpInterceptor from '@/http/interceptor/LocalHttpInterceptor';
import RemoteHttpInterceptor from '@/http/interceptor/RemoteHttpInterceptor';
import { HttpInterceptorType, UnhandledRequestStrategy } from '@/http/interceptor/types/options';
import HttpInterceptorWorker from '@/http/interceptorWorker/HttpInterceptorWorker';
import LocalHttpInterceptorWorker from '@/http/interceptorWorker/LocalHttpInterceptorWorker';
import {
  createInternalHttpInterceptor,
  InterceptorServerEventMessage,
  usingHeldInterceptorWorkerMessages,
  usingHttpInterceptor,
} from '@tests/utils/interceptors';
import { promiseIfRemote } from '@tests/utils/promises';

import { HttpRequestHandlerRequestMatch } from '../../HttpRequestHandlerImplementation';
import type LocalHttpRequestHandler from '../../LocalHttpRequestHandler';
import RemoteHttpRequestHandler from '../../RemoteHttpRequestHandler';
import {
  HttpInterceptorRequest,
  HTTP_INTERCEPTOR_REQUEST_HIDDEN_PROPERTIES,
  HTTP_INTERCEPTOR_RESPONSE_HIDDEN_PROPERTIES,
} from '../../types/requests';
import { SharedHttpRequestHandlerTestOptions, Schema, MethodSchema, HeadersSchema } from './types';
import { expectStatusResponseDeclaration } from './utils';

export function declareDefaultHttpRequestHandlerTests(
  options: SharedHttpRequestHandlerTestOptions & {
    type: HttpInterceptorType;
    Handler: typeof LocalHttpRequestHandler | typeof RemoteHttpRequestHandler;
  },
) {
  const { platform, type, startServer, stopServer, getBaseURL, Handler } = options;

  let baseURL: string;

  let interceptor: LocalHttpInterceptor<Schema> | RemoteHttpInterceptor<Schema>;
  let interceptorImplementation: SharedHttpInterceptorImplementation<Schema>;

  beforeAll(async () => {
    if (type === 'remote') {
      await startServer?.();
    }
  });

  beforeEach(async () => {
    baseURL = await getBaseURL(type);

    interceptor = createInternalHttpInterceptor<Schema>({ type, baseURL });
    interceptorImplementation = interceptor.implementation as SharedHttpInterceptorImplementation<Schema>;

    expect(interceptor.platform).toBe(null);

    await interceptor.start();

    expect(interceptor.platform).toBe(platform);
  });

  afterEach(async () => {
    await interceptor.stop();
  });

  afterAll(async () => {
    if (type === 'remote') {
      await stopServer?.();
    }
  });

  it('should provide access to the method and path', () => {
    const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users');

    expectTypeOf<typeof handler.method>().toEqualTypeOf<'POST'>();
    expect(handler.method).toBe('POST');

    expectTypeOf<typeof handler.path>().toEqualTypeOf<'/users'>();
    expect(handler.path).toBe('/users');
  });

  it('should not match any request if contains no declared response', async () => {
    const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users');

    const request = new Request(baseURL);
    const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);
    expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
      success: false,
      cause: 'missingResponseDeclaration',
    });
  });

  it('should match any request if contains a declared response and no restrictions', async () => {
    const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users').respond({
      status: 200,
      body: { success: true },
    });

    const request = new Request(baseURL);
    const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);
    expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });

    await promiseIfRemote(handler.with({}), interceptor);

    expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
  });

  it('should not match any request if cleared', async () => {
    const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users');

    const request = new Request(baseURL);
    const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);
    expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
      success: false,
      cause: 'missingResponseDeclaration',
    });

    await promiseIfRemote(handler.clear(), interceptor);
    expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
      success: false,
      cause: 'missingResponseDeclaration',
    });

    await promiseIfRemote(
      handler.respond({
        status: 200,
        body: { success: true },
      }),
      interceptor,
    );
    expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });

    await promiseIfRemote(handler.clear(), interceptor);
    expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
      success: false,
      cause: 'missingResponseDeclaration',
    });

    await promiseIfRemote(
      handler.respond({
        status: 200,
        body: { success: true },
      }),
      interceptor,
    );
    expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
  });

  it.each([
    { condition: 'cleared', declareAfterClear: () => undefined },
    {
      condition: 'cleared and redeclared',
      declareAfterClear: (handler: { respond: (declaration: { status: 200; body: { success: true } }) => unknown }) =>
        handler.respond({ status: 200, body: { success: true } }),
    },
  ])('should not match requests if $condition while they are being matched', async ({ declareAfterClear }) => {
    const restrictionStartedPromise = createPromiseWithResolvers<void>();
    const restrictionReleasedPromise = createPromiseWithResolvers<void>();

    const onUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>(() => ({
      action: 'reject',
      log: false,
    }));

    await usingHttpInterceptor<Schema>(
      { type, baseURL, requestSaving: { enabled: true }, onUnhandledRequest },
      async (interceptor) => {
        const handler = await promiseIfRemote(
          interceptor
            .post('/users')
            .with(async () => {
              restrictionStartedPromise.resolve();
              await restrictionReleasedPromise;
              return true;
            })
            .respond({ status: 200, body: { success: true } }),
          interceptor,
        );

        const responsePromise = fetch(joinURL(baseURL, '/users'), { method: 'POST' });
        await restrictionStartedPromise;

        await promiseIfRemote(handler.clear(), interceptor);
        await declareAfterClear(handler);
        restrictionReleasedPromise.resolve();

        await expectFetchError(responsePromise);

        expect(handler.requests).toHaveLength(0);
        expect(onUnhandledRequest).toHaveBeenCalledTimes(1);

        handler.times(0);
        await promiseIfRemote(handler.checkTimes(), handler);
      },
    );
  });

  // Local interceptors receive requests in the same process, so a request sent before a clear cannot arrive after it.
  if (type === 'remote') {
    // An older handler handles the request, because browsers resend requests rejected on a reused connection, and the
    // resent request reaches the server after the clear.
    it('should not match requests sent before a clear even if redeclared after it', async () => {
      // Messages are held only by workers started while holding them, so the worker of the default interceptor stops.
      await interceptor.stop();

      // Browsers may send a CORS preflight before the request, which is not held.
      function isPostRequestMessage(message: InterceptorServerEventMessage) {
        return message.channel === 'interceptors/http/requests/handle' && message.data.request.method === 'POST';
      }

      await usingHeldInterceptorWorkerMessages(isPostRequestMessage, async (messages) => {
        await usingHttpInterceptor<Schema>({ type, baseURL, requestSaving: { enabled: true } }, async (interceptor) => {
          const olderHandler = await promiseIfRemote(
            interceptor.post('/users').respond({ status: 200, body: { success: true } }),
            interceptor,
          );

          const handler = await promiseIfRemote(
            interceptor.post('/users').respond({ status: 200, body: { success: true } }),
            interceptor,
          );

          const responsePromise = fetch(joinURL(baseURL, '/users'), { method: 'POST' });
          await messages.heldPromise;

          await promiseIfRemote(handler.clear().respond({ status: 200, body: { success: true } }), interceptor);

          messages.release();

          const response = await responsePromise;
          expect(response.status).toBe(200);

          expect(handler.requests).toHaveLength(0);
          expect(olderHandler.requests).toHaveLength(1);
        });
      });
    });
  }

  // No HTTP counterpart for "should match messages again if cleared and declared with $declaration": a request needs a
  // response, so only `respond` makes a cleared HTTP handler match again, as covered above.

  // No HTTP counterpart for "should match connections again if cleared and declared with $declaration": a request needs
  // a response, so only `respond` makes a cleared HTTP handler match again, as covered above.

  it.each([
    { condition: 'cleared', declareAfterClear: () => undefined },
    {
      condition: 'cleared and redeclared',
      declareAfterClear: (handler: { respond: (declaration: { status: 200; body: { success: true } }) => unknown }) =>
        handler.respond({ status: 200, body: { success: true } }),
    },
  ])('should not respond to requests if $condition while computing their response', async ({ declareAfterClear }) => {
    const responseStartedPromise = createPromiseWithResolvers<void>();
    const responseReleasedPromise = createPromiseWithResolvers<void>();

    const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users').respond(
      async () => {
        responseStartedPromise.resolve();
        await responseReleasedPromise;
        return { status: 200, body: { success: true } };
      },
    );

    const request = new Request(baseURL);
    const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);
    const responseDeclarationPromise = handler.applyResponseDeclaration(parsedRequest);

    await responseStartedPromise;
    await promiseIfRemote(handler.clear(), interceptor);
    await declareAfterClear(handler);
    responseReleasedPromise.resolve();

    expect(await responseDeclarationPromise).toBe(undefined);
  });

  it('should not respond to requests if cleared while reading their response body', async () => {
    type StreamMethodSchema = HttpSchema.Method<{
      response: { 200: { body: ReadableStream } };
    }>;

    const onUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>(() => ({
      action: 'reject',
      log: false,
    }));

    await usingHttpInterceptor<{ '/users': { POST: StreamMethodSchema } }>(
      { type, baseURL, requestSaving: { enabled: true }, onUnhandledRequest },
      async (interceptor) => {
        const handler = await promiseIfRemote(
          interceptor.post('/users').respond(() => ({
            status: 200,
            // Saving the request reads the response body, which pulls from this stream only after the response is
            // created.
            body: new ReadableStream<Uint8Array>(
              {
                async pull(controller) {
                  await promiseIfRemote(handler.clear(), interceptor);
                  controller.enqueue(new TextEncoder().encode('body'));
                  controller.close();
                },
              },
              { highWaterMark: 0 },
            ),
          })),
          interceptor,
        );

        await expectFetchError(fetch(joinURL(baseURL, '/users'), { method: 'POST' }));

        expect(handler.requests).toHaveLength(0);
        expect(onUnhandledRequest).toHaveBeenCalledTimes(1);
      },
    );
  });

  it('should respond to requests if redeclared while computing their response', async () => {
    type RedeclaredMethodSchema = HttpSchema.Method<{
      response: { 200: {}; 401: {} };
    }>;

    await usingHttpInterceptor<{ '/users': { POST: RedeclaredMethodSchema } }>(
      { type, baseURL },
      async (interceptor) => {
        const handler = await promiseIfRemote(
          interceptor.post('/users').respond(async () => {
            await promiseIfRemote(handler.respond({ status: 401 }), interceptor);
            return { status: 200 };
          }),
          interceptor,
        );

        const firstResponse = await fetch(joinURL(baseURL, '/users'), { method: 'POST' });
        expect(firstResponse.status).toBe(200);

        const secondResponse = await fetch(joinURL(baseURL, '/users'), { method: 'POST' });
        expect(secondResponse.status).toBe(401);
      },
    );
  });

  it('should create response with declared status and body', async () => {
    const responseStatus = 200;
    const responseBody = { success: true } as const;

    const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users').respond({
      status: responseStatus,
      body: responseBody,
    });

    const request = new Request(baseURL);
    const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

    const responseDeclaration = (await handler.applyResponseDeclaration(parsedRequest))!;
    expectStatusResponseDeclaration(responseDeclaration);

    expect(responseDeclaration.status).toBe(responseStatus);
    expect(responseDeclaration.body).toEqual(responseBody);
  });

  it('should create response with declared status and body factory', async () => {
    const responseStatus = 200;
    const responseBody = { success: true } as const;

    const responseFactory = vi.fn(
      (_request: HttpInterceptorRequest<'/users', MethodSchema>) =>
        ({ status: responseStatus, body: responseBody }) as const,
    );

    const handler = new Handler<Schema, 'POST', '/users', 200>(interceptorImplementation, 'POST', '/users');
    await promiseIfRemote(handler.respond(responseFactory), interceptor);

    const request = new Request(baseURL);
    const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

    const responseDeclaration = (await handler.applyResponseDeclaration(parsedRequest))!;
    expectStatusResponseDeclaration(responseDeclaration);

    expect(responseDeclaration.status).toBe(responseStatus);
    expect(responseDeclaration.body).toEqual(responseBody);
    expect(responseDeclaration.status).toBe(responseStatus);
    expect(responseDeclaration.body).toEqual(responseBody);

    expect(responseFactory).toHaveBeenCalledTimes(1);
  });

  it('should not throw an error if trying to create a response without a declared response', async () => {
    const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users');

    const request = new Request(baseURL);
    const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

    const responseDeclarationPromise = handler.applyResponseDeclaration(parsedRequest);
    await expect(responseDeclarationPromise).resolves.toBe(undefined);
  });

  // No HTTP counterpart for "should not respond to messages if $condition while running their effect": HTTP handlers
  // declare no effects, because a request has no open socket for an effect to act on.

  it('should keep track of the intercepted requests and responses', async () => {
    const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users').respond({
      status: 200,
      body: { success: true },
    });

    const firstRequest = new Request(baseURL);
    const parsedFirstRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(firstRequest);

    const firstResponseDeclaration = (await handler.applyResponseDeclaration(parsedFirstRequest))!;
    expectStatusResponseDeclaration(firstResponseDeclaration);

    const firstResponse = Response.json(firstResponseDeclaration.body, {
      status: firstResponseDeclaration.status,
    });
    const firstResponseClone = firstResponse.clone();
    const parsedFirstResponse = await LocalHttpInterceptorWorker.parseRawResponse<MethodSchema, 200>(firstResponse);

    handler.saveInterceptedRequest(parsedFirstRequest, parsedFirstResponse);

    expect(handler.requests).toHaveLength(1);

    expect(handler.requests[0].url).toEqual(firstRequest.url);
    expect(handler.requests[0].method).toEqual(firstRequest.method);
    expect(handler.requests[0].response.status).toBe(firstResponse.status);
    expect(handler.requests[0].response.body).toEqual(await firstResponse.json());

    const secondRequest = new Request(joinURL(baseURL, '/path'));
    const parsedSecondRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(secondRequest);

    const secondResponseDeclaration = (await handler.applyResponseDeclaration(parsedSecondRequest))!;
    expectStatusResponseDeclaration(secondResponseDeclaration);

    const secondResponse = Response.json(secondResponseDeclaration.body, { status: secondResponseDeclaration.status });
    const parsedSecondResponse = await LocalHttpInterceptorWorker.parseRawResponse<MethodSchema, 200>(secondResponse);

    handler.saveInterceptedRequest(parsedSecondRequest, parsedSecondResponse);

    expect(handler.requests).toHaveLength(2);

    expect(handler.requests[0].url).toEqual(firstRequest.url);
    expect(handler.requests[0].method).toEqual(firstRequest.method);
    expect(handler.requests[0].response.status).toBe(firstResponse.status);
    expect(handler.requests[0].response.body).toEqual(await firstResponseClone.json());

    expect(handler.requests[1].url).toEqual(secondRequest.url);
    expect(handler.requests[1].method).toEqual(secondRequest.method);
    expect(handler.requests[1].response.status).toBe(secondResponse.status);
    expect(handler.requests[1].response.body).toEqual(await secondResponse.json());
  });

  it('should clear the intercepted requests and responses after cleared', async () => {
    const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users').respond({
      status: 200,
      body: { success: true },
    });

    const firstRequest = new Request(baseURL);
    const parsedFirstRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(firstRequest);

    const firstResponseDeclaration = (await handler.applyResponseDeclaration(parsedFirstRequest))!;
    expectStatusResponseDeclaration(firstResponseDeclaration);

    const firstResponse = Response.json(firstResponseDeclaration.body, {
      status: firstResponseDeclaration.status,
    });
    const firstResponseClone = firstResponse.clone();
    const parsedFirstResponse = await LocalHttpInterceptorWorker.parseRawResponse<MethodSchema, 200>(firstResponse);

    handler.saveInterceptedRequest(parsedFirstRequest, parsedFirstResponse);

    expect(handler.requests).toHaveLength(1);

    expect(handler.requests[0].url).toEqual(firstRequest.url);
    expect(handler.requests[0].method).toEqual(firstRequest.method);
    expect(handler.requests[0].response.status).toBe(firstResponse.status);
    expect(handler.requests[0].response.body).toEqual(await firstResponseClone.json());

    await promiseIfRemote(handler.clear(), interceptor);

    expect(handler.requests).toHaveLength(0);
  });

  it('should provide access to the raw intercepted requests and responses', async () => {
    const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users').respond({
      status: 200,
      body: { success: true },
    });

    const request = new Request(baseURL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'User' } satisfies MethodSchema['request']['body']),
    });
    const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

    const responseDeclaration = (await handler.applyResponseDeclaration(parsedRequest))!;
    expectStatusResponseDeclaration(responseDeclaration);

    const response = Response.json(responseDeclaration.body, { status: responseDeclaration.status });
    const parsedResponse = await LocalHttpInterceptorWorker.parseRawResponse<MethodSchema, 200>(response);

    handler.saveInterceptedRequest(parsedRequest, parsedResponse);

    expect(handler.requests).toHaveLength(1);

    expect(handler.requests[0]).toEqual(parsedRequest);

    expectTypeOf(handler.requests[0].raw).toEqualTypeOf<HttpRequest<MethodSchema['request']['body'], HeadersSchema>>();
    expect(handler.requests[0].raw).toBeInstanceOf(Request);
    expect(handler.requests[0].raw.url).toBe(request.url);
    expect(handler.requests[0].raw.method).toBe('POST');
    expect(handler.requests[0].raw.headers).toEqual(request.headers);
    expectTypeOf(handler.requests[0].raw.json).toEqualTypeOf<() => Promise<{ name?: string; value?: number[] }>>();
    expect(await handler.requests[0].raw.json()).toEqual<MethodSchema['request']['body']>({ name: 'User' });
    expectTypeOf(handler.requests[0].raw.formData).toEqualTypeOf<
      () => Promise<FormData | StrictFormData<{ name: string }>>
    >();

    expect(handler.requests[0].response).toEqual(parsedResponse);

    expectTypeOf(handler.requests[0].response.raw).toEqualTypeOf<
      HttpResponse<{ success: true }, { 'content-type': 'application/json' }, 200>
    >();

    expect(handler.requests[0].response.raw).toBeInstanceOf(Response);
    expectTypeOf(handler.requests[0].response.raw.status).toEqualTypeOf<200>();
    expect(handler.requests[0].response.raw.status).toBe(200);
    expect(handler.requests[0].response.raw.headers).toEqual(response.headers);
    expectTypeOf(handler.requests[0].response.raw.json).toEqualTypeOf<() => Promise<{ success: true }>>();
    expect(await handler.requests[0].response.raw.json()).toEqual<MethodSchema['response'][200]['body']>({
      success: true,
    });
    expectTypeOf(handler.requests[0].response.raw.formData).toEqualTypeOf<() => Promise<FormData>>();
  });

  it('should provide no access to hidden properties in raw intercepted requests and responses', async () => {
    const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users').respond({
      status: 200,
      body: { success: true },
    });

    const request = new Request(baseURL);
    const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

    const responseDeclaration = (await handler.applyResponseDeclaration(parsedRequest))!;
    expectStatusResponseDeclaration(responseDeclaration);

    const response = Response.json(responseDeclaration.body, { status: responseDeclaration.status });
    const parsedResponse = await LocalHttpInterceptorWorker.parseRawResponse<MethodSchema, 200>(response);

    handler.saveInterceptedRequest(parsedRequest, parsedResponse);

    expect(handler.requests).toHaveLength(1);

    expect(handler.requests[0]).toEqual(parsedRequest);

    for (const hiddenProperty of HTTP_INTERCEPTOR_REQUEST_HIDDEN_PROPERTIES) {
      expect(handler.requests[0]).not.toHaveProperty(hiddenProperty);
      // @ts-expect-error Trying to access the hidden property.
      expect(handler.requests[0][hiddenProperty]).toBe(undefined);
    }

    expect(handler.requests[0].response).toEqual(parsedResponse);

    for (const hiddenProperty of HTTP_INTERCEPTOR_RESPONSE_HIDDEN_PROPERTIES) {
      expect(handler.requests[0].response).not.toHaveProperty(hiddenProperty);
      // @ts-expect-error Trying to access the hidden property.
      expect(handler.requests[0].response[hiddenProperty]).toBe(undefined);
    }
  });

  it('should clear restrictions after cleared', async () => {
    const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users');

    const request = new Request(baseURL);
    const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);
    expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
      success: false,
      cause: 'missingResponseDeclaration',
    });

    await promiseIfRemote(handler.clear(), interceptor);
    expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
      success: false,
      cause: 'missingResponseDeclaration',
    });

    await promiseIfRemote(
      handler
        .with((_request) => false)
        .respond({
          status: 200,
          body: { success: true },
        }),
      interceptor,
    );
    expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
      success: false,
      cause: 'unmatchedRestrictions',
      diff: {
        computed: { expected: true, received: false },
      },
    });

    await promiseIfRemote(handler.clear(), interceptor);
    expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
      success: false,
      cause: 'missingResponseDeclaration',
    });

    await promiseIfRemote(
      handler.respond({
        status: 200,
        body: { success: true },
      }),
      interceptor,
    );
    expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
  });

  // No HTTP counterpart for "should clear sender restrictions after cleared": an HTTP request is not sent through a
  // connected client.

  if (Handler === RemoteHttpRequestHandler) {
    describe('Promise-like', () => {
      it('should be then-able', async () => {
        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users').respond({
          status: 200,
          body: { success: true },
        });

        await handler;

        expect(handler).toHaveProperty('then', expect.any(Function));
        expect(handler).toHaveProperty('catch', expect.any(Function));
        expect(handler).toHaveProperty('finally', expect.any(Function));

        const fulfillmentListener = vi.fn((syncedHandler: unknown) => {
          expect(syncedHandler).toEqual(handler);

          expect(syncedHandler).not.toHaveProperty('then');
          expect(syncedHandler).toHaveProperty('catch', expect.any(Function));
          expect(syncedHandler).toHaveProperty('finally', expect.any(Function));
        });

        const pendingHandler = handler.with({});
        expect(pendingHandler).toEqual(handler);

        await pendingHandler.then(fulfillmentListener);

        expect(fulfillmentListener).toHaveBeenCalledTimes(1);
      });

      it('should be catch-able', async () => {
        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users').respond({
          status: 200,
          body: { success: true },
        });

        expect(handler).toHaveProperty('then', expect.any(Function));
        expect(handler).toHaveProperty('catch', expect.any(Function));
        expect(handler).toHaveProperty('finally', expect.any(Function));

        const rejectionListener = vi.fn<(error: unknown) => void>();

        const syncedHandler = await handler.with({}).catch(rejectionListener);

        expect(syncedHandler).toEqual(handler);
        expect(syncedHandler).not.toHaveProperty('then');
        expect(rejectionListener).not.toHaveBeenCalled();
      });

      it('should be finally-able', async () => {
        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users').respond({
          status: 200,
          body: { success: true },
        });

        await handler;

        expect(handler).toHaveProperty('then', expect.any(Function));
        expect(handler).toHaveProperty('catch', expect.any(Function));
        expect(handler).toHaveProperty('finally', expect.any(Function));

        const finallyListener = vi.fn();

        const pendingHandler = handler.with({});
        expect(pendingHandler).toEqual(handler);

        const syncedHandler = await pendingHandler.finally(finallyListener);

        expect(syncedHandler).toEqual(handler);
        expect(syncedHandler).not.toHaveProperty('then');
        expect(finallyListener).toHaveBeenCalledTimes(1);
      });
    });
  }
}
