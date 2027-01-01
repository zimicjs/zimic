import { createPromiseWithResolvers } from '@zimic/utils/data';
import { waitFor, waitForNot } from '@zimic/utils/time';
import color from 'picocolors';
import type { ManagerOptions } from 'socket.io-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createHttpInterceptor } from '@/http';
import type { InterceptorServerWebSocketSchema } from '@/server/types/schema';
import UnauthorizedWebSocketConnectionError from '@/utils/webSocket/errors/UnauthorizedWebSocketConnectionError';
import InterceptorWebSocketClient from '@/utils/webSocket/WebSocketClient';
import { usingIgnoredConsole } from '@tests/utils/console';
import { usingHttpInterceptor, usingWebSocketInterceptor } from '@tests/utils/interceptors';
import { usingSocket, waitForSocketConnection, waitForSocketDisconnection } from '@tests/utils/socketIO';

import {
  CLOSE_PACKET,
  NOOP_PACKET,
  OPEN_PACKET_PREFIX,
  SOCKET_IO_REJECTION_CLOSE_CODE,
  UNSUPPORTED_LOCAL_TRANSPORT_CLOSE_REASON,
  UPGRADE_PACKET,
  UPGRADE_PROBE_PACKET,
  UPGRADE_PROBE_REPLY_PACKET,
} from '../../constants';
import InvalidSocketIOPollingInterceptorError from '../../errors/InvalidSocketIOPollingInterceptorError';
import { createSocketIOProtocol } from '../../factory';
import type { SocketIOProtocolOptions } from '../../types/options';
import type { SocketIOPollingSchema } from '../../types/polling';
import {
  AnySchema,
  AnySocketIOInterceptor,
  createSocketIOInterceptorOptions,
  createSocketIOPollingInterceptor,
  getPollingSessionURL,
  getPollingURL,
  getSocketIOBaseURL,
  NAMESPACE_CONNECT_PACKET,
  NAMESPACE_DISCONNECT_PACKET,
  openPollingSession,
  SharedSocketIOProtocolTestsOptions,
  SocketIOPollingInterceptor,
  SocketIOTestInterceptor,
  SocketIOTestSavingOptions,
  startPendingPoll,
  usingSocketIONamespaceInterceptors,
  usingUpgradingWebSocket,
  waitForWebSocketMessage,
} from './utils';

interface PollingSocketIOProtocolTestsOptions extends SharedSocketIOProtocolTestsOptions {
  getAuthenticatedBaseURL: () => string;
  getValidToken: () => string;
}

// No public call pauses a stop, so the polling interceptor holds it until released.
function pausePollingInterceptorStop(polling: SocketIOPollingInterceptor) {
  const stopStartedPromise = createPromiseWithResolvers<void>();
  const stopReleasedPromise = createPromiseWithResolvers<void>();
  const stopPolling = polling.stop.bind(polling);

  vi.spyOn(polling, 'stop').mockImplementation(async () => {
    stopStartedPromise.resolve();
    await stopReleasedPromise;
    await stopPolling();
  });

  return { stopStartedPromise, releaseStop: () => stopReleasedPromise.resolve() };
}

// Only a slow machine makes reading a body outlast a stop, so the next read waits until released.
function pauseNextBodyRead(
  bodyPrototype: Record<'text' | 'arrayBuffer', () => Promise<unknown>>,
  method: 'text' | 'arrayBuffer',
) {
  const readStartedPromise = createPromiseWithResolvers<void>();
  const readReleasedPromise = createPromiseWithResolvers<void>();

  const readBody = bodyPrototype[method];

  const readSpy = vi.spyOn(bodyPrototype, method).mockImplementationOnce(async function (this: Body) {
    readStartedPromise.resolve();
    await readReleasedPromise;
    return readBody.call(this);
  });

  return {
    readStartedPromise,
    releaseRead: () => {
      readReleasedPromise.resolve();
      readSpy.mockRestore();
    },
  };
}

