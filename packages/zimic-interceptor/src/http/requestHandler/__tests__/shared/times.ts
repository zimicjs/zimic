import { HttpFormData, HttpHeaders, HttpSearchParams } from '@zimic/http';
import { createPromiseWithResolvers } from '@zimic/utils/data';
import { joinURL } from '@zimic/utils/url';
import color from 'picocolors';
import { expect, it, beforeAll, afterAll, describe, afterEach, beforeEach } from 'vitest';

import { SharedHttpInterceptorImplementation } from '@/http/interceptor/HttpInterceptorImplementation';
import LocalHttpInterceptor from '@/http/interceptor/LocalHttpInterceptor';
import RemoteHttpInterceptor from '@/http/interceptor/RemoteHttpInterceptor';
import { HttpInterceptorType } from '@/http/interceptor/types/options';
import HttpInterceptorWorker from '@/http/interceptorWorker/HttpInterceptorWorker';
import { createInternalHttpInterceptor, usingHttpInterceptor } from '@tests/utils/interceptors';
import { promiseIfRemote } from '@tests/utils/promises';

import { HttpRequestHandlerRequestMatch } from '../../HttpRequestHandlerImplementation';
import type LocalHttpRequestHandler from '../../LocalHttpRequestHandler';
import type RemoteHttpRequestHandler from '../../RemoteHttpRequestHandler';
import { MethodSchema, Schema, SharedHttpRequestHandlerTestOptions } from './types';
import { expectHttpTimesCheckError } from './utils';

