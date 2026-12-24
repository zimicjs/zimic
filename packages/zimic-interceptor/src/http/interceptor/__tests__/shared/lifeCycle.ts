import { HttpSchema } from '@zimic/http';
import { createPromiseWithResolvers } from '@zimic/utils/data';
import { expectFetchError } from '@zimic/utils/fetch';
import { waitFor } from '@zimic/utils/time';
import { joinURL } from '@zimic/utils/url';
import { WebSocketSchema } from '@zimic/ws';
import { beforeEach, expect, it, vi } from 'vitest';

import { usingIgnoredConsole } from '@tests/utils/console';
import { expectBypassedResponse } from '@tests/utils/fetch';
import {
  createInternalHttpInterceptor,
  usingHttpInterceptor,
  usingWebSocketInterceptor,
} from '@tests/utils/interceptors';
import { promiseIfRemote } from '@tests/utils/promises';

import NotRunningHttpInterceptorError from '../../errors/NotRunningHttpInterceptorError';
import { HttpInterceptorOptions, UnhandledRequestStrategy } from '../../types/options';
import { RuntimeSharedHttpInterceptorTestsOptions } from './utils';

export function declareLifeCycleHttpInterceptorTests(options: RuntimeSharedHttpInterceptorTestsOptions) {
  const { platform, type, getBaseURL, getInterceptorOptions, startServer, stopServer } = options;

  const webSocketBaseURL = 'ws://localhost:3000';

  let baseURL: string;
  let interceptorOptions: HttpInterceptorOptions;

  beforeEach(() => {
    baseURL = getBaseURL();
    interceptorOptions = getInterceptorOptions();
  });

  type MethodSchema = HttpSchema.Method<{
    response: { 204: {} };
  }>;

  it('should ignore all handlers after restarted when intercepting requests', async () => {
    await usingHttpInterceptor<{
      '/users': { GET: MethodSchema };
    }>(interceptorOptions, async (interceptor) => {
      const handler = await promiseIfRemote(interceptor.get('/users').respond({ status: 204 }), interceptor);

      expect(handler.requests).toHaveLength(0);

      const response = await fetch(joinURL(baseURL, '/users'), { method: 'GET' });
      expect(response.status).toBe(204);

      expect(handler.requests).toHaveLength(1);

      expect(interceptor.isRunning).toBe(true);
      await interceptor.stop();
      expect(interceptor.isRunning).toBe(false);

      let responsePromise = fetch(joinURL(baseURL, '/users'), {
        method: 'GET',
        signal: AbortSignal.timeout(500),
      });

      if (type === 'local') {
        await expectBypassedResponse(responsePromise, { canBeAborted: true });
      } else {
        await expectFetchError(responsePromise, { canBeAborted: true });
      }

      expect(handler.requests).toHaveLength(0);

      await interceptor.start();
      expect(interceptor.isRunning).toBe(true);

      responsePromise = fetch(joinURL(baseURL, '/users'), { method: 'GET' });
      await expectFetchError(responsePromise);

      expect(handler.requests).toHaveLength(0);
    });
  });

  it('should ignore all handlers after restarted when intercepting requests, even if another interceptor is still running', async () => {
    await usingHttpInterceptor<{
      '/users': { GET: MethodSchema };
    }>(interceptorOptions, async (interceptor) => {
      const handler = await promiseIfRemote(interceptor.get('/users').respond({ status: 204 }), interceptor);
      expect(handler.requests).toHaveLength(0);

      const response = await fetch(joinURL(baseURL, '/users'), { method: 'GET' });
      expect(response.status).toBe(204);

      expect(handler.requests).toHaveLength(1);

      await usingHttpInterceptor(interceptorOptions, async (otherInterceptor) => {
        expect(interceptor.isRunning).toBe(true);
        expect(otherInterceptor.isRunning).toBe(true);

        await interceptor.stop();
        expect(interceptor.isRunning).toBe(false);
        expect(otherInterceptor.isRunning).toBe(true);

        let responsePromise = fetch(joinURL(baseURL, '/users'), {
          method: 'GET',
          signal: AbortSignal.timeout(500),
        });
        await expectFetchError(responsePromise, { canBeAborted: true });

        expect(handler.requests).toHaveLength(0);

        await interceptor.start();
        expect(interceptor.isRunning).toBe(true);
        expect(otherInterceptor.isRunning).toBe(true);

        responsePromise = fetch(joinURL(baseURL, '/users'), { method: 'GET' });
        await expectFetchError(responsePromise);

        expect(handler.requests).toHaveLength(0);
      });
    });
  });

  it('should intercept requests with the newest handler if a restarted interceptor with the same base URL declares an older one', async () => {
    await usingHttpInterceptor<{
      '/users': { GET: { response: { 204: {} } } };
    }>(interceptorOptions, async (interceptor) => {
      await usingHttpInterceptor<{
        '/users': { GET: { response: { 200: {} } } };
      }>(interceptorOptions, async (otherInterceptor) => {
        await interceptor.stop();
        await interceptor.start();

        const handler = await promiseIfRemote(interceptor.get('/users').respond({ status: 204 }), interceptor);

        const otherHandler = await promiseIfRemote(
          otherInterceptor.get('/users').respond({ status: 200 }),
          otherInterceptor,
        );

        const response = await fetch(joinURL(baseURL, '/users'), { method: 'GET' });
        expect(response.status).toBe(200);

        expect(handler.requests).toHaveLength(0);
        expect(otherHandler.requests).toHaveLength(1);
      });
    });
  });

  it('should not log a warning when stopped', async () => {
    await usingIgnoredConsole(['warn'], async (console) => {
      await usingHttpInterceptor(interceptorOptions, async (interceptor) => {
        await interceptor.stop();
        expect(interceptor.isRunning).toBe(false);
      });

      expect(console.warn).not.toHaveBeenCalled();
    });
  });

  // No HTTP counterpart for "should not add broadcast channel listeners": MSW uses a broadcast channel only to share
  // WebSocket connections, which are long-lived.

  // Only remote interceptors connect to an interceptor server, and browser tests cannot stop their shared server.
  if (type === 'remote' && platform === 'node') {
    it('should log a warning once if the interceptor server stops while running', async () => {
      await usingIgnoredConsole(['warn'], async (console) => {
        // Interceptors with the same server share one connection, so they should log a single warning.
        await usingHttpInterceptor(interceptorOptions, async () => {
          await usingHttpInterceptor(interceptorOptions, async () => {
            await stopServer?.();

            try {
              await waitFor(() => {
                expect(console.warn).toHaveBeenCalledTimes(1);
              });

              expect(console.warn).toHaveBeenCalledWith(
                expect.stringContaining('[@zimic/interceptor]'),
                `Warning: The connection to the interceptor server ${new URL(baseURL).origin} was closed. ` +
                  'Restart your interceptors to reconnect.',
              );
            } finally {
              await startServer?.();
            }
          });
        });
      });
    });
  }

  // No HTTP counterpart for "should not handle messages from existing clients after stopped": WebSocket connections are
  // long-lived, so a client can stay open after its interceptor stops.

  // No HTTP counterpart for "should not apply the unhandled message strategy after stopped while a message from a closed
  // client is being handled": a client that aborts an HTTP request withdraws it, while a WebSocket message stays sent
  // after its client closes.

  it('should apply the unhandled request strategy of an older interceptor if the last started one is stopped while requests are being handled', async () => {
    const restrictionStartedPromise = createPromiseWithResolvers<void>();
    const restrictionReleasedPromise = createPromiseWithResolvers<void>();

    const restriction = vi.fn(async () => {
      restrictionStartedPromise.resolve();
      await restrictionReleasedPromise;
      return false;
    });

    const onUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>(() => ({
      action: 'reject',
      log: false,
    }));
    const otherOnUnhandledRequest = vi.fn<UnhandledRequestStrategy.RemoteDeclarationFactory>();

    await usingHttpInterceptor<{
      '/users': { GET: MethodSchema };
    }>({ ...interceptorOptions, type, onUnhandledRequest }, async (interceptor) => {
      await promiseIfRemote(interceptor.get('/users').with(restriction).respond({ status: 204 }), interceptor);

      await usingHttpInterceptor<{
        '/users': { GET: MethodSchema };
      }>({ ...interceptorOptions, type, onUnhandledRequest: otherOnUnhandledRequest }, async (otherInterceptor) => {
        const responsePromise = fetch(joinURL(baseURL, '/users'), { method: 'GET' });
        await restrictionStartedPromise;

        await otherInterceptor.stop();
        restrictionReleasedPromise.resolve();

        await expectFetchError(responsePromise);

        expect(restriction).toHaveBeenCalledTimes(1);
        expect(onUnhandledRequest).toHaveBeenCalledTimes(1);
        expect(otherOnUnhandledRequest).not.toHaveBeenCalled();
      });
    });
  });

  // No HTTP counterpart for "should not accept connections opened while stopping": HTTP interceptors have no connections.

  // No HTTP counterpart for "should keep connections shared with another interceptor open after stopped": WebSocket
  // connections are long-lived, so one can outlive the stop of an interceptor holding it.

  // No HTTP counterpart for "should close connections shared with other interceptors after all of them are stopped":
  // WebSocket connections are long-lived, so one can outlive the stop of an interceptor holding it.

  // No HTTP counterpart for "should apply the binary type set after open to intercepted messages after a local
  // interceptor is stopped": binary types are a property of WebSocket connections, not HTTP responses.

  // No HTTP counterpart for "should apply the binary type set after open to intercepted messages while a restarted local
  // HTTP interceptor is running": binary types are a property of WebSocket connections, not HTTP responses.

  // No HTTP counterpart for "should apply the unhandled connection strategy of an older interceptor if the last started
  // one is stopped while computing its strategy": a stopped HTTP interceptor still responds to its pending requests,
  // while stopping a WebSocket interceptor drops its connections.

  // No HTTP counterpart for "should close connections if their only interceptor is stopped while computing its unhandled
  // connection strategy": HTTP requests open no connection that a stopped interceptor must close.

  // No HTTP counterpart for "should not log unhandled connections if the interceptor server stops while their strategy is
  // being computed": remote interceptors only reject unhandled requests, which also fail if the server stops, so their log
  // stays true.

  it('should keep intercepting requests after a local WebSocket interceptor is restarted', async () => {
    await usingHttpInterceptor<{
      '/users': { GET: MethodSchema };
    }>(interceptorOptions, async (interceptor) => {
      await promiseIfRemote(interceptor.get('/users').respond({ status: 204 }), interceptor);

      await usingWebSocketInterceptor<
        WebSocketSchema<{
          '/': {
            message: string;
          };
        }>
      >({ type: 'local', baseURL: webSocketBaseURL }, async (webSocketInterceptor) => {
        await webSocketInterceptor.stop();
        await webSocketInterceptor.start();
        expect(webSocketInterceptor.isRunning).toBe(true);

        const response = await fetch(joinURL(baseURL, '/users'), { method: 'GET' });
        expect(response.status).toBe(204);
      });
    });
  });

  it('should throw an error when trying to create a request handler if not running', async () => {
    const interceptor = createInternalHttpInterceptor(interceptorOptions);
    expect(interceptor.isRunning).toBe(false);

    await expect(async () => {
      await interceptor.get('/');
    }).rejects.toThrow(new NotRunningHttpInterceptorError());
  });

  it('should throw an error when trying to create a request handler while stopping', async () => {
    await usingHttpInterceptor<{
      '/users': { GET: MethodSchema };
    }>(interceptorOptions, async (interceptor) => {
      const stopPromise = interceptor.stop();

      await expect(async () => {
        await interceptor.get('/users');
      }).rejects.toThrow(new NotRunningHttpInterceptorError());

      await stopPromise;
    });
  });

  it('should throw an error when trying to redeclare a request handler while stopping', async () => {
    await usingHttpInterceptor<{
      '/users': { GET: MethodSchema };
    }>(interceptorOptions, async (interceptor) => {
      const handler = await promiseIfRemote(interceptor.get('/users').respond({ status: 204 }), interceptor);

      const stopPromise = interceptor.stop();

      await expect(async () => {
        await handler.respond({ status: 204 });
      }).rejects.toThrow(new NotRunningHttpInterceptorError());

      await stopPromise;
    });
  });

  it('should throw an error when trying to redeclare a request handler after stopped', async () => {
    await usingHttpInterceptor<{
      '/users': { GET: MethodSchema };
    }>(interceptorOptions, async (interceptor) => {
      const handler = await promiseIfRemote(interceptor.get('/users').respond({ status: 204 }), interceptor);

      await interceptor.stop();

      await expect(async () => {
        await handler.respond({ status: 204 });
      }).rejects.toThrow(new NotRunningHttpInterceptorError());
    });
  });
}