export function declarePollingSocketIOProtocolTests(options: PollingSocketIOProtocolTestsOptions) {
  const {
    type,
    getBaseURL: getServerBaseURL,
    getAuthenticatedBaseURL,
    getValidToken,
    PollingTransport,
    WebSocketTransport,
  } = options;

  let baseURL: string;
  let polling: SocketIOPollingInterceptor;

  beforeEach(() => {
    baseURL = getSocketIOBaseURL(getServerBaseURL());
    polling = createSocketIOPollingInterceptor(type, baseURL);
  });

  function getSocketIOInterceptorOptions(
    protocolOptions?: SocketIOProtocolOptions,
    savingOptions?: SocketIOTestSavingOptions,
  ) {
    return createSocketIOInterceptorOptions({ type, baseURL, polling }, protocolOptions, savingOptions);
  }

  async function usingNamespaceInterceptors(
    savingOptions: SocketIOTestSavingOptions,
    callback: (rootInterceptor: AnySocketIOInterceptor, adminInterceptor: AnySocketIOInterceptor) => Promise<void>,
  ) {
    await usingSocketIONamespaceInterceptors({ type, baseURL, polling }, savingOptions, callback);
  }

  describe('Polling sessions', () => {
    const pollingTransports: ManagerOptions['transports'] = [PollingTransport];

    // Local interceptors serve Socket.IO over polling only.
    if (type === 'remote') {
      function createDeferredUpgradeTransports() {
        const upgradeReleasePromise = createPromiseWithResolvers<void>();

        class DeferredWebSocketTransport extends WebSocketTransport {
          doOpen() {
            void upgradeReleasePromise.then(() => super.doOpen());
            return this;
          }
        }

        return {
          transports: [PollingTransport, DeferredWebSocketTransport],
          releaseUpgrade: () => upgradeReleasePromise.resolve(),
        };
      }

      it('should keep one client across the upgrade to WebSocket', async () => {
        const { transports, releaseUpgrade } = createDeferredUpgradeTransports();

        await usingWebSocketInterceptor<AnySchema>(
          getSocketIOInterceptorOptions({}, { messageSaving: { enabled: true } }),
          async (interceptor) => {
            const handler = await interceptor.message().with({ type: 'event' }).times(2);

            await usingSocket(baseURL, { transports }, async (socket) => {
              await waitForSocketConnection(socket);
              expect(socket.io.engine.transport.name).toBe('polling');

              socket.emit('event', 'before');
              await waitFor(() => expect(handler.messages).toHaveLength(1));

              releaseUpgrade();
              await waitFor(() => expect(socket.io.engine.transport.name).toBe('websocket'));

              socket.emit('event', 'after');
              await waitFor(() => expect(handler.messages).toHaveLength(2));

              expect(interceptor.clients).toHaveLength(1);
              expect(handler.messages[1].sender).toBe(handler.messages[0].sender);
            });
          },
        );
      });

      it('should deliver messages sent while a client upgrades', async () => {
        const { transports, releaseUpgrade } = createDeferredUpgradeTransports();

        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
          await usingSocket(baseURL, { transports }, async (socket) => {
            const receivedEvents: unknown[] = [];
            socket.on('event', (data: unknown) => receivedEvents.push(data));

            await waitForSocketConnection(socket);

            socket.io.engine.once('upgrading', () => {
              interceptor.server.send({ type: 'event', data: 'during upgrade' });
            });

            releaseUpgrade();

            await waitFor(() => expect(socket.io.engine.transport.name).toBe('websocket'));
            await waitFor(() => expect(receivedEvents).toEqual(['during upgrade']));
          });
        });
      });

      it('should not connect WebSocket connections with an unknown session ID', async () => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
          const socket = new WebSocket(`${baseURL}/?EIO=4&transport=websocket&sid=unknown`);

          try {
            const closeEvent = await new Promise<CloseEvent>((resolve) => {
              socket.addEventListener('close', resolve, { once: true });
            });

            expect(closeEvent.reason).toBe('Session ID unknown');
            expect(interceptor.clients).toHaveLength(0);
          } finally {
            socket.close();
          }
        });
      });

      it('should not connect WebSocket connections with the session ID of an upgraded session', async () => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
          await usingSocket(baseURL, { transports: [PollingTransport, WebSocketTransport] }, async (socket) => {
            await waitForSocketConnection(socket);
            await waitFor(() => expect(socket.io.engine.transport.name).toBe('websocket'));

            const upgradingSocket = new WebSocket(`${baseURL}/?EIO=4&transport=websocket&sid=${socket.io.engine.id}`);

            try {
              const closeEvent = await new Promise<CloseEvent>((resolve) => {
                upgradingSocket.addEventListener('close', resolve, { once: true });
              });

              expect(closeEvent.code).toBe(SOCKET_IO_REJECTION_CLOSE_CODE);
              expect(closeEvent.reason).toBe('Session ID unknown');
              expect(interceptor.clients).toHaveLength(1);
              expect(socket.connected).toBe(true);
            } finally {
              upgradingSocket.close();
            }
          });
        });
      });

      it('should close upgrading WebSocket connections whose session closed', async () => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async () => {
          const session = await openPollingSession(baseURL);

          await usingUpgradingWebSocket(baseURL, session.id, async (upgradingSocket) => {
            const messageListener = vi.fn();
            upgradingSocket.addEventListener('message', messageListener);

            const closeEventPromise = new Promise<CloseEvent>((resolve) => {
              upgradingSocket.addEventListener('close', resolve, { once: true });
            });

            const closeResponse = await fetch(session.url, { method: 'POST', body: CLOSE_PACKET });
            expect(closeResponse.status).toBe(200);

            const closeEvent = await closeEventPromise;
            expect(closeEvent.code).toBe(1005);
            expect(messageListener).not.toHaveBeenCalled();
          });
        });
      });

      it('should close probed WebSocket connections on their upgrade after their session closed', async () => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async () => {
          const session = await openPollingSession(baseURL);

          await usingUpgradingWebSocket(baseURL, session.id, async (upgradingSocket) => {
            const probeReplyPromise = waitForWebSocketMessage(upgradingSocket);
            upgradingSocket.send(UPGRADE_PROBE_PACKET);
            expect(await probeReplyPromise).toBe(UPGRADE_PROBE_REPLY_PACKET);

            const closeEventPromise = new Promise<CloseEvent>((resolve) => {
              upgradingSocket.addEventListener('close', resolve, { once: true });
            });

            const closeResponse = await fetch(session.url, { method: 'POST', body: CLOSE_PACKET });
            expect(closeResponse.status).toBe(200);

            // Clients pause polling after the probe reply, so the connection stays open until they switch to it.
            expect(upgradingSocket.readyState).toBe(WebSocket.OPEN);
            upgradingSocket.send(UPGRADE_PACKET);

            const closeEvent = await closeEventPromise;
            expect(closeEvent.code).toBe(1005);
          });
        });
      });

      it.each([
        { lifecycleAction: 'cleared', letGo: (interceptor: SocketIOTestInterceptor) => interceptor.clear() },
        { lifecycleAction: 'stopped', letGo: (interceptor: SocketIOTestInterceptor) => interceptor.stop() },
      ])('should disconnect upgrading sockets once they switch to WebSocket if $lifecycleAction', async ({ letGo }) => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
          const session = await openPollingSession(baseURL);

          await fetch(session.url, { method: 'POST', body: NAMESPACE_CONNECT_PACKET });

          const connectReply = await (await fetch(session.url)).text();
          expect(connectReply).toMatch(/^40\{"sid":/);

          await usingUpgradingWebSocket(baseURL, session.id, async (upgradingSocket) => {
            const probeReplyPromise = waitForWebSocketMessage(upgradingSocket);
            upgradingSocket.send(UPGRADE_PROBE_PACKET);
            expect(await probeReplyPromise).toBe(UPGRADE_PROBE_REPLY_PACKET);

            const letGoPromise = letGo(interceptor);
            await waitFor(() => expect(interceptor.clients).toHaveLength(0));

            const disconnectPacketPromise = waitForWebSocketMessage(upgradingSocket);
            upgradingSocket.send(UPGRADE_PACKET);
            expect(await disconnectPacketPromise).toBe(NAMESPACE_DISCONNECT_PACKET);

            await letGoPromise;
          });
        });
      });

      it('should keep the disconnect packet for the next poll if a cleared client probes WebSocket', async () => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
          const session = await openPollingSession(baseURL);

          await fetch(session.url, { method: 'POST', body: NAMESPACE_CONNECT_PACKET });

          const connectReply = await (await fetch(session.url)).text();
          expect(connectReply).toMatch(/^40\{"sid":/);

          await usingUpgradingWebSocket(baseURL, session.id, async (upgradingSocket) => {
            const probeReplyPromise = waitForWebSocketMessage(upgradingSocket);
            upgradingSocket.send(UPGRADE_PROBE_PACKET);
            expect(await probeReplyPromise).toBe(UPGRADE_PROBE_REPLY_PACKET);

            await interceptor.clear();

            const messageListener = vi.fn();
            upgradingSocket.addEventListener('message', messageListener);

            const closePromise = new Promise<void>((resolve) => {
              upgradingSocket.addEventListener('close', () => resolve(), { once: true });
            });

            upgradingSocket.send(UPGRADE_PROBE_PACKET);
            await closePromise;
            expect(messageListener).not.toHaveBeenCalled();
          });

          const poll = await fetch(session.url);
          expect(await poll.text()).toBe(NAMESPACE_DISCONNECT_PACKET);
        });
      });

      it('should keep polling clients connected after their WebSocket upgrade closes', async () => {
        await usingWebSocketInterceptor<AnySchema>(
          getSocketIOInterceptorOptions({}, { messageSaving: { enabled: true } }),
          async (interceptor) => {
            const handler = await interceptor.message().with({ type: 'event' }).times(1);

            await usingSocket(baseURL, { transports: pollingTransports }, async (socket) => {
              await waitForSocketConnection(socket);

              await usingUpgradingWebSocket(baseURL, socket.io.engine.id, async (upgradingSocket) => {
                // The probe reply shows that the connection is upgrading the session when it closes.
                const probeReplyPromise = waitForWebSocketMessage(upgradingSocket);
                upgradingSocket.send(UPGRADE_PROBE_PACKET);
                expect(await probeReplyPromise).toBe(UPGRADE_PROBE_REPLY_PACKET);

                const closePromise = new Promise<void>((resolve) => {
                  upgradingSocket.addEventListener('close', () => resolve(), { once: true });
                });
                upgradingSocket.close();
                await closePromise;
              });

              socket.emit('event', 'after upgrade closed');
              await waitFor(() => expect(handler.messages).toHaveLength(1));

              expect(handler.messages[0].data).toStrictEqual({ type: 'event', data: 'after upgrade closed' });
              expect(interceptor.clients).toHaveLength(1);
              expect(socket.connected).toBe(true);
            });
          },
        );
      });

      it('should complete the pending poll when a client starts upgrading to WebSocket', async () => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async () => {
          const session = await openPollingSession(baseURL);

          await usingUpgradingWebSocket(baseURL, session.id, async (upgradingSocket) => {
            const { overlappingPoll, pollPromise } = await startPendingPoll(session.url);
            expect(overlappingPoll.status).toBe(400);

            upgradingSocket.send(UPGRADE_PROBE_PACKET);

            const poll = await pollPromise;
            expect(poll.status).toBe(200);
            expect(await poll.text()).toBe(NOOP_PACKET);
          });
        });
      });

      it('should complete the pending poll when a client upgrades to WebSocket without probing', async () => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async () => {
          const session = await openPollingSession(baseURL);

          await usingUpgradingWebSocket(baseURL, session.id, async (upgradingSocket) => {
            const { overlappingPoll, pollPromise } = await startPendingPoll(session.url);
            expect(overlappingPoll.status).toBe(400);

            upgradingSocket.send(UPGRADE_PACKET);

            const poll = await pollPromise;
            expect(poll.status).toBe(200);
            expect(await poll.text()).toBe(NOOP_PACKET);
          });
        });
      });

      it('should complete new polls immediately while a client upgrades to WebSocket', async () => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async () => {
          const session = await openPollingSession(baseURL);

          await usingUpgradingWebSocket(baseURL, session.id, async (upgradingSocket) => {
            const probeReplyPromise = waitForWebSocketMessage(upgradingSocket);
            upgradingSocket.send(UPGRADE_PROBE_PACKET);
            expect(await probeReplyPromise).toBe(UPGRADE_PROBE_REPLY_PACKET);

            // A completed poll may reach the client before the probe reply, so it polls again before pausing.
            const poll = await fetch(session.url);
            expect(poll.status).toBe(200);
            expect(await poll.text()).toBe(NOOP_PACKET);
          });
        });
      });

      it('should hold polls open again after a WebSocket upgrade fails', async () => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async () => {
          const session = await openPollingSession(baseURL);

          await usingUpgradingWebSocket(baseURL, session.id, async (upgradingSocket) => {
            const probeReplyPromise = waitForWebSocketMessage(upgradingSocket);
            upgradingSocket.send(UPGRADE_PROBE_PACKET);
            expect(await probeReplyPromise).toBe(UPGRADE_PROBE_REPLY_PACKET);
          });

          // The interceptor may notice the close after the first polls.
          await waitFor(async () => {
            const { overlappingPoll } = await startPendingPoll(session.url);
            expect(overlappingPoll.status).toBe(400);
          });
        });
      });

      it('should close upgrading WebSocket connections when the interceptor stops', async () => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
          const session = await openPollingSession(baseURL);

          await usingUpgradingWebSocket(baseURL, session.id, async (upgradingSocket) => {
            const probeReplyPromise = waitForWebSocketMessage(upgradingSocket);
            upgradingSocket.send(UPGRADE_PROBE_PACKET);
            expect(await probeReplyPromise).toBe(UPGRADE_PROBE_REPLY_PACKET);

            const closeEventPromise = new Promise<CloseEvent>((resolve) => {
              upgradingSocket.addEventListener('close', resolve, { once: true });
            });

            await interceptor.stop();

            const closeEvent = await closeEventPromise;
            expect(closeEvent.code).toBe(1000);
          });
        });
      });

      it('should close WebSocket connections opened while the last namespace stops', async () => {
        const { stopStartedPromise, releaseStop } = pausePollingInterceptorStop(polling);

        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
          const stopPromise = interceptor.stop();

          try {
            await stopStartedPromise;

            const socket = new WebSocket(`${baseURL}/?EIO=4&transport=websocket`);

            try {
              const messageListener = vi.fn();
              socket.addEventListener('message', messageListener);

              const closeEvent = await new Promise<CloseEvent>((resolve) => {
                socket.addEventListener('close', resolve, { once: true });
              });

              expect(closeEvent.code).toBe(1005);
              expect(messageListener).not.toHaveBeenCalled();
              expect(interceptor.clients).toHaveLength(0);
            } finally {
              socket.close();
            }
          } finally {
            releaseStop();
            await stopPromise;
          }
        });
      });
    }

    // Local interceptors serve Socket.IO over polling only.
    if (type === 'local') {
      it('should close WebSocket connections naming polling as the supported transport', async () => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
          const socket = new WebSocket(`${baseURL}/?EIO=4&transport=websocket`);

          try {
            const socketEvents: string[] = [];
            socket.addEventListener('open', () => socketEvents.push('open'), { once: true });

            const closeEvent = await new Promise<CloseEvent>((resolve) => {
              socket.addEventListener(
                'close',
                (event) => {
                  socketEvents.push('close');
                  resolve(event);
                },
                { once: true },
              );
            });

            expect(socketEvents).toEqual(['open', 'close']);
            expect(closeEvent.code).toBe(SOCKET_IO_REJECTION_CLOSE_CODE);
            expect(closeEvent.reason).toBe(UNSUPPORTED_LOCAL_TRANSPORT_CLOSE_REASON);
            expect(interceptor.clients).toHaveLength(0);
          } finally {
            socket.close();
          }
        });
      });

      it('should not offer upgrades to polling clients', async () => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async () => {
          const openPacket = await (await fetch(getPollingURL(baseURL))).text();

          expect(openPacket.charAt(0)).toBe(OPEN_PACKET_PREFIX);
          expect(JSON.parse(openPacket.slice(1))).toEqual({
            sid: expect.any(String) as string,
            upgrades: [],
            pingInterval: 25000,
            pingTimeout: 20000,
            maxPayload: 1000000,
          });
        });
      });
    }

    it('should answer polling packets without a session ID with a bad handshake method error', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        const response = await fetch(getPollingURL(baseURL), { method: 'POST', body: NAMESPACE_CONNECT_PACKET });

        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({ code: 2, message: 'Bad handshake method' });
        expect(interceptor.clients).toHaveLength(0);
      });
    });

    it('should answer polling packets of unknown sessions with an unknown session error', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        const response = await fetch(getPollingSessionURL(baseURL, 'unknown'), {
          method: 'POST',
          body: NAMESPACE_CONNECT_PACKET,
        });

        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({ code: 1, message: 'Session ID unknown' });
        expect(interceptor.clients).toHaveLength(0);
      });
    });

    it('should ignore polling packets without a body', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        await usingSocket(baseURL, { transports: pollingTransports }, async (socket) => {
          await waitForSocketConnection(socket);

          const response = await fetch(getPollingSessionURL(baseURL, socket.io.engine.id), { method: 'POST' });

          expect(response.status).toBe(200);
          expect(await response.text()).toBe('ok');
          expect(interceptor.clients).toHaveLength(1);
          expect(socket.connected).toBe(true);
        });
      });
    });

    it('should answer polls of unknown sessions with a close packet', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async () => {
        const response = await fetch(getPollingSessionURL(baseURL, 'unknown'));

        expect(response.status).toBe(200);
        expect(await response.text()).toBe(CLOSE_PACKET);
      });
    });

    it('should answer overlapping polls with a bad request error', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async () => {
        const session = await openPollingSession(baseURL);

        const { overlappingPoll, pollPromise } = await startPendingPoll(session.url);
        expect(overlappingPoll.status).toBe(400);
        expect(await overlappingPoll.json()).toEqual({ code: 3, message: 'Bad request' });

        await fetch(session.url, { method: 'POST', body: CLOSE_PACKET });

        const poll = await pollPromise;
        expect(poll.status).toBe(200);
        expect(await poll.text()).toBe(CLOSE_PACKET);
      });
    });

    it('should answer pending polls with a close packet when the interceptor stops', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        const session = await openPollingSession(baseURL);

        const { overlappingPoll, pollPromise } = await startPendingPoll(session.url);
        expect(overlappingPoll.status).toBe(400);

        await interceptor.stop();

        const poll = await pollPromise;
        expect(poll.status).toBe(200);
        expect(await poll.text()).toBe(CLOSE_PACKET);
      });
    });

    it('should answer polls with a close packet when the interceptor stops and reading their requests is slow', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        const session = await openPollingSession(baseURL);

        const { readStartedPromise, releaseRead } = pauseNextBodyRead(Request.prototype, 'text');
        const pollPromise = fetch(session.url);
        await readStartedPromise;

        const stopPromise = interceptor.stop();

        try {
          await waitForNot(() => expect(polling.isRunning).toBe(false));
        } finally {
          releaseRead();
          await stopPromise;
        }

        const poll = await pollPromise;
        expect(poll.status).toBe(200);
        expect(await poll.text()).toBe(CLOSE_PACKET);
      });
    });

    it('should answer pending polls with a close packet when the interceptor stops and saving their requests is slow', async () => {
      polling.requestSaving.enabled = true;

      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        const session = await openPollingSession(baseURL);

        const { overlappingPoll, pollPromise } = await startPendingPoll(session.url);
        expect(overlappingPoll.status).toBe(400);

        const { readStartedPromise, releaseRead } = pauseNextBodyRead(Response.prototype, 'text');
        const stopPromise = interceptor.stop();

        try {
          await readStartedPromise;
          await waitForNot(() => expect(polling.isRunning).toBe(false));
        } finally {
          releaseRead();
          await stopPromise;
        }

        const poll = await pollPromise;
        expect(poll.status).toBe(200);
        expect(await poll.text()).toBe(CLOSE_PACKET);
      });
    });

    // Local interceptors respond in the same process, so they do not read the response body to send it.
    if (type === 'remote') {
      it('should answer pending polls with a close packet when the interceptor stops and sending their responses is slow', async () => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
          const session = await openPollingSession(baseURL);

          const { overlappingPoll, pollPromise } = await startPendingPoll(session.url);
          expect(overlappingPoll.status).toBe(400);

          const { readStartedPromise, releaseRead } = pauseNextBodyRead(Response.prototype, 'arrayBuffer');
          const stopPromise = interceptor.stop();

          try {
            await readStartedPromise;
            await waitForNot(() => expect(polling.isRunning).toBe(false));
          } finally {
            releaseRead();
            await stopPromise;
          }

          const poll = await pollPromise;
          expect(poll.status).toBe(200);
          expect(await poll.text()).toBe(CLOSE_PACKET);
        });
      });
    }

    it('should stop without waiting for pending requests of other HTTP interceptors', async () => {
      const otherBaseURL = `${polling.baseURL}/other`;

      await usingHttpInterceptor<{ '/users': { GET: { response: { 204: {} } } } }>(
        { type, baseURL: otherBaseURL },
        async (otherInterceptor) => {
          const requestStartedPromise = createPromiseWithResolvers<void>();
          const requestReleasedPromise = createPromiseWithResolvers<void>();

          await otherInterceptor.get('/users').respond(async () => {
            requestStartedPromise.resolve();
            await requestReleasedPromise;
            return { status: 204 };
          });

          await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
            const responsePromise = fetch(`${otherBaseURL}/users`);

            try {
              await requestStartedPromise;
              await interceptor.stop();

              expect(polling.isRunning).toBe(false);
            } finally {
              requestReleasedPromise.resolve();
            }

            const response = await responsePromise;
            expect(response.status).toBe(204);
          });
        },
      );
    });

    // `socket.io-client` handles a close packet before the other packets of the same payload.
    it('should send the disconnect and close packets in separate polls to clients cleared between two polls', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        const session = await openPollingSession(baseURL);

        await fetch(session.url, { method: 'POST', body: NAMESPACE_CONNECT_PACKET });

        const connectReply = await (await fetch(session.url)).text();
        expect(connectReply).toMatch(/^40\{"sid":/);

        await interceptor.clear();

        const disconnectPoll = await fetch(session.url);
        expect(await disconnectPoll.text()).toBe(NAMESPACE_DISCONNECT_PACKET);

        const closePoll = await fetch(session.url);
        expect(await closePoll.text()).toBe(CLOSE_PACKET);
      });
    });

    it('should disconnect clients cleared between two polls even if the event loop is blocked before the next poll', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        await usingSocket(baseURL, { transports: pollingTransports }, async (socket) => {
          await waitForSocketConnection(socket);

          const disconnectionPromise = waitForSocketDisconnection(socket);

          // The client emits this event after receiving a poll and before sending the next one.
          socket.io.engine.transport.once('pollComplete', () => {
            void interceptor.clear();

            // The block outlasts the half second that undelivered packets take to expire. They expire with native timers,
            // which fake timers do not control.
            const blockDuration = 600;
            const blockEndTime = performance.now() + blockDuration;
            let currentTime = performance.now();

            while (currentTime < blockEndTime) {
              currentTime = performance.now();
            }
          });

          interceptor.server.send({ type: 'event', data: 'completes the pending poll' });

          expect(await disconnectionPromise).toBe('io server disconnect');
        });
      });
    });

    it('should send the disconnect packet to clients that poll while the interceptor stops', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        const session = await openPollingSession(baseURL);

        await fetch(session.url, { method: 'POST', body: NAMESPACE_CONNECT_PACKET });

        const connectReply = await (await fetch(session.url)).text();
        expect(connectReply).toMatch(/^40\{"sid":/);

        const stopPromise = interceptor.stop();
        await waitFor(() => expect(interceptor.clients).toHaveLength(0));

        const poll = await fetch(session.url);
        expect(await poll.text()).toBe(NAMESPACE_DISCONNECT_PACKET);

        await stopPromise;
      });
    });

    it('should accept packets that cleared clients send before receiving their disconnect packet', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        const session = await openPollingSession(baseURL);

        await fetch(session.url, { method: 'POST', body: NAMESPACE_CONNECT_PACKET });

        const connectReply = await (await fetch(session.url)).text();
        expect(connectReply).toMatch(/^40\{"sid":/);

        await interceptor.clear();

        const eventResponse = await fetch(session.url, { method: 'POST', body: '42["event","after clear"]' });
        expect(eventResponse.status).toBe(200);
        expect(await eventResponse.text()).toBe('ok');

        const poll = await fetch(session.url);
        expect(await poll.text()).toBe(NAMESPACE_DISCONNECT_PACKET);
      });
    });

    it('should not send queued packets to clients after they close their session', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        const session = await openPollingSession(baseURL);

        // The connect reply stays queued, because the client does not poll.
        await fetch(session.url, { method: 'POST', body: NAMESPACE_CONNECT_PACKET });
        await waitFor(() => expect(interceptor.clients).toHaveLength(1));

        await fetch(session.url, { method: 'POST', body: CLOSE_PACKET });

        const poll = await fetch(session.url);
        expect(await poll.text()).toBe(CLOSE_PACKET);
      });
    });

    it('should not send queued packets to cleared clients after they close their session', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        const session = await openPollingSession(baseURL);

        await fetch(session.url, { method: 'POST', body: NAMESPACE_CONNECT_PACKET });
        await waitFor(() => expect(interceptor.clients).toHaveLength(1));

        await interceptor.clear();
        await fetch(session.url, { method: 'POST', body: CLOSE_PACKET });

        const poll = await fetch(session.url);
        expect(await poll.text()).toBe(CLOSE_PACKET);
      });
    });

    it('should forget cleared clients that never poll again', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        const session = await openPollingSession(baseURL);

        await fetch(session.url, { method: 'POST', body: NAMESPACE_CONNECT_PACKET });
        await waitFor(() => expect(interceptor.clients).toHaveLength(1));

        await interceptor.clear();

        // A poll would receive the queued packets, so other requests show when the session becomes unknown.
        await waitFor(
          async () => {
            const response = await fetch(session.url, { method: 'POST' });
            expect(response.status).toBe(400);
            expect(await response.json()).toEqual({ code: 1, message: 'Session ID unknown' });
          },
          { timeout: 3000 },
        );
      });
    });

    it('should stop even if a connected client never polls again', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        const session = await openPollingSession(baseURL);

        await fetch(session.url, { method: 'POST', body: NAMESPACE_CONNECT_PACKET });
        await waitFor(() => expect(interceptor.clients).toHaveLength(1));

        await interceptor.stop();

        expect(interceptor.isRunning).toBe(false);
        expect(polling.isRunning).toBe(false);
      });
    });

    it('should not open polling sessions while the last namespace stops', async () => {
      const { stopStartedPromise, releaseStop } = pausePollingInterceptorStop(polling);

      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        const stopPromise = interceptor.stop();

        try {
          await stopStartedPromise;

          const response = await fetch(getPollingURL(baseURL));

          expect(response.status).toBe(403);
          expect(await response.json()).toEqual({ code: 4, message: 'Forbidden' });
        } finally {
          releaseStop();
          await stopPromise;
        }
      });
    });

    // Local interceptors serve Socket.IO over polling only.
    if (type === 'remote') {
      it('should connect WebSocket clients without a polling interceptor', async () => {
        await usingWebSocketInterceptor<AnySchema>(
          { type, baseURL, protocol: createSocketIOProtocol() },
          async (interceptor) => {
            await usingSocket(baseURL, { transports: [WebSocketTransport] }, async (socket) => {
              await waitForSocketConnection(socket);
              expect(interceptor.clients).toHaveLength(1);
            });
          },
        );
      });
    }

    it('should connect polling clients on a custom Socket.IO path', async () => {
      const customBaseURL = `${getServerBaseURL()}/custom/realtime`;
      const customPolling = createSocketIOPollingInterceptor(type, customBaseURL);

      await usingWebSocketInterceptor<AnySchema>(
        {
          type,
          baseURL: customBaseURL,
          protocol: createSocketIOProtocol({ polling: customPolling }),
        },
        async (interceptor) => {
          await usingSocket(customBaseURL, { transports: pollingTransports }, async (socket) => {
            await waitForSocketConnection(socket);

            expect(socket.io.engine.transport.name).toBe('polling');
            expect(interceptor.clients).toHaveLength(1);
          });
        },
      );
    });

    it.each([
      {
        versionDescription: 'EIO=3',
        versionQuery: 'EIO=3&',
        expectedMessage: 'Engine.IO protocol version 3 is not supported. Use version 4.',
      },
      {
        versionDescription: 'no Engine.IO version',
        versionQuery: '',
        expectedMessage: 'Engine.IO protocol version unknown is not supported. Use version 4.',
      },
    ])(
      'should reject polling requests with an unsupported Engine.IO version ($versionDescription)',
      async ({ versionQuery, expectedMessage }) => {
        await usingIgnoredConsole(['warn'], async () => {
          await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
            const response = await fetch(`${baseURL.replace(/^ws/, 'http')}/?${versionQuery}transport=polling`);

            expect(response.status).toBe(400);
            expect(await response.json()).toEqual({ code: 5, message: expectedMessage });
            expect(interceptor.clients).toHaveLength(0);
          });
        });
      },
    );

    it('should log unsupported Engine.IO versions of polling requests', async () => {
      await usingIgnoredConsole(['warn'], async (console) => {
        await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async () => {
          await fetch(`${baseURL.replace(/^ws/, 'http')}/?EIO=3&transport=polling`);

          expect(console.warn).toHaveBeenCalledWith(
            color.cyan('[@zimic/interceptor]'),
            'Engine.IO protocol version 3 is not supported. Use version 4.',
          );
          expect(console.warn).toHaveBeenCalledTimes(1);
        });
      });
    });
  });

  describe('Polling interceptors', () => {
    it('should not start with a polling interceptor of another type', async () => {
      const otherTypePolling = createHttpInterceptor<SocketIOPollingSchema>({
        type: type === 'local' ? 'remote' : 'local',
        baseURL: baseURL.replace(/^ws/, 'http'),
      });

      await usingIgnoredConsole(['error'], async () => {
        await expect(
          usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions({ polling: otherTypePolling }), vi.fn()),
        ).rejects.toThrow(
          new InvalidSocketIOPollingInterceptorError(
            `its type must be '${type}', the same as the WebSocket interceptor.`,
          ),
        );
      });

      expect(otherTypePolling.isRunning).toBe(false);
    });

    it('should not start with a polling interceptor on another base URL', async () => {
      const otherBaseURLPolling = createSocketIOPollingInterceptor(type, `${baseURL}/other`);

      await usingIgnoredConsole(['error'], async () => {
        await expect(
          usingWebSocketInterceptor<AnySchema>(
            getSocketIOInterceptorOptions({ polling: otherBaseURLPolling }),
            vi.fn(),
          ),
        ).rejects.toThrow(
          new InvalidSocketIOPollingInterceptorError(
            `its base URL must be ${baseURL.replace(/^ws/, 'http')}, the WebSocket base URL with \`http\` instead of \`ws\`.`,
          ),
        );
      });

      expect(otherBaseURLPolling.isRunning).toBe(false);
    });

    it('should connect polling sockets if only the base URL of the polling interceptor has a trailing slash', async () => {
      const slashedPolling = createSocketIOPollingInterceptor(type, `${baseURL}/`);

      await usingWebSocketInterceptor<AnySchema>(
        getSocketIOInterceptorOptions({ polling: slashedPolling }),
        async (interceptor) => {
          await usingSocket(baseURL, { transports: [PollingTransport] }, async (socket) => {
            await waitForSocketConnection(socket);
            expect(interceptor.clients).toHaveLength(1);
          });
        },
      );
    });

    it('should not start with a running polling interceptor', async () => {
      await usingHttpInterceptor<SocketIOPollingSchema>(
        { type, baseURL: baseURL.replace(/^ws/, 'http') },
        async (runningPolling) => {
          await usingIgnoredConsole(['error'], async () => {
            await expect(
              usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions({ polling: runningPolling }), vi.fn()),
            ).rejects.toThrow(
              new InvalidSocketIOPollingInterceptorError(
                'it must not be running, because the protocol starts and stops it.',
              ),
            );
          });

          expect(runningPolling.isRunning).toBe(true);
        },
      );
    });

    // Local interceptors serve Socket.IO over polling only.
    if (type === 'local') {
      it('should not start a local interceptor without a polling interceptor', async () => {
        await usingIgnoredConsole(['error'], async () => {
          await expect(
            usingWebSocketInterceptor<AnySchema>({ type, baseURL, protocol: createSocketIOProtocol() }, vi.fn()),
          ).rejects.toThrow(
            new InvalidSocketIOPollingInterceptorError(
              'local interceptors require one, because they serve Socket.IO over polling only.',
            ),
          );
        });
      });
    }

    // Local interceptors do not connect to an interceptor server, so they do not authenticate.
    if (type === 'remote') {
      it('should not start with a polling interceptor in use with another authentication token', async () => {
        await usingWebSocketInterceptor<AnySchema>(
          { ...getSocketIOInterceptorOptions(), type, auth: { token: 'token' } },
          async (interceptor) => {
            await usingIgnoredConsole(['error'], async () => {
              await expect(
                usingWebSocketInterceptor<AnySchema>(
                  { ...getSocketIOInterceptorOptions(), type, auth: { token: 'other' } },
                  vi.fn(),
                ),
              ).rejects.toThrow(
                new InvalidSocketIOPollingInterceptorError(
                  'it is in use with another authentication token. Create one polling interceptor for each token.',
                ),
              );
            });

            expect(interceptor.isRunning).toBe(true);
          },
        );
      });

      it('should not start interceptors with different authentication tokens and the same polling interceptor together', async () => {
        await usingWebSocketInterceptor<AnySchema>(
          { ...getSocketIOInterceptorOptions(), type, auth: { token: 'token' } },
          { start: false },
          async (interceptor) => {
            await usingWebSocketInterceptor<AnySchema>(
              { ...getSocketIOInterceptorOptions(), type, auth: { token: 'other' } },
              { start: false },
              async (otherInterceptor) => {
                await usingIgnoredConsole(['error'], async () => {
                  const startResults = await Promise.allSettled([interceptor.start(), otherInterceptor.start()]);

                  // Either interceptor may connect to the server first.
                  const startErrors = startResults.flatMap((result) =>
                    result.status === 'rejected' ? [result.reason as unknown] : [],
                  );

                  expect(startErrors).toEqual([
                    new InvalidSocketIOPollingInterceptorError(
                      'it is in use with another authentication token. Create one polling interceptor for each token.',
                    ),
                  ]);
                });
              },
            );
          },
        );
      });

      it('should disconnect sockets polling with an older authentication token when an interceptor with a newer one starts', async () => {
        const olderAuth = { token: 'older' };
        const newerAuth = { token: 'newer' };

        const olderPolling = createSocketIOPollingInterceptor(type, baseURL, olderAuth);
        const newerPolling = createSocketIOPollingInterceptor(type, baseURL, newerAuth);

        await usingWebSocketInterceptor<AnySchema>(
          { ...getSocketIOInterceptorOptions({ polling: olderPolling }), type, auth: olderAuth },
          async (olderInterceptor) => {
            await usingSocket(baseURL, { transports: [PollingTransport] }, async (socket) => {
              await waitForSocketConnection(socket);

              await usingWebSocketInterceptor<AnySchema>(
                { ...getSocketIOInterceptorOptions({ polling: newerPolling }), type, auth: newerAuth },
                async () => {
                  const disconnectionPromise = waitForSocketDisconnection(socket);

                  // The message completes the pending poll, so the socket sends its next one, which the newer token
                  // receives.
                  olderInterceptor.server.send({ type: 'event' });

                  expect(await disconnectionPromise).toBe('transport close');
                },
              );
            });
          },
        );
      });

      it('should list clients of sockets lost to a newer authentication token until the interceptor is cleared', async () => {
        const olderAuth = { token: 'older' };
        const newerAuth = { token: 'newer' };

        const olderPolling = createSocketIOPollingInterceptor(type, baseURL, olderAuth);
        const newerPolling = createSocketIOPollingInterceptor(type, baseURL, newerAuth);

        await usingWebSocketInterceptor<AnySchema>(
          { ...getSocketIOInterceptorOptions({ polling: olderPolling }), type, auth: olderAuth },
          async (olderInterceptor) => {
            await usingSocket(baseURL, { transports: [PollingTransport] }, async (socket) => {
              await waitForSocketConnection(socket);

              await usingWebSocketInterceptor<AnySchema>(
                { ...getSocketIOInterceptorOptions({ polling: newerPolling }), type, auth: newerAuth },
                async () => {
                  const disconnectionPromise = waitForSocketDisconnection(socket);

                  // The message completes the pending poll, so the socket sends its next one, which the newer token
                  // receives.
                  olderInterceptor.server.send({ type: 'event' });
                  await disconnectionPromise;

                  // The older token does not learn that the socket is gone.
                  expect(olderInterceptor.clients).toHaveLength(1);

                  await olderInterceptor.clear();
                  expect(olderInterceptor.clients).toHaveLength(0);
                },
              );
            });
          },
        );
      });

      it('should start after the interceptors using its polling interceptor with another authentication token stop', async () => {
        const { stopStartedPromise, releaseStop } = pausePollingInterceptorStop(polling);
        const nextAuth = { token: 'next' };

        await usingWebSocketInterceptor<AnySchema>(
          { ...getSocketIOInterceptorOptions(), type, auth: { token: 'token' } },
          async (stoppingInterceptor) => {
            const stopPromise = stoppingInterceptor.stop();
            await stopStartedPromise;

            const nextInterceptorPromise = usingWebSocketInterceptor<AnySchema>(
              { ...getSocketIOInterceptorOptions(), type, auth: nextAuth },
              (nextInterceptor) => {
                expect(nextInterceptor.isRunning).toBe(true);
                expect(polling.isRunning).toBe(true);
              },
            );

            // Both share the connection to the server, so once this interceptor runs, the next one, which started
            // before it, is connected and waiting for the polling interceptor.
            try {
              await usingWebSocketInterceptor({ type, baseURL: `${baseURL}/other`, auth: nextAuth }, vi.fn());
            } finally {
              releaseStop();
            }

            await Promise.all([stopPromise, nextInterceptorPromise]);
          },
        );
      });

      it('should be able to start after adding required authentication to the polling interceptor', async () => {
        const authenticatedBaseURL = `${getAuthenticatedBaseURL()}/socket.io`;

        const authenticatedServerPolling = createHttpInterceptor<SocketIOPollingSchema>({
          type,
          baseURL: authenticatedBaseURL.replace(/^ws/, 'http'),
          requestSaving: { enabled: false },
        });

        await usingWebSocketInterceptor<AnySchema>(
          {
            type,
            baseURL: authenticatedBaseURL,
            auth: { token: getValidToken() },
            protocol: createSocketIOProtocol({ polling: authenticatedServerPolling }),
          },
          { start: false },
          async (interceptor) => {
            await usingIgnoredConsole(['error'], async () => {
              await expect(interceptor.start()).rejects.toThrow(UnauthorizedWebSocketConnectionError);
            });

            expect(interceptor.isRunning).toBe(false);

            authenticatedServerPolling.auth = { token: getValidToken() };

            await interceptor.start();

            expect(interceptor.isRunning).toBe(true);
            expect(authenticatedServerPolling.isRunning).toBe(true);
          },
        );
      });
    }

    it('should stop the polling interceptor with the last namespace of a base URL', async () => {
      await usingNamespaceInterceptors({}, async (rootInterceptor, adminInterceptor) => {
        expect(polling.isRunning).toBe(true);

        await adminInterceptor.stop();
        expect(polling.isRunning).toBe(true);

        await rootInterceptor.stop();
        expect(polling.isRunning).toBe(false);
      });
    });

    it('should stop the polling interceptor while timers are faked even if a connected client never polls again', async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        const session = await openPollingSession(baseURL);

        await fetch(session.url, { method: 'POST', body: NAMESPACE_CONNECT_PACKET });
        await waitFor(() => expect(interceptor.clients).toHaveLength(1));

        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

        try {
          await interceptor.stop();
          expect(polling.isRunning).toBe(false);
        } finally {
          vi.useRealTimers();
        }
      });
    });

    // Only remote interceptors register with the interceptor server after their protocol starts, and that registration
    // can fail. Local registrations cannot fail once the worker is running.
    if (type === 'remote') {
      it('should stop the polling interceptor if the interceptor fails to register', async () => {
        await usingWebSocketInterceptor<AnySchema>(
          getSocketIOInterceptorOptions(),
          { start: false },
          async (interceptor) => {
            const registrationError = new Error('Registration failed');
            const request = InterceptorWebSocketClient.prototype.request;

            // No public path makes the server reject a registration, so only the registration of the WebSocket
            // interceptor fails. The polling interceptor registers through the same client class.
            const requestSpy = vi.spyOn(InterceptorWebSocketClient.prototype, 'request').mockImplementation(function (
              this: InterceptorWebSocketClient<InterceptorServerWebSocketSchema>,
              channel,
              ...rest
            ) {
              if (channel === 'interceptors/ws/workers/reset') {
                return Promise.reject(registrationError);
              }
              return request.call(this, channel, ...rest);
            });

            try {
              await expect(interceptor.start()).rejects.toBe(registrationError);
            } finally {
              requestSpy.mockRestore();
            }

            expect(polling.isRunning).toBe(false);
          },
        );
      });
    }

    it('should start after the polling interceptor of the last namespace of a base URL stops', async () => {
      const { stopStartedPromise, releaseStop } = pausePollingInterceptorStop(polling);

      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (stoppingInterceptor) => {
        const stopPromise = stoppingInterceptor.stop();
        await stopStartedPromise;

        const nextInterceptorPromise = usingWebSocketInterceptor<AnySchema>(
          getSocketIOInterceptorOptions(),
          async (nextInterceptor) => {
            expect(polling.isRunning).toBe(true);

            await usingSocket(baseURL, { transports: [PollingTransport] }, async (socket) => {
              await waitForSocketConnection(socket);
              expect(nextInterceptor.clients).toHaveLength(1);
            });
          },
        );

        releaseStop();

        await Promise.all([stopPromise, nextInterceptorPromise]);
      });
    });

    it('should start with another polling interceptor after the one of the last namespace of a base URL stops', async () => {
      const { stopStartedPromise, releaseStop } = pausePollingInterceptorStop(polling);
      const nextPolling = createSocketIOPollingInterceptor(type, baseURL);

      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (stoppingInterceptor) => {
        const stopPromise = stoppingInterceptor.stop();
        await stopStartedPromise;

        const nextInterceptorPromise = usingWebSocketInterceptor<AnySchema>(
          getSocketIOInterceptorOptions({ polling: nextPolling }),
          async (nextInterceptor) => {
            expect(polling.isRunning).toBe(false);
            expect(nextPolling.isRunning).toBe(true);

            await usingSocket(baseURL, { transports: [PollingTransport] }, async (socket) => {
              await waitForSocketConnection(socket);
              expect(nextInterceptor.clients).toHaveLength(1);
            });
          },
        );

        releaseStop();

        await Promise.all([stopPromise, nextInterceptorPromise]);
      });
    });

    it('should start after the polling interceptor of the last namespace of a base URL fails to stop', async () => {
      const stopError = new Error('Polling stop failed');
      const stopPolling = polling.stop.bind(polling);

      // No public path makes the polling interceptor reject a stop, so it stops and then rejects.
      vi.spyOn(polling, 'stop').mockImplementationOnce(async () => {
        await stopPolling();
        throw stopError;
      });

      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (stoppingInterceptor) => {
        await expect(stoppingInterceptor.stop()).rejects.toBe(stopError);
      });

      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (nextInterceptor) => {
        expect(polling.isRunning).toBe(true);

        await usingSocket(baseURL, { transports: [PollingTransport] }, async (socket) => {
          await waitForSocketConnection(socket);
          expect(nextInterceptor.clients).toHaveLength(1);
        });
      });
    });
  });
}
