import { createPromiseWithResolvers } from '@zimic/utils/data';
import { waitFor } from '@zimic/utils/time';
import { WEB_SOCKET_CLOSE_CODES } from '@zimic/utils/ws';
import { WebSocketClient, WebSocketSchema, WebSocketSchemaMessage } from '@zimic/ws';
import { once } from 'events';
import ClientSocket from 'isomorphic-ws';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER,
  INTERCEPTOR_SERVER_RPC_VERSION,
  INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER,
} from '@/interceptor/constants';
import { DEFAULT_WEB_SOCKET_MESSAGE_TIMEOUT, WebSocketMessageTimeoutError } from '@/utils/webSocket';
import InvalidWebSocketMessageError from '@/utils/webSocket/errors/InvalidWebSocketMessageError';
import InterceptorServerWebSocketClient from '@/utils/webSocket/WebSocketClient';
import { verifyUnhandledConnectionError } from '@/ws/interceptor/__tests__/shared/utils';
import { usingIgnoredConsole } from '@tests/utils/console';
import { usingWebSocketInterceptor } from '@tests/utils/interceptors';
import { createInternalInterceptorServer } from '@tests/utils/interceptorServers';
import {
  collectWebSocketClientMessages,
  expectWebSocketAttemptToBeRefused,
  expectWebSocketConnectionToBeRefused,
  isCloseDispatchedOnRefusedWebSocket,
  openWebSocketUntilSettled,
  waitForWebSocketClientClose,
  waitForWebSocketClientMessage,
} from '@tests/utils/webSocket';

import InterceptorServer from '../InterceptorServer';
import type { InterceptorServerWebSocketSchema, WebSocketClientConnectionReply } from '../types/schema';

