import { HttpSchema } from '@zimic/http';
import { createPromiseWithResolvers } from '@zimic/utils/data';
import { waitFor } from '@zimic/utils/time';
import { joinURL } from '@zimic/utils/url';
import { beforeEach, expect, it, vi } from 'vitest';

import { usingIgnoredConsole } from '@tests/utils/console';
import {
  InterceptorServerEventMessage,
  usingHeldInterceptorWorkerMessages,
  usingHttpInterceptor,
} from '@tests/utils/interceptors';
import { promiseIfRemote } from '@tests/utils/promises';

import { HttpInterceptorOptions, UnhandledRequestStrategy } from '../../types/options';
import { RuntimeSharedHttpInterceptorTestsOptions } from './utils';

// No WebSocket counterpart for this topic: closing a WebSocket connection does not cancel the messages sent before it,
// so interceptors still handle them, as a real server does. Connections closed by their client while being decided are
// tested with the other connection cases.
export function declareAbortedRequestsHttpInterceptorTests(options: RuntimeSharedHttpInterceptorTestsOptions) {
  const { platform, type, getBaseURL, getInterceptorOptions } = options;

  let baseURL: string;
  let interceptorOptions: HttpInterceptorOptions;

  beforeEach(() => {
    baseURL = getBaseURL();
    interceptorOptions = getInterceptorOptions();
  });

  type MethodSchema = HttpSchema.Method<{
    response: { 204: {} };
  }>;

  it('should intercept requests aborted after they are matched', async () => {
    const responseStartedPromise = createPromiseWithResolvers<void>();
    const responseReleasedPromise = createPromiseWithResolvers<void>();

    await usingHttpInterceptor<{
      '/users': { GET: MethodSchema };
    }>(interceptorOptions, async (interceptor) => {
      const handler = await promiseIfRemote(
        interceptor
          .get('/users')
          .respond(async () => {
            responseStartedPromise.resolve();
            await responseReleasedPromise;
            return { status: 204 };
          })
          .times(1),
        interceptor,
      );

      const abortController = new AbortController();
      const responsePromise = fetch(joinURL(baseURL, '/users'), { method: 'GET', signal: abortController.signal });
      await responseStartedPromise;

      abortController.abort();
      await expect(responsePromise).rejects.toThrow();

      responseReleasedPromise.resolve();

      await waitFor(() => expect(handler.requests).toHaveLength(1));
      await promiseIfRemote(handler.checkTimes(), handler);
    });
  });

  // Local interceptors receive requests without an interceptor server, which reports that a client disconnected. Browsers
  // may not close the connection of an aborted request if the page has a service worker, such as the one registered by
  // local interceptors.
  if (type === 'remote' && platform === 'node') {
    function isAbortMessage(message: InterceptorServerEventMessage) {
      return message.channel === 'interceptors/http/requests/abort';
    }

    it('should not intercept requests aborted while they are being matched', async () => {
      const restrictionStartedPromise = createPromiseWithResolvers<void>();
      const restrictionReleasedPromise = createPromiseWithResolvers<void>();

      const restriction = vi.fn(async () => {
        restrictionStartedPromise.resolve();
        await restrictionReleasedPromise;
        return true;
      });

      const onUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>();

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

            await messages.heldPromise;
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

          await messages.heldPromise;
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

            await messages.heldPromise;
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
  }
}
