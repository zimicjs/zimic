import { HttpSchema } from '@zimic/http';
import { createPromiseWithResolvers } from '@zimic/utils/data';
import { expectFetchError } from '@zimic/utils/fetch';
import { waitFor } from '@zimic/utils/time';
import { once } from 'events';
import { connect } from 'net';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { verifyUnhandledRequestMessage } from '@/http/interceptor/__tests__/shared/utils';
import {
  INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER,
  INTERCEPTOR_SERVER_RPC_VERSION,
  INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER,
} from '@/interceptor/constants';
import InvalidWebSocketMessageError from '@/utils/webSocket/errors/InvalidWebSocketMessageError';
import InterceptorServerWebSocketClient from '@/utils/webSocket/WebSocketClient';
import { usingIgnoredConsole } from '@tests/utils/console';
import { createInternalHttpInterceptor } from '@tests/utils/interceptors';
import { createInternalInterceptorServer } from '@tests/utils/interceptorServers';

import InterceptorServer from '../InterceptorServer';
import type { InterceptorServerWebSocketSchema } from '../types/schema';

describe('Interceptor server > HTTP', () => {
  let server: InterceptorServer | undefined;

  afterEach(async () => {
    await server?.stop();
  });

  describe('HTTP requests', () => {
    describe('CORS', () => {
      it('should allow CORS preflight requests when no interceptors are connected', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const response = await fetch(`http://${server.hostname}:${server.port}/users`, {
          method: 'OPTIONS',
          headers: {
            origin: 'http://localhost:3000',
            'access-control-request-method': 'POST',
            'access-control-request-headers': 'content-type',
          },
        });

        expect(response.status).toBe(204);
        expect(response.headers.get('access-control-allow-origin')).toBe('*');
        expect(response.headers.get('access-control-allow-methods')).toBe('GET,POST,PUT,PATCH,DELETE,HEAD,OPTIONS');
        expect(response.headers.get('access-control-allow-headers')).toBe('*');
        expect(await response.text()).toBe('');
      });
    });

    describe('Unhandled requests', () => {
      it('should reject requests before an HTTP worker connects when unhandled request logging is disabled', async () => {
        server = createInternalInterceptorServer({ logUnhandledRequests: false });
        await server.start();

        await expectFetchError(fetch(`http://${server.hostname}:${server.port}/resource`));
      });

      it('should reject and log requests when no interceptors are connected', async () => {
        server = createInternalInterceptorServer({ logUnhandledRequests: true });
        await server.start();

        const request = new Request(`http://${server.hostname}:${server.port}/users?tag=first&tag=second&page=1`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ message: 'hello' }),
        });

        await usingIgnoredConsole(['error'], async (console) => {
          await expectFetchError(fetch(request.clone()));

          expect(console.error).toHaveBeenCalledTimes(1);

          await verifyUnhandledRequestMessage(console.error.mock.calls[0].join(' '), {
            request,
            platform: 'node',
            type: 'reject',
          });
        });
      });
    });

    describe('Malformed requests', () => {
      it('should reject requests with incomplete bodies and continue accepting requests', async () => {
        server = createInternalInterceptorServer({ logUnhandledRequests: true });
        await server.start();

        await usingIgnoredConsole(['error'], async (console) => {
          const socket = connect({ host: server!.hostname, port: server!.port! });
          const socketClosed = once(socket, 'close');
          const responseChunks: Buffer[] = [];

          socket.on('data', (chunk: Buffer) => responseChunks.push(chunk));

          try {
            await once(socket, 'connect');

            // Respond with an incomplete body to simulate a malformed request.
            socket.end(
              [
                'POST /users HTTP/1.1',
                `Host: ${server!.hostname}:${server!.port}`,
                'Content-Type: text/plain',
                'Content-Length: 20',
                '',
                'partial',
              ].join('\r\n'),
            );

            await socketClosed;

            expect(Buffer.concat(responseChunks).toString()).toMatch(/^(?:$|HTTP\/1\.1 4\d\d )/);

            await waitFor(() => {
              const diagnostics = console.error.mock.calls.map((call) => call.join(' ')).join('\n');
              expect(diagnostics).toContain('Failed to parse request body:');
              expect(diagnostics).toContain(`POST http://${server!.hostname}:${server!.port}/users`);
              expect(diagnostics).toContain('rejected');
            });

            const response = await fetch(`http://${server!.hostname}:${server!.port}/users`, { method: 'OPTIONS' });
            expect(response.status).toBe(204);
          } finally {
            socket.destroy();
          }
        });
      });

      it('should reject requests with invalid host headers and continue accepting requests', async () => {
        server = createInternalInterceptorServer({ logUnhandledRequests: true });
        await server.start();

        await usingIgnoredConsole(['error'], async () => {
          const socket = connect({ host: server!.hostname, port: server!.port! });
          const socketClosed = once(socket, 'close');
          const responseChunks: Buffer[] = [];

          socket.on('data', (chunk: Buffer) => responseChunks.push(chunk));

          try {
            await once(socket, 'connect');

            // Send a request with an invalid host header to simulate a malformed request.
            socket.end('GET /users HTTP/1.1\r\nHost: [invalid\r\n\r\n');

            await socketClosed;

            expect(Buffer.concat(responseChunks).toString()).toMatch(
              /^(?:$|HTTP\/1\.1 4\d\d |HTTP\/1\.1 500 Internal Server Error\r\nContent-Length: 0\r\nContent-Length: 1\r\n\r\n$)/,
            );

            const response = await fetch(`http://${server!.hostname}:${server!.port}/users`, { method: 'OPTIONS' });
            expect(response.status).toBe(204);
          } finally {
            socket.destroy();
          }
        });
      });
    });
  });

  describe('HTTP worker RPCs', () => {
    it('should reject resets with an invalid base URL, preserving existing base URLs and pending requests', async () => {
      server = createInternalInterceptorServer({ logUnhandledRequests: false });
      await server.start();

      const baseURL = `http://${server.hostname}:${server.port}/users`;
      const otherBaseURL = `http://${server.hostname}:${server.port}/posts`;

      const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
        url: `ws://${server.hostname}:${server.port}`,
      });

      const rejectedRequests: Promise<unknown>[] = [];
      const handledRequestURLs: string[] = [];

      const pendingResponseReleasedPromise = createPromiseWithResolvers();

      worker.onChannel('event', 'interceptors/http/requests/handle', async ({ data }) => {
        handledRequestURLs.push(data.request.url);

        if (handledRequestURLs.length === 1) {
          await pendingResponseReleasedPromise;
        }

        return {
          response: { type: 'basic', status: 204, statusText: '', headers: {}, body: null },
          matchedSomeHandler: true,
          wasUnhandledRequestLogged: false,
        };
      });

      await usingIgnoredConsole(['error'], async (console) => {
        try {
          await worker.start({
            parameters: {
              [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'http',
              [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
            },
            waitForAuthentication: true,
          });

          await worker.request('interceptors/http/workers/reset', { interceptorBaseURLs: [baseURL] });

          const pendingResponsePromise = fetch(baseURL);

          await waitFor(() => {
            expect(handledRequestURLs).toHaveLength(1);
          });

          rejectedRequests.push(
            worker.request('interceptors/http/workers/reset', {
              interceptorBaseURLs: [otherBaseURL, `ws://${server!.hostname}:${server!.port}/chat`],
            }),
          );

          await waitFor(() => {
            expect(console.error).toHaveBeenCalledTimes(1);
            expect(console.error).toHaveBeenCalledWith(expect.any(InvalidWebSocketMessageError));
          });

          pendingResponseReleasedPromise.resolve();

          const pendingResponse = await pendingResponsePromise;
          expect(pendingResponse.status).toBe(204);

          const response = await fetch(baseURL);
          expect(response.status).toBe(204);
          expect(handledRequestURLs).toEqual([baseURL, baseURL]);

          await expectFetchError(fetch(otherBaseURL));
          expect(handledRequestURLs).toHaveLength(2);
        } finally {
          pendingResponseReleasedPromise.resolve();
          await worker.stop();
          await Promise.allSettled(rejectedRequests);
        }
      });
    });

    it('should reject resets with an invalid payload, preserving existing base URLs', async () => {
      server = createInternalInterceptorServer({ logUnhandledRequests: false });
      await server.start();

      const baseURL = `http://${server.hostname}:${server.port}/users`;

      const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
        url: `ws://${server.hostname}:${server.port}`,
      });

      const rejectedRequests: Promise<unknown>[] = [];

      worker.onChannel('event', 'interceptors/http/requests/handle', () => ({
        response: { type: 'basic', status: 204, statusText: '', headers: {}, body: null },
        matchedSomeHandler: true,
        wasUnhandledRequestLogged: false,
      }));

      await usingIgnoredConsole(['error'], async (console) => {
        try {
          await worker.start({
            parameters: {
              [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'http',
              [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
            },
            waitForAuthentication: true,
          });

          await worker.request('interceptors/http/workers/reset', { interceptorBaseURLs: [baseURL] });

          rejectedRequests.push(worker.request('interceptors/http/workers/reset', { invalid: true } as never));

          await waitFor(() => {
            expect(console.error).toHaveBeenCalledTimes(1);
            expect(console.error).toHaveBeenCalledWith(expect.any(InvalidWebSocketMessageError));
          });

          const response = await fetch(baseURL);
          expect(response.status).toBe(204);
        } finally {
          await worker.stop();
          await Promise.allSettled(rejectedRequests);
        }
      });
    });

    it('should reject malformed response replies and continue handling requests', async () => {
      server = createInternalInterceptorServer({ logUnhandledRequests: false });
      await server.start();

      const baseURL = `http://${server.hostname}:${server.port}/users`;

      const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
        url: `ws://${server.hostname}:${server.port}`,
        messageTimeout: 500,
      });

      let handledRequestsCount = 0;

      worker.onChannel('event', 'interceptors/http/requests/handle', () => {
        handledRequestsCount++;

        if (handledRequestsCount === 1) {
          return {
            response: { type: 'basic', status: 'ok' },
            matchedSomeHandler: true,
            wasUnhandledRequestLogged: false,
          } as never;
        }

        return {
          response: { type: 'basic', status: 204, statusText: '', headers: {}, body: null },
          matchedSomeHandler: true,
          wasUnhandledRequestLogged: false,
        };
      });

      await usingIgnoredConsole(['error'], async (console) => {
        try {
          await worker.start({
            parameters: {
              [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'http',
              [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
            },
            waitForAuthentication: true,
          });

          await worker.request('interceptors/http/workers/reset', { interceptorBaseURLs: [baseURL] });

          await expectFetchError(fetch(baseURL));
          expect(console.error).toHaveBeenCalledTimes(1);
          expect(console.error).toHaveBeenCalledWith(expect.any(InvalidWebSocketMessageError));

          const response = await fetch(baseURL);
          expect(response.status).toBe(204);
          expect(console.error).toHaveBeenCalledTimes(1);
        } finally {
          await worker.stop();
        }
      });
    });

    it('should log and reject requests when the request handling reply is malformed', async () => {
      server = createInternalInterceptorServer({ logUnhandledRequests: true });
      await server.start();

      const baseURL = `http://${server.hostname}:${server.port}/api`;

      const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
        url: `ws://${server.hostname}:${server.port}`,
        messageTimeout: 500,
      });

      worker.onChannel(
        'event',
        'interceptors/http/requests/handle',
        () => ({ response: null, matchedSomeHandler: false, wasUnhandledRequestLogged: 'yes' }) as never,
      );

      await usingIgnoredConsole(['error'], async (console) => {
        try {
          await worker.start({
            parameters: {
              [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'http',
              [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
            },
            waitForAuthentication: true,
          });

          await worker.request('interceptors/http/workers/reset', { interceptorBaseURLs: [baseURL] });

          const request = new Request(`${baseURL}/posts`);
          await expectFetchError(fetch(request.clone()));

          expect(console.error).toHaveBeenCalledTimes(2);
          expect(console.error).toHaveBeenNthCalledWith(1, expect.any(InvalidWebSocketMessageError));

          await verifyUnhandledRequestMessage(console.error.mock.calls[1].join(' '), {
            request,
            platform: 'node',
            type: 'reject',
          });
        } finally {
          await worker.stop();
        }
      });
    });

    it('should log and reject requests when the worker disconnects before replying to the request handling RPC', async () => {
      server = createInternalInterceptorServer({ logUnhandledRequests: true });
      await server.start();

      const baseURL = `http://${server.hostname}:${server.port}/api`;

      const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
        url: `ws://${server.hostname}:${server.port}`,
        messageTimeout: 500,
      });

      let workerStopPromise: Promise<void> | undefined;

      const unresolvedResponsePromise = createPromiseWithResolvers<{
        response: null;
        matchedSomeHandler: boolean;
        wasUnhandledRequestLogged: boolean;
      }>();

      worker.onChannel('event', 'interceptors/http/requests/handle', () => {
        workerStopPromise = worker.stop();
        // Never replies within the handler, keeping the request pending.
        return unresolvedResponsePromise;
      });

      await usingIgnoredConsole(['error'], async (console) => {
        try {
          await worker.start({
            parameters: {
              [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'http',
              [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
            },
            waitForAuthentication: true,
          });

          await worker.request('interceptors/http/workers/reset', { interceptorBaseURLs: [baseURL] });

          const request = new Request(`${baseURL}/posts`);
          await expectFetchError(fetch(request.clone()));

          expect(console.error).toHaveBeenCalledTimes(1);

          await verifyUnhandledRequestMessage(console.error.mock.calls[0].join(' '), {
            request,
            platform: 'node',
            type: 'reject',
          });
        } finally {
          await worker.stop();
          unresolvedResponsePromise.resolve({
            response: null,
            matchedSomeHandler: false,
            wasUnhandledRequestLogged: true,
          });
          await Promise.all([workerStopPromise, unresolvedResponsePromise]);
        }
      });
    });

    it('should handle requests to the root of the base URL', async () => {
      server = createInternalInterceptorServer({ logUnhandledRequests: false });
      await server.start();

      const baseURL = `http://${server.hostname}:${server.port}`;

      const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
        url: `ws://${server.hostname}:${server.port}`,
        messageTimeout: 500,
      });

      worker.onChannel('event', 'interceptors/http/requests/handle', () => ({
        response: { type: 'basic', status: 204, statusText: '', headers: {}, body: null },
        matchedSomeHandler: true,
        wasUnhandledRequestLogged: false,
      }));

      try {
        await worker.start({
          parameters: {
            [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'http',
            [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
          },
          waitForAuthentication: true,
        });

        await worker.request('interceptors/http/workers/reset', { interceptorBaseURLs: [baseURL] });

        const response = await fetch(`${baseURL}/`);
        expect(response.status).toBe(204);
      } finally {
        await worker.stop();
      }
    });

    it('should not handle requests with a worker whose base URL is the root of another port starting with the server port', async () => {
      server = createInternalInterceptorServer({ logUnhandledRequests: false });
      await server.start();

      const otherPortBaseURL = `http://${server.hostname}:${String(server.port).slice(0, -1)}`;

      const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
        url: `ws://${server.hostname}:${server.port}`,
        messageTimeout: 500,
      });

      const handleRequestListener = vi.fn(() => ({
        response: { type: 'basic' as const, status: 204, statusText: '', headers: {}, body: null },
        matchedSomeHandler: true,
        wasUnhandledRequestLogged: false,
      }));
      worker.onChannel('event', 'interceptors/http/requests/handle', handleRequestListener);

      try {
        await worker.start({
          parameters: {
            [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'http',
            [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
          },
          waitForAuthentication: true,
        });

        await worker.request('interceptors/http/workers/reset', { interceptorBaseURLs: [otherPortBaseURL] });

        await expectFetchError(fetch(`http://${server.hostname}:${server.port}/`));

        expect(handleRequestListener).not.toHaveBeenCalled();
      } finally {
        await worker.stop();
      }
    });

    it('should not allow WebSocket workers to reset HTTP workers', async () => {
      server = createInternalInterceptorServer({ logUnhandledRequests: false });
      await server.start();

      type Schema = HttpSchema<{ '/': { GET: { response: { 204: {} } } } }>;

      const interceptor = createInternalHttpInterceptor<Schema>({
        type: 'remote',
        baseURL: `http://${server.hostname}:${server.port}/users`,
      });
      const otherBaseURL = `http://${server.hostname}:${server.port}/posts`;

      const webSocketWorker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
        url: `ws://${server.hostname}:${server.port}`,
      });

      const rejectedRequests: Promise<unknown>[] = [];

      await usingIgnoredConsole(['error'], async (console) => {
        try {
          await interceptor.start();
          await interceptor.get('/').respond({ status: 204 });

          await webSocketWorker.start({
            parameters: {
              [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
              [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
            },
            waitForAuthentication: true,
          });

          rejectedRequests.push(
            webSocketWorker.request('interceptors/http/workers/reset', { interceptorBaseURLs: [otherBaseURL] }),
          );

          await waitFor(() => {
            expect(console.error).toHaveBeenCalledTimes(1);
          });
          expect(console.error).toHaveBeenCalledWith(
            new InvalidWebSocketMessageError('HTTP RPC received from a non-HTTP worker.'),
          );

          await expectFetchError(fetch(otherBaseURL));

          const response = await fetch(interceptor.baseURL);
          expect(response.status).toBe(204);
        } finally {
          await webSocketWorker.stop();
          await Promise.allSettled(rejectedRequests);
          await interceptor.stop();
        }
      });
    });
  });

  describe('HTTP requests after the HTTP runtime loads', () => {
    it('should log unhandled requests rejected by the runtime', async () => {
      server = createInternalInterceptorServer({ logUnhandledRequests: true });
      await server.start();

      type Schema = HttpSchema<{
        '/handled': {
          GET: {
            response: { 204: {} };
          };
        };
      }>;
      const interceptor = createInternalHttpInterceptor<Schema>({
        type: 'remote',
        baseURL: `http://${server.hostname}:${server.port}/handled-base`,
      });

      try {
        await interceptor.start();
        await interceptor.get('/handled').respond({ status: 204 });

        const request = new Request(`http://${server.hostname}:${server.port}/unhandled`);

        await usingIgnoredConsole(['error'], async (console) => {
          await expectFetchError(fetch(request.clone()));

          expect(console.error).toHaveBeenCalledTimes(1);
          await verifyUnhandledRequestMessage(console.error.mock.calls[0].join(' '), {
            request,
            platform: 'node',
            type: 'reject',
          });
        });
      } finally {
        await interceptor.stop();
      }
    });

    it('should reject requests with methods forbidden by the Fetch API and continue handling requests', async () => {
      server = createInternalInterceptorServer({ logUnhandledRequests: true });
      await server.start();

      type Schema = HttpSchema<{
        '/users': {
          GET: {
            response: { 204: {} };
          };
        };
      }>;
      const interceptor = createInternalHttpInterceptor<Schema>({
        type: 'remote',
        baseURL: `http://${server.hostname}:${server.port}`,
      });

      try {
        await interceptor.start();
        await interceptor.get('/users').respond({ status: 204 });

        await usingIgnoredConsole(['error'], async (console) => {
          const socket = connect({ host: server!.hostname, port: server!.port! });
          const socketClosed = once(socket, 'close');
          const responseChunks: Buffer[] = [];

          socket.on('data', (chunk: Buffer) => responseChunks.push(chunk));

          try {
            await once(socket, 'connect');

            // Fetch rejects `TRACE` requests, so the request is sent through a raw socket.
            socket.end(['TRACE /users HTTP/1.1', `Host: ${server!.hostname}:${server!.port}`, '', ''].join('\r\n'));

            await socketClosed;

            expect(Buffer.concat(responseChunks).toString()).toBe(
              'HTTP/1.1 500 Internal Server Error\r\nContent-Length: 0\r\nContent-Length: 1\r\n\r\n',
            );

            expect(console.error).toHaveBeenCalledTimes(1);
            expect(console.error).toHaveBeenCalledWith(expect.any(TypeError));
          } finally {
            socket.destroy();
          }

          const response = await fetch(`http://${server!.hostname}:${server!.port}/users`, { method: 'GET' });
          expect(response.status).toBe(204);
        });
      } finally {
        await interceptor.stop();
      }
    });

    it('should reject unhandled requests without logging when runtime logging is disabled', async () => {
      server = createInternalInterceptorServer({ logUnhandledRequests: false });
      await server.start();

      type Schema = HttpSchema<{
        '/handled': {
          GET: {
            response: { 204: {} };
          };
        };
      }>;
      const interceptor = createInternalHttpInterceptor<Schema>({
        type: 'remote',
        baseURL: `http://${server.hostname}:${server.port}/handled-base`,
      });

      try {
        await interceptor.start();
        await interceptor.get('/handled').respond({ status: 204 });

        await usingIgnoredConsole(['error'], async (console) => {
          await expectFetchError(fetch(`http://${server!.hostname}:${server!.port}/unhandled`));
          expect(console.error).not.toHaveBeenCalled();
        });
      } finally {
        await interceptor.stop();
      }
    });
  });
});