describe('Interceptor server > Pending WebSocket connections', () => {
  let server: InterceptorServer | undefined;

  afterEach(async () => {
    await server?.stop();
  });

  describe('WebSocket connections', () => {
    type ChatSchema = WebSocketSchema<{
      '/': {
        message: { type: 'client' | 'server'; text: string };
      };
    }>;
    type ChatMessage = WebSocketSchemaMessage<ChatSchema>;

    describe('Worker RPCs', () => {
      it('should close pending client connections when stopped', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        const connectionReceivedPromise = createPromiseWithResolvers<void>();

        worker.onChannel('event', 'interceptors/ws/clients/connect', () => {
          connectionReceivedPromise.resolve();
          return new Promise<never>(() => {
            // Never replies, keeping the connection pending until the server stops.
          });
        });

        const client = new WebSocketClient<ChatSchema>(baseURL);

        try {
          await worker.start({
            parameters: {
              [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
              [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
            },
            waitForAuthentication: true,
          });

          await worker.request('interceptors/ws/workers/reset', {
            interceptors: [{ id: crypto.randomUUID(), baseURL }],
          });

          const closeEventPromise = waitForWebSocketClientClose(client);

          // The server answers the handshake only after the worker decides the connection, so the client never opens.
          const openRejectionExpectation = expect(client.open()).rejects.toBeInstanceOf(Event);
          await connectionReceivedPromise;

          await server.stop();

          await openRejectionExpectation;

          // Node 22 dispatches no close event for a refused handshake.
          if (isCloseDispatchedOnRefusedWebSocket) {
            const closeEvent = await closeEventPromise;
            expect(closeEvent.code).toBe(WEB_SOCKET_CLOSE_CODES.ABNORMAL_CLOSURE);
          }

          expect(client.readyState).toBe(WebSocketClient.CLOSED);
        } finally {
          await client.close();
          await worker.stop();
        }
      });

      it('should not log pending client connections as unhandled when stopped', async () => {
        server = createInternalInterceptorServer({ logUnhandledConnections: true });
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        const connectionReceivedPromise = createPromiseWithResolvers<void>();

        worker.onChannel('event', 'interceptors/ws/clients/connect', () => {
          connectionReceivedPromise.resolve();
          return new Promise<never>(() => {
            // Never replies, keeping the connection pending until the server stops.
          });
        });

        await usingIgnoredConsole(['error'], async (console) => {
          try {
            await worker.start({
              parameters: {
                [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
                [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
              },
              waitForAuthentication: true,
            });

            await worker.request('interceptors/ws/workers/reset', {
              interceptors: [{ id: crypto.randomUUID(), baseURL }],
            });

            const attemptPromise = openWebSocketUntilSettled(baseURL);
            await connectionReceivedPromise;

            await server!.stop();

            expectWebSocketAttemptToBeRefused(await attemptPromise);
            expect(console.error).not.toHaveBeenCalled();
          } finally {
            await worker.stop();
          }
        });
      });

      it('should log and refuse client connections when the connection reply is malformed and accept later connections', async () => {
        server = createInternalInterceptorServer({ logUnhandledConnections: true });
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
          messageTimeout: 500,
        });

        let connectionRequestsCount = 0;
        const requestedClientIds: string[] = [];

        worker.onChannel('event', 'interceptors/ws/clients/connect', ({ data }) => {
          connectionRequestsCount++;
          requestedClientIds.push(data.clientId);
          return connectionRequestsCount === 1
            ? ({ acceptedInterceptorIds: 'all' } as never)
            : { action: 'accept', acceptedInterceptorIds: data.interceptorIds };
        });

        const closedClientIds: string[] = [];

        worker.onChannel('event', 'interceptors/ws/clients/close', ({ data }) => {
          closedClientIds.push(data.clientId);
        });

        const otherClient = new WebSocketClient<ChatSchema>(baseURL);

        await usingIgnoredConsole(['error'], async (console) => {
          try {
            await worker.start({
              parameters: {
                [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
                [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
              },
              waitForAuthentication: true,
            });

            await worker.request('interceptors/ws/workers/reset', {
              interceptors: [{ id: crypto.randomUUID(), baseURL }],
            });

            await expectWebSocketConnectionToBeRefused(baseURL);

            expect(console.error).toHaveBeenCalledTimes(2);
            expect(console.error).toHaveBeenNthCalledWith(1, expect.any(InvalidWebSocketMessageError));

            await verifyUnhandledConnectionError(console.error.mock.calls[1], {
              url: baseURL,
              searchParams: {},
              protocols: [],
              type: 'reject',
            });

            await worker.request('interceptors/ws/workers/reset', {
              interceptors: [{ id: crypto.randomUUID(), baseURL }],
            });

            // The server notifies the worker in the same task that refuses the client, so this later reply on the
            // worker socket arrives after every notification for the client.
            expect(closedClientIds).toEqual([requestedClientIds[0]]);

            const receivedMessages = collectWebSocketClientMessages(otherClient);

            await otherClient.open();

            const message = JSON.stringify({ type: 'server', text: 'accepted' } satisfies ChatMessage);
            worker.send('interceptors/ws/messages/send', {
              clientId: requestedClientIds[1],
              data: { type: 'text', data: message },
            });

            await waitFor(() => {
              expect(receivedMessages).toEqual([message]);
            });
          } finally {
            await otherClient.close();
            await worker.stop();
          }
        });
      });

      it('should close pending client connections when their interceptor is removed by a worker reset and accept later connections', async () => {
        server = createInternalInterceptorServer({ logUnhandledConnections: false });
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
          messageTimeout: 500,
        });

        let connectionRequestsCount = 0;
        const requestedClientIds: string[] = [];
        const closedClientIds: string[] = [];

        const unresolvedConnectPromise = createPromiseWithResolvers<WebSocketClientConnectionReply>();

        worker.onChannel('event', 'interceptors/ws/clients/connect', ({ data }) => {
          connectionRequestsCount++;
          requestedClientIds.push(data.clientId);
          return connectionRequestsCount === 1
            ? // Never replies within the handler, keeping the request pending.
              unresolvedConnectPromise
            : { action: 'accept', acceptedInterceptorIds: data.interceptorIds };
        });
        worker.onChannel('event', 'interceptors/ws/clients/close', ({ data }) => {
          closedClientIds.push(data.clientId);
        });

        const client = new WebSocketClient<ChatSchema>(baseURL);
        const otherClient = new WebSocketClient<ChatSchema>(baseURL);

        await usingIgnoredConsole(['error'], async (console) => {
          try {
            await worker.start({
              parameters: {
                [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
                [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
              },
              waitForAuthentication: true,
            });

            await worker.request('interceptors/ws/workers/reset', {
              interceptors: [{ id: crypto.randomUUID(), baseURL }],
            });

            const closeEventPromise = waitForWebSocketClientClose(client);

            // The server answers the handshake only after the worker decides the connection.
            const openPromise = client.open();

            await waitFor(() => {
              expect(connectionRequestsCount).toBe(1);
            });

            await worker.request('interceptors/ws/workers/reset', { interceptors: [] });

            await openPromise;

            const closeEvent = await closeEventPromise;
            expect(closeEvent.code).toBe(WEB_SOCKET_CLOSE_CODES.DEFAULT);

            expect(console.error).not.toHaveBeenCalled();

            await worker.request('interceptors/ws/workers/reset', {
              interceptors: [{ id: crypto.randomUUID(), baseURL }],
            });

            // The server notifies the worker in the same task that closes the client, so this later reply on the
            // worker socket arrives after every notification for the client.
            expect(closedClientIds).toEqual([requestedClientIds[0]]);

            const receivedMessages = collectWebSocketClientMessages(otherClient);

            await otherClient.open();

            const message = JSON.stringify({ type: 'server', text: 'accepted' } satisfies ChatMessage);
            worker.send('interceptors/ws/messages/send', {
              clientId: requestedClientIds[1],
              data: { type: 'text', data: message },
            });

            await waitFor(() => {
              expect(receivedMessages).toEqual([message]);
            });
            expect(connectionRequestsCount).toBe(2);
          } finally {
            unresolvedConnectPromise.resolve({ action: 'accept', acceptedInterceptorIds: [] });
            await Promise.all([client.close(), otherClient.close(), unresolvedConnectPromise]);
            await worker.stop();
          }
        });
      });

      it('should not confirm client connections with replies from other workers', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        const connectionRequestPromise = createPromiseWithResolvers<{ id: string; clientId: string }>();
        const spoofedReplyProcessedPromise = createPromiseWithResolvers<void>();
        const handledClientIds: string[] = [];

        worker.onChannel('event', 'interceptors/ws/clients/connect', async (request) => {
          connectionRequestPromise.resolve({ id: request.id, clientId: request.data.clientId });
          await spoofedReplyProcessedPromise;
          return { action: 'accept', acceptedInterceptorIds: request.data.interceptorIds };
        });
        worker.onChannel('event', 'interceptors/ws/messages/handle', ({ data }) => {
          handledClientIds.push(data.clientId);
        });

        // A raw socket lets the other worker send a reply to a request it never received.
        const otherWorker = new ClientSocket(`ws://${server.hostname}:${server.port}`, [
          encodeURIComponent(`${INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER}=ws`),
          encodeURIComponent(`${INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER}=${INTERCEPTOR_SERVER_RPC_VERSION}`),
        ]);

        type Schema = WebSocketSchema<{ '/': { message: string } }>;

        const client = new WebSocketClient<Schema>(baseURL);

        try {
          const [authenticationMessage] = (await once(otherWorker, 'message')) as [Buffer];
          expect(authenticationMessage.toString()).toBe('socket:auth:valid');

          await worker.start({
            parameters: {
              [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
              [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
            },
            waitForAuthentication: true,
          });

          await worker.request('interceptors/ws/workers/reset', {
            interceptors: [{ id: crypto.randomUUID(), baseURL }],
          });

          // The server answers the handshake only after the worker decides the connection.
          const openPromise = client.open();
          const connectionRequest = await connectionRequestPromise;

          otherWorker.send(
            JSON.stringify({
              id: crypto.randomUUID(),
              channel: 'interceptors/ws/clients/connect',
              requestId: connectionRequest.id,
              data: { action: 'accept', acceptedInterceptorIds: [] },
            }),
          );

          const resetRequestId = crypto.randomUUID();

          const resetReplyPromise = new Promise<void>((resolve) => {
            otherWorker.on('message', (rawMessage: Buffer) => {
              const message = JSON.parse(rawMessage.toString()) as { requestId?: string };

              if (message.requestId === resetRequestId) {
                resolve();
              }
            });
          });

          // A reply on the same socket guarantees the server already processed the spoofed reply.
          otherWorker.send(
            JSON.stringify({
              id: resetRequestId,
              channel: 'interceptors/ws/workers/reset',
              data: { interceptors: [] },
              expectsReply: true,
            }),
          );
          await resetReplyPromise;

          spoofedReplyProcessedPromise.resolve();
          await openPromise;

          // Had the spoofed reply been accepted, the server would have closed the client instead of confirming it.
          client.send('after-confirmation');
          await waitFor(() => expect(handledClientIds).toEqual([connectionRequest.clientId]));
        } finally {
          spoofedReplyProcessedPromise.resolve();
          otherWorker.terminate();
          await client.close();
          await worker.stop();
        }
      });

      it('should log and refuse pending client connections when the worker disconnects before confirming them', async () => {
        server = createInternalInterceptorServer({ logUnhandledConnections: true });
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        const connectionReceivedPromise = createPromiseWithResolvers<void>();

        worker.onChannel('event', 'interceptors/ws/clients/connect', () => {
          connectionReceivedPromise.resolve();
          return new Promise<never>(() => {
            // Never replies, keeping the request pending until the worker disconnects.
          });
        });

        await usingIgnoredConsole(['error'], async (console) => {
          try {
            await worker.start({
              parameters: {
                [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
                [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
              },
              waitForAuthentication: true,
            });

            await worker.request('interceptors/ws/workers/reset', {
              interceptors: [{ id: crypto.randomUUID(), baseURL }],
            });

            // The server answers the handshake only after the worker decides the connection.
            const attemptPromise = openWebSocketUntilSettled(baseURL);
            await connectionReceivedPromise;

            await worker.stop();

            expectWebSocketAttemptToBeRefused(await attemptPromise);

            expect(console.error).toHaveBeenCalledTimes(1);

            await verifyUnhandledConnectionError(console.error.mock.calls[0], {
              url: baseURL,
              searchParams: {},
              protocols: [],
              type: 'reject',
            });
          } finally {
            await worker.stop();
          }
        });
      });

      it('should log a timeout error and refuse pending client connections when the worker does not confirm them in time', async () => {
        server = createInternalInterceptorServer({ logUnhandledConnections: false });
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        const connectionReceivedPromise = createPromiseWithResolvers<void>();

        worker.onChannel('event', 'interceptors/ws/clients/connect', () => {
          connectionReceivedPromise.resolve();
          return new Promise<never>(() => {
            // Never replies, keeping the request pending until the server times out.
          });
        });

        await usingIgnoredConsole(['error'], async (console) => {
          try {
            await worker.start({
              parameters: {
                [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
                [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
              },
              waitForAuthentication: true,
            });

            await worker.request('interceptors/ws/workers/reset', {
              interceptors: [{ id: crypto.randomUUID(), baseURL }],
            });

            // The server answers the handshake only after the worker decides the connection, so the client stays
            // opening until the request times out. A native socket is used because it sets no open timeout, which the
            // faked clock would fire first.
            const attemptPromise = openWebSocketUntilSettled(baseURL);

            // The server message timeout is not configurable, so the clock is faked before the server sends the
            // connection request.
            vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

            try {
              await connectionReceivedPromise;

              await vi.advanceTimersByTimeAsync(DEFAULT_WEB_SOCKET_MESSAGE_TIMEOUT);
            } finally {
              vi.useRealTimers();
            }

            expectWebSocketAttemptToBeRefused(await attemptPromise);

            expect(console.error).toHaveBeenCalledTimes(1);
            expect(console.error).toHaveBeenCalledWith(expect.any(WebSocketMessageTimeoutError));
          } finally {
            await worker.stop();
          }
        });
      });

      it('should log and refuse client connections that the worker accepts but no interceptor holds', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        // A worker accepts a connection with none of its interceptors when all of them stop while it decides.
        worker.onChannel('event', 'interceptors/ws/clients/connect', () => ({
          action: 'accept',
          acceptedInterceptorIds: [],
        }));

        await usingIgnoredConsole(['error'], async (console) => {
          try {
            await worker.start({
              parameters: {
                [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
                [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
              },
              waitForAuthentication: true,
            });

            await worker.request('interceptors/ws/workers/reset', {
              interceptors: [{ id: crypto.randomUUID(), baseURL }],
            });

            await expectWebSocketConnectionToBeRefused(baseURL);

            expect(console.error).toHaveBeenCalledTimes(1);

            await verifyUnhandledConnectionError(console.error.mock.calls[0], {
              url: baseURL,
              searchParams: {},
              protocols: [],
              type: 'reject',
            });
          } finally {
            await worker.stop();
          }
        });
      });

      it('should not list clients of connections that time out while the worker decides them', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;
        const otherBaseURL = `ws://${server.hostname}:${server.port}/other`;

        const restrictionStartedPromise = createPromiseWithResolvers<void>();
        const restrictionReleasedPromise = createPromiseWithResolvers<void>();
        const effect = vi.fn();

        await usingIgnoredConsole(['error'], async () => {
          await usingWebSocketInterceptor<ChatSchema>(
            { type: 'remote', baseURL, connectionSaving: { enabled: true } },
            async (interceptor) => {
              const handler = await interceptor
                .connection()
                .with(async () => {
                  restrictionStartedPromise.resolve();
                  await restrictionReleasedPromise;
                  return true;
                })
                .effect(effect);

              // A native socket is used because it sets no open timeout, which the faked clock would fire first.
              const attemptPromise = openWebSocketUntilSettled(baseURL);

              // The server message timeout is not configurable, so the clock is faked before the server sends the
              // connection request.
              vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

              try {
                await restrictionStartedPromise;

                await vi.advanceTimersByTimeAsync(DEFAULT_WEB_SOCKET_MESSAGE_TIMEOUT);
              } finally {
                vi.useRealTimers();
              }

              expectWebSocketAttemptToBeRefused(await attemptPromise);

              // Starting another interceptor gets a reply on the same worker socket, which arrives after the server
              // notified the worker that the client closed.
              await usingWebSocketInterceptor<ChatSchema>({ type: 'remote', baseURL: otherBaseURL }, () => {
                restrictionReleasedPromise.resolve();
              });

              await waitFor(() => {
                expect(handler.connections).toHaveLength(1);
              });

              expect(interceptor.clients).toHaveLength(0);
              expect(effect).not.toHaveBeenCalled();
            },
          );
        });
      });

      it('should close only the pending client connections whose interceptors are removed by a worker reset', async () => {
        server = createInternalInterceptorServer({ logUnhandledConnections: false });
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/removed`;
        const otherBaseURL = `ws://${server.hostname}:${server.port}/retained`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        const connectionPromise = createPromiseWithResolvers<void>();
        const otherConnectionPromise = createPromiseWithResolvers<void>();
        const connectionReceivedPromise = createPromiseWithResolvers<void>();
        const otherConnectionReceivedPromise = createPromiseWithResolvers<{ clientId: string }>();

        worker.onChannel('event', 'interceptors/ws/clients/connect', async ({ data }) => {
          if (data.url === baseURL) {
            connectionReceivedPromise.resolve();
            await connectionPromise;
          } else {
            otherConnectionReceivedPromise.resolve(data);
            await otherConnectionPromise;
          }

          return { action: 'accept', acceptedInterceptorIds: data.interceptorIds };
        });

        const client = new WebSocketClient<ChatSchema>(baseURL);
        const otherClient = new WebSocketClient<ChatSchema>(otherBaseURL);

        try {
          await worker.start({
            parameters: {
              [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
              [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
            },
            waitForAuthentication: true,
          });

          const otherInterceptorId = crypto.randomUUID();
          await worker.request('interceptors/ws/workers/reset', {
            interceptors: [
              { id: crypto.randomUUID(), baseURL },
              { id: otherInterceptorId, baseURL: otherBaseURL },
            ],
          });

          const closeEventPromise = waitForWebSocketClientClose(client);
          const otherMessagePromise = waitForWebSocketClientMessage(otherClient);

          // The server answers the handshakes only after the worker decides the connections.
          const openPromise = client.open();
          const otherOpenPromise = otherClient.open();
          await Promise.all([connectionReceivedPromise, otherConnectionReceivedPromise]);

          await worker.request('interceptors/ws/workers/reset', {
            interceptors: [{ id: otherInterceptorId, baseURL: otherBaseURL }],
          });

          await openPromise;

          const closeEvent = await closeEventPromise;
          expect(closeEvent.code).toBe(WEB_SOCKET_CLOSE_CODES.DEFAULT);

          connectionPromise.resolve();
          otherConnectionPromise.resolve();

          await otherOpenPromise;
          expect(otherClient.readyState).toBe(WebSocketClient.OPEN);

          const { clientId: otherClientId } = await otherConnectionReceivedPromise;

          const message = JSON.stringify({ type: 'server', text: 'retained' } satisfies ChatMessage);
          worker.send('interceptors/ws/messages/send', {
            clientId: otherClientId,
            data: { type: 'text', data: message },
          });

          await expect(otherMessagePromise).resolves.toBe(message);
        } finally {
          connectionPromise.resolve();
          otherConnectionPromise.resolve();
          await Promise.all([client.close(), otherClient.close()]);
          await worker.stop();
        }
      });

      // Remote interceptors send through a queue, so whether their sends reach the server before or after it receives
      // the connection reply depends on timing. A worker replying after its sends makes the pending case deterministic.
      it('should deliver messages sent by the worker while client connections are pending once they are accepted', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        const message = 'sent while pending';

        worker.onChannel('event', 'interceptors/ws/clients/connect', ({ data }) => {
          worker.send('interceptors/ws/messages/send', {
            clientId: data.clientId,
            data: { type: 'text', data: message },
          });

          return { action: 'accept', acceptedInterceptorIds: data.interceptorIds };
        });

        const client = new WebSocketClient<WebSocketSchema<{ '/': { message: string } }>>(baseURL);
        const messagePromise = waitForWebSocketClientMessage(client);

        try {
          await worker.start({
            parameters: {
              [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
              [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
            },
            waitForAuthentication: true,
          });

          await worker.request('interceptors/ws/workers/reset', {
            interceptors: [{ id: crypto.randomUUID(), baseURL }],
          });

          await client.open();

          await expect(messagePromise).resolves.toBe(message);
        } finally {
          await client.close();
          await worker.stop();
        }
      });

      it('should deliver messages sent by the worker only to the targeted pending client connection', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;
        const firstURL = `${baseURL}/first`;
        const secondURL = `${baseURL}/second`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        const repliesReleasedPromise = createPromiseWithResolvers<void>();
        const firstConnectionReceivedPromise = createPromiseWithResolvers<{ clientId: string }>();
        const secondConnectionReceivedPromise = createPromiseWithResolvers<{ clientId: string }>();

        worker.onChannel('event', 'interceptors/ws/clients/connect', async ({ data }) => {
          if (data.url === firstURL) {
            firstConnectionReceivedPromise.resolve(data);
          } else {
            secondConnectionReceivedPromise.resolve(data);
          }

          await repliesReleasedPromise;

          return { action: 'accept', acceptedInterceptorIds: data.interceptorIds };
        });

        const firstClient = new WebSocketClient<WebSocketSchema<{ '/': { message: string } }>>(firstURL);
        const secondClient = new WebSocketClient<WebSocketSchema<{ '/': { message: string } }>>(secondURL);

        const firstClientMessages = collectWebSocketClientMessages(firstClient);
        const firstMessagePromise = waitForWebSocketClientMessage(firstClient);
        const secondMessagePromise = waitForWebSocketClientMessage(secondClient);

        try {
          await worker.start({
            parameters: {
              [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
              [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
            },
            waitForAuthentication: true,
          });

          await worker.request('interceptors/ws/workers/reset', {
            interceptors: [{ id: crypto.randomUUID(), baseURL }],
          });

          // The server answers the handshakes only after the worker replies, so both clients are pending. Opening them
          // in sequence makes the server look at the first client before reaching the target.
          const firstOpenPromise = firstClient.open();
          const { clientId: firstClientId } = await firstConnectionReceivedPromise;

          const secondOpenPromise = secondClient.open();
          const { clientId: secondClientId } = await secondConnectionReceivedPromise;

          const targetedMessage = 'sent to second while pending';
          worker.send('interceptors/ws/messages/send', {
            clientId: secondClientId,
            data: { type: 'text', data: targetedMessage },
          });

          repliesReleasedPromise.resolve();
          await Promise.all([firstOpenPromise, secondOpenPromise]);

          await expect(secondMessagePromise).resolves.toBe(targetedMessage);

          // A message queued for the first client would arrive before this one, which is sent after it opened.
          const messageAfterOpen = 'sent to first after open';
          worker.send('interceptors/ws/messages/send', {
            clientId: firstClientId,
            data: { type: 'text', data: messageAfterOpen },
          });

          await firstMessagePromise;
          expect(firstClientMessages).toEqual([messageAfterOpen]);
        } finally {
          repliesReleasedPromise.resolve();
          await Promise.all([firstClient.close(), secondClient.close()]);
          await worker.stop();
        }
      });

      it('should apply closes sent by the worker only to the targeted pending client connection', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;
        const firstURL = `${baseURL}/first`;
        const secondURL = `${baseURL}/second`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        const repliesReleasedPromise = createPromiseWithResolvers<void>();
        const firstConnectionReceivedPromise = createPromiseWithResolvers<{ clientId: string }>();
        const secondConnectionReceivedPromise = createPromiseWithResolvers<{ clientId: string }>();

        worker.onChannel('event', 'interceptors/ws/clients/connect', async ({ data }) => {
          if (data.url === firstURL) {
            firstConnectionReceivedPromise.resolve(data);
          } else {
            secondConnectionReceivedPromise.resolve(data);
          }

          await repliesReleasedPromise;

          return { action: 'accept', acceptedInterceptorIds: data.interceptorIds };
        });

        const firstClient = new WebSocketClient<WebSocketSchema<{ '/': { message: string } }>>(firstURL);
        const secondClient = new WebSocketClient<WebSocketSchema<{ '/': { message: string } }>>(secondURL);

        const firstMessagePromise = waitForWebSocketClientMessage(firstClient);
        const secondCloseEventPromise = waitForWebSocketClientClose(secondClient);

        try {
          await worker.start({
            parameters: {
              [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
              [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
            },
            waitForAuthentication: true,
          });

          await worker.request('interceptors/ws/workers/reset', {
            interceptors: [{ id: crypto.randomUUID(), baseURL }],
          });

          // The server answers the handshakes only after the worker replies, so both clients are pending. Opening them
          // in sequence makes the server look at the first client before reaching the target.
          const firstOpenPromise = firstClient.open();
          const { clientId: firstClientId } = await firstConnectionReceivedPromise;

          const secondOpenPromise = secondClient.open();
          const { clientId: secondClientId } = await secondConnectionReceivedPromise;

          worker.send('interceptors/ws/clients/disconnect', {
            clientId: secondClientId,
            code: 3000,
            reason: 'closed while pending',
          });

          repliesReleasedPromise.resolve();
          await Promise.all([firstOpenPromise, secondOpenPromise]);

          const secondCloseEvent = await secondCloseEventPromise;
          expect(secondCloseEvent.code).toBe(3000);

          // A close queued for the first client would be applied before this message could reach it.
          const messageAfterOpen = 'sent to first after open';
          worker.send('interceptors/ws/messages/send', {
            clientId: firstClientId,
            data: { type: 'text', data: messageAfterOpen },
          });

          await expect(firstMessagePromise).resolves.toBe(messageAfterOpen);
          expect(firstClient.readyState).toBe(WebSocketClient.OPEN);
        } finally {
          repliesReleasedPromise.resolve();
          await Promise.all([firstClient.close(), secondClient.close()]);
          await worker.stop();
        }
      });

      it('should apply closes sent by the worker while client connections are pending once they are accepted', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        const closeReason = 'closed while pending';

        worker.onChannel('event', 'interceptors/ws/clients/connect', ({ data }) => {
          worker.send('interceptors/ws/messages/send', {
            clientId: data.clientId,
            data: { type: 'text', data: 'first' },
          });
          worker.send('interceptors/ws/clients/disconnect', {
            clientId: data.clientId,
            code: 3000,
            reason: closeReason,
          });
          worker.send('interceptors/ws/messages/send', {
            clientId: data.clientId,
            data: { type: 'text', data: 'after close' },
          });

          return { action: 'accept', acceptedInterceptorIds: data.interceptorIds };
        });

        const client = new WebSocketClient<WebSocketSchema<{ '/': { message: string } }>>(baseURL);
        const receivedMessages = collectWebSocketClientMessages(client);
        const closeEventPromise = waitForWebSocketClientClose(client);

        try {
          await worker.start({
            parameters: {
              [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
              [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
            },
            waitForAuthentication: true,
          });

          await worker.request('interceptors/ws/workers/reset', {
            interceptors: [{ id: crypto.randomUUID(), baseURL }],
          });

          await client.open();

          const closeEvent = await closeEventPromise;
          expect(closeEvent.code).toBe(3000);
          expect(closeEvent.reason).toBe(closeReason);

          expect(receivedMessages).toEqual(['first']);
        } finally {
          await client.close();
          await worker.stop();
        }
      });

      it('should notify the worker when a client closes while the connection confirmation is pending', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        const connectionPromise = createPromiseWithResolvers<void>();
        const connectionReceivedPromise = createPromiseWithResolvers<{ clientId: string }>();
        const closedClientIds: string[] = [];

        worker.onChannel('event', 'interceptors/ws/clients/connect', async ({ data }) => {
          connectionReceivedPromise.resolve(data);
          await connectionPromise;
          return { action: 'accept', acceptedInterceptorIds: data.interceptorIds };
        });
        worker.onChannel('event', 'interceptors/ws/clients/close', ({ data }) => {
          closedClientIds.push(data.clientId);
        });

        let client: ClientSocket | undefined;

        try {
          await worker.start({
            parameters: {
              [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
              [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
            },
            waitForAuthentication: true,
          });

          await worker.request('interceptors/ws/workers/reset', {
            interceptors: [{ id: crypto.randomUUID(), baseURL }],
          });

          // The server answers the handshake only after the worker decides the connection, so the client disconnects
          // while still opening.
          client = new ClientSocket(baseURL);
          const clientSocket = client;

          const closeEventPromise = new Promise<ClientSocket.CloseEvent>((resolve) => {
            clientSocket.addEventListener('close', resolve, { once: true });
          });

          // Terminating a socket still opening reports an error, which `ws` would otherwise throw.
          const errorEventPromise = new Promise<ClientSocket.ErrorEvent>((resolve) => {
            clientSocket.addEventListener('error', resolve, { once: true });
          });

          const { clientId } = await connectionReceivedPromise;

          clientSocket.terminate();
          await Promise.all([errorEventPromise, closeEventPromise]);

          await waitFor(() => {
            expect(closedClientIds).toEqual([clientId]);
          });

          connectionPromise.resolve();

          // A reply from the same worker socket guarantees the server already processed the connection reply.
          await worker.request('interceptors/ws/workers/reset', { interceptors: [] });

          expect(closedClientIds).toEqual([clientId]);
        } finally {
          connectionPromise.resolve();
          client?.terminate();
          await worker.stop();
        }
      });
    });
  });
});
