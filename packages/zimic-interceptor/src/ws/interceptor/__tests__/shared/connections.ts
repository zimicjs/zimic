import { createPromiseWithResolvers } from '@zimic/utils/data';
import { HttpSearchParams } from '@zimic/utils/http';
import { waitFor } from '@zimic/utils/time';
import { joinURL } from '@zimic/utils/url';
import { WEB_SOCKET_CLOSE_CODES } from '@zimic/utils/ws';
import { WebSocketClient, WebSocketSchema, WebSocketSchemaMessage } from '@zimic/ws';
import { describe, expect, it, vi } from 'vitest';

import { usingIgnoredConsole } from '@tests/utils/console';
import { usingHttpInterceptor, usingWebSocketInterceptor } from '@tests/utils/interceptors';
import { promiseIfRemote } from '@tests/utils/promises';
import {
  collectWebSocketClientMessages,
  createBinaryMessage,
  expectWebSocketConnectionToOpen,
  readBytes,
  usingWebSocketClient,
  waitForWebSocketClientClose,
  waitForWebSocketClientMessage,
} from '@tests/utils/webSocket';

import type { UnhandledConnectionStrategy, WebSocketInterceptorType } from '../../types/options';
import type { LocalWebSocketInterceptor, RemoteWebSocketInterceptor, WebSocketInterceptor } from '../../types/public';
import { MAX_CLOSE_REASON_BYTE_LENGTH } from '../../WebSocketInterceptorHandle';

type ChatSchema = WebSocketSchema<{
  '/': {
    message: { type: 'server'; text: string };
  };
  '/rooms/:roomId': {
    message: { type: 'server'; text: string };
  };
  '/other': {
    message: { type: 'server'; text: string };
  };
  '/decided': {
    message: { type: 'server'; text: string };
  };
}>;

type ChatMessage = WebSocketSchemaMessage<ChatSchema>;

type BinaryMessage = WebSocketSchema<{
  '/': {
    message: ArrayBuffer;
  };
}>;

type BinaryOrTextMessage = WebSocketSchema<{
  '/': {
    message: Blob | ArrayBuffer | string;
  };
}>;

interface SharedWebSocketInterceptorConnectionsTestsOptions {
  type: WebSocketInterceptorType;
  getBaseURL: () => string;
}

