import { createPromiseWithResolvers } from '@zimic/utils/data';
import { waitFor } from '@zimic/utils/time';
import { WEB_SOCKET_CLOSE_CODES } from '@zimic/utils/ws';
import { WebSocketClient, WebSocketSchema, WebSocketSchemaMessage } from '@zimic/ws';
import ClientSocket from 'isomorphic-ws';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER,
  INTERCEPTOR_SERVER_RPC_VERSION,
  INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER,
} from '@/interceptor/constants';
import InvalidWebSocketMessageError from '@/utils/webSocket/errors/InvalidWebSocketMessageError';
import InterceptorServerWebSocketClient from '@/utils/webSocket/WebSocketClient';
import { usingIgnoredConsole } from '@tests/utils/console';
import {
  createInternalWebSocketInterceptor,
  usingWebSocketInterceptor,
  usingWebSocketInterceptorWorker,
} from '@tests/utils/interceptors';
import { createInternalInterceptorServer } from '@tests/utils/interceptorServers';
import {
  collectWebSocketClientMessages,
  expectWebSocketConnectionToBeRefused,
  waitForWebSocketClientClose,
  waitForWebSocketClientMessage,
} from '@tests/utils/webSocket';

import InterceptorServer from '../InterceptorServer';
import type { InterceptorServerWebSocketSchema, WebSocketClientConnectionReply } from '../types/schema';

