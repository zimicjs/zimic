import { beforeAll, afterAll, describe } from 'vitest';

import { getNodeBaseURL } from '@tests/utils/interceptors';
import { createInternalInterceptorServer } from '@tests/utils/interceptorServers';

import { declareClearWebSocketInterceptorTests } from './shared/clear';
import interceptorTestMatrix from './shared/matrix';

describe.each(interceptorTestMatrix)('WebSocketInterceptor (node, $type) > Clear', ({ type }) => {
  const server = createInternalInterceptorServer({
    logUnhandledRequests: false,
    logUnhandledConnections: false,
  });

  let baseURL: string;

  beforeAll(async () => {
    if (type === 'remote') {
      await server.start();
    }
    baseURL = getNodeBaseURL(type, server).replace(/^http/, 'ws');
  });

  afterAll(async () => {
    if (type === 'remote') {
      await server.stop();
    }
  });

  declareClearWebSocketInterceptorTests({
    platform: 'node',
    type,
    getBaseURL: () => baseURL,
    getInterceptorOptions: () => ({ type, baseURL }),
  });

  // No WebSocket counterpart for "should not intercept requests whose body was being sent during a clear with handlers
  // declared after it": interceptor servers receive each WebSocket message whole, not in parts as a request body.
});
