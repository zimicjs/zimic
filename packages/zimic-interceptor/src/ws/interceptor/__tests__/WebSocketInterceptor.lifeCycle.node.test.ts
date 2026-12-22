import { beforeAll, afterAll, describe } from 'vitest';

import { getNodeBaseURL } from '@tests/utils/interceptors';
import { createInternalInterceptorServer } from '@tests/utils/interceptorServers';

import { declareLifeCycleWebSocketInterceptorTests } from './shared/lifeCycle';
import testMatrix from './shared/matrix';

describe.each(testMatrix)('WebSocketInterceptor (node, $type) > Life cycle', ({ type }) => {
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

  declareLifeCycleWebSocketInterceptorTests({
    platform: 'node',
    type,
    getBaseURL: () => baseURL,
    getInterceptorOptions: () => ({ type, baseURL }),
    startServer: () => server.start(),
    stopServer: () => server.stop(),
  });

  // No WebSocket counterpart for "should intercept requests whose body was being sent when the interceptor started":
  // interceptor servers receive each WebSocket message whole, not in parts as a request body.
});
