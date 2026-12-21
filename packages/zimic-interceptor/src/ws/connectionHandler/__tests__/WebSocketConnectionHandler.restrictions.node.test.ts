import { describe } from 'vitest';

import { getNodeBaseURL } from '@tests/utils/interceptors';
import { createInternalInterceptorServer } from '@tests/utils/interceptorServers';

import testMatrix from './shared/matrix';
import { declareRestrictionWebSocketConnectionHandlerTests } from './shared/restrictions';

describe.each(testMatrix)('WebSocketConnectionHandler (node, $type) > Restrictions', ({ type }) => {
  const server = createInternalInterceptorServer({
    logUnhandledRequests: false,
    logUnhandledConnections: false,
  });

  declareRestrictionWebSocketConnectionHandlerTests({
    platform: 'node',
    type,
    startServer: () => server.start(),
    stopServer: () => server.stop(),
    getBaseURL: (type) => getNodeBaseURL(type, server).replace(/^http/, 'ws'),
  });
});