export function declareConnectionsWebSocketInterceptorTests(
  options: SharedWebSocketInterceptorConnectionsTestsOptions,
) {
  const { type, getBaseURL } = options;

  it('should track clients when they open and close', async () => {
    const baseURL = getBaseURL();

    await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (interceptor) => {
      const clients = interceptor.clients;
      expect(interceptor.clients).toHaveLength(0);

      await usingWebSocketClient<ChatSchema, '/'>(baseURL, async (client) => {
        await waitFor(() => {
          expect(interceptor.clients).toBe(clients);
          expect(interceptor.clients).toHaveLength(1);
          expect(interceptor.clients[0].url).toBe(client.url);
        });

        await client.close();

        await waitFor(() => {
          expect(interceptor.clients).toBe(clients);
          expect(interceptor.clients).toHaveLength(0);
        });
      });
    });
  });

  it.each([
    { requestedProtocols: ['graphql-transport-ws', 'chat'], expectedProtocols: ['graphql-transport-ws', 'chat'] },
    { requestedProtocols: 'chat', expectedProtocols: ['chat'] },
    { requestedProtocols: [], expectedProtocols: [] },
    { requestedProtocols: undefined, expectedProtocols: [] },
  ])(
    'should expose the subprotocols requested by clients (requested: $requestedProtocols)',
    async ({ requestedProtocols, expectedProtocols }) => {
      const baseURL = getBaseURL();

      await usingWebSocketInterceptor<ChatSchema>(
        { type, baseURL, messageSaving: { enabled: true } },
        async (interceptor) => {
          const handler = await promiseIfRemote(interceptor.message().times(1), interceptor);

          const client = new WebSocketClient<ChatSchema, '/'>(baseURL, requestedProtocols);

          try {
            await client.open();
            expect(client.protocol).toBe(expectedProtocols[0] ?? '');

            await waitFor(() => {
              expect(interceptor.clients).toHaveLength(1);
            });
            expect(interceptor.clients[0].protocols).toEqual(expectedProtocols);

            client.send(JSON.stringify({ type: 'server', text: 'message' } satisfies ChatMessage));

            await waitFor(() => {
              expect(handler.messages).toHaveLength(1);
            });
            expect(handler.messages[0].sender.protocols).toEqual(expectedProtocols);
          } finally {
            await client.close();
          }
        },
      );
    },
  );

  it.each([
    {
      condition: 'a matching connection handler',
      declare: (interceptor: LocalWebSocketInterceptor<ChatSchema> | RemoteWebSocketInterceptor<ChatSchema>) => {
        return promiseIfRemote(interceptor.connection('/rooms/:roomId').times(1), interceptor);
      },
    },
    {
      condition: 'no matching connection handler',
      declare: (interceptor: LocalWebSocketInterceptor<ChatSchema> | RemoteWebSocketInterceptor<ChatSchema>) => {
        return promiseIfRemote(interceptor.connection('/other').times(0), interceptor);
      },
    },
    {
      condition: 'no connection handlers',
      declare: () => undefined,
    },
  ])('should expose the search params of clients accepted with $condition', async ({ declare }) => {
    const baseURL = getBaseURL();

    await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (interceptor) => {
      await declare(interceptor);

      const connectionURL = `${joinURL(baseURL, '/rooms/1')}?room=1&tag=a&tag=b`;

      await usingWebSocketClient<ChatSchema, '/'>(connectionURL, async () => {
        await waitFor(() => {
          expect(interceptor.clients).toHaveLength(1);
        });

        expect(interceptor.clients[0].searchParams).toEqual(new HttpSearchParams({ room: '1', tag: ['a', 'b'] }));
      });
    });
  });

  it('should expose an undefined auth on connection requests of interceptors without a protocol', async () => {
    const baseURL = getBaseURL();
    const receivedAuths: unknown[] = [];

    await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (interceptor) => {
      await interceptor
        .connection()
        .with((request) => {
          receivedAuths.push(request.auth);
          return true;
        })
        .respond((request) => {
          receivedAuths.push(request.auth);
          return { action: 'accept' };
        })
        .effect((_client, request) => {
          receivedAuths.push(request.auth);
        });

      await usingWebSocketClient<ChatSchema, '/'>(baseURL, async () => {
        await waitFor(() => expect(receivedAuths).toEqual([undefined, undefined, undefined]));
      });
    });
  });

  it('should expose an undefined auth on clients of interceptors without a protocol', async () => {
    const baseURL = getBaseURL();
    const effectClientAuthPromise = createPromiseWithResolvers<unknown>();

    await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (interceptor) => {
      await interceptor.connection().effect((client) => {
        effectClientAuthPromise.resolve(client.auth);
      });

      await usingWebSocketClient<ChatSchema, '/'>(baseURL, async () => {
        expect(await effectClientAuthPromise).toBeUndefined();
        expect(interceptor.clients[0].auth).toBeUndefined();
      });
    });
  });

  it('should accept connections without handlers after started and after cleared', async () => {
    const baseURL = getBaseURL();

    await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (interceptor) => {
      const message = JSON.stringify({ type: 'server', text: 'welcome' } satisfies ChatMessage);

      await usingWebSocketClient<ChatSchema, '/'>(baseURL, async (client) => {
        await waitFor(() => {
          expect(interceptor.clients).toHaveLength(1);
        });

        const messagePromise = waitForWebSocketClientMessage(client);
        interceptor.server.send(message);
        await expect(messagePromise).resolves.toBe(message);
      });

      await interceptor.clear();

      await usingWebSocketClient<ChatSchema, '/'>(baseURL, async (client) => {
        await waitFor(() => {
          expect(interceptor.clients).toHaveLength(1);
        });

        const messagePromise = waitForWebSocketClientMessage(client);
        interceptor.server.send(message);
        await expect(messagePromise).resolves.toBe(message);
      });
    });
  });

  // No WebSocket counterpart for "should support rejecting HEAD requests": WebSocket connections have no HTTP methods.

  // Remote interceptors refuse handshakes through a real server, and Node 22 dispatches only `error` for a refused
  // handshake, without a `close` event to assert.
  if (type === 'local') {
    it('should close rejected connections with an abnormal closure code', async () => {
      const baseURL = getBaseURL();

      await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (interceptor) => {
        interceptor.connection().respond({ action: 'reject' });

        const socket = new WebSocket(baseURL);

        const closeEvent = await new Promise<CloseEvent>((resolve) => {
          socket.addEventListener('close', resolve, { once: true });
        });

        expect(closeEvent.code).toBe(WEB_SOCKET_CLOSE_CODES.ABNORMAL_CLOSURE);
      });
    });
  }

  it('should share connections with the same base URL between running interceptors', async () => {
    const baseURL = getBaseURL();

    await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (firstInterceptor) => {
      await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (secondInterceptor) => {
        await usingWebSocketClient<ChatSchema, '/'>(baseURL, async (client) => {
          await waitFor(() => {
            expect(firstInterceptor.clients).toHaveLength(1);
            expect(secondInterceptor.clients).toHaveLength(1);
          });

          const messages = collectWebSocketClientMessages(client);

          const firstMessage = JSON.stringify({ type: 'server', text: 'first' } satisfies ChatMessage);
          const secondMessage = JSON.stringify({ type: 'server', text: 'second' } satisfies ChatMessage);
          firstInterceptor.server.send(firstMessage);
          secondInterceptor.server.send(secondMessage);

          await waitFor(() => {
            expect(messages).toHaveLength(2);
          });
          expect(messages).toEqual(expect.arrayContaining([firstMessage, secondMessage]));
        });
      });
    });
  });

  it('should route new connections to the previous interceptor after the last started one stops', async () => {
    const baseURL = getBaseURL();

    await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (firstInterceptor) => {
      await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (secondInterceptor) => {
        await promiseIfRemote(firstInterceptor.message().respond({ type: 'server', text: 'first' }), firstInterceptor);
        await promiseIfRemote(
          secondInterceptor.message().respond({ type: 'server', text: 'second' }),
          secondInterceptor,
        );

        await secondInterceptor.stop();

        await usingWebSocketClient<ChatSchema, '/'>(baseURL, async (client) => {
          await waitFor(() => {
            expect(firstInterceptor.clients).toHaveLength(1);
          });

          const messagePromise = waitForWebSocketClientMessage(client);
          client.send(JSON.stringify({ type: 'server', text: 'ping' } satisfies ChatMessage));

          await expect(messagePromise).resolves.toBe(
            JSON.stringify({ type: 'server', text: 'first' } satisfies ChatMessage),
          );
        });
      });
    });
  });

  it.each([
    { firstSuffix: '', lastSuffix: '/', label: 'last with a trailing slash' },
    { firstSuffix: '/', lastSuffix: '', label: 'last without a trailing slash' },
  ])(
    'should handle messages with the last started interceptor if base URLs differ by a trailing slash ($label)',
    async ({ firstSuffix, lastSuffix }) => {
      const baseURL = `${getBaseURL()}/path`;

      await usingWebSocketInterceptor<ChatSchema>(
        { type, baseURL: `${baseURL}${firstSuffix}` },
        async (firstInterceptor) => {
          await usingWebSocketInterceptor<ChatSchema>(
            { type, baseURL: `${baseURL}${lastSuffix}` },
            async (lastInterceptor) => {
              await promiseIfRemote(
                firstInterceptor.message().respond({ type: 'server', text: 'first' }),
                firstInterceptor,
              );
              await promiseIfRemote(
                lastInterceptor.message().respond({ type: 'server', text: 'last' }),
                lastInterceptor,
              );

              // Only a URL with the trailing slash starts with both base URLs.
              await usingWebSocketClient<ChatSchema, '/'>(`${baseURL}/`, async (client) => {
                await waitFor(() => {
                  expect(firstInterceptor.clients).toHaveLength(1);
                  expect(lastInterceptor.clients).toHaveLength(1);
                });

                const messagePromise = waitForWebSocketClientMessage(client);
                client.send(JSON.stringify({ type: 'server', text: 'ping' } satisfies ChatMessage));

                await expect(messagePromise).resolves.toBe(
                  JSON.stringify({ type: 'server', text: 'last' } satisfies ChatMessage),
                );
              });
            },
          );
        },
      );
    },
  );

  it('should list one client per connection if started while the last running interceptor stops', async () => {
    const baseURL = getBaseURL();

    await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (stoppingInterceptor) => {
      // Local interceptors share their MSW worker, which restores its earlier handlers once no other interceptor uses it.
      await usingHttpInterceptor({ type, baseURL: baseURL.replace(/^ws/, 'http') }, async (httpInterceptor) => {
        await httpInterceptor.stop();
      });

      await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, { start: false }, async (startingInterceptor) => {
        await Promise.all([stoppingInterceptor.stop(), startingInterceptor.start()]);

        await usingWebSocketClient<ChatSchema, '/'>(baseURL, async () => {
          await waitFor(() => {
            expect(startingInterceptor.clients).toHaveLength(1);
          });
        });
      });
    });
  });

  it('should not share connections with interceptors started after they open', async () => {
    const baseURL = getBaseURL();

    await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (firstInterceptor) => {
      await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, { start: false }, async (secondInterceptor) => {
        await promiseIfRemote(firstInterceptor.message().respond({ type: 'server', text: 'first' }), firstInterceptor);

        await usingWebSocketClient<ChatSchema, '/'>(baseURL, async (client) => {
          await waitFor(() => {
            expect(firstInterceptor.clients).toHaveLength(1);
          });

          await secondInterceptor.start();

          const secondEffect = vi.fn();
          await promiseIfRemote(
            secondInterceptor.message().effect(secondEffect).respond({ type: 'server', text: 'second' }),
            secondInterceptor,
          );

          const messagePromise = waitForWebSocketClientMessage(client);
          client.send(JSON.stringify({ type: 'server', text: 'ping' } satisfies ChatMessage));

          await expect(messagePromise).resolves.toBe(
            JSON.stringify({ type: 'server', text: 'first' } satisfies ChatMessage),
          );

          expect(secondInterceptor.clients).toHaveLength(0);
          expect(secondEffect).not.toHaveBeenCalled();
        });
      });
    });
  });

  it.each([
    {
      action: 'cleared',
      release: (interceptor: WebSocketInterceptor<ChatSchema>) => promiseIfRemote(interceptor.clear(), { type }),
    },
    {
      action: 'stopped',
      release: (interceptor: WebSocketInterceptor<ChatSchema>) => interceptor.stop(),
    },
  ])(
    'should not send messages from clients of an interceptor $action while another one shares their connection',
    async ({ release }) => {
      const baseURL = getBaseURL();

      await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (firstInterceptor) => {
        await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (secondInterceptor) => {
          await usingWebSocketClient<ChatSchema, '/'>(baseURL, async (client) => {
            await waitFor(() => {
              expect(firstInterceptor.clients).toHaveLength(1);
              expect(secondInterceptor.clients).toHaveLength(1);
            });

            const releasedClient = secondInterceptor.clients[0];

            await release(secondInterceptor);

            expect(secondInterceptor.clients).toHaveLength(0);
            expect(client.readyState).toBe(WebSocketClient.OPEN);

            const messages = collectWebSocketClientMessages(client);

            const releasedMessage = JSON.stringify({ type: 'server', text: 'released' } satisfies ChatMessage);
            const probeMessage = JSON.stringify({ type: 'server', text: 'probe' } satisfies ChatMessage);

            releasedClient.send(releasedMessage);

            // Messages on a socket are delivered in order, so the probe arriving first means that the released client
            // sent nothing.
            firstInterceptor.clients[0].send(probeMessage);

            await waitFor(() => {
              expect(messages).toContain(probeMessage);
            });
            expect(messages).toEqual([probeMessage]);
          });
        });
      });
    },
  );

  it.each([
    { initialBinaryType: 'arraybuffer', binaryType: 'blob', receivedMessageType: Blob },
    { initialBinaryType: 'blob', binaryType: 'arraybuffer', receivedMessageType: ArrayBuffer },
  ] as const)(
    'should deliver immediate connection effect messages as the $binaryType binary type set when clients open',
    async ({ initialBinaryType, binaryType, receivedMessageType }) => {
      const baseURL = getBaseURL();

      await usingWebSocketInterceptor<BinaryMessage>({ type, baseURL }, async (interceptor) => {
        await promiseIfRemote(
          interceptor.connection().effect((connectedClient) => connectedClient.send(createBinaryMessage(0x00, 0xff))),
          interceptor,
        );

        // A `WebSocketClient` exposes its socket only after opening, so its open listeners cannot change the binary type
        // of the socket.
        const socket = new WebSocket(baseURL);
        socket.binaryType = initialBinaryType;

        socket.addEventListener(
          'open',
          () => {
            socket.binaryType = binaryType;
          },
          { once: true },
        );

        const receivedMessage = new Promise<Blob | ArrayBuffer>((resolve) => {
          socket.addEventListener('message', (event: MessageEvent<Blob | ArrayBuffer>) => resolve(event.data), {
            once: true,
          });
        });

        try {
          const message = await receivedMessage;
          expect(message).toBeInstanceOf(receivedMessageType);
          expect(await readBytes(message)).toEqual([0x00, 0xff]);
        } finally {
          const closePromise = new Promise((resolve) => {
            socket.addEventListener('close', resolve, { once: true });
          });
          socket.close();
          await closePromise;
        }
      });
    },
  );

  it('should close clients with a code and reason', async () => {
    const baseURL = getBaseURL();

    await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (interceptor) => {
      await usingWebSocketClient<ChatSchema, '/'>(baseURL, async (client) => {
        await waitFor(() => {
          expect(interceptor.clients).toHaveLength(1);
        });

        const closeEventPromise = waitForWebSocketClientClose(client);

        const closeCode = 4000;
        const closeReason = 'Closed by the interceptor.';

        interceptor.clients[0].close(closeCode, closeReason);

        const closeEvent = await closeEventPromise;
        expect(closeEvent.code).toBe(closeCode);
        expect(closeEvent.reason).toBe(closeReason);

        await waitFor(() => {
          expect(interceptor.clients).toHaveLength(0);
        });
      });
    });
  });

  it('should close clients with no status code if no code is provided', async () => {
    const baseURL = getBaseURL();

    await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (interceptor) => {
      await usingWebSocketClient<ChatSchema, '/'>(baseURL, async (client) => {
        await waitFor(() => {
          expect(interceptor.clients).toHaveLength(1);
        });

        const closeEventPromise = waitForWebSocketClientClose(client);
        interceptor.clients[0].close();

        const closeEvent = await closeEventPromise;
        expect(closeEvent.code).toBe(WEB_SOCKET_CLOSE_CODES.NO_STATUS_RECEIVED);
        expect(closeEvent.reason).toBe('');

        await waitFor(() => {
          expect(interceptor.clients).toHaveLength(0);
        });
      });
    });
  });

  it('should deliver earlier server messages before closing clients', async () => {
    const baseURL = getBaseURL();

    await usingWebSocketInterceptor<BinaryOrTextMessage>({ type, baseURL }, async (interceptor) => {
      await usingWebSocketClient<BinaryOrTextMessage>(baseURL, async (client) => {
        await waitFor(() => {
          expect(interceptor.clients).toHaveLength(1);
        });

        const messages = collectWebSocketClientMessages(client);
        const closeEventPromise = waitForWebSocketClientClose(client);

        interceptor.clients[0].send(new Blob([createBinaryMessage(0x00, 0xff)]));

        const closeCode = 1000;
        interceptor.clients[0].close(closeCode);

        const closeEvent = await closeEventPromise;
        expect(closeEvent.code).toBe(closeCode);
        expect(messages).toHaveLength(1);
        expect(await readBytes(messages[0] as Blob | ArrayBuffer)).toEqual([0x00, 0xff]);
      });
    });
  });

  it('should intercept client messages sent right before the client closes', async () => {
    const baseURL = getBaseURL();

    await usingWebSocketInterceptor<BinaryOrTextMessage>(
      { type, baseURL, messageSaving: { enabled: true } },
      async (interceptor) => {
        const handler = await interceptor.message().times(1);

        await usingWebSocketClient<BinaryOrTextMessage>(baseURL, async (client) => {
          // Node's native WebSocket drops a Blob sent right before closing, so the message is an ArrayBuffer.
          client.send(createBinaryMessage(0x00, 0xff));
          await client.close();
        });

        await waitFor(() => {
          expect(handler.messages).toHaveLength(1);
        });

        expect(await readBytes(handler.messages[0].data as Blob | ArrayBuffer)).toEqual([0x00, 0xff]);
      },
    );
  });

  it('should remove closed clients from every interceptor holding them', async () => {
    const baseURL = getBaseURL();

    await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (firstInterceptor) => {
      await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (secondInterceptor) => {
        await usingWebSocketClient<ChatSchema, '/'>(baseURL, async (client) => {
          await waitFor(() => {
            expect(firstInterceptor.clients).toHaveLength(1);
            expect(secondInterceptor.clients).toHaveLength(1);
          });

          const closeEventPromise = waitForWebSocketClientClose(client);

          const closeCode = 1000;
          firstInterceptor.clients[0].close(closeCode);

          expect((await closeEventPromise).code).toBe(closeCode);

          await waitFor(() => {
            expect(firstInterceptor.clients).toHaveLength(0);
            expect(secondInterceptor.clients).toHaveLength(0);
          });
        });
      });
    });
  });

  it('should allow a connection effect to close its client immediately', async () => {
    const baseURL = getBaseURL();

    await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (interceptor) => {
      const client = new WebSocketClient<ChatSchema, '/'>(baseURL);
      const closeEventPromise = waitForWebSocketClientClose(client);

      const closeCode = 4000;
      const closeReason = 'Rejected.';

      await promiseIfRemote(
        interceptor.connection().effect((client) => client.close(closeCode, closeReason)),
        interceptor,
      );

      try {
        await client.open();

        const closeEvent = await closeEventPromise;
        expect(closeEvent.code).toBe(closeCode);
        expect(closeEvent.reason).toBe(closeReason);

        await waitFor(() => {
          expect(interceptor.clients).toHaveLength(0);
        });
      } finally {
        await client.close();
      }
    });
  });

  it.each([
    { code: 3000.5, expectedCode: 3000 },
    { code: 3001.5, expectedCode: 3002 },
    { code: 999.6, expectedCode: 1000 },
    { code: 4999.4, expectedCode: 4999 },
  ])('should close clients with code $code rounded to $expectedCode', async ({ code, expectedCode }) => {
    const baseURL = getBaseURL();

    await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (interceptor) => {
      await usingWebSocketClient<ChatSchema, '/'>(baseURL, async (client) => {
        await waitFor(() => {
          expect(interceptor.clients).toHaveLength(1);
        });

        const closeEventPromise = waitForWebSocketClientClose(client);

        const closeReason = 'Rounded.';
        interceptor.clients[0].close(code, closeReason);

        const closeEvent = await closeEventPromise;
        expect(closeEvent.code).toBe(expectedCode);
        expect(closeEvent.reason).toBe(closeReason);
      });
    });
  });

  // Codes are clamped to 0 through 65535 and rounded with ties to even before being checked.
  it.each([999, 1001, 1005, 2999, 5000, 999.4, 4999.5, Number.NaN, -1, Number.POSITIVE_INFINITY])(
    'should throw an error when closing clients with an invalid code (%s)',
    async (code) => {
      const baseURL = getBaseURL();

      await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (interceptor) => {
        await usingWebSocketClient<ChatSchema, '/'>(baseURL, async (client) => {
          await waitFor(() => {
            expect(interceptor.clients).toHaveLength(1);
          });

          expect(() => interceptor.clients[0].close(code)).toThrow(
            expect.objectContaining({ name: 'InvalidAccessError', constructor: DOMException }),
          );

          expect(interceptor.clients).toHaveLength(1);
          expect(client.readyState).toBe(WebSocketClient.OPEN);
        });
      });
    },
  );

  it(`should throw an error when closing clients with a reason longer than ${MAX_CLOSE_REASON_BYTE_LENGTH} bytes`, async () => {
    const baseURL = getBaseURL();

    await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (interceptor) => {
      await usingWebSocketClient<ChatSchema, '/'>(baseURL, async (client) => {
        await waitFor(() => {
          expect(interceptor.clients).toHaveLength(1);
        });

        // 62 two-byte characters, so the reason is short enough in characters but not in UTF-8 bytes.
        const reason = 'é'.repeat(62);
        expect(new TextEncoder().encode(reason).byteLength).toBeGreaterThan(MAX_CLOSE_REASON_BYTE_LENGTH);

        expect(() => interceptor.clients[0].close(1000, reason)).toThrow(
          expect.objectContaining({ name: 'SyntaxError', constructor: DOMException }),
        );

        expect(interceptor.clients).toHaveLength(1);
        expect(client.readyState).toBe(WebSocketClient.OPEN);
      });
    });
  });

  it('should not affect other clients when closing a client already closed', async () => {
    const baseURL = getBaseURL();

    await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (interceptor) => {
      await usingWebSocketClient<ChatSchema, '/'>(baseURL, async (closedClient) => {
        await usingWebSocketClient<ChatSchema, '/'>(baseURL, async (openClient) => {
          await waitFor(() => {
            expect(interceptor.clients).toHaveLength(2);
          });

          const [closedClientHandle, openClientHandle] = interceptor.clients;

          const closeEventPromise = waitForWebSocketClientClose(closedClient);
          closedClientHandle.close(4000, 'First close.');
          closedClientHandle.close(4001, 'Second close.');

          const closeEvent = await closeEventPromise;
          expect(closeEvent.code).toBe(4000);
          expect(closeEvent.reason).toBe('First close.');

          await waitFor(() => {
            expect(interceptor.clients).toEqual([openClientHandle]);
          });

          closedClientHandle.close(4002, 'Third close.');

          const messages = collectWebSocketClientMessages(openClient);
          const marker = JSON.stringify({ type: 'server', text: 'marker' } satisfies ChatMessage);
          interceptor.server.send(marker);

          await waitFor(() => {
            expect(messages).toEqual([marker]);
          });
          expect(openClient.readyState).toBe(WebSocketClient.OPEN);
          expect(interceptor.clients).toEqual([openClientHandle]);
        });
      });
    });
  });

  it.each([
    {
      action: 'clearing',
      release: async (interceptor: WebSocketInterceptor<ChatSchema>) => {
        await interceptor.clear();
      },
    },
    {
      action: 'restarting',
      release: async (interceptor: WebSocketInterceptor<ChatSchema>) => {
        await interceptor.stop();
        await interceptor.start();
      },
    },
  ])('should not affect other clients when closing a client after $action the interceptor', async ({ release }) => {
    const baseURL = getBaseURL();

    await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (interceptor) => {
      await usingWebSocketClient<ChatSchema, '/'>(baseURL, async (releasedClient) => {
        await waitFor(() => {
          expect(interceptor.clients).toHaveLength(1);
        });

        const releasedClientHandle = interceptor.clients[0];

        const closeEventPromise = waitForWebSocketClientClose(releasedClient);
        await release(interceptor);
        await closeEventPromise;

        await usingWebSocketClient<ChatSchema, '/'>(baseURL, async (openClient) => {
          await waitFor(() => {
            expect(interceptor.clients).toHaveLength(1);
          });

          const openClientHandle = interceptor.clients[0];

          releasedClientHandle.close(4000, 'Released close.');

          const messages = collectWebSocketClientMessages(openClient);
          const marker = JSON.stringify({ type: 'server', text: 'marker' } satisfies ChatMessage);
          interceptor.server.send(marker);

          await waitFor(() => {
            expect(messages).toEqual([marker]);
          });
          expect(openClient.readyState).toBe(WebSocketClient.OPEN);
          expect(interceptor.clients).toEqual([openClientHandle]);
        });
      });
    });
  });

  describe('Connection handlers', () => {
    it('should not deliver server messages sent while a connection is being decided', async () => {
      const baseURL = getBaseURL();

      const restrictionStartedPromise = createPromiseWithResolvers<void>();
      const restrictionReleasedPromise = createPromiseWithResolvers<void>();

      await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (interceptor) => {
        await promiseIfRemote(
          interceptor.connection().with(async () => {
            restrictionStartedPromise.resolve();
            await restrictionReleasedPromise;
            return true;
          }),
          interceptor,
        );

        const client = new WebSocketClient<ChatSchema, '/'>(baseURL);
        const receivedMessages = collectWebSocketClientMessages(client);

        try {
          const openPromise = client.open();
          await restrictionStartedPromise;

          interceptor.server.send(JSON.stringify({ type: 'server', text: 'deciding' } satisfies ChatMessage));
          restrictionReleasedPromise.resolve();

          await openPromise;

          await waitFor(() => {
            expect(interceptor.clients).toHaveLength(1);
          });

          // Messages on a socket are delivered in order, so this message being the first one received means that the
          // message sent during the decision did not reach the client.
          const acceptedMessage = JSON.stringify({ type: 'server', text: 'accepted' } satisfies ChatMessage);
          interceptor.server.send(acceptedMessage);

          await waitFor(() => {
            expect(receivedMessages).toEqual([acceptedMessage]);
          });
        } finally {
          await client.close();
        }
      });
    });

    it('should deliver server messages sent by connection effects', async () => {
      const baseURL = getBaseURL();

      await usingWebSocketInterceptor<ChatSchema>({ type, baseURL }, async (interceptor) => {
        const message = JSON.stringify({ type: 'server', text: 'welcome' } satisfies ChatMessage);

        await promiseIfRemote(
          interceptor.connection().effect(() => {
            interceptor.server.send(message);
          }),
          interceptor,
        );

        const client = new WebSocketClient<ChatSchema, '/'>(baseURL);
        const receivedMessages = collectWebSocketClientMessages(client);

        try {
          await client.open();

          await waitFor(() => {
            expect(receivedMessages).toEqual([message]);
          });
        } finally {
          await client.close();
        }
      });
    });

    it('should not accept connections closed by the client while being decided', async () => {
      const baseURL = getBaseURL();

      const restrictionStartedPromise = createPromiseWithResolvers<void>();
      const restrictionReleasedPromise = createPromiseWithResolvers<void>();
      const effect = vi.fn();

      await usingWebSocketInterceptor<ChatSchema>(
        { type, baseURL, connectionSaving: { enabled: true } },
        async (interceptor) => {
          const handler = await promiseIfRemote(
            interceptor
              .connection('/decided')
              .with(async () => {
                restrictionStartedPromise.resolve();
                await restrictionReleasedPromise;
                return true;
              })
              .effect(effect),
            interceptor,
          );

          const socket = new WebSocket(`${baseURL}/decided`);

          // Some runtimes, such as Node 22, dispatch only `error` when a connecting socket is closed.
          const settledPromise = new Promise<void>((resolve) => {
            socket.addEventListener('close', () => resolve(), { once: true });
            socket.addEventListener('error', () => resolve(), { once: true });
          });

          await restrictionStartedPromise;

          socket.close();
          await settledPromise;

          // A remote worker learns about the close through the server, and a later connection reaching the worker means
          // that the server already processed it.
          await expectWebSocketConnectionToOpen(baseURL);

          restrictionReleasedPromise.resolve();

          await waitFor(() => {
            expect(handler.connections).toHaveLength(1);
            expect(interceptor.clients).toHaveLength(0);
          });

          expect(effect).not.toHaveBeenCalled();
        },
      );
    });

    it('should not apply the unhandled connection strategy to connections closed by the client while a connection handler decides them', async () => {
      const baseURL = getBaseURL();

      const restrictionStartedPromise = createPromiseWithResolvers<void>();
      const restrictionReleasedPromise = createPromiseWithResolvers<void>();

      const onUnhandledConnection = vi.fn<UnhandledConnectionStrategy.DeclarationFactory>(() => ({ action: 'accept' }));

      await usingWebSocketInterceptor<ChatSchema>({ type, baseURL, onUnhandledConnection }, async (interceptor) => {
        await promiseIfRemote(
          interceptor.connection('/decided').with(async () => {
            restrictionStartedPromise.resolve();
            await restrictionReleasedPromise;
            return false;
          }),
          interceptor,
        );

        const socket = new WebSocket(`${baseURL}/decided`);

        // Some runtimes, such as Node 22, dispatch only `error` when a connecting socket is closed.
        const settledPromise = new Promise<void>((resolve) => {
          socket.addEventListener('close', () => resolve(), { once: true });
          socket.addEventListener('error', () => resolve(), { once: true });
        });

        await restrictionStartedPromise;

        socket.close();
        await settledPromise;

        // A remote worker learns about the close through the server, and a later connection reaching the worker means
        // that the server already processed it.
        await expectWebSocketConnectionToOpen(baseURL);

        restrictionReleasedPromise.resolve();

        // The closed connection finishes being decided before the next one opens.
        await expectWebSocketConnectionToOpen(`${baseURL}/other`);

        expect(onUnhandledConnection).toHaveBeenCalledTimes(2);
        expect(onUnhandledConnection).not.toHaveBeenCalledWith(expect.objectContaining({ url: `${baseURL}/decided` }));
      });
    });

    it('should not log connections closed by the client while their unhandled connection strategy is being decided', async () => {
      const baseURL = getBaseURL();

      const decisionStartedPromise = createPromiseWithResolvers<void>();
      const decisionReleasedPromise = createPromiseWithResolvers<void>();

      const onUnhandledConnection = vi
        .fn<UnhandledConnectionStrategy.DeclarationFactory>(() => ({ action: 'accept' }))
        .mockImplementationOnce(async () => {
          decisionStartedPromise.resolve();
          await decisionReleasedPromise;
          return { action: 'reject', log: true };
        });

      await usingWebSocketInterceptor<ChatSchema>({ type, baseURL, onUnhandledConnection }, async () => {
        await usingIgnoredConsole(['warn', 'error'], async (console) => {
          const socket = new WebSocket(`${baseURL}/decided`);

          // Some runtimes, such as Node 22, dispatch only `error` when a connecting socket is closed.
          const settledPromise = new Promise<void>((resolve) => {
            socket.addEventListener('close', () => resolve(), { once: true });
            socket.addEventListener('error', () => resolve(), { once: true });
          });

          await decisionStartedPromise;

          socket.close();
          await settledPromise;

          // A remote worker learns about the close through the server, and a later connection reaching the worker means
          // that the server already processed it.
          await expectWebSocketConnectionToOpen(baseURL);

          decisionReleasedPromise.resolve();

          // The closed connection finishes being decided before the next one opens.
          await expectWebSocketConnectionToOpen(`${baseURL}/other`);

          expect(onUnhandledConnection).toHaveBeenCalledTimes(3);
          expect(console.warn).not.toHaveBeenCalled();
          expect(console.error).not.toHaveBeenCalled();
        });
      });
    });
  });
}
