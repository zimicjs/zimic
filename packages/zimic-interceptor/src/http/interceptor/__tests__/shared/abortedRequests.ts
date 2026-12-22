import { HttpSchema } from '@zimic/http';
import { createPromiseWithResolvers } from '@zimic/utils/data';
import { waitFor } from '@zimic/utils/time';
import { joinURL } from '@zimic/utils/url';
import { beforeEach, expect, it } from 'vitest';

import { usingHttpInterceptor } from '@tests/utils/interceptors';
import { promiseIfRemote } from '@tests/utils/promises';

import { HttpInterceptorOptions } from '../../types/options';
import { RuntimeSharedHttpInterceptorTestsOptions } from './utils';

// No WebSocket counterpart for this topic: closing a WebSocket connection does not cancel the messages sent before it,
// so interceptors still handle them, as a real server does.
export function declareAbortedRequestsHttpInterceptorTests(options: RuntimeSharedHttpInterceptorTestsOptions) {
  const { getBaseURL, getInterceptorOptions } = options;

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
}
