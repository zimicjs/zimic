import { HttpSchema } from '@zimic/http';
import { createPromiseWithResolvers } from '@zimic/utils/data';
import { expectFetchError } from '@zimic/utils/fetch';
import { createInvalidTypeOfCases, ValidationError } from '@zimic/utils/validation';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { version } from '@@/package.json';

import {
  INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER,
  INTERCEPTOR_SERVER_RPC_VERSION,
  INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER,
} from '@/interceptor/constants';
import UnauthorizedWebSocketConnectionError from '@/utils/webSocket/errors/UnauthorizedWebSocketConnectionError';
import InterceptorServerWebSocketClient from '@/utils/webSocket/WebSocketClient';
import { usingIgnoredConsole } from '@tests/utils/console';
import { createInternalHttpInterceptor, usingHttpInterceptor } from '@tests/utils/interceptors';
import { createInternalInterceptorServer } from '@tests/utils/interceptorServers';
import { expectWebSocketConnectionToBeRefused } from '@tests/utils/webSocket';

import { DEFAULT_HOSTNAME, DEFAULT_LOG_UNHANDLED_CONNECTIONS, DEFAULT_LOG_UNHANDLED_REQUESTS } from '../constants';
import RunningInterceptorServerError from '../errors/RunningInterceptorServerError';
import InterceptorServer from '../InterceptorServer';
import type { InterceptorServerWebSocketSchema } from '../types/schema';
import { DEFAULT_INTERCEPTOR_TOKENS_DIRECTORY } from '../utils/auth';
import WebSocketInterceptorServerRuntime from '../ws/WebSocketInterceptorServerRuntime';

