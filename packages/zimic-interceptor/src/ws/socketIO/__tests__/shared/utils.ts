import type { ManagerOptions, NodeXHR, WebSocket as SocketIOWebSocketTransport, XHR } from 'socket.io-client';
import { PacketType } from 'socket.io-parser';

import { createHttpInterceptor } from '@/http/interceptor/factory';
import { LocalHttpInterceptor, RemoteHttpInterceptor } from '@/http/interceptor/types/public';
import { usingWebSocketInterceptor } from '@tests/utils/interceptors';

import type { WebSocketInterceptorOptions, WebSocketInterceptorType } from '../../../interceptor/types/options';
import type {
  LocalWebSocketInterceptor,
  RemoteWebSocketInterceptor,
  WebSocketInterceptor,
} from '../../../interceptor/types/public';
import { ENGINE_IO_MESSAGE_PACKET_PREFIX } from '../../constants';
import { createSocketIOProtocol } from '../../factory';
import type { SocketIOMessage } from '../../types/messages';
import type { SocketIOProtocolOptions } from '../../types/options';
import type { SocketIOPollingSchema } from '../../types/polling';
import type { SocketIOSchema } from '../../types/schema';

export type AnySchema = SocketIOSchema;

export type AnySocketIOInterceptor = LocalWebSocketInterceptor<AnySchema> | RemoteWebSocketInterceptor<AnySchema>;

export type SocketIOTestInterceptor = Pick<WebSocketInterceptor<AnySchema>, 'clear' | 'stop'>;

export type SocketIOTestSavingOptions = Pick<
  WebSocketInterceptorOptions<AnySchema>,
  'messageSaving' | 'connectionSaving'
>;

export interface SharedSocketIOProtocolTestsOptions {
  type: WebSocketInterceptorType;
  getBaseURL: () => string;
  PollingTransport: typeof NodeXHR | typeof XHR;
  WebSocketTransport: typeof SocketIOWebSocketTransport;
}

// Interceptor base URLs end with the Socket.IO path, the `path` option of clients.
export function getSocketIOBaseURL(serverBaseURL: string) {
  return `${serverBaseURL}/socket.io`;
}

export function createSocketIOPollingInterceptor(
  type: WebSocketInterceptorType,
  baseURL: string,
  auth?: { token: string },
) {
  return createHttpInterceptor<SocketIOPollingSchema>({
    type,
    baseURL: baseURL.replace(/^ws/, 'http'),
    auth,
    requestSaving: { enabled: false },
  });
}

export type SocketIOPollingInterceptor =
  LocalHttpInterceptor<SocketIOPollingSchema> | RemoteHttpInterceptor<SocketIOPollingSchema>;

interface SocketIOTestContext {
  type: WebSocketInterceptorType;
  baseURL: string;
  polling: SocketIOPollingInterceptor;
}

export function createSocketIOInterceptorOptions<Message extends SocketIOMessage = SocketIOMessage>(
  context: SocketIOTestContext,
  protocolOptions: SocketIOProtocolOptions = {},
  savingOptions: SocketIOTestSavingOptions = {},
) {
  const { type, baseURL, polling } = context;

  return {
    type,
    baseURL,
    ...savingOptions,
    protocol: createSocketIOProtocol<Message>({ polling, ...protocolOptions }),
  };
}

export const NAMESPACE_CONNECT_PACKET = `${ENGINE_IO_MESSAGE_PACKET_PREFIX}${PacketType.CONNECT}`;
export const NAMESPACE_DISCONNECT_PACKET = `${ENGINE_IO_MESSAGE_PACKET_PREFIX}${PacketType.DISCONNECT}`;

export function getPollingURL(baseURL: string) {
  return `${baseURL.replace(/^ws/, 'http')}/?EIO=4&transport=polling`;
}

export function getPollingSessionURL(baseURL: string, sessionId: string | undefined) {
  return `${getPollingURL(baseURL)}&sid=${sessionId}`;
}

export async function openPollingSession(baseURL: string) {
  const openResponse = await fetch(getPollingURL(baseURL));
  const openPacket = await openResponse.text();
  const { sid: id } = JSON.parse(openPacket.slice(1)) as { sid: string };

  return { id, url: getPollingSessionURL(baseURL, id) };
}

// Either poll may reach the session first. An overlapping poll answered with an error shows that the other is pending.
export async function startPendingPoll(sessionURL: string) {
  const polls = [fetch(sessionURL), fetch(sessionURL)];
  const overlappingPoll = await Promise.race(polls);

  const pollPromise = Promise.all(polls).then((responses) => {
    return responses.find((response) => response !== overlappingPoll)!;
  });

  return { overlappingPoll, pollPromise };
}

export async function usingUpgradingWebSocket(
  baseURL: string,
  sessionId: string | undefined,
  callback: (socket: WebSocket) => Promise<void>,
) {
  const socket = new WebSocket(`${baseURL}/?EIO=4&transport=websocket&sid=${sessionId}`);

  try {
    await new Promise<void>((resolve) => {
      socket.addEventListener('open', () => resolve(), { once: true });
    });

    await callback(socket);
  } finally {
    socket.close();
  }
}

export function waitForWebSocketMessage(socket: WebSocket) {
  return new Promise<unknown>((resolve) => {
    socket.addEventListener('message', (event) => resolve(event.data), { once: true });
  });
}

export async function usingSocketIONamespaceInterceptors(
  context: SocketIOTestContext,
  savingOptions: SocketIOTestSavingOptions,
  callback: (rootInterceptor: AnySocketIOInterceptor, adminInterceptor: AnySocketIOInterceptor) => Promise<void>,
) {
  await usingWebSocketInterceptor<AnySchema>(
    createSocketIOInterceptorOptions(context, {}, savingOptions),
    async (rootInterceptor) => {
      await usingWebSocketInterceptor<AnySchema>(
        createSocketIOInterceptorOptions(context, { namespace: '/admin' }, savingOptions),
        async (adminInterceptor) => {
          await callback(rootInterceptor, adminInterceptor);
        },
      );
    },
  );
}

export async function usingSharedSocketIONamespaceInterceptors(
  context: SocketIOTestContext,
  savingOptions: SocketIOTestSavingOptions,
  callback: (olderInterceptor: AnySocketIOInterceptor, newerInterceptor: AnySocketIOInterceptor) => Promise<void>,
) {
  await usingWebSocketInterceptor<AnySchema>(
    createSocketIOInterceptorOptions(context, {}, savingOptions),
    async (olderInterceptor) => {
      await usingWebSocketInterceptor<AnySchema>(
        createSocketIOInterceptorOptions(context, {}, savingOptions),
        async (newerInterceptor) => {
          await callback(olderInterceptor, newerInterceptor);
        },
      );
    },
  );
}

export function getSocketIOTransportCases(options: SharedSocketIOProtocolTestsOptions) {
  const { type, PollingTransport, WebSocketTransport } = options;

  const transportCases: { transportName: string; transports: ManagerOptions['transports'] }[] = [
    { transportName: 'polling', transports: [PollingTransport] },
  ];

  // Local interceptors serve Socket.IO over polling only.
  if (type === 'remote') {
    transportCases.push(
      { transportName: 'websocket', transports: [WebSocketTransport] },
      { transportName: 'polling with upgrade', transports: [PollingTransport, WebSocketTransport] },
    );
  }

  return transportCases;
}
