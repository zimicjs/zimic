import { createPromiseWithResolvers } from '@zimic/utils/data';
import { waitFor } from '@zimic/utils/time';
import type { WebSocketSchema } from '@zimic/ws';
import type { ManagerOptions } from 'socket.io-client';
import * as defaultParser from 'socket.io-parser';
import type { Packet } from 'socket.io-parser';
import { beforeEach, expect, it } from 'vitest';

import { usingIgnoredConsole } from '@tests/utils/console';
import { usingWebSocketInterceptor } from '@tests/utils/interceptors';
import { usingSocket, waitForSocketConnection, waitForSocketDisconnection } from '@tests/utils/socketIO';
import { usingWebSocketClient } from '@tests/utils/webSocket';

import { CLOSE_PACKET, POLLING_PACKET_SEPARATOR } from '../../constants';
import type { SocketIOParser, SocketIOProtocolOptions } from '../../types/options';
import {
  AnySchema,
  createSocketIOInterceptorOptions,
  createSocketIOPollingInterceptor,
  getPollingSessionURL,
  getSocketIOBaseURL,
  NAMESPACE_CONNECT_PACKET,
  NAMESPACE_DISCONNECT_PACKET,
  openPollingSession,
  SharedSocketIOProtocolTestsOptions,
  SocketIOPollingInterceptor,
  SocketIOTestSavingOptions,
} from './utils';

type PlainSchema = WebSocketSchema<{ '/': { message: string } }>;

