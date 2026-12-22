import { joinURL } from '@zimic/utils/url';
import { once } from 'events';
import { request as createRequest, type IncomingMessage } from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { getNodeBaseURL, usingHttpInterceptor } from '@tests/utils/interceptors';
import { createInternalInterceptorServer } from '@tests/utils/interceptorServers';

import { declareClearHttpInterceptorTests } from './shared/clear';
import testMatrix from './shared/matrix';

describe.each(testMatrix)('HttpInterceptor (node, $type) > Clear', ({ type }) => {
  const server = createInternalInterceptorServer({ logUnhandledRequests: false });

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

  declareClearHttpInterceptorTests({
    platform: 'node',
    type,
    getBaseURL: () => baseURL,
    getInterceptorOptions: () => ({ type, baseURL }),
  });

  // Local interceptors receive requests in the same process, so a request sent before a clear cannot arrive after it.
  // Browsers do not stream request bodies over HTTP/1.1.
  if (type === 'remote') {
    it('should not intercept requests whose body was being sent during a clear with handlers declared after it', async () => {
      await usingHttpInterceptor<{
        '/users': { POST: { request: { body: string }; response: { 204: {} } } };
      }>({ type, baseURL }, async (olderInterceptor) => {
        const olderHandler = await olderInterceptor.post('/users').respond({ status: 204 });

        await usingHttpInterceptor<{
          '/users': { POST: { request: { body: string }; response: { 204: {} } } };
        }>({ type, baseURL }, async (interceptor) => {
          // Servers send `100 Continue` once they receive the request, before its body.
          const request = createRequest(joinURL(baseURL, '/users'), {
            method: 'POST',
            headers: { 'content-type': 'text/plain', expect: '100-continue' },
          });
          const responsePromise = once(request, 'response') as Promise<[IncomingMessage]>;

          request.flushHeaders();
          await once(request, 'continue');
          request.write('first');

          await interceptor.clear();
          const handler = await interceptor.post('/users').respond({ status: 204 });

          request.end('last');

          const [response] = await responsePromise;
          response.resume();
          expect(response.statusCode).toBe(204);

          expect(handler.requests).toHaveLength(0);
          expect(olderHandler.requests).toHaveLength(1);
          expect(olderHandler.requests[0].body).toBe('firstlast');
        });
      });
    });
  }
});
