import { createPromiseWithResolvers } from '@zimic/utils/data';
import { joinURL } from '@zimic/utils/url';
import { once } from 'events';
import { request as createRequest } from 'http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { usingIgnoredConsole } from '@tests/utils/console';
import {
  getNodeBaseURL,
  InterceptorServerEventMessage,
  usingHeldInterceptorWorkerMessages,
  usingHttpInterceptor,
} from '@tests/utils/interceptors';
import { createInternalInterceptorServer } from '@tests/utils/interceptorServers';

import { UnhandledRequestStrategy } from '../types/options';
import { declareAbortedRequestsHttpInterceptorTests } from './shared/abortedRequests';
import testMatrix from './shared/matrix';

describe.each(testMatrix)('HttpInterceptor (node, $type) > Aborted requests', ({ type }) => {
  const server = createInternalInterceptorServer({ logUnhandledRequests: true });

  let baseURL: string;

  beforeAll(async () => {
    if (type === 'remote') {
      await server.start();
    }
    baseURL = getNodeBaseURL(type, server);
  });

  afterAll(async () => {
    if (type === 'remote') {
      await server.stop();
    }
  });

  declareAbortedRequestsHttpInterceptorTests({
    platform: 'node',
    type,
    getBaseURL: () => baseURL,
    getInterceptorOptions: () => ({ type, baseURL }),
  });

  // Local interceptors receive requests without an interceptor server, which reports that a client disconnected.
  if (type === 'remote') {
    // Browsers may not close the connection of an aborted request if the page has a service worker, such as the one
    // registered by local interceptors.
    it('should not intercept requests aborted while they are being matched', async () => {
      const restrictionStartedPromise = createPromiseWithResolvers<void>();
      const restrictionReleasedPromise = createPromiseWithResolvers<void>();

      const restriction = vi.fn(async () => {
        restrictionStartedPromise.resolve();
        await restrictionReleasedPromise;
        return true;
      });

      const onUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>(() => ({
        action: 'reject',
        log: true,
      }));

      function isAbortMessage(message: InterceptorServerEventMessage) {
        return message.channel === 'interceptors/http/requests/abort';
      }

      await usingIgnoredConsole(['warn', 'error'], async (console) => {
        await usingHeldInterceptorWorkerMessages(isAbortMessage, async (messages) => {
          await usingHttpInterceptor<{
            '/users': { GET: { response: { 204: {} } } };
          }>({ type, baseURL, onUnhandledRequest }, async (interceptor) => {
            const olderHandler = await interceptor.get('/users').respond({ status: 204 });
            const handler = await interceptor.get('/users').with(restriction).respond({ status: 204 });

            const abortController = new AbortController();
            const abortedResponsePromise = fetch(joinURL(baseURL, '/users'), {
              method: 'GET',
              signal: abortController.signal,
            });
            await restrictionStartedPromise;

            abortController.abort();
            await expect(abortedResponsePromise).rejects.toThrow();

            await messages.held;
            messages.release();
            restrictionReleasedPromise.resolve();

            // The aborted request finishes being handled before the next one starts.
            const response = await fetch(joinURL(baseURL, '/users'), { method: 'GET' });
            expect(response.status).toBe(204);

            expect(restriction).toHaveBeenCalledTimes(2);
            expect(handler.requests).toHaveLength(1);
            expect(olderHandler.requests).toHaveLength(0);

            expect(onUnhandledRequest).not.toHaveBeenCalled();
            expect(console.warn).not.toHaveBeenCalled();
            expect(console.error).not.toHaveBeenCalled();
          });
        });
      });
    });

    it('should intercept requests being matched when another request is aborted', async () => {
      const restrictionsStartedPromise = createPromiseWithResolvers<void>();
      const restrictionsReleasedPromise = createPromiseWithResolvers<void>();

      const restriction = vi.fn(async () => {
        if (restriction.mock.calls.length === 2) {
          restrictionsStartedPromise.resolve();
        }
        await restrictionsReleasedPromise;
        return true;
      });

      function isAbortMessage(message: InterceptorServerEventMessage) {
        return message.channel === 'interceptors/http/requests/abort';
      }

      await usingHeldInterceptorWorkerMessages(isAbortMessage, async (messages) => {
        await usingHttpInterceptor<{
          '/users': { GET: { response: { 204: {} } } };
        }>({ type, baseURL }, async (interceptor) => {
          const handler = await interceptor.get('/users').with(restriction).respond({ status: 204 });

          const abortController = new AbortController();
          const abortedResponsePromise = fetch(joinURL(baseURL, '/users'), {
            method: 'GET',
            signal: abortController.signal,
          });
          const responsePromise = fetch(joinURL(baseURL, '/users'), { method: 'GET' });
          await restrictionsStartedPromise;

          abortController.abort();
          await expect(abortedResponsePromise).rejects.toThrow();

          await messages.held;
          messages.release();
          restrictionsReleasedPromise.resolve();

          const response = await responsePromise;
          expect(response.status).toBe(204);

          expect(handler.requests).toHaveLength(1);
        });
      });
    });

    it('should not log requests aborted while their unhandled request strategy is being decided', async () => {
      const decisionStartedPromise = createPromiseWithResolvers<void>();
      const decisionReleasedPromise = createPromiseWithResolvers<void>();

      const onUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>(async () => {
        decisionStartedPromise.resolve();
        await decisionReleasedPromise;
        return { action: 'reject', log: true };
      });

      function isAbortMessage(message: InterceptorServerEventMessage) {
        return message.channel === 'interceptors/http/requests/abort';
      }

      await usingIgnoredConsole(['warn', 'error'], async (console) => {
        await usingHeldInterceptorWorkerMessages(isAbortMessage, async (messages) => {
          await usingHttpInterceptor<{
            '/users': { GET: { response: { 204: {} } } };
          }>({ type, baseURL, onUnhandledRequest }, async (interceptor) => {
            const abortController = new AbortController();
            const abortedResponsePromise = fetch(joinURL(baseURL, '/users'), {
              method: 'GET',
              signal: abortController.signal,
            });
            await decisionStartedPromise;

            abortController.abort();
            await expect(abortedResponsePromise).rejects.toThrow();

            await messages.held;
            messages.release();
            decisionReleasedPromise.resolve();

            // The aborted request finishes being handled before the next one starts.
            await interceptor.get('/users').respond({ status: 204 });
            const response = await fetch(joinURL(baseURL, '/users'), { method: 'GET' });
            expect(response.status).toBe(204);

            expect(onUnhandledRequest).toHaveBeenCalledTimes(1);
            expect(console.warn).not.toHaveBeenCalled();
            expect(console.error).not.toHaveBeenCalled();
          });
        });
      });
    });

    // Browsers do not stream request bodies over HTTP/1.1.
    it('should not intercept requests aborted while their body is being sent', async () => {
      const onUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>(() => ({
        action: 'reject',
        log: true,
      }));

      await usingIgnoredConsole(['warn', 'error'], async (console) => {
        await usingHttpInterceptor<{
          '/users': { POST: { request: { body: string }; response: { 204: {} } } };
        }>({ type, baseURL, onUnhandledRequest }, async (interceptor) => {
          const handler = await interceptor.post('/users').respond({ status: 204 });

          // Servers send `100 Continue` once they receive the request, before its body.
          const request = createRequest(joinURL(baseURL, '/users'), {
            method: 'POST',
            headers: { 'content-type': 'text/plain', expect: '100-continue' },
          });

          request.flushHeaders();
          await once(request, 'continue');
          request.write('first');

          request.destroy();
          await expect(once(request, 'close')).rejects.toThrow('socket hang up');

          const response = await fetch(joinURL(baseURL, '/users'), {
            method: 'POST',
            headers: { 'content-type': 'text/plain' },
            body: 'other',
          });
          expect(response.status).toBe(204);

          expect(handler.requests).toHaveLength(1);
          expect(handler.requests[0].body).toBe('other');

          expect(onUnhandledRequest).not.toHaveBeenCalled();
          expect(console.warn).not.toHaveBeenCalled();
          expect(console.error).not.toHaveBeenCalled();
        });
      });
    });
  }
});
