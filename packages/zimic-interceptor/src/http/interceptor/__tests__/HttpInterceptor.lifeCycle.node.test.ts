import { joinURL } from '@zimic/utils/url';
import { once } from 'events';
import { request as createRequest, type IncomingMessage } from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { getNodeBaseURL, usingHttpInterceptor } from '@tests/utils/interceptors';
import { createInternalInterceptorServer } from '@tests/utils/interceptorServers';

import { declareLifeCycleHttpInterceptorTests } from './shared/lifeCycle';
import testMatrix from './shared/matrix';

describe.each(testMatrix)('HttpInterceptor (node, $type) > Life cycle', ({ type }) => {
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

  declareLifeCycleHttpInterceptorTests({
    platform: 'node',
    type,
    getBaseURL: () => baseURL,
    getInterceptorOptions: () => ({ type, baseURL }),
    startServer: () => server.start(),
    stopServer: () => server.stop(),
  });

  // Local interceptors decide whether to intercept a request before its body is sent. Browsers do not stream request
  // bodies over HTTP/1.1.
  if (type === 'remote') {
    it('should intercept requests whose body was being sent when the interceptor started', async () => {
      await usingHttpInterceptor<{
        '/users': { POST: { request: { body: string }; response: { 204: {} } } };
      }>({ type, baseURL }, { start: false }, async (interceptor) => {
        // Servers send `100 Continue` once they receive the request, before its body.
        const request = createRequest(joinURL(baseURL, '/users'), {
          method: 'POST',
          headers: { 'content-type': 'text/plain', expect: '100-continue' },
        });
        const responsePromise = once(request, 'response') as Promise<[IncomingMessage]>;

        request.flushHeaders();
        await once(request, 'continue');

        await interceptor.start();
        const handler = await interceptor.post('/users').respond({ status: 204 });

        request.end('body');

        const [response] = await responsePromise;
        response.resume();
        expect(response.statusCode).toBe(204);

        expect(handler.requests).toHaveLength(1);
        expect(handler.requests[0].body).toBe('body');
      });
    });
  }
});