export function declareTimesHttpRequestHandlerTests(
  options: SharedHttpRequestHandlerTestOptions & {
    type: HttpInterceptorType;
    Handler: typeof LocalHttpRequestHandler | typeof RemoteHttpRequestHandler;
  },
) {
  const { type, startServer, getBaseURL, stopServer, Handler } = options;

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

    await interceptor.start();
  });

  afterEach(async () => {
    await interceptor.stop();
  });

  afterAll(async () => {
    if (type === 'remote') {
      await stopServer?.();
    }
  });

  describe('Exact number of requests', () => {
    it('should not match more than an exact number of limited requests when requests are handled concurrently', async () => {
      await usingHttpInterceptor<Schema>({ type, baseURL, requestSaving: { enabled: true } }, async (interceptor) => {
        let numberOfEvaluatedRequests = 0;
        const restrictionsReadyPromise = createPromiseWithResolvers<void>();

        const fallbackHandler = await promiseIfRemote(
          interceptor.post('/users').respond({ status: 200, body: { success: true } }),
          interceptor,
        );

        const limitedHandler = await promiseIfRemote(
          interceptor
            .post('/users')
            .with(async () => {
              numberOfEvaluatedRequests++;

              if (numberOfEvaluatedRequests === 2) {
                restrictionsReadyPromise.resolve();
              }

              await restrictionsReadyPromise;
              return true;
            })
            .respond({ status: 200, body: { success: true } })
            .times(1),
          interceptor,
        );

        await Promise.all([
          fetch(joinURL(baseURL, '/users'), { method: 'POST' }),
          fetch(joinURL(baseURL, '/users'), { method: 'POST' }),
        ]);

        expect(limitedHandler.requests).toHaveLength(1);
        expect(fallbackHandler.requests).toHaveLength(1);

        await promiseIfRemote(limitedHandler.checkTimes(), limitedHandler);
      });
    });

    it('should match an exact number of limited requests', async () => {
      const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
        .respond({ status: 200, body: { success: true } })
        .times(1);

      await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
        message: 'Expected exactly 1 request, but got 0.',
        expectedNumberOfRequests: 1,
      });

      const request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
      const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      await promiseIfRemote(handler.checkTimes(), handler);

      await promiseIfRemote(handler.times(2), handler);
      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      await promiseIfRemote(handler.checkTimes(), handler);

      await promiseIfRemote(handler.times(3), handler);
      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      await promiseIfRemote(handler.checkTimes(), handler);
    });

    it('should match less than an exact number of limited requests', async () => {
      const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
        .respond({ status: 200, body: { success: true } })
        .times(2);

      await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
        message: 'Expected exactly 2 requests, but got 0.',
        expectedNumberOfRequests: 2,
      });

      const request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
      const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });

      await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
        message: 'Expected exactly 2 requests, but got 1.',
        expectedNumberOfRequests: 2,
      });

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      await promiseIfRemote(handler.checkTimes(), handler);

      handler.times(4);
      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });

      await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
        message: 'Expected exactly 4 requests, but got 3.',
        expectedNumberOfRequests: 4,
      });
    });

    it('should not match more than an exact number of limited requests', async () => {
      const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
        .respond({ status: 200, body: { success: true } })
        .times(1);

      await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
        message: 'Expected exactly 1 request, but got 0.',
        expectedNumberOfRequests: 1,
      });

      const request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
      const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      await promiseIfRemote(handler.checkTimes(), handler);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
        success: false,
        cause: 'exceededNumberOfRequests',
      });

      await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
        message: 'Expected exactly 1 request, but got 2.',
        expectedNumberOfRequests: 1,
      });

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
        success: false,
        cause: 'exceededNumberOfRequests',
      });

      await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
        message: 'Expected exactly 1 request, but got 3.',
        expectedNumberOfRequests: 1,
      });
    });

    it('should match exactly zero requests', async () => {
      const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
        .respond({ status: 200, body: { success: true } })
        .times(0);

      await promiseIfRemote(handler.checkTimes(), handler);

      const request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
      const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
        success: false,
        cause: 'exceededNumberOfRequests',
      });

      await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
        message: 'Expected exactly 0 requests, but got 1.',
        expectedNumberOfRequests: 0,
      });
    });
  });

  describe('Range number of requests', () => {
    it('should match the minimum number of requests limited in a range', async () => {
      const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
        .respond({ status: 200, body: { success: true } })
        .times(0, 3);

      await promiseIfRemote(handler.checkTimes(), handler);

      const request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
      const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      await promiseIfRemote(handler.checkTimes(), handler);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      await promiseIfRemote(handler.checkTimes(), handler);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      await promiseIfRemote(handler.checkTimes(), handler);
    });

    it('should match less than the minimum number of requests limited in a range', async () => {
      const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
        .respond({ status: 200, body: { success: true } })
        .times(2, 3);

      await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
        message: 'Expected at least 2 and at most 3 requests, but got 0.',
        expectedNumberOfRequests: { min: 2, max: 3 },
      });

      const request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
      const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });

      await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
        message: 'Expected at least 2 and at most 3 requests, but got 1.',
        expectedNumberOfRequests: { min: 2, max: 3 },
      });

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      await promiseIfRemote(handler.checkTimes(), handler);
    });

    it('should match the maximum number of requests limited in a range', async () => {
      const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
        .respond({ status: 200, body: { success: true } })
        .times(2, 3);

      const request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
      const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      await promiseIfRemote(handler.checkTimes(), handler);
    });

    it('should not match more than the maximum number of requests limited in a range', async () => {
      const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
        .respond({ status: 200, body: { success: true } })
        .times(2, 3);

      const request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
      const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      await promiseIfRemote(handler.checkTimes(), handler);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
        success: false,
        cause: 'exceededNumberOfRequests',
      });

      await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
        message: 'Expected at least 2 and at most 3 requests, but got 4.',
        expectedNumberOfRequests: { min: 2, max: 3 },
      });
    });

    it('should match the exact number of requests limited in a range including zero', async () => {
      const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
        .respond({ status: 200, body: { success: true } })
        .times(0, 1);

      await promiseIfRemote(handler.checkTimes(), handler);

      const request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
      const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      await promiseIfRemote(handler.checkTimes(), handler);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
        success: false,
        cause: 'exceededNumberOfRequests',
      });

      await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
        message: 'Expected at least 0 and at most 1 request, but got 2.',
        expectedNumberOfRequests: { min: 0, max: 1 },
      });
    });

    it('should match the exact number of requests limited in a unitary range', async () => {
      const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
        .respond({ status: 200, body: { success: true } })
        .times(1, 1);

      await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
        message: 'Expected exactly 1 request, but got 0.',
        expectedNumberOfRequests: { min: 1, max: 1 },
      });

      const request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
      const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      await promiseIfRemote(handler.checkTimes(), handler);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
        success: false,
        cause: 'exceededNumberOfRequests',
      });

      await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
        message: 'Expected exactly 1 request, but got 2.',
        expectedNumberOfRequests: { min: 1, max: 1 },
      });
    });

    it('should match the exact number of requests limited in a non-unitary range', async () => {
      const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
        .respond({ status: 200, body: { success: true } })
        .times(2, 2);

      await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
        message: 'Expected exactly 2 requests, but got 0.',
        expectedNumberOfRequests: { min: 2, max: 2 },
      });

      const request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
      const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });

      await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
        message: 'Expected exactly 2 requests, but got 1.',
        expectedNumberOfRequests: { min: 2, max: 2 },
      });

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      await promiseIfRemote(handler.checkTimes(), handler);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
        success: false,
        cause: 'exceededNumberOfRequests',
      });

      await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
        message: 'Expected exactly 2 requests, but got 3.',
        expectedNumberOfRequests: { min: 2, max: 2 },
      });
    });

    it('should match a range starting at one request with no upper bound', async () => {
      const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
        .respond({ status: 200, body: { success: true } })
        .times(1, Infinity);

      await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
        message: 'Expected at least 1 request, but got 0.',
        expectedNumberOfRequests: { min: 1, max: Infinity },
      });

      const request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
      const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      await promiseIfRemote(handler.checkTimes(), handler);
      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
      await promiseIfRemote(handler.checkTimes(), handler);
    });
  });

  describe('Unmatched requests', () => {
    describe('Restrictions', () => {
      it('should not include the requests unmatched due to restrictions if not saving requests', async () => {
        await usingHttpInterceptor<Schema>(
          {
            type,
            baseURL,
            requestSaving: { enabled: false },
          },
          async (interceptor) => {
            const interceptorImplementation = interceptor.implementation as SharedHttpInterceptorImplementation<Schema>;

            const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
              .with((request) => typeof request.body === 'number')
              .respond({ status: 200, body: { success: true } })
              .times(1);

            await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
              message: [
                'Expected exactly 1 matching request, but got 0.',
                '',
                'Tip: use `requestSaving.enabled: true` in your interceptor for more details about the unmatched requests.',
              ].join('\n'),
              expectedNumberOfRequests: 1,
            });

            const request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
            const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

            expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
              success: false,
              cause: 'unmatchedRestrictions',
              diff: { computed: { expected: true, received: false } },
            });

            await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
              message: [
                'Expected exactly 1 matching request, but got 0.',
                '',
                'Tip: use `requestSaving.enabled: true` in your interceptor for more details about the unmatched requests.',
              ].join('\n'),
              expectedNumberOfRequests: 1,
            });
          },
        );
      });

      it('should consider requests unmatched due to computed restrictions in times check errors', async () => {
        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
          .with((request) => typeof request.body === 'number')
          .respond({ status: 200, body: { success: true } })
          .times(1);

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: 'Expected exactly 1 matching request, but got 0.',
          expectedNumberOfRequests: 1,
        });

        const request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
        const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'unmatchedRestrictions',
          diff: { computed: { expected: true, received: false } },
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Computed restriction:',
            `       ${color.green('- return true')}`,
            `       ${color.red('+ return false')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });
      });

      it('should consider requests unmatched due to headers restrictions in times check errors', async () => {
        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
          .with({ headers: { accept: 'application/json' } })
          .respond({ status: 200, body: { success: true } })
          .times(1);

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: 'Expected exactly 1 matching request, but got 0.',
          expectedNumberOfRequests: 1,
        });

        let request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
        let parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'unmatchedRestrictions',
          diff: {
            headers: {
              expected: new HttpHeaders({ accept: 'application/json' }),
              received: new HttpHeaders({}),
            },
          },
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Headers:',
            `       ${color.green('- { "accept": "application/json" }')}`,
            `       ${color.red('+ {}')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });

        request = new Request(joinURL(baseURL, '/users'), {
          method: 'POST',
          headers: { accept: 'text/html', 'content-type': 'text/plain' },
        });
        parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'unmatchedRestrictions',
          diff: {
            headers: {
              expected: new HttpHeaders({ accept: 'application/json' }),
              received: new HttpHeaders({ accept: 'text/html', 'content-type': 'text/plain' }),
            },
          },
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Headers:',
            `       ${color.green('- { "accept": "application/json" }')}`,
            `       ${color.red('+ {}')}`,
            '',
            `2: POST ${joinURL(baseURL, '/users')}`,
            '     Headers:',
            `       ${color.green('- { "accept": "application/json" }')}`,
            `       ${color.red('+ { "accept": "text/html", "content-type": "text/plain" }')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });
      });

      it('should consider requests unmatched due to search params requests in times check errors', async () => {
        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
          .with({ searchParams: { value: '1' } })
          .respond({ status: 200, body: { success: true } })
          .times(1);

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: 'Expected exactly 1 matching request, but got 0.',
          expectedNumberOfRequests: 1,
        });

        let request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
        let parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'unmatchedRestrictions',
          diff: {
            searchParams: {
              expected: new HttpSearchParams({ value: '1' }),
              received: new HttpSearchParams(),
            },
          },
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Search params:',
            `       ${color.green('- { "value": "1" }')}`,
            `       ${color.red('+ {}')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });

        const searchParams = new HttpSearchParams({ name: '1', value: '2' });
        request = new Request(joinURL(baseURL, `/users?${searchParams.toString()}`), { method: 'POST' });
        parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'unmatchedRestrictions',
          diff: {
            searchParams: {
              expected: new HttpSearchParams({ value: '1' }),
              received: searchParams,
            },
          },
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Search params:',
            `       ${color.green('- { "value": "1" }')}`,
            `       ${color.red('+ {}')}`,
            '',
            `2: POST ${joinURL(baseURL, `/users?${searchParams.toString()}`)}`,
            '     Search params:',
            `       ${color.green('- { "value": "1" }')}`,
            `       ${color.red('+ { "name": "1", "value": "2" }')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });
      });

      it('should consider requests unmatched due to JSON body requests in times check errors', async () => {
        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
          .with({ body: { name: '1' } })
          .respond({ status: 200, body: { success: true } })
          .times(1);

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: 'Expected exactly 1 matching request, but got 0.',
          expectedNumberOfRequests: 1,
        });

        let request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
        let parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'unmatchedRestrictions',
          diff: {
            body: {
              expected: { name: '1' },
              received: null,
            },
          },
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green('- { "name": "1" }')}`,
            `       ${color.red('+ null')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });

        request = new Request(joinURL(baseURL, '/users'), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: '2' }),
        });
        parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'unmatchedRestrictions',
          diff: {
            body: {
              expected: { name: '1' },
              received: { name: '2' },
            },
          },
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green('- { "name": "1" }')}`,
            `       ${color.red('+ null')}`,
            '',
            `2: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green('- { "name": "1" }')}`,
            `       ${color.red('+ { "name": "2" }')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });
      });

      it('should consider requests unmatched due to exact JSON body requests in times check errors', async () => {
        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
          .with({ body: { name: '1' }, exact: true })
          .respond({ status: 200, body: { success: true } })
          .times(1);

        const request = new Request(joinURL(baseURL, '/users'), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: '1', value: [1] }),
        });
        const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'unmatchedRestrictions',
          diff: {
            body: {
              expected: { name: '1' },
              received: { name: '1', value: [1] },
            },
          },
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green('- { "name": "1" }')}`,
            `       ${color.red('+ { "name": "1", "value": [ 1 ] }')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });
      });

      it('should serialize non-string JSON values without quotes in times check errors', async () => {
        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
          .with({ body: { name: '1', value: undefined }, exact: true })
          .respond({ status: 200, body: { success: true } })
          .times(1);

        const request = new Request(joinURL(baseURL, '/users'), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: '1', value: [1, true, null] }),
        });
        const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        await handler.matchesRequest(parsedRequest);

        const expectedMessage = [
          'Expected exactly 1 matching request, but got 0.',
          '',
          'Requests evaluated by this handler:',
          '',
          `  ${color.green('- Expected')}`,
          `  ${color.red('+ Received')}`,
          '',
          `1: POST ${joinURL(baseURL, '/users')}`,
          '     Body:',
          `       ${color.green('- { "name": "1", "value": undefined }')}`,
          `       ${color.red('+ { "name": "1", "value": [ 1, true, null ] }')}`,
        ].join('\n');

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: expectedMessage,
          expectedNumberOfRequests: 1,
        });
      });

      it('should serialize non-finite numbers without quotes in times check errors', async () => {
        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
          .with({ body: { value: [NaN, Infinity] } })
          .respond({ status: 200, body: { success: true } })
          .times(1);

        const request = new Request(joinURL(baseURL, '/users'), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ value: [NaN, Infinity] }),
        });
        const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        await handler.matchesRequest(parsedRequest);

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green('- { "value": [ NaN, Infinity ] }')}`,
            `       ${color.red('+ { "value": [ null, null ] }')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });
      });

      it('should serialize top-level strings with quotes in times check errors', async () => {
        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
          .with({ body: '1' })
          .respond({ status: 200, body: { success: true } })
          .times(1);

        const request = new Request(joinURL(baseURL, '/users'), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(1),
        });
        const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        await handler.matchesRequest(parsedRequest);

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green('- "1"')}`,
            `       ${color.red('+ 1')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });
      });

      it('should serialize strings containing null characters with quotes in times check errors', async () => {
        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
          .with({ body: { name: '1' } })
          .respond({ status: 200, body: { success: true } })
          .times(1);

        const request = new Request(joinURL(baseURL, '/users'), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: '\u0000start', other: 'end\u0000' }),
        });
        const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        await handler.matchesRequest(parsedRequest);

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green('- { "name": "1" }')}`,
            `       ${color.red('+ { "name": "\\u0000start", "other": "end\\u0000" }')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });
      });

      it('should serialize strings resembling binary values with quotes in times check errors', async () => {
        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
          .with({ body: { name: '1' } })
          .respond({ status: 200, body: { success: true } })
          .times(1);

        const request = new Request(joinURL(baseURL, '/users'), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: "Blob { type: 'text/plain', size: 1 }" }),
        });
        const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        await handler.matchesRequest(parsedRequest);

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green('- { "name": "1" }')}`,
            `       ${color.red('+ { "name": "Blob { type: \'text/plain\', size: 1 }" }')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });
      });

      // No HTTP counterpart for "should consider messages unmatched due to array buffer data messages in times check
      // errors": binary HTTP bodies arrive as `Blob`, while WebSocket binary frames arrive as `ArrayBuffer`.

      it('should consider requests unmatched due to search params matched requests in times check errors', async () => {
        const restrictedSearchParams = new HttpSearchParams({ name: '1' });

        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
          .with({ body: restrictedSearchParams })
          .respond({ status: 200, body: { success: true } })
          .times(1);

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: 'Expected exactly 1 matching request, but got 0.',
          expectedNumberOfRequests: 1,
        });

        let request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
        let parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'unmatchedRestrictions',
          diff: {
            body: {
              expected: restrictedSearchParams,
              received: null,
            },
          },
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green('- URLSearchParams { "name": "1" }')}`,
            `       ${color.red('+ null')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });

        const searchParams = new HttpSearchParams({ name: '2' });

        request = new Request(joinURL(baseURL, '/users'), {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: searchParams,
        });
        parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'unmatchedRestrictions',
          diff: {
            body: {
              expected: restrictedSearchParams,
              received: searchParams,
            },
          },
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green('- URLSearchParams { "name": "1" }')}`,
            `       ${color.red('+ null')}`,
            '',
            `2: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green('- URLSearchParams { "name": "1" }')}`,
            `       ${color.red('+ URLSearchParams { "name": "2" }')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });
      });

      it('should consider requests unmatched due to form data matched requests in times check errors', async () => {
        const formDataRestriction = new HttpFormData<{ name: string }>();
        formDataRestriction.append('name', '1');

        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
          .with({ body: formDataRestriction })
          .respond({ status: 200, body: { success: true } })
          .times(1);

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: 'Expected exactly 1 matching request, but got 0.',
          expectedNumberOfRequests: 1,
        });

        let request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
        let parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'unmatchedRestrictions',
          diff: {
            body: {
              expected: formDataRestriction,
              received: null,
            },
          },
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green('- FormData { "name": "1" }')}`,
            `       ${color.red('+ null')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });

        const formData = new HttpFormData<{ name: string; file: File; blob: Blob }>();
        formData.append('name', '2');

        const blob = new Blob(['response'], { type: 'text/plain' });
        formData.append('blob', blob);

        const file = new File([blob], 'tag.txt', { type: 'text/plain' });
        formData.append('file', file);

        request = new Request(joinURL(baseURL, '/users'), {
          method: 'POST',
          body: formData,
        });
        parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        const requestMatch = (await handler.matchesRequest(
          parsedRequest,
        )) satisfies HttpRequestHandlerRequestMatch as Extract<
          HttpRequestHandlerRequestMatch,
          { success: false; cause: 'unmatchedRestrictions' }
        >;

        expect(requestMatch).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'unmatchedRestrictions',
          diff: {
            body: {
              expected: expect.any(HttpFormData),
              received: expect.any(HttpFormData),
            },
          },
        });

        const expectedFormData = requestMatch.diff.body!.expected as typeof formDataRestriction;
        expect(await formDataRestriction.equals(expectedFormData)).toBe(true);

        const receivedFormData = requestMatch.diff.body!.received as typeof formData;
        expect(await formData.equals(receivedFormData)).toBe(true);

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green('- FormData { "name": "1" }')}`,
            `       ${color.red('+ null')}`,
            '',
            `2: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green('- FormData { "name": "1" }')}`,
            `       ${color.red(
              '+ FormData { "name": "2", "blob": File { name: \'blob\', type: \'text/plain\', size: 8 }, "file": File { name: \'tag.txt\', type: \'text/plain\', size: 8 } }',
            )}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });
      });

      it('should consider requests unmatched due to blob body requests in times check errors', async () => {
        const restrictedBlob = new Blob(['1'], { type: 'application/octet-stream' });

        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
          .with({ body: restrictedBlob })
          .respond({ status: 200, body: { success: true } })
          .times(1);

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: 'Expected exactly 1 matching request, but got 0.',
          expectedNumberOfRequests: 1,
        });

        let request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
        let parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'unmatchedRestrictions',
          diff: {
            body: {
              expected: restrictedBlob,
              received: null,
            },
          },
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green("- Blob { type: 'application/octet-stream', size: 1 }")}`,
            `       ${color.red('+ null')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });

        const blob = new Blob(['blob'], { type: 'application/octet-stream' });

        request = new Request(joinURL(baseURL, '/users'), {
          method: 'POST',
          body: blob,
        });
        parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'unmatchedRestrictions',
          diff: {
            body: {
              expected: restrictedBlob,
              received: blob,
            },
          },
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green("- Blob { type: 'application/octet-stream', size: 1 }")}`,
            `       ${color.red('+ null')}`,
            '',
            `2: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green("- Blob { type: 'application/octet-stream', size: 1 }")}`,
            `       ${color.red("+ Blob { type: 'application/octet-stream', size: 4 }")}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });
      });

      it('should consider requests unmatched due to plain-text matched requests in times check errors', async () => {
        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
          .with({ body: 'example' })
          .respond({ status: 200, body: { success: true } })
          .times(1);

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: 'Expected exactly 1 matching request, but got 0.',
          expectedNumberOfRequests: 1,
        });

        let request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
        let parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'unmatchedRestrictions',
          diff: {
            body: {
              expected: 'example',
              received: null,
            },
          },
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green('- "example"')}`,
            `       ${color.red('+ null')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });

        request = new Request(joinURL(baseURL, '/users'), {
          method: 'POST',
          headers: { 'content-type': 'text/plain' },
          body: 'text',
        });
        parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'unmatchedRestrictions',
          diff: {
            body: {
              expected: 'example',
              received: 'text',
            },
          },
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green('- "example"')}`,
            `       ${color.red('+ null')}`,
            '',
            `2: POST ${joinURL(baseURL, '/users')}`,
            '     Body:',
            `       ${color.green('- "example"')}`,
            `       ${color.red('+ "text"')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });
      });

      // No HTTP counterpart for "should consider messages unmatched due to typed array data messages in times check
      // errors": HTTP body restrictions accept no typed arrays, while WebSocket frames can be sent from any
      // `BufferSource`.

      // No HTTP counterpart for "should consider messages unmatched due to sender restrictions in times check errors":
      // an HTTP request has no long-lived connected client to restrict it to.

      // No HTTP counterpart for "should consider messages unmatched due to static sender search params restrictions in
      // times check errors": an HTTP request has no long-lived connected client to restrict it to.

      // No HTTP counterpart for "should consider messages unmatched due to static sender protocols restrictions in times
      // check errors": an HTTP request has no long-lived connected client to restrict it to.

      // No HTTP counterpart for "should consider messages unmatched due to the first unmet of multiple sender
      // restrictions in times check errors": an HTTP request has no long-lived connected client to restrict it to.

      it('should consider requests unmatched due to search params and headers restrictions in times check errors', async () => {
        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
          .with({ searchParams: { value: '1' }, headers: { accept: 'application/json' } })
          .respond({ status: 200, body: { success: true } })
          .times(1);

        const searchParams = new HttpSearchParams({ value: '2' });

        const request = new Request(joinURL(baseURL, `/users?${searchParams.toString()}`), {
          method: 'POST',
          headers: { accept: 'text/html' },
        });
        const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'unmatchedRestrictions',
          diff: {
            headers: {
              expected: new HttpHeaders({ accept: 'application/json' }),
              received: new HttpHeaders({ accept: 'text/html' }),
            },
            searchParams: {
              expected: new HttpSearchParams({ value: '1' }),
              received: searchParams,
            },
          },
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, `/users?${searchParams.toString()}`)}`,
            '     Headers:',
            `       ${color.green('- { "accept": "application/json" }')}`,
            `       ${color.red('+ { "accept": "text/html" }')}`,
            '     Search params:',
            `       ${color.green('- { "value": "1" }')}`,
            `       ${color.red('+ { "value": "2" }')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });
      });
    });

    describe('Response declarations', () => {
      it('should consider requests unmatched due to missing a response declaration in times check errors', async () => {
        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users').times(1);

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: 'Expected exactly 1 request, but got 0.',
          expectedNumberOfRequests: 1,
        });

        const request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
        const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'missingResponseDeclaration',
        });

        await promiseIfRemote(handler.checkTimes(), handler);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'missingResponseDeclaration',
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: 'Expected exactly 1 request, but got 2.',
          expectedNumberOfRequests: 1,
        });
      });

      it('should consider requests with restrictions unmatched due to missing a response declaration in times checks', async () => {
        const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
          .with({ searchParams: { value: '1' } })
          .times(1);

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: 'Expected exactly 1 matching request, but got 0.',
          expectedNumberOfRequests: 1,
        });

        let request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
        let parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'unmatchedRestrictions',
          diff: {
            searchParams: {
              expected: new HttpSearchParams({ value: '1' }),
              received: new HttpSearchParams(),
            },
          },
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 0.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Search params:',
            `       ${color.green('- { "value": "1" }')}`,
            `       ${color.red('+ {}')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });

        const searchParams = new HttpSearchParams({ value: '1' });
        request = new Request(joinURL(baseURL, `/users?${searchParams.toString()}`), { method: 'POST' });
        parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'missingResponseDeclaration',
        });

        await promiseIfRemote(handler.checkTimes(), handler);

        expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
          success: false,
          cause: 'missingResponseDeclaration',
        });

        await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
          message: [
            'Expected exactly 1 matching request, but got 2.',
            '',
            'Requests evaluated by this handler:',
            '',
            `  ${color.green('- Expected')}`,
            `  ${color.red('+ Received')}`,
            '',
            `1: POST ${joinURL(baseURL, '/users')}`,
            '     Search params:',
            `       ${color.green('- { "value": "1" }')}`,
            `       ${color.red('+ {}')}`,
          ].join('\n'),
          expectedNumberOfRequests: 1,
        });
      });
    });

    it('should consider requests unmatched due to missing a response declaration when no requests are expected in times checks', async () => {
      const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users').times(0);

      await promiseIfRemote(handler.checkTimes(), handler);

      const request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
      const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

      expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
        success: false,
        cause: 'missingResponseDeclaration',
      });

      await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
        message: 'Expected exactly 0 requests, but got 1.',
        expectedNumberOfRequests: 0,
      });
    });

    // No HTTP counterpart for "should not consider messages unmatched due to being cleared in times checks": only
    // `respond` makes a cleared HTTP handler match again, which resets its count.

    // No HTTP counterpart for "should not consider connections unmatched due to being cleared in times checks": only
    // `respond` makes a cleared HTTP handler match again, which resets its count.
  });

  it('should reset the limits on the number of requests when cleared', async () => {
    const handler = new Handler<Schema, 'POST', '/users'>(interceptorImplementation, 'POST', '/users')
      .respond({ status: 200, body: { success: true } })
      .times(1);

    await expectHttpTimesCheckError(() => promiseIfRemote(handler.checkTimes(), handler), {
      message: 'Expected exactly 1 request, but got 0.',
      expectedNumberOfRequests: 1,
    });

    handler.clear();

    await promiseIfRemote(handler.checkTimes(), handler);

    handler.respond({ status: 200, body: { success: true } }).times(1);

    const request = new Request(joinURL(baseURL, '/users'), { method: 'POST' });
    const parsedRequest = await HttpInterceptorWorker.parseRawRequest<'/users', MethodSchema>(request);

    expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({ success: true });
    await promiseIfRemote(handler.checkTimes(), handler);

    handler.clear();

    await promiseIfRemote(handler.checkTimes(), handler);

    expect(await handler.matchesRequest(parsedRequest)).toEqual<HttpRequestHandlerRequestMatch>({
      success: false,
      cause: 'missingResponseDeclaration',
    });
    await promiseIfRemote(handler.checkTimes(), handler);
  });

  // No HTTP counterpart for "should consider connections unmatched due to protocols restrictions in times check errors":
  // HTTP requests negotiate no subprotocols.
}
