import { joinURL } from '@zimic/utils/url';
import { once } from 'events';
import { request as createRequest } from 'http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { usingIgnoredConsole } from '@tests/utils/console';
import { getNodeBaseURL, usingHttpInterceptor } from '@tests/utils/interceptors';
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
    // Browsers do not stream request bodies over HTTP/1.1, so this test runs only on the server side.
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
