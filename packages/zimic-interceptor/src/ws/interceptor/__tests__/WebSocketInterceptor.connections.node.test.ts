import { joinURL } from '@zimic/utils/url';
import { WebSocketSchema } from '@zimic/ws';
import { once } from 'events';
import ClientSocket from 'isomorphic-ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { GLOBAL_FALLBACK_SERVER_RESPONSE_STATUS } from '@tests/setup/global/shared';
import { getNodeBaseURL, usingHttpInterceptor, usingWebSocketInterceptor } from '@tests/utils/interceptors';
import { createInternalInterceptorServer } from '@tests/utils/interceptorServers';

import { declareConnectionsWebSocketInterceptorTests } from './shared/connections';
import testMatrix from './shared/matrix';

type ChatSchema = WebSocketSchema<{
  '/': {
    message: { type: 'client'; text: string };
  };
}>;

describe.each(testMatrix)('WebSocketInterceptor (node, $type) > Connections', ({ type }) => {
  const server = createInternalInterceptorServer({
    logUnhandledRequests: false,
    logUnhandledConnections: false,
  });

  beforeAll(async () => {
    if (type === 'remote') {
      await server.start();
    }
  });

  afterAll(async () => {
    if (type === 'remote') {
      await server.stop();
    }
  });

  declareConnectionsWebSocketInterceptorTests({
    type,
    getBaseURL: () => getNodeBaseURL(type, server).replace(/^http/, 'ws'),
  });

  // Interceptor servers receive every connection as an HTTP upgrade request, so only local interceptors tell them apart
  // from connections opened with the global `WebSocket`.
  if (type === 'local') {
    describe('HTTP upgrade requests', () => {
      it('should intercept connections', async () => {
        const baseURL = getNodeBaseURL(type, server).replace(/^http/, 'ws');

        await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (interceptor) => {
          const client = new ClientSocket(baseURL);

          try {
            await once(client, 'open');
            expect(interceptor.clients).toHaveLength(1);
          } finally {
            client.terminate();
          }
        });
      });

      it('should intercept connections while a local HTTP interceptor is running', async () => {
        const httpBaseURL = getNodeBaseURL(type, server);
        const baseURL = httpBaseURL.replace(/^http/, 'ws');

        await usingHttpInterceptor({ type, baseURL: httpBaseURL }, async () => {
          await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (interceptor) => {
            const client = new ClientSocket(baseURL);

            try {
              await once(client, 'open');
              expect(interceptor.clients).toHaveLength(1);
            } finally {
              client.terminate();
            }
          });
        });
      });

      it('should intercept connections after a local HTTP interceptor starts', async () => {
        const httpBaseURL = getNodeBaseURL(type, server);
        const baseURL = httpBaseURL.replace(/^http/, 'ws');

        await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (interceptor) => {
          await usingHttpInterceptor({ type, baseURL: httpBaseURL }, async () => {
            const client = new ClientSocket(baseURL);

            try {
              await once(client, 'open');
              expect(interceptor.clients).toHaveLength(1);
            } finally {
              client.terminate();
            }
          });
        });
      });

      it('should not intercept connections after stopped while another interceptor is running', async () => {
        const serverURL = getNodeBaseURL(type, server).replace(/^http/, 'ws');
        const stoppedBaseURL = joinURL(serverURL, 'stopped');
        const runningBaseURL = joinURL(serverURL, 'running');

        await usingWebSocketInterceptor<ChatSchema>({ type, baseURL: runningBaseURL }, async () => {
          await usingWebSocketInterceptor<ChatSchema>({ type, baseURL: stoppedBaseURL }, async (interceptor) => {
            await interceptor.stop();

            const client = new ClientSocket(stoppedBaseURL);

            try {
              // The fallback server answers upgrade requests that are not intercepted as regular HTTP requests.
              await expect(once(client, 'open')).rejects.toThrow(
                `Unexpected server response: ${GLOBAL_FALLBACK_SERVER_RESPONSE_STATUS}`,
              );
            } finally {
              client.terminate();
            }
          });
        });
      });
    });
  }
});
