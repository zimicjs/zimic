import { beforeAll, describe } from 'vitest';

import { getBrowserBaseURL } from '@tests/utils/interceptors';

import testMatrix from './shared/matrix';
import { declareUnhandledConnectionFactoriesWebSocketInterceptorTests } from './shared/unhandledConnections.factories';
import { declareUnhandledConnectionLoggingWebSocketInterceptorTests } from './shared/unhandledConnections.logging';

describe.each(testMatrix)('WebSocketInterceptor (browser, $type) > Unhandled connections', ({ type }) => {
  let baseURL: string;

  beforeAll(() => {
    baseURL = getBrowserBaseURL(type).replace(/^http/, 'ws');
  });

  describe('Logging', () => {
    declareUnhandledConnectionLoggingWebSocketInterceptorTests({
      platform: 'browser',
      type,
      getBaseURL: () => baseURL,
      getInterceptorOptions: () => ({ type, baseURL }),
    });
  });

  describe('Factories', () => {
    declareUnhandledConnectionFactoriesWebSocketInterceptorTests({
      platform: 'browser',
      type,
      getBaseURL: () => baseURL,
      getInterceptorOptions: () => ({ type, baseURL }),
    });
  });
});
