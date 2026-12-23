import { beforeAll, afterAll, describe } from 'vitest';

import { getNodeBaseURL } from '@tests/utils/interceptors';
import { createInternalInterceptorServer } from '@tests/utils/interceptorServers';

import testMatrix from './shared/matrix';
import { declareUnhandledConnectionFactoriesWebSocketInterceptorTests } from './shared/unhandledConnections.factories';
import { declareUnhandledConnectionLoggingWebSocketInterceptorTests } from './shared/unhandledConnections.logging';

describe.each(testMatrix)('WebSocketInterceptor (node, $type) > Unhandled connections', ({ type }) => {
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

  describe('Logging', () => {
    declareUnhandledConnectionLoggingWebSocketInterceptorTests({
      platform: 'node',
      type,
      getBaseURL: () => baseURL,
      getInterceptorOptions: () => ({ type, baseURL }),
    });
  });

  describe('Factories', () => {
    declareUnhandledConnectionFactoriesWebSocketInterceptorTests({
      platform: 'node',
      type,
      getBaseURL: () => baseURL,
      getInterceptorOptions: () => ({ type, baseURL }),
    });
  });
});