export function declareIncomingPacketsSocketIOProtocolTests(options: SharedSocketIOProtocolTestsOptions) {
  const { type, getBaseURL: getServerBaseURL, PollingTransport } = options;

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

  const pollingTransports: ManagerOptions['transports'] = [PollingTransport];

  it.each([
    { packetDescription: 'malformed Socket.IO', packet: '42[malformed' },
    { packetDescription: 'malformed Engine.IO', packet: 'x' },
    { packetDescription: 'second namespace connect', packet: NAMESPACE_CONNECT_PACKET },
  ])('should disconnect sockets that send a $packetDescription packet', async ({ packet }) => {
    await usingIgnoredConsole(['error'], async () => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
        await usingSocket(baseURL, { transports: pollingTransports }, async (socket) => {
          await waitForSocketConnection(socket);
          expect(interceptor.clients).toHaveLength(1);

          const disconnectionPromise = waitForSocketDisconnection(socket);

          await fetch(getPollingSessionURL(baseURL, socket.io.engine.id), {
            method: 'POST',
            body: packet,
          });

          await disconnectionPromise;
          await waitFor(() => expect(interceptor.clients).toHaveLength(0));
        });
      });
    });
  });

  it('should log malformed packets in a polling payload', async () => {
    await usingIgnoredConsole(['error'], async (console) => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async () => {
        await usingSocket(baseURL, { transports: pollingTransports }, async (socket) => {
          await waitForSocketConnection(socket);

          await fetch(getPollingSessionURL(baseURL, socket.io.engine.id), {
            method: 'POST',
            body: '42[malformed',
          });

          await waitFor(() => expect(console.error).toHaveBeenCalledTimes(1));
          expect(console.error).toHaveBeenCalledWith(new Error('invalid payload'));
        });
      });
    });
  });

  it('should not log malformed packets after a close packet in a polling payload', async () => {
    await usingIgnoredConsole(['error'], async (console) => {
      await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async () => {
        const session = await openPollingSession(baseURL);

        // The response arrives after the interceptor handles every packet of the payload.
        await fetch(session.url, {
          method: 'POST',
          body: [CLOSE_PACKET, '42[malformed'].join(POLLING_PACKET_SEPARATOR),
        });

        expect(console.error).not.toHaveBeenCalled();
      });
    });
  });

  it('should ignore the packets after a close packet in a polling payload', async () => {
    await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions(), async (interceptor) => {
      const session = await openPollingSession(baseURL);

      await fetch(session.url, {
        method: 'POST',
        body: [CLOSE_PACKET, NAMESPACE_CONNECT_PACKET].join(POLLING_PACKET_SEPARATOR),
      });

      // Connections are decided in order, so the next socket connects after a connection from the payload would.
      await usingSocket(baseURL, { transports: pollingTransports }, async (socket) => {
        await waitForSocketConnection(socket);
        expect(interceptor.clients).toHaveLength(1);
      });
    });
  });

  it.each([
    { packetName: 'disconnect', packet: NAMESPACE_DISCONNECT_PACKET },
    { packetName: 'close', packet: CLOSE_PACKET },
  ])('should intercept events sent right before a $packetName packet', async ({ packet }) => {
    await usingWebSocketInterceptor<AnySchema>(
      getSocketIOInterceptorOptions({}, { messageSaving: { enabled: true } }),
      async (interceptor) => {
        const handler = await interceptor.message().with({ type: 'event' });

        const session = await openPollingSession(baseURL);
        await fetch(session.url, { method: 'POST', body: NAMESPACE_CONNECT_PACKET });
        await waitFor(() => expect(interceptor.clients).toHaveLength(1));

        await fetch(session.url, {
          method: 'POST',
          body: ['42["event","first"]', '42["event","second"]', packet].join(POLLING_PACKET_SEPARATOR),
        });

        await waitFor(() => expect(handler.messages).toHaveLength(2));
        expect(handler.messages.map((message) => message.data)).toStrictEqual([
          { type: 'event', data: 'first' },
          { type: 'event', data: 'second' },
        ]);
        expect(interceptor.clients).toHaveLength(0);
      },
    );
  });

  it('should intercept events received before their client is closed', async () => {
    const matchingStartedPromise = createPromiseWithResolvers<void>();
    const matchingReleasedPromise = createPromiseWithResolvers<void>();

    await usingWebSocketInterceptor<AnySchema>(
      getSocketIOInterceptorOptions({}, { messageSaving: { enabled: true } }),
      async (interceptor) => {
        const handler = await interceptor.message().with(async () => {
          matchingStartedPromise.resolve();
          await matchingReleasedPromise;
          return true;
        });

        await usingSocket(baseURL, { transports: pollingTransports }, async (socket) => {
          await waitForSocketConnection(socket);

          socket.emit('event', 'data');
          await matchingStartedPromise;

          interceptor.clients[0].close();
          expect(interceptor.clients).toHaveLength(0);
          matchingReleasedPromise.resolve();

          await waitFor(() => expect(handler.messages).toHaveLength(1));
          expect(handler.messages[0].data).toStrictEqual({ type: 'event', data: 'data' });
        });
      },
    );
  });

  it('should not intercept events whose name is not a string', async () => {
    await usingWebSocketInterceptor<AnySchema>(
      getSocketIOInterceptorOptions({}, { messageSaving: { enabled: true } }),
      async (interceptor) => {
        const handler = await interceptor.message().times(1);

        await usingSocket(baseURL, { transports: pollingTransports }, async (socket) => {
          await waitForSocketConnection(socket);

          await fetch(getPollingSessionURL(baseURL, socket.io.engine.id), {
            method: 'POST',
            body: ['42[1,"numeric"]', '42["event","valid"]'].join(POLLING_PACKET_SEPARATOR),
          });

          await waitFor(() => expect(handler.messages).toHaveLength(1));
          expect(handler.messages[0].data).toStrictEqual({ type: 'event', data: 'valid' });
        });
      },
    );
  });

  // Decodes `bare` events without arguments, which the default parser never does.
  class BareEventDecoder {
    private decoder = new defaultParser.Decoder();

    add(chunk: unknown) {
      this.decoder.add(chunk);
    }

    on(event: 'decoded', listener: (packet: Packet) => void) {
      return this.decoder.on(event, (packet) => {
        const isBareEvent = Array.isArray(packet.data) && packet.data[0] === 'bare';
        listener(isBareEvent ? { ...packet, data: null } : packet);
      });
    }
  }

  const bareEventParser: SocketIOParser = { Encoder: defaultParser.Encoder, Decoder: BareEventDecoder };

  it('should not intercept events that the parser decodes without an array of arguments', async () => {
    await usingIgnoredConsole(['error'], async (console) => {
      await usingWebSocketInterceptor<AnySchema>(
        getSocketIOInterceptorOptions({ parser: bareEventParser }, { messageSaving: { enabled: true } }),
        async (interceptor) => {
          const handler = await interceptor.message().times(1);

          await usingSocket(baseURL, { transports: pollingTransports }, async (socket) => {
            await waitForSocketConnection(socket);

            socket.emit('bare');
            socket.emit('event', 'valid');

            // Packets are handled in order, so the bare event was handled once the valid one is.
            await waitFor(() => expect(handler.messages).toHaveLength(1));
            expect(handler.messages[0].data).toStrictEqual({ type: 'event', data: 'valid' });
            expect(console.error).not.toHaveBeenCalled();
          });
        },
      );
    });
  });

  // Decodes `stringAck` events with a string ack ID, which the default parser never does.
  class StringAckIdDecoder {
    private decoder = new defaultParser.Decoder();

    add(chunk: unknown) {
      this.decoder.add(chunk);
    }

    on(event: 'decoded', listener: (packet: Packet) => void) {
      return this.decoder.on(event, (packet) => {
        const isStringAckEvent = Array.isArray(packet.data) && packet.data[0] === 'stringAck';
        // @ts-expect-error Custom parsers may emit ack IDs that are not numbers.
        listener(isStringAckEvent ? { ...packet, id: '1' } : packet);
      });
    }
  }

  const stringAckIdParser: SocketIOParser = { Encoder: defaultParser.Encoder, Decoder: StringAckIdDecoder };

  it('should not intercept events whose ack ID is not an integer', async () => {
    await usingWebSocketInterceptor<AnySchema>(
      getSocketIOInterceptorOptions({ parser: stringAckIdParser }, { messageSaving: { enabled: true } }),
      async (interceptor) => {
        const handler = await interceptor.message().times(1);

        await usingSocket(baseURL, { transports: pollingTransports }, async (socket) => {
          await waitForSocketConnection(socket);

          socket.emit('stringAck', 'invalid');
          socket.emit('event', 'valid');

          await waitFor(() => expect(handler.messages).toHaveLength(1));
          expect(handler.messages[0].data).toStrictEqual({ type: 'event', data: 'valid' });
        });
      },
    );
  });

  it('should not intercept acks sent by clients', async () => {
    await usingWebSocketInterceptor<AnySchema>(
      getSocketIOInterceptorOptions({}, { messageSaving: { enabled: true } }),
      async (interceptor) => {
        const handler = await interceptor.message().times(1);

        await usingSocket(baseURL, { transports: pollingTransports }, async (socket) => {
          await waitForSocketConnection(socket);

          await fetch(getPollingSessionURL(baseURL, socket.io.engine.id), {
            method: 'POST',
            body: ['431["ack"]', '42["event","valid"]'].join(POLLING_PACKET_SEPARATOR),
          });

          await waitFor(() => expect(handler.messages).toHaveLength(1));
          expect(handler.messages[0].data).toStrictEqual({ type: 'event', data: 'valid' });
        });
      },
    );
  });

  it('should not intercept events of sessions that did not connect to the namespace', async () => {
    await usingWebSocketInterceptor<AnySchema>(
      getSocketIOInterceptorOptions({}, { messageSaving: { enabled: true } }),
      async (interceptor) => {
        const handler = await interceptor.message().times(1);

        const session = await openPollingSession(baseURL);

        await fetch(session.url, { method: 'POST', body: '42["event","before connect"]' });
        await fetch(session.url, { method: 'POST', body: NAMESPACE_CONNECT_PACKET });

        const connectReply = await (await fetch(session.url)).text();
        expect(connectReply).toMatch(/^40\{"sid":/);

        await fetch(session.url, { method: 'POST', body: '42["event","after connect"]' });

        await waitFor(() => expect(handler.messages).toHaveLength(1));
        expect(handler.messages[0].data).toStrictEqual({ type: 'event', data: 'after connect' });
      },
    );
  });

  it('should not list clients whose connect packet is decoded after their connection closes', async () => {
    const decodingReleasedPromise = createPromiseWithResolvers<void>();

    // Custom parsers may decode asynchronously, which the default parser never does.
    class HeldDecoder {
      private decoder = new defaultParser.Decoder();

      add(chunk: unknown) {
        this.decoder.add(chunk);
      }

      on(event: 'decoded', listener: (packet: Packet) => void) {
        return this.decoder.on(event, (packet) => {
          void decodingReleasedPromise.then(() => listener(packet));
        });
      }
    }

    const parser: SocketIOParser = {
      Encoder: defaultParser.Encoder,
      Decoder: HeldDecoder,
    };

    await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions({ parser }), async (interceptor) => {
      const session = await openPollingSession(baseURL);

      await fetch(session.url, {
        method: 'POST',
        body: [NAMESPACE_CONNECT_PACKET, CLOSE_PACKET].join(POLLING_PACKET_SEPARATOR),
      });

      decodingReleasedPromise.resolve();

      // Connections are decided in order, so the next socket connects after a connection from the closed session would.
      await usingSocket(baseURL, { transports: pollingTransports }, async (socket) => {
        await waitForSocketConnection(socket);
        expect(interceptor.clients).toHaveLength(1);
      });
    });
  });

  // Local interceptors close every WebSocket connection before creating its decoder, because they serve Socket.IO over
  // polling only.
  if (type === 'remote') {
    it('should leave WebSocket connections to other interceptors if the parser fails to create their decoder', async () => {
      const parser: SocketIOParser = {
        Encoder: defaultParser.Encoder,
        Decoder: class extends defaultParser.Decoder {
          constructor() {
            super();
            throw new Error('Decoder failed');
          }
        },
      };

      await usingIgnoredConsole(['error'], async () => {
        await usingWebSocketInterceptor<PlainSchema>({ type, baseURL }, async (plainInterceptor) => {
          await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions({ parser }), async () => {
            await usingWebSocketClient<PlainSchema>(`${baseURL}/?EIO=4&transport=websocket`, async () => {
              await waitFor(() => expect(plainInterceptor.clients).toHaveLength(1));
            });
          });
        });
      });
    });

    it('should log the error of parsers that fail to create the decoder of WebSocket connections', async () => {
      const decoderError = new Error('Decoder failed');

      const parser: SocketIOParser = {
        Encoder: defaultParser.Encoder,
        Decoder: class extends defaultParser.Decoder {
          constructor() {
            super();
            throw decoderError;
          }
        },
      };

      await usingIgnoredConsole(['error'], async (console) => {
        // Holds the connection the Socket.IO protocol does not claim.
        await usingWebSocketInterceptor<PlainSchema>({ type, baseURL }, async () => {
          await usingWebSocketInterceptor<AnySchema>(getSocketIOInterceptorOptions({ parser }), async () => {
            await usingWebSocketClient<PlainSchema>(`${baseURL}/?EIO=4&transport=websocket`, async () => {
              await waitFor(() => expect(console.error).toHaveBeenCalledTimes(1));
              expect(console.error).toHaveBeenCalledWith(decoderError);
            });
          });
        });
      });
    });
  }
}