describe('Interceptor server > WebSocket', () => {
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

    it('should not register WebSocket interceptors reset by HTTP interceptor workers', async () => {
      server = createInternalInterceptorServer({ logUnhandledConnections: false });
      await server.start();

      const baseURL = `ws://${server.hostname}:${server.port}/chat`;

      const httpWorkerClient = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
        url: `ws://${server.hostname}:${server.port}`,
      });

      const rejectedRequests: Promise<unknown>[] = [];

      await usingIgnoredConsole(['error'], async (console) => {
        try {
          await httpWorkerClient.start({
            parameters: {
              [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'http',
              [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
            },
            waitForAuthentication: true,
          });

          rejectedRequests.push(
            httpWorkerClient.request('interceptors/ws/workers/reset', {
              interceptors: [{ id: crypto.randomUUID(), baseURL }],
            }),
          );

          await waitFor(() => {
            expect(console.error).toHaveBeenCalledWith(
              new InvalidWebSocketMessageError('WebSocket RPC received from a non-WebSocket worker.'),
            );
          });

          await expectWebSocketConnectionToBeRefused(baseURL);
        } finally {
          await httpWorkerClient.stop();
          await Promise.allSettled(rejectedRequests);
        }
      });
    });

    it('should not send messages from a WebSocket interceptor worker to clients of another worker', async () => {
      server = createInternalInterceptorServer();
      await server.start();

      const baseURL = `ws://${server.hostname}:${server.port}/chat`;

      const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
        url: `ws://${server.hostname}:${server.port}`,
      });
      const otherWorker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
        url: `ws://${server.hostname}:${server.port}`,
      });

      const connectionPromise = createPromiseWithResolvers<{ clientId: string }>();

      worker.onChannel('event', 'interceptors/ws/clients/connect', ({ data }) => {
        connectionPromise.resolve(data);
        return { action: 'accept', acceptedInterceptorIds: data.interceptorIds };
      });

      const client = new WebSocketClient<ChatSchema>(baseURL);

      try {
        for (const workerClient of [worker, otherWorker]) {
          await workerClient.start({
            parameters: {
              [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
              [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
            },
            waitForAuthentication: true,
          });
        }

        await worker.request('interceptors/ws/workers/reset', {
          interceptors: [{ id: crypto.randomUUID(), baseURL }],
        });

        const receivedMessages = collectWebSocketClientMessages(client);

        await client.open();
        const { clientId } = await connectionPromise;

        const otherWorkerMessage = JSON.stringify({ type: 'server', text: 'other worker' } satisfies ChatMessage);
        otherWorker.send('interceptors/ws/messages/send', {
          clientId,
          data: { type: 'text', data: otherWorkerMessage },
        });

        // A reply from the same worker socket guarantees the server already processed the previous send.
        await otherWorker.request('interceptors/ws/workers/reset', { interceptors: [] });

        const ownerMessage = JSON.stringify({ type: 'server', text: 'owner' } satisfies ChatMessage);
        worker.send('interceptors/ws/messages/send', { clientId, data: { type: 'text', data: ownerMessage } });

        await waitFor(() => {
          expect(receivedMessages).toEqual([ownerMessage]);
        });
      } finally {
        await client.close();
        await otherWorker.stop();
        await worker.stop();
      }
    });

    it('should keep client connections of retained interceptors and close those of removed interceptors when a worker is reset', async () => {
      server = createInternalInterceptorServer();
      await server.start();

      const serverURL = new URL(`ws://${server.hostname}:${server.port}`);

      await usingWebSocketInterceptorWorker({ type: 'remote', serverURL }, async (worker) => {
        const removedInterceptor = createInternalWebSocketInterceptor<ChatSchema>({
          type: 'remote',
          baseURL: `ws://${server!.hostname}:${server!.port}/removed`,
        });
        const retainedInterceptor = createInternalWebSocketInterceptor<ChatSchema>({
          type: 'remote',
          baseURL: `ws://${server!.hostname}:${server!.port}/retained`,
        });

        await worker.use(removedInterceptor.implementation);
        await worker.use(retainedInterceptor.implementation);

        const removedClient = new WebSocketClient<ChatSchema>(removedInterceptor.baseURL);
        const retainedClient = new WebSocketClient<ChatSchema>(retainedInterceptor.baseURL);

        try {
          await removedClient.open();
          await retainedClient.open();

          await waitFor(() => {
            expect(removedInterceptor.clients).toHaveLength(1);
          });

          await waitFor(() => {
            expect(retainedInterceptor.clients).toHaveLength(1);
          });

          const removedCloseEventPromise = waitForWebSocketClientClose(removedClient);

          await worker.clearHandlers({ interceptor: removedInterceptor.implementation });

          const removedCloseEvent = await removedCloseEventPromise;
          expect(removedCloseEvent.code).toBe(WEB_SOCKET_CLOSE_CODES.DEFAULT);
          expect(retainedClient.readyState).toBe(WebSocketClient.OPEN);

          const retainedMessage = JSON.stringify({ type: 'server', text: 'retained' } satisfies ChatMessage);
          const retainedMessagePromise = waitForWebSocketClientMessage(retainedClient);

          retainedInterceptor.server.send(retainedMessage);

          await expect(retainedMessagePromise).resolves.toBe(retainedMessage);
        } finally {
          await Promise.all([removedClient.close(), retainedClient.close()]);
        }
      });
    });

    it('should cleanly close client connections when stopped', async () => {
      server = createInternalInterceptorServer();
      await server.start();

      const baseURL = `ws://${server.hostname}:${server.port}/chat`;

      await usingWebSocketInterceptor<ChatSchema>({ type: 'remote', baseURL }, async (interceptor) => {
        const client = new WebSocketClient<ChatSchema>(baseURL);

        try {
          await client.open();

          await waitFor(() => {
            expect(interceptor.clients).toHaveLength(1);
          });

          // The interceptor warns that the server closed its connection.
          await usingIgnoredConsole(['warn'], async (console) => {
            const closeEventPromise = waitForWebSocketClientClose(client);

            await server!.stop();

            const closeEvent = await closeEventPromise;
            expect(closeEvent.wasClean).toBe(true);
            expect(server!.isRunning).toBe(false);
            expect(client.readyState).toBe(WebSocketClient.CLOSED);

            await waitFor(() => {
              expect(console.warn).toHaveBeenCalledTimes(1);
            });
          });
        } finally {
          await client.close();
        }
      });
    });

    it('should accept client connections that request a protocol with URL-encoded characters', async () => {
      server = createInternalInterceptorServer();
      await server.start();

      const baseURL = `ws://${server.hostname}:${server.port}/chat`;

      await usingWebSocketInterceptor<ChatSchema>({ type: 'remote', baseURL }, async (interceptor) => {
        const client = new WebSocketClient<ChatSchema>(baseURL, ['v1%beta']);

        try {
          await client.open();
          await waitFor(() => expect(interceptor.clients).toHaveLength(1));

          expect(client.readyState).toBe(WebSocketClient.OPEN);
        } finally {
          await client.close();
        }
      });
    });

    it('should close worker connections that request an unknown RPC protocol', async () => {
      server = createInternalInterceptorServer();
      await server.start();

      const worker = new ClientSocket(`ws://${server.hostname}:${server.port}`, [
        encodeURIComponent(`${INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER}=unknown`),
        encodeURIComponent(`${INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER}=${INTERCEPTOR_SERVER_RPC_VERSION}`),
      ]);

      try {
        const closeEvent = await new Promise<ClientSocket.CloseEvent>((resolve) => {
          worker.addEventListener('close', resolve, { once: true });
        });

        expect(closeEvent.code).toBe(WEB_SOCKET_CLOSE_CODES.POLICY_VIOLATION);
        expect(closeEvent.reason).toBe('Invalid interceptor worker protocol.');
      } finally {
        worker.terminate();
      }
    });

    describe('Worker RPCs', () => {
      it('should deliver messages only to the targeted client', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/first`;
        const otherBaseURL = `ws://${server.hostname}:${server.port}/second`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        const connectionPromise = createPromiseWithResolvers<{ clientId: string }>();
        const otherConnectionPromise = createPromiseWithResolvers<{ clientId: string }>();

        worker.onChannel('event', 'interceptors/ws/clients/connect', ({ data }) => {
          const targetConnectionPromise = data.url === otherBaseURL ? otherConnectionPromise : connectionPromise;
          targetConnectionPromise.resolve(data);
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

          await worker.request('interceptors/ws/workers/reset', {
            interceptors: [
              { id: crypto.randomUUID(), baseURL },
              { id: crypto.randomUUID(), baseURL: otherBaseURL },
            ],
          });

          const receivedMessages: string[] = [];
          const otherReceivedMessages: string[] = [];
          client.addEventListener('message', ({ data }) => {
            receivedMessages.push(data);
          });
          otherClient.addEventListener('message', ({ data }) => {
            otherReceivedMessages.push(data);
          });

          await Promise.all([client.open(), otherClient.open()]);
          const { clientId } = await connectionPromise;
          const { clientId: otherClientId } = await otherConnectionPromise;

          worker.send('interceptors/ws/messages/send', { clientId, data: { type: 'text', data: 'first' } });
          worker.send('interceptors/ws/messages/send', {
            clientId: otherClientId,
            data: { type: 'text', data: 'second' },
          });

          await waitFor(() => {
            expect(receivedMessages).toEqual(['first']);
            expect(otherReceivedMessages).toEqual(['second']);
          });
        } finally {
          await Promise.all([client.close(), otherClient.close()]);
          await worker.stop();
        }
      });

      it('should route client connections to an interceptor registered at the root of the server URL', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        const interceptorId = crypto.randomUUID();
        const connectionReceivedPromise = createPromiseWithResolvers<{ interceptorIds: string[] }>();

        worker.onChannel('event', 'interceptors/ws/clients/connect', ({ data }) => {
          connectionReceivedPromise.resolve(data);
          return { action: 'accept', acceptedInterceptorIds: data.interceptorIds };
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

          await worker.request('interceptors/ws/workers/reset', { interceptors: [{ id: interceptorId, baseURL }] });

          await client.open();

          await expect(connectionReceivedPromise).resolves.toMatchObject({ interceptorIds: [interceptorId] });
          expect(client.readyState).toBe(WebSocketClient.OPEN);
        } finally {
          await client.close();
          await worker.stop();
        }
      });

      it('should not route client connections to an interceptor registered at the root of another port starting with the server port', async () => {
        server = createInternalInterceptorServer({ logUnhandledConnections: false });
        await server.start();

        const otherPortBaseURL = `ws://${server.hostname}:${String(server.port).slice(0, -1)}`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        const connectionListener = vi.fn(
          ({ data }: { data: { interceptorIds: string[] } }): WebSocketClientConnectionReply => ({
            action: 'accept',
            acceptedInterceptorIds: data.interceptorIds,
          }),
        );
        worker.onChannel('event', 'interceptors/ws/clients/connect', connectionListener);

        try {
          await worker.start({
            parameters: {
              [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
              [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
            },
            waitForAuthentication: true,
          });

          await worker.request('interceptors/ws/workers/reset', {
            interceptors: [{ id: crypto.randomUUID(), baseURL: otherPortBaseURL }],
          });

          await expectWebSocketConnectionToBeRefused(`ws://${server.hostname}:${server.port}/`);
          expect(connectionListener).not.toHaveBeenCalled();
        } finally {
          await worker.stop();
        }
      });

      it('should reject resets with an invalid entry, preserving existing interceptors and client connections', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/retained`;
        const otherBaseURL = `ws://${server.hostname}:${server.port}/other`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        const connectionPromise = createPromiseWithResolvers<{ clientId: string }>();

        worker.onChannel('event', 'interceptors/ws/clients/connect', ({ data }) => {
          connectionPromise.resolve(data);
          return { action: 'accept', acceptedInterceptorIds: data.interceptorIds };
        });

        const rejectedRequests: Promise<unknown>[] = [];
        const client = new WebSocketClient<ChatSchema>(baseURL);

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

            await client.open();

            const receivedMessages = collectWebSocketClientMessages(client);

            rejectedRequests.push(
              worker.request('interceptors/ws/workers/reset', {
                interceptors: [
                  { id: crypto.randomUUID(), baseURL: otherBaseURL },
                  { id: crypto.randomUUID(), baseURL: `http://${server!.hostname}:${server!.port}/invalid` },
                ],
              }),
            );

            await waitFor(() => {
              expect(console.error).toHaveBeenCalledWith(expect.any(InvalidWebSocketMessageError));
            });
            expect(console.error).toHaveBeenCalledTimes(1);

            expect(client.readyState).toBe(WebSocketClient.OPEN);

            const { clientId } = await connectionPromise;

            const message = JSON.stringify({ type: 'server', text: 'retained' } satisfies ChatMessage);
            worker.send('interceptors/ws/messages/send', { clientId, data: { type: 'text', data: message } });

            await waitFor(() => {
              expect(receivedMessages).toEqual([message]);
            });

            await expectWebSocketConnectionToBeRefused(otherBaseURL);
          } finally {
            await client.close();
            await worker.stop();
            await Promise.allSettled(rejectedRequests);
          }
        });
      });

      it('should reject resets with an invalid interceptor id', async () => {
        server = createInternalInterceptorServer({ logUnhandledConnections: false });
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        const rejectedRequests: Promise<unknown>[] = [];

        await usingIgnoredConsole(['error'], async (console) => {
          try {
            await worker.start({
              parameters: {
                [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
                [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
              },
              waitForAuthentication: true,
            });

            rejectedRequests.push(
              worker.request('interceptors/ws/workers/reset', { interceptors: [{ id: 1 as never, baseURL }] }),
            );

            await waitFor(() => {
              expect(console.error).toHaveBeenCalledWith(expect.any(InvalidWebSocketMessageError));
            });
            expect(console.error).toHaveBeenCalledTimes(1);

            await expectWebSocketConnectionToBeRefused(baseURL);
          } finally {
            await worker.stop();
            await Promise.allSettled(rejectedRequests);
          }
        });
      });

      it('should reject malformed messages sent to clients and continue delivering valid messages', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
          messageTimeout: 500,
        });

        const connectionPromise = createPromiseWithResolvers<{ clientId: string }>();

        worker.onChannel('event', 'interceptors/ws/clients/connect', ({ data }) => {
          connectionPromise.resolve(data);
          return { action: 'accept', acceptedInterceptorIds: data.interceptorIds };
        });

        const client = new WebSocketClient<ChatSchema>(baseURL);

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

            await client.open();
            const { clientId } = await connectionPromise;

            const receivedMessages = collectWebSocketClientMessages(client);

            worker.send('interceptors/ws/messages/send', { clientId, data: { type: 'binary', data: 'not base64!' } });
            worker.send('interceptors/ws/messages/send', {
              clientId,
              data: { type: 'unknown', data: 'text' } as never,
            });
            worker.send('interceptors/ws/messages/send', {
              clientId: 1 as never,
              data: { type: 'text', data: 'text' },
            });

            const validMessage = JSON.stringify({ type: 'server', text: 'valid' } satisfies ChatMessage);
            worker.send('interceptors/ws/messages/send', { clientId, data: { type: 'text', data: validMessage } });

            await waitFor(() => {
              expect(receivedMessages).toEqual([validMessage]);
            });
            expect(console.error).toHaveBeenCalledTimes(3);
            expect(console.error).toHaveBeenCalledWith(expect.any(InvalidWebSocketMessageError));
          } finally {
            await client.close();
            await worker.stop();
          }
        });
      });

      it('should close client connections only when requested by the worker owning them', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });
        const otherWorker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        const connectionPromise = createPromiseWithResolvers<{ clientId: string }>();

        worker.onChannel('event', 'interceptors/ws/clients/connect', ({ data }) => {
          connectionPromise.resolve(data);
          return { action: 'accept', acceptedInterceptorIds: data.interceptorIds };
        });

        const client = new WebSocketClient<ChatSchema>(baseURL);

        try {
          for (const workerClient of [worker, otherWorker]) {
            await workerClient.start({
              parameters: {
                [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'ws',
                [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
              },
              waitForAuthentication: true,
            });
          }

          await worker.request('interceptors/ws/workers/reset', {
            interceptors: [{ id: crypto.randomUUID(), baseURL }],
          });

          const receivedMessages = collectWebSocketClientMessages(client);
          const closeEventPromise = waitForWebSocketClientClose(client);

          await client.open();
          const { clientId } = await connectionPromise;

          otherWorker.send('interceptors/ws/clients/disconnect', { clientId, code: 4000, reason: 'Other worker.' });

          // A reply from the same worker socket guarantees the server already processed the previous disconnection.
          await otherWorker.request('interceptors/ws/workers/reset', { interceptors: [] });

          worker.send('interceptors/ws/messages/send', { clientId, data: { type: 'text', data: 'still open' } });

          await waitFor(() => {
            expect(receivedMessages).toEqual(['still open']);
          });
          expect(client.readyState).toBe(WebSocketClient.OPEN);

          worker.send('interceptors/ws/clients/disconnect', { clientId, code: 4001, reason: 'Owner worker.' });

          const closeEvent = await closeEventPromise;
          expect(closeEvent.code).toBe(4001);
          expect(closeEvent.reason).toBe('Owner worker.');
        } finally {
          await client.close();
          await otherWorker.stop();
          await worker.stop();
        }
      });

      it('should reject malformed client disconnections and keep the client connections open', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        const connectionPromise = createPromiseWithResolvers<{ clientId: string }>();

        worker.onChannel('event', 'interceptors/ws/clients/connect', ({ data }) => {
          connectionPromise.resolve(data);
          return { action: 'accept', acceptedInterceptorIds: data.interceptorIds };
        });

        const client = new WebSocketClient<ChatSchema>(baseURL);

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

            const receivedMessages = collectWebSocketClientMessages(client);

            await client.open();
            const { clientId } = await connectionPromise;

            worker.send('interceptors/ws/clients/disconnect', { clientId: 1 as never });
            worker.send('interceptors/ws/clients/disconnect', { clientId, code: 1001 });
            worker.send('interceptors/ws/clients/disconnect', { clientId, code: '4000' as never });
            // Workers round codes before sending them, so the server accepts only integers.
            worker.send('interceptors/ws/clients/disconnect', { clientId, code: 3000.5 });
            // 62 two-byte characters, which exceed the 123-byte limit of close reasons.
            worker.send('interceptors/ws/clients/disconnect', { clientId, code: 4000, reason: 'é'.repeat(62) });

            worker.send('interceptors/ws/messages/send', { clientId, data: { type: 'text', data: 'still open' } });

            await waitFor(() => {
              expect(receivedMessages).toEqual(['still open']);
            });
            expect(client.readyState).toBe(WebSocketClient.OPEN);
            expect(console.error).toHaveBeenCalledTimes(5);
            expect(console.error).toHaveBeenCalledWith(expect.any(InvalidWebSocketMessageError));
          } finally {
            await client.close();
            await worker.stop();
          }
        });
      });

      it('should deliver arbitrary application messages sent to clients', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
          messageTimeout: 500,
        });

        const connectionPromise = createPromiseWithResolvers<{ clientId: string }>();

        worker.onChannel('event', 'interceptors/ws/clients/connect', ({ data }) => {
          connectionPromise.resolve(data);
          return { action: 'accept', acceptedInterceptorIds: data.interceptorIds };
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

          await client.open();
          const { clientId } = await connectionPromise;

          const receivedMessages = collectWebSocketClientMessages(client);

          const messages = ['not json {', '', '{"unrelated":[1,2,3]}', 'ação 🚀'];

          for (const message of messages) {
            worker.send('interceptors/ws/messages/send', { clientId, data: { type: 'text', data: message } });
          }

          await waitFor(() => {
            expect(receivedMessages).toEqual(messages);
          });
        } finally {
          await client.close();
          await worker.stop();
        }
      });

      it('should not allow HTTP workers to reset WebSocket interceptors or send messages to their clients', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;

        await usingWebSocketInterceptor<ChatSchema>({ type: 'remote', baseURL }, async (interceptor) => {
          const client = new WebSocketClient<ChatSchema>(baseURL);
          const httpWorker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
            url: `ws://${server!.hostname}:${server!.port}`,
          });

          const rejectedRequests: Promise<unknown>[] = [];

          await usingIgnoredConsole(['error'], async (console) => {
            try {
              await client.open();

              await waitFor(() => {
                expect(interceptor.clients).toHaveLength(1);
              });

              const receivedMessages = collectWebSocketClientMessages(client);

              await httpWorker.start({
                parameters: {
                  [INTERCEPTOR_SERVER_RPC_PROTOCOL_PARAMETER]: 'http',
                  [INTERCEPTOR_SERVER_RPC_VERSION_PARAMETER]: String(INTERCEPTOR_SERVER_RPC_VERSION),
                },
                waitForAuthentication: true,
              });

              const httpWorkerMessage = JSON.stringify({ type: 'server', text: 'http worker' } satisfies ChatMessage);
              httpWorker.send('interceptors/ws/messages/send', {
                clientId: crypto.randomUUID(),
                data: { type: 'text', data: httpWorkerMessage },
              });

              rejectedRequests.push(httpWorker.request('interceptors/ws/workers/reset', { interceptors: [] }));

              await waitFor(() => {
                expect(console.error).toHaveBeenCalledTimes(2);
              });
              expect(console.error).toHaveBeenCalledWith(
                new InvalidWebSocketMessageError('WebSocket RPC received from a non-WebSocket worker.'),
              );

              expect(client.readyState).toBe(WebSocketClient.OPEN);
              expect(interceptor.clients).toHaveLength(1);

              const ownerMessage = JSON.stringify({ type: 'server', text: 'owner' } satisfies ChatMessage);
              interceptor.server.send(ownerMessage);

              await waitFor(() => {
                expect(receivedMessages).toContain(ownerMessage);
              });
              expect(receivedMessages).toEqual([ownerMessage]);
            } finally {
              await httpWorker.stop();
              await Promise.allSettled(rejectedRequests);
              await client.close();
            }
          });
        });
      });

      it('should close client connections claimed by a protocol when the worker disconnects', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/socket.io`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });
        worker.onChannel('event', 'interceptors/ws/clients/connect', () => ({ action: 'claim' }));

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

          await client.open();

          const closeEventPromise = waitForWebSocketClientClose(client);
          await worker.stop();

          const closeEvent = await closeEventPromise;
          expect(closeEvent.code).toBe(WEB_SOCKET_CLOSE_CODES.DEFAULT);
        } finally {
          await client.close();
          await worker.stop();
        }
      });

      it('should notify the worker when a client closes without waiting for its in-flight messages and ignore later sends to it', async () => {
        server = createInternalInterceptorServer();
        await server.start();

        const baseURL = `ws://${server.hostname}:${server.port}/chat`;

        const worker = new InterceptorServerWebSocketClient<InterceptorServerWebSocketSchema>({
          url: `ws://${server.hostname}:${server.port}`,
        });

        const connectionReceivedPromise = createPromiseWithResolvers<{ clientId: string }>();
        const messageStartedPromise = createPromiseWithResolvers<void>();
        const messageFinishedPromise = createPromiseWithResolvers<void>();
        const closedClientIds: string[] = [];

        worker.onChannel('event', 'interceptors/ws/clients/connect', ({ data }) => {
          connectionReceivedPromise.resolve(data);
          return { action: 'accept', acceptedInterceptorIds: data.interceptorIds };
        });
        worker.onChannel('event', 'interceptors/ws/messages/handle', async () => {
          messageStartedPromise.resolve();
          await messageFinishedPromise;
        });
        worker.onChannel('event', 'interceptors/ws/clients/close', ({ data }) => {
          closedClientIds.push(data.clientId);
        });

        const client = new WebSocketClient<WebSocketSchema<{ '/': { message: string } }>>(baseURL);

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

            await client.open();
            const { clientId } = await connectionReceivedPromise;

            client.send('in-flight');
            await messageStartedPromise;

            await client.close();
            await waitFor(() => expect(closedClientIds).toEqual([clientId]));

            worker.send('interceptors/ws/messages/send', { clientId, data: { type: 'text', data: 'late' } });
            messageFinishedPromise.resolve();

            // A reply from the same worker socket guarantees the server already processed the previous send.
            await worker.request('interceptors/ws/workers/reset', { interceptors: [] });

            expect(console.error).not.toHaveBeenCalled();
          } finally {
            messageFinishedPromise.resolve();
            await client.close();
            await worker.stop();
          }
        });
      });
    });
  });
});