// These are integration tests for the server. Only features not easily reproducible by the CLI and the remote
// interceptor tests are covered here. The main aspects of this class should be tested in the CLI and the remote
// interceptor tests.
describe('Interceptor server', () => {
  let server: InterceptorServer | undefined;

  afterEach(async () => {
    await server?.stop();
  });

  describe('Lifecycle', () => {
    it('should not throw an error is started multiple times', async () => {
      server = createInternalInterceptorServer();

      expect(server.isRunning).toBe(false);

      await server.start();
      expect(server.isRunning).toBe(true);

      await server.start();
      expect(server.isRunning).toBe(true);

      await server.start();
      expect(server.isRunning).toBe(true);
    });

    it('should not throw an error if stopped multiple times', async () => {
      server = createInternalInterceptorServer();

      expect(server.isRunning).toBe(false);

      await server.start();
      expect(server.isRunning).toBe(true);

      await server.stop();
      expect(server.isRunning).toBe(false);

      await server.stop();
      expect(server.isRunning).toBe(false);

      await server.stop();
      expect(server.isRunning).toBe(false);
    });

    it('should not throw an error if stopped at the same time a connected interceptor is stopped', async () => {
      server = createInternalInterceptorServer();

      await server.start();
      expect(server.isRunning).toBe(true);

      const interceptor = createInternalHttpInterceptor({
        type: 'remote',
        baseURL: `http://${server.hostname}:${server.port}`,
      });
      expect(interceptor.isRunning).toBe(false);

      await interceptor.start();
      expect(interceptor.isRunning).toBe(true);

      // The interceptor warns if the server closes the connection before it does.
      await usingIgnoredConsole(['warn'], async () => {
        await Promise.all([server!.stop(), interceptor.stop()]);
      });

      expect(server.isRunning).toBe(false);
      expect(interceptor.isRunning).toBe(false);
    });

    it('should not throw an error if stopped at the same time a connected interceptor is cleared', async () => {
      server = createInternalInterceptorServer();

      await server.start();
      expect(server.isRunning).toBe(true);

      const interceptor = createInternalHttpInterceptor({
        type: 'remote',
        baseURL: `http://${server.hostname}:${server.port}`,
      });
      expect(interceptor.isRunning).toBe(false);

      try {
        await interceptor.start();

        expect(interceptor.isRunning).toBe(true);

        await Promise.all([server.stop(), interceptor.clear()]);

        expect(server.isRunning).toBe(false);
        expect(interceptor.isRunning).toBe(true);
      } finally {
        await interceptor.stop();

        expect(server.isRunning).toBe(false);
        expect(interceptor.isRunning).toBe(false);
      }
    });

    it('should handle HTTP requests after restarted if an HTTP worker connected while stopping', async () => {
      server = createInternalInterceptorServer({ logUnhandledRequests: false });
      await server.start();

      const baseURL = `http://${server.hostname}:${server.port}`;

      // No public signal tells when stop has started without finishing, so the WebSocket runtime stop is held open to
      // let an HTTP worker connect deterministically while the server is stopping.
      const webSocketRuntimeStopRelease = createPromiseWithResolvers<void>();
      const originalWebSocketRuntimeStop = WebSocketInterceptorServerRuntime.prototype.stop;

      const webSocketRuntimeStopSpy = vi
        .spyOn(WebSocketInterceptorServerRuntime.prototype, 'stop')
        .mockImplementationOnce(async function (this: WebSocketInterceptorServerRuntime) {
          await webSocketRuntimeStopRelease;
          await originalWebSocketRuntimeStop.call(this);
        });

      const stoppingWorker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
        url: `ws://${server.hostname}:${server.port}`,
      });

      try {
        const stopPromise = server.stop();

        await stoppingWorker.start({
          parameters: {
            [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'http',
            [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
          },
          waitForAuthentication: true,
        });

        webSocketRuntimeStopRelease.resolve();
        await stopPromise;
        expect(server.isRunning).toBe(false);
      } finally {
        webSocketRuntimeStopRelease.resolve();
        webSocketRuntimeStopSpy.mockRestore();
        await stoppingWorker.stop();
      }

      await server.start();
      expect(server.isRunning).toBe(true);

      type Schema = HttpSchema<{ '/users': { GET: { response: { 204: {} } } } }>;

      await usingHttpInterceptor<Schema>({ type: 'remote', baseURL }, async (interceptor) => {
        await interceptor.get('/users').respond({ status: 204 });

        const response = await fetch(`${baseURL}/users`);
        expect(response.status).toBe(204);
      });
    });

    it('should only reset handlers of cleared interceptors, preserving handlers of other interceptors even if they share the same base URL', async () => {
      server = createInternalInterceptorServer({ logUnhandledRequests: false });

      await server.start();
      expect(server.isRunning).toBe(true);

      type Schema = HttpSchema<{
        '/': {
          GET: {
            response: { 204: {} };
          };
        };
      }>;

      const interceptors = [
        createInternalHttpInterceptor<Schema>({
          type: 'remote',
          baseURL: `http://${server.hostname}:${server.port}/path`,
        }),
        createInternalHttpInterceptor<Schema>({
          type: 'remote',
          baseURL: `http://${server.hostname}:${server.port}/path`,
        }),
        createInternalHttpInterceptor<Schema>({
          type: 'remote',
          baseURL: `http://${server.hostname}:${server.port}/other-path`,
        }),
      ];

      expect(interceptors[0].baseURL).toBe(interceptors[1].baseURL);
      expect(interceptors[0].baseURL).not.toBe(interceptors[2].baseURL);

      for (const interceptor of interceptors) {
        expect(interceptor.isRunning).toBe(false);
      }

      try {
        await Promise.all(interceptors.map((interceptor) => interceptor.start()));

        for (const interceptor of interceptors) {
          expect(interceptor.isRunning).toBe(true);
        }

        const handlers = await Promise.all(
          interceptors.map((interceptor) => interceptor.get('/').respond({ status: 204 })),
        );

        let response = await fetch(interceptors[0].baseURL, { method: 'GET' });
        expect(response.status).toBe(204);

        expect(handlers[0].requests).toHaveLength(0);
        expect(handlers[1].requests).toHaveLength(1);
        expect(handlers[2].requests).toHaveLength(0);

        let responsePromise = fetch(interceptors[1].baseURL, { method: 'GET' });
        await interceptors[1].clear();

        response = await responsePromise;
        expect(response.status).toBe(204);

        expect(handlers[0].requests).toHaveLength(1); // Request was processed by the first handler
        expect(handlers[1].requests).toHaveLength(0);
        expect(handlers[2].requests).toHaveLength(0);

        responsePromise = fetch(interceptors[0].baseURL, { method: 'GET' });
        await interceptors[0].clear();
        await expectFetchError(responsePromise);

        expect(handlers[0].requests).toHaveLength(0);
        expect(handlers[1].requests).toHaveLength(0);
        expect(handlers[2].requests).toHaveLength(0);

        responsePromise = fetch(interceptors[2].baseURL, { method: 'GET' });
        await interceptors[2].clear();
        await expectFetchError(responsePromise);

        expect(handlers[0].requests).toHaveLength(0);
        expect(handlers[1].requests).toHaveLength(0);
        expect(handlers[2].requests).toHaveLength(0);
      } finally {
        await Promise.all(interceptors.map((interceptor) => interceptor.stop()));

        for (const interceptor of interceptors) {
          expect(interceptor.isRunning).toBe(false);
        }
      }
    });
  });

  describe('Worker connections', () => {
    // Remote interceptors always send the RPC version of the installed package, so a raw RPC client simulates workers
    // on other versions.
    const otherWorkerRPCVersion = String(INTERCEPTOR_SERVER_RPC_VERSION + 1);

    it.each([
      { protocol: 'http', scenario: 'missing', workerRPCVersion: undefined },
      { protocol: 'ws', scenario: 'missing', workerRPCVersion: undefined },
      { protocol: 'http', scenario: 'different', workerRPCVersion: otherWorkerRPCVersion },
      { protocol: 'ws', scenario: 'different', workerRPCVersion: otherWorkerRPCVersion },
    ] as const)(
      'should reject $protocol workers if their RPC version is $scenario',
      async ({ protocol, workerRPCVersion }) => {
        server = createInternalInterceptorServer();
        await server.start();

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        try {
          const startPromise = worker.start({
            parameters: {
              [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: protocol,
              ...(workerRPCVersion === undefined
                ? {}
                : { [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: workerRPCVersion }),
            },
            waitForAuthentication: true,
          });

          await expect(startPromise).rejects.toThrow(UnauthorizedWebSocketConnectionError);
          await expect(startPromise).rejects.toThrow(
            `Interceptor is incompatible with server ${version}. ` +
              'Use the same @zimic/interceptor version in both. (code 1008)',
          );

          expect(worker.isRunning).toBe(false);
        } finally {
          await worker.stop();
        }
      },
    );
  });

  describe('Hostname', () => {
    it('should start correctly with a defined hostname', async () => {
      server = createInternalInterceptorServer({ hostname: '0.0.0.0', port: 8080 });

      expect(server.isRunning).toBe(false);
      expect(server.hostname).toBe('0.0.0.0');
      expect(server.port).toBe(8080);

      await usingIgnoredConsole(['warn'], async () => {
        await server!.start();
      });

      expect(server.isRunning).toBe(true);
      expect(server.hostname).toBe('0.0.0.0');
      expect(server.port).toBe(8080);
    });

    it('should start correctly with an undefined hostname', async () => {
      server = createInternalInterceptorServer({ hostname: undefined });

      expect(server.isRunning).toBe(false);
      expect(server.hostname).toBe(DEFAULT_HOSTNAME);
      expect(server.port).toBe(undefined);

      await server.start();

      expect(server.isRunning).toBe(true);
      expect(server.hostname).toBe(DEFAULT_HOSTNAME);
      expect(server.port).toEqual(expect.any(Number));
    });

    it('should support changing the hostname after created', async () => {
      server = createInternalInterceptorServer({ hostname: undefined, port: 8080 });

      expect(server.isRunning).toBe(false);
      expect(server.hostname).toBe(DEFAULT_HOSTNAME);
      expect(server.port).toBe(8080);

      await server.start();

      expect(server.isRunning).toBe(true);
      expect(server.hostname).toBe(DEFAULT_HOSTNAME);
      expect(server.port).toBe(8080);

      const newHostname = '0.0.0.0';
      expect(newHostname).not.toBe(server.hostname);

      await server.stop();
      expect(server.isRunning).toBe(false);

      server.hostname = newHostname;

      await usingIgnoredConsole(['warn'], async () => {
        await server!.start();
      });
      expect(server.isRunning).toBe(true);

      expect(server.hostname).toBe(newHostname);

      expect(server.isRunning).toBe(true);
      expect(server.hostname).toBe(newHostname);
      expect(server.port).toBe(8080);
    });

    it('should not support changing the hostname after created if the server is running', async () => {
      server = createInternalInterceptorServer({ port: 8080 });

      expect(server.isRunning).toBe(false);
      expect(server.hostname).toBe(DEFAULT_HOSTNAME);
      expect(server.port).toBe(8080);

      await server.start();

      expect(server.isRunning).toBe(true);
      expect(server.hostname).toBe(DEFAULT_HOSTNAME);
      expect(server.port).toBe(8080);

      const newHostname = '0.0.0.0';
      expect(newHostname).not.toBe(server.hostname);

      expect(server.isRunning).toBe(true);

      expect(() => {
        server!.hostname = newHostname;
      }).toThrow(new RunningInterceptorServerError('Did you forget to stop it before changing the hostname?'));

      expect(server.hostname).toBe(DEFAULT_HOSTNAME);
      expect(server.hostname).not.toBe(newHostname);
    });

    const invalidHostnames = createInvalidTypeOfCases('string', { optional: true });

    it.each(invalidHostnames)(
      'should throw an error if provided a hostname that is not a string ($label)',
      ({ value, actualType }) => {
        // @ts-expect-error Forcing an invalid hostname type.
        const invalidHostname: string = value;

        expect(() => {
          createInternalInterceptorServer({ hostname: invalidHostname });
        }).toThrow(new ValidationError(`Expected options.hostname to be string, but got ${actualType}.`));
      },
    );
  });

  describe('Port', () => {
    it('should start correctly with a defined port', async () => {
      server = createInternalInterceptorServer({ port: 8080 });

      expect(server.isRunning).toBe(false);
      expect(server.hostname).toBe(DEFAULT_HOSTNAME);
      expect(server.port).toBe(8080);

      await server.start();

      expect(server.isRunning).toBe(true);
      expect(server.hostname).toBe(DEFAULT_HOSTNAME);
      expect(server.port).toBe(8080);
    });

    it('should start correctly with an undefined port', async () => {
      server = createInternalInterceptorServer({ port: undefined });

      expect(server.isRunning).toBe(false);
      expect(server.hostname).toBe(DEFAULT_HOSTNAME);
      expect(server.port).toBe(undefined);

      await server.start();

      expect(server.isRunning).toBe(true);
      expect(server.hostname).toBe(DEFAULT_HOSTNAME);
      expect(server.port).toEqual(expect.any(Number));
    });

    it('should support changing the port after created', async () => {
      server = createInternalInterceptorServer({ port: 5002 });

      expect(server.isRunning).toBe(false);
      expect(server.hostname).toBe(DEFAULT_HOSTNAME);
      expect(server.port).toBe(5002);

      await server.start();

      expect(server.isRunning).toBe(true);
      expect(server.hostname).toBe(DEFAULT_HOSTNAME);
      expect(server.port).toBe(5002);

      const newPort = 5003;
      expect(newPort).not.toBe(server.port);

      await server.stop();
      expect(server.isRunning).toBe(false);

      server.port = newPort;

      await server.start();
      expect(server.isRunning).toBe(true);

      expect(server.port).toBe(newPort);

      expect(server.isRunning).toBe(true);
      expect(server.hostname).toBe(DEFAULT_HOSTNAME);
      expect(server.port).toBe(newPort);
    });

    it('should not support changing the port after created if the server is running', async () => {
      server = createInternalInterceptorServer({ port: 5004 });

      expect(server.isRunning).toBe(false);
      expect(server.hostname).toBe(DEFAULT_HOSTNAME);
      expect(server.port).toBe(5004);

      await server.start();

      expect(server.isRunning).toBe(true);
      expect(server.hostname).toBe(DEFAULT_HOSTNAME);
      expect(server.port).toBe(5004);

      const newPort = 5005;
      expect(newPort).not.toBe(server.port);

      expect(server.isRunning).toBe(true);

      expect(() => {
        server!.port = newPort;
      }).toThrow(new RunningInterceptorServerError('Did you forget to stop it before changing the port?'));

      expect(server.port).toBe(5004);
      expect(server.port).not.toBe(newPort);
    });

    const invalidPorts = createInvalidTypeOfCases('number', { optional: true });

    it.each(invalidPorts)(
      'should throw an error if provided a port that is not a number ($label)',
      ({ value, actualType }) => {
        // @ts-expect-error Forcing an invalid port type.
        const invalidPort: number = value;

        expect(() => {
          createInternalInterceptorServer({ port: invalidPort });
        }).toThrow(new ValidationError(`Expected options.port to be number, but got ${actualType}.`));
      },
    );
  });

  describe('Log unhandled requests', () => {
    it('should start correctly with a defined log unhandled requests setting', async () => {
      server = createInternalInterceptorServer({ logUnhandledRequests: true });

      expect(server.isRunning).toBe(false);
      expect(server.logUnhandledRequests).toBe(true);

      await server.start();

      expect(server.isRunning).toBe(true);
      expect(server.logUnhandledRequests).toBe(true);
    });

    it('should start correctly with an undefined log unhandled requests setting', async () => {
      server = createInternalInterceptorServer({ logUnhandledRequests: undefined });

      expect(server.isRunning).toBe(false);
      expect(server.logUnhandledRequests).toBe(DEFAULT_LOG_UNHANDLED_REQUESTS);

      await server.start();

      expect(server.isRunning).toBe(true);
      expect(server.logUnhandledRequests).toBe(DEFAULT_LOG_UNHANDLED_REQUESTS);
    });

    it('should support changing the log unhandled requests setting after created', async () => {
      server = createInternalInterceptorServer({ logUnhandledRequests: true });

      expect(server.isRunning).toBe(false);
      expect(server.logUnhandledRequests).toBe(true);

      await server.start();

      expect(server.isRunning).toBe(true);
      expect(server.logUnhandledRequests).toBe(true);

      const newLogUnhandledRequests = false;
      expect(newLogUnhandledRequests).not.toBe(server.logUnhandledRequests);

      server.logUnhandledRequests = newLogUnhandledRequests;
      expect(server.logUnhandledRequests).toBe(newLogUnhandledRequests);

      await server.stop();
      await server.start();

      expect(server.isRunning).toBe(true);
      expect(server.logUnhandledRequests).toBe(newLogUnhandledRequests);
    });

    const invalidLogUnhandledRequestsSettings = createInvalidTypeOfCases('boolean', { optional: true });

    it.each(invalidLogUnhandledRequestsSettings)(
      'should throw an error if provided a log unhandled requests setting that is not a boolean ($label)',
      ({ value, actualType }) => {
        // @ts-expect-error Forcing an invalid log unhandled requests setting type.
        const invalidLogUnhandledRequests: boolean = value;

        expect(() => {
          createInternalInterceptorServer({ logUnhandledRequests: invalidLogUnhandledRequests });
        }).toThrow(new ValidationError(`Expected options.logUnhandledRequests to be boolean, but got ${actualType}.`));
      },
    );
  });

  describe('Log unhandled connections', () => {
    it('should start correctly with a defined log unhandled connections setting', async () => {
      server = createInternalInterceptorServer({ logUnhandledConnections: false });

      expect(server.isRunning).toBe(false);
      expect(server.logUnhandledConnections).toBe(false);

      await server.start();

      expect(server.isRunning).toBe(true);
      expect(server.logUnhandledConnections).toBe(false);
    });

    it('should start correctly with an undefined log unhandled connections setting', async () => {
      server = createInternalInterceptorServer({ logUnhandledConnections: undefined });

      expect(server.isRunning).toBe(false);
      expect(server.logUnhandledConnections).toBe(DEFAULT_LOG_UNHANDLED_CONNECTIONS);

      await server.start();

      expect(server.isRunning).toBe(true);
      expect(server.logUnhandledConnections).toBe(DEFAULT_LOG_UNHANDLED_CONNECTIONS);
    });

    it('should support changing the log unhandled connections setting while running', async () => {
      server = createInternalInterceptorServer({ logUnhandledConnections: true });
      await server.start();

      server.logUnhandledConnections = false;
      expect(server.logUnhandledConnections).toBe(false);

      const url = `ws://${server.hostname}:${server.port}/chat`;

      await usingIgnoredConsole(['error'], async (console) => {
        await expectWebSocketConnectionToBeRefused(url);

        expect(console.error).not.toHaveBeenCalled();
      });
    });

    const invalidLogUnhandledConnectionsSettings = createInvalidTypeOfCases('boolean', { optional: true });

    it.each(invalidLogUnhandledConnectionsSettings)(
      'should throw an error if provided a log unhandled connections setting that is not a boolean ($label)',
      ({ value, actualType }) => {
        // @ts-expect-error Forcing an invalid log unhandled connections setting type.
        const invalidLogUnhandledConnections: boolean = value;

        expect(() => {
          createInternalInterceptorServer({ logUnhandledConnections: invalidLogUnhandledConnections });
        }).toThrow(
          new ValidationError(`Expected options.logUnhandledConnections to be boolean, but got ${actualType}.`),
        );
      },
    );
  });

  describe('Tokens directory', () => {
    it('should start correctly with a defined tokens directory', async () => {
      server = createInternalInterceptorServer({ tokensDirectory: DEFAULT_INTERCEPTOR_TOKENS_DIRECTORY });

      expect(server.isRunning).toBe(false);
      expect(server.tokensDirectory).toBe(DEFAULT_INTERCEPTOR_TOKENS_DIRECTORY);

      await server.start();

      expect(server.isRunning).toBe(true);
      expect(server.tokensDirectory).toBe(DEFAULT_INTERCEPTOR_TOKENS_DIRECTORY);
    });

    it('should start correctly with an undefined tokens directory', async () => {
      server = createInternalInterceptorServer({ tokensDirectory: undefined });

      expect(server.isRunning).toBe(false);
      expect(server.tokensDirectory).toBe(undefined);

      await server.start();

      expect(server.isRunning).toBe(true);
      expect(server.tokensDirectory).toBe(undefined);
    });

    it('should support changing the tokens directory after created', async () => {
      server = createInternalInterceptorServer({ tokensDirectory: DEFAULT_INTERCEPTOR_TOKENS_DIRECTORY });

      expect(server.isRunning).toBe(false);
      expect(server.tokensDirectory).toBe(DEFAULT_INTERCEPTOR_TOKENS_DIRECTORY);

      await server.start();

      expect(server.isRunning).toBe(true);
      expect(server.tokensDirectory).toBe(DEFAULT_INTERCEPTOR_TOKENS_DIRECTORY);

      const newTokensDirectory = path.join(DEFAULT_INTERCEPTOR_TOKENS_DIRECTORY, 'other');
      expect(newTokensDirectory).not.toBe(server.tokensDirectory);

      server.tokensDirectory = newTokensDirectory;
      expect(server.tokensDirectory).toBe(newTokensDirectory);

      await server.stop();
      await server.start();

      expect(server.isRunning).toBe(true);
      expect(server.tokensDirectory).toBe(newTokensDirectory);
    });

    const invalidTokensDirectories = createInvalidTypeOfCases('string', { optional: true });

    it.each(invalidTokensDirectories)(
      'should throw an error if provided a tokens directory that is not a string ($label)',
      ({ value, actualType }) => {
        // @ts-expect-error Forcing an invalid tokens directory type.
        const invalidTokensDirectory: string = value;

        expect(() => {
          createInternalInterceptorServer({ tokensDirectory: invalidTokensDirectory });
        }).toThrow(new ValidationError(`Expected options.tokensDirectory to be string, but got ${actualType}.`));
      },
    );
  });
});
