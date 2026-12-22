import { HttpSchema, HttpMethod } from '@zimic/http';
import { createPromiseWithResolvers } from '@zimic/utils/data';
import { PossiblePromise } from '@zimic/utils/types';
import { joinURL } from '@zimic/utils/url';
import { WebSocketSchema } from '@zimic/ws';
import type ClientSocket from 'isomorphic-ws';
import { expect, inject, vi } from 'vitest';

import { createHttpInterceptor } from '@/http';
import LocalHttpInterceptor from '@/http/interceptor/LocalHttpInterceptor';
import RemoteHttpInterceptor from '@/http/interceptor/RemoteHttpInterceptor';
import {
  HttpInterceptorOptions,
  HttpInterceptorPlatform,
  HttpInterceptorType,
  LocalHttpInterceptorOptions,
  RemoteHttpInterceptorOptions,
} from '@/http/interceptor/types/options';
import { HttpInterceptor } from '@/http/interceptor/types/public';
import { createHttpInterceptorWorker } from '@/http/interceptorWorker/factory';
import LocalHttpInterceptorWorker from '@/http/interceptorWorker/LocalHttpInterceptorWorker';
import RemoteHttpInterceptorWorker from '@/http/interceptorWorker/RemoteHttpInterceptorWorker';
import {
  LocalHttpInterceptorWorkerOptions,
  RemoteHttpInterceptorWorkerOptions,
} from '@/http/interceptorWorker/types/options';
import InterceptorServer from '@/server/InterceptorServer';
import { InterceptorServerWebSocketSchema } from '@/server/types/schema';
import { WebSocketChannel, WebSocketEventMessage } from '@/utils/webSocket/types';
import WebSocketClient from '@/utils/webSocket/WebSocketClient';
import { createWebSocketInterceptor } from '@/ws/interceptor/factory';
import LocalWebSocketInterceptor from '@/ws/interceptor/LocalWebSocketInterceptor';
import RemoteWebSocketInterceptor from '@/ws/interceptor/RemoteWebSocketInterceptor';
import {
  LocalWebSocketInterceptorOptions,
  RemoteWebSocketInterceptorOptions,
  WebSocketInterceptorOptions,
} from '@/ws/interceptor/types/options';
import {
  LocalWebSocketInterceptor as PublicLocalWebSocketInterceptor,
  RemoteWebSocketInterceptor as PublicRemoteWebSocketInterceptor,
  WebSocketInterceptor,
} from '@/ws/interceptor/types/public';
import { createWebSocketInterceptorWorker } from '@/ws/interceptorWorker/factory';
import LocalWebSocketInterceptorWorker from '@/ws/interceptorWorker/LocalWebSocketInterceptorWorker';
import RemoteWebSocketInterceptorWorker from '@/ws/interceptorWorker/RemoteWebSocketInterceptorWorker';
import {
  LocalWebSocketInterceptorWorkerOptions,
  RemoteWebSocketInterceptorWorkerOptions,
  WebSocketInterceptorWorkerOptions,
} from '@/ws/interceptorWorker/types/options';
import WebSocketInterceptorWorker from '@/ws/interceptorWorker/WebSocketInterceptorWorker';

export function getBrowserBaseURL(type: HttpInterceptorType) {
  if (type === 'local') {
    return inject('fallbackServer').url;
  }

  const pathPrefix = `path-${crypto.randomUUID()}`;
  return joinURL(inject('interceptorServer').url, pathPrefix);
}

export function getNodeBaseURL(type: HttpInterceptorType, server: InterceptorServer) {
  if (type === 'local') {
    return inject('fallbackServer').url;
  }

  expect(server.port).not.toBe(null);

  const pathPrefix = `path-${crypto.randomUUID()}`;
  return joinURL(`http://${server.hostname}:${server.port}`, pathPrefix);
}

export function createInternalHttpInterceptor<Schema extends HttpSchema>(
  options: LocalHttpInterceptorOptions,
): LocalHttpInterceptor<Schema>;
export function createInternalHttpInterceptor<Schema extends HttpSchema>(
  options: RemoteHttpInterceptorOptions,
): RemoteHttpInterceptor<Schema>;
export function createInternalHttpInterceptor<Schema extends HttpSchema>(
  options: HttpInterceptorOptions,
): LocalHttpInterceptor<Schema> | RemoteHttpInterceptor<Schema>;
export function createInternalHttpInterceptor<Schema extends HttpSchema>(options: HttpInterceptorOptions) {
  return createHttpInterceptor<Schema>({
    requestSaving: { enabled: true },
    onUnhandledRequest: { action: 'reject', log: false },
    ...options,
  }) satisfies HttpInterceptor<Schema> as LocalHttpInterceptor<Schema> | RemoteHttpInterceptor<Schema>;
}

export function createInternalWebSocketInterceptor<Schema extends WebSocketSchema>(
  options: LocalWebSocketInterceptorOptions<Schema>,
): LocalWebSocketInterceptor<Schema>;
export function createInternalWebSocketInterceptor<Schema extends WebSocketSchema>(
  options: RemoteWebSocketInterceptorOptions<Schema>,
): RemoteWebSocketInterceptor<Schema>;
export function createInternalWebSocketInterceptor<Schema extends WebSocketSchema>(
  options: WebSocketInterceptorOptions<Schema>,
): LocalWebSocketInterceptor<Schema> | RemoteWebSocketInterceptor<Schema>;
export function createInternalWebSocketInterceptor<Schema extends WebSocketSchema>(
  options: WebSocketInterceptorOptions<Schema>,
) {
  return createWebSocketInterceptor<Schema>({
    messageSaving: { enabled: false },
    connectionSaving: { enabled: false },
    onUnhandledMessage: { log: false },
    ...options,
  }) satisfies WebSocketInterceptor<Schema> as LocalWebSocketInterceptor<Schema> | RemoteWebSocketInterceptor<Schema>;
}

type UsingInterceptorCallback<Interceptor extends HttpInterceptor<never>> = (
  interceptor: Interceptor,
) => PossiblePromise<void>;

interface UsingInterceptorOptions {
  start?: boolean;
}

export async function usingHttpInterceptor<Schema extends HttpSchema>(
  interceptorOptions: LocalHttpInterceptorOptions,
  callback: UsingInterceptorCallback<LocalHttpInterceptor<Schema>>,
): Promise<void>;
export async function usingHttpInterceptor<Schema extends HttpSchema>(
  interceptorOptions: LocalHttpInterceptorOptions,
  options: UsingInterceptorOptions,
  callback: UsingInterceptorCallback<LocalHttpInterceptor<Schema>>,
): Promise<void>;
export async function usingHttpInterceptor<Schema extends HttpSchema>(
  interceptorOptions: RemoteHttpInterceptorOptions,
  callback: UsingInterceptorCallback<RemoteHttpInterceptor<Schema>>,
): Promise<void>;
export async function usingHttpInterceptor<Schema extends HttpSchema>(
  interceptorOptions: RemoteHttpInterceptorOptions,
  options: UsingInterceptorOptions,
  callback: UsingInterceptorCallback<RemoteHttpInterceptor<Schema>>,
): Promise<void>;
export async function usingHttpInterceptor<Schema extends HttpSchema>(
  interceptorOptions: HttpInterceptorOptions,
  callback: UsingInterceptorCallback<LocalHttpInterceptor<Schema> | RemoteHttpInterceptor<Schema>>,
): Promise<void>;
export async function usingHttpInterceptor<Schema extends HttpSchema>(
  interceptorOptions: HttpInterceptorOptions,
  options: UsingInterceptorOptions,
  callback: UsingInterceptorCallback<LocalHttpInterceptor<Schema> | RemoteHttpInterceptor<Schema>>,
): Promise<void>;
export async function usingHttpInterceptor<Schema extends HttpSchema>(
  interceptorOptions: HttpInterceptorOptions,
  callbackOrOptions:
    | UsingInterceptorCallback<LocalHttpInterceptor<Schema>>
    | UsingInterceptorCallback<RemoteHttpInterceptor<Schema>>
    | UsingInterceptorCallback<LocalHttpInterceptor<Schema> | RemoteHttpInterceptor<Schema>>
    | UsingInterceptorOptions,
  optionalCallback?:
    | UsingInterceptorCallback<LocalHttpInterceptor<Schema>>
    | UsingInterceptorCallback<RemoteHttpInterceptor<Schema>>
    | UsingInterceptorCallback<LocalHttpInterceptor<Schema> | RemoteHttpInterceptor<Schema>>,
): Promise<void> {
  const { start: shouldStartInterceptor = true } = typeof callbackOrOptions === 'function' ? {} : callbackOrOptions;
  const callback = (optionalCallback ?? callbackOrOptions) as UsingInterceptorCallback<
    LocalHttpInterceptor<Schema> | RemoteHttpInterceptor<Schema>
  >;

  const interceptor = createInternalHttpInterceptor<Schema>(interceptorOptions);

  try {
    if (shouldStartInterceptor) {
      await interceptor.start();
    }
    await callback(interceptor);
  } finally {
    await interceptor.stop();
  }
}

type UsingWebSocketInterceptorCallback<Interceptor> = (interceptor: Interceptor) => PossiblePromise<void>;

export async function usingWebSocketInterceptor<Schema extends WebSocketSchema>(
  interceptorOptions: LocalWebSocketInterceptorOptions<Schema>,
  callback: UsingWebSocketInterceptorCallback<PublicLocalWebSocketInterceptor<Schema>>,
): Promise<void>;
export async function usingWebSocketInterceptor<Schema extends WebSocketSchema>(
  interceptorOptions: LocalWebSocketInterceptorOptions<Schema>,
  options: UsingInterceptorOptions,
  callback: UsingWebSocketInterceptorCallback<PublicLocalWebSocketInterceptor<Schema>>,
): Promise<void>;
export async function usingWebSocketInterceptor<Schema extends WebSocketSchema>(
  interceptorOptions: RemoteWebSocketInterceptorOptions<Schema>,
  callback: UsingWebSocketInterceptorCallback<PublicRemoteWebSocketInterceptor<Schema>>,
): Promise<void>;
export async function usingWebSocketInterceptor<Schema extends WebSocketSchema>(
  interceptorOptions: RemoteWebSocketInterceptorOptions<Schema>,
  options: UsingInterceptorOptions,
  callback: UsingWebSocketInterceptorCallback<PublicRemoteWebSocketInterceptor<Schema>>,
): Promise<void>;
export async function usingWebSocketInterceptor<Schema extends WebSocketSchema>(
  interceptorOptions: WebSocketInterceptorOptions<Schema>,
  callback: UsingWebSocketInterceptorCallback<
    PublicLocalWebSocketInterceptor<Schema> | PublicRemoteWebSocketInterceptor<Schema>
  >,
): Promise<void>;
export async function usingWebSocketInterceptor<Schema extends WebSocketSchema>(
  interceptorOptions: WebSocketInterceptorOptions<Schema>,
  options: UsingInterceptorOptions,
  callback: UsingWebSocketInterceptorCallback<
    PublicLocalWebSocketInterceptor<Schema> | PublicRemoteWebSocketInterceptor<Schema>
  >,
): Promise<void>;
export async function usingWebSocketInterceptor<Schema extends WebSocketSchema>(
  interceptorOptions: WebSocketInterceptorOptions<Schema>,
  callbackOrOptions:
    | UsingWebSocketInterceptorCallback<PublicLocalWebSocketInterceptor<Schema>>
    | UsingWebSocketInterceptorCallback<PublicRemoteWebSocketInterceptor<Schema>>
    | UsingWebSocketInterceptorCallback<
        PublicLocalWebSocketInterceptor<Schema> | PublicRemoteWebSocketInterceptor<Schema>
      >
    | UsingInterceptorOptions,
  optionalCallback?:
    | UsingWebSocketInterceptorCallback<PublicLocalWebSocketInterceptor<Schema>>
    | UsingWebSocketInterceptorCallback<PublicRemoteWebSocketInterceptor<Schema>>
    | UsingWebSocketInterceptorCallback<
        PublicLocalWebSocketInterceptor<Schema> | PublicRemoteWebSocketInterceptor<Schema>
      >,
): Promise<void> {
  const { start: shouldStartInterceptor = true } = typeof callbackOrOptions === 'function' ? {} : callbackOrOptions;
  const callback = (optionalCallback ?? callbackOrOptions) as UsingWebSocketInterceptorCallback<
    PublicLocalWebSocketInterceptor<Schema> | PublicRemoteWebSocketInterceptor<Schema>
  >;

  const interceptor = createInternalWebSocketInterceptor<Schema>(interceptorOptions);

  try {
    if (shouldStartInterceptor) {
      await interceptor.start();
    }
    await callback(interceptor);
  } finally {
    await interceptor.stop();
  }
}

type UsingHttpWorkerCallback<Worker extends LocalHttpInterceptorWorker | RemoteHttpInterceptorWorker> = (
  worker: Worker,
) => PossiblePromise<void>;

interface UsingWorkerOptions {
  start?: boolean;
}

export async function usingHttpInterceptorWorker(
  workerOptions: LocalHttpInterceptorWorkerOptions,
  callback: UsingHttpWorkerCallback<LocalHttpInterceptorWorker>,
): Promise<void>;
export async function usingHttpInterceptorWorker(
  workerOptions: LocalHttpInterceptorWorkerOptions,
  options: UsingWorkerOptions,
  callback: UsingHttpWorkerCallback<LocalHttpInterceptorWorker>,
): Promise<void>;
export async function usingHttpInterceptorWorker(
  workerOptions: RemoteHttpInterceptorWorkerOptions,
  callback: UsingHttpWorkerCallback<RemoteHttpInterceptorWorker>,
): Promise<void>;
export async function usingHttpInterceptorWorker(
  workerOptions: RemoteHttpInterceptorWorkerOptions,
  options: UsingWorkerOptions,
  callback: UsingHttpWorkerCallback<RemoteHttpInterceptorWorker>,
): Promise<void>;
export async function usingHttpInterceptorWorker(
  workerOptions: LocalHttpInterceptorWorkerOptions | RemoteHttpInterceptorWorkerOptions,
  callback: UsingHttpWorkerCallback<LocalHttpInterceptorWorker | RemoteHttpInterceptorWorker>,
): Promise<void>;
export async function usingHttpInterceptorWorker(
  workerOptions: LocalHttpInterceptorWorkerOptions | RemoteHttpInterceptorWorkerOptions,
  options: UsingWorkerOptions,
  callback: UsingHttpWorkerCallback<LocalHttpInterceptorWorker | RemoteHttpInterceptorWorker>,
): Promise<void>;
export async function usingHttpInterceptorWorker(
  workerOptions: LocalHttpInterceptorWorkerOptions | RemoteHttpInterceptorWorkerOptions,
  callbackOrOptions:
    | UsingHttpWorkerCallback<LocalHttpInterceptorWorker>
    | UsingHttpWorkerCallback<RemoteHttpInterceptorWorker>
    | UsingHttpWorkerCallback<LocalHttpInterceptorWorker | RemoteHttpInterceptorWorker>
    | UsingWorkerOptions,
  optionalCallback?:
    | UsingHttpWorkerCallback<LocalHttpInterceptorWorker>
    | UsingHttpWorkerCallback<RemoteHttpInterceptorWorker>
    | UsingHttpWorkerCallback<LocalHttpInterceptorWorker | RemoteHttpInterceptorWorker>,
): Promise<void> {
  const { start: shouldStartWorker = true } = typeof callbackOrOptions === 'function' ? {} : callbackOrOptions;
  const callback = (optionalCallback ?? callbackOrOptions) as UsingHttpWorkerCallback<
    LocalHttpInterceptorWorker | RemoteHttpInterceptorWorker
  >;

  const worker = createHttpInterceptorWorker(workerOptions);

  try {
    if (shouldStartWorker) {
      await worker.start();
    }
    await callback(worker);
  } finally {
    await worker.stop();
  }
}

type UsingWebSocketWorkerCallback<Worker extends WebSocketInterceptorWorker> = (
  worker: Worker,
) => PossiblePromise<void>;

export async function usingWebSocketInterceptorWorker(
  workerOptions: LocalWebSocketInterceptorWorkerOptions,
  callback: UsingWebSocketWorkerCallback<LocalWebSocketInterceptorWorker>,
): Promise<void>;
export async function usingWebSocketInterceptorWorker(
  workerOptions: LocalWebSocketInterceptorWorkerOptions,
  options: UsingWorkerOptions,
  callback: UsingWebSocketWorkerCallback<LocalWebSocketInterceptorWorker>,
): Promise<void>;
export async function usingWebSocketInterceptorWorker(
  workerOptions: RemoteWebSocketInterceptorWorkerOptions,
  callback: UsingWebSocketWorkerCallback<RemoteWebSocketInterceptorWorker>,
): Promise<void>;
export async function usingWebSocketInterceptorWorker(
  workerOptions: RemoteWebSocketInterceptorWorkerOptions,
  options: UsingWorkerOptions,
  callback: UsingWebSocketWorkerCallback<RemoteWebSocketInterceptorWorker>,
): Promise<void>;
export async function usingWebSocketInterceptorWorker(
  workerOptions: WebSocketInterceptorWorkerOptions,
  callback: UsingWebSocketWorkerCallback<LocalWebSocketInterceptorWorker | RemoteWebSocketInterceptorWorker>,
): Promise<void>;
export async function usingWebSocketInterceptorWorker(
  workerOptions: WebSocketInterceptorWorkerOptions,
  options: UsingWorkerOptions,
  callback: UsingWebSocketWorkerCallback<LocalWebSocketInterceptorWorker | RemoteWebSocketInterceptorWorker>,
): Promise<void>;
export async function usingWebSocketInterceptorWorker(
  workerOptions: WebSocketInterceptorWorkerOptions,
  callbackOrOptions:
    | UsingWebSocketWorkerCallback<LocalWebSocketInterceptorWorker>
    | UsingWebSocketWorkerCallback<RemoteWebSocketInterceptorWorker>
    | UsingWebSocketWorkerCallback<LocalWebSocketInterceptorWorker | RemoteWebSocketInterceptorWorker>
    | UsingWorkerOptions,
  optionalCallback?:
    | UsingWebSocketWorkerCallback<LocalWebSocketInterceptorWorker>
    | UsingWebSocketWorkerCallback<RemoteWebSocketInterceptorWorker>
    | UsingWebSocketWorkerCallback<LocalWebSocketInterceptorWorker | RemoteWebSocketInterceptorWorker>,
): Promise<void> {
  const { start: shouldStartWorker = true } = typeof callbackOrOptions === 'function' ? {} : callbackOrOptions;
  const callback = (optionalCallback ?? callbackOrOptions) as UsingWebSocketWorkerCallback<
    LocalWebSocketInterceptorWorker | RemoteWebSocketInterceptorWorker
  >;

  const worker = createWebSocketInterceptorWorker(workerOptions);

  try {
    if (shouldStartWorker) {
      await worker.start();
    }
    await callback(worker);
  } finally {
    await worker.stop();
  }
}

export type InterceptorServerEventMessage = {
  [Channel in WebSocketChannel<InterceptorServerWebSocketSchema>]: WebSocketEventMessage<
    InterceptorServerWebSocketSchema,
    Channel
  >;
}[WebSocketChannel<InterceptorServerWebSocketSchema>];

interface HeldInterceptorWorkerMessages {
  // Resolves once the first message is held.
  heldPromise: Promise<void>;
  // Delivers the held messages in the order they were received.
  release: () => void;
}

// No public path makes an interceptor worker read a server message late, so this holds the first event received by a
// worker that matches `isFirstHeldMessage` and every event after it. Workers register their channel listeners when they
// start, so the interceptors must start in the callback.
export async function usingHeldInterceptorWorkerMessages(
  isFirstHeldMessage: (message: InterceptorServerEventMessage) => boolean,
  callback: (messages: HeldInterceptorWorkerMessages) => Promise<void>,
) {
  type WorkerClient = WebSocketClient<InterceptorServerWebSocketSchema>;
  type EventListener = (message: InterceptorServerEventMessage, socket: ClientSocket) => unknown;

  const heldPromise = createPromiseWithResolvers<void>();
  const releasedPromise = createPromiseWithResolvers<void>();

  let isHolding = false;

  const prototype = WebSocketClient.prototype as {
    onChannel: (this: WorkerClient, type: 'event' | 'reply', channel: string, listener: EventListener) => EventListener;
  };

  const { onChannel } = prototype;

  const onChannelSpy = vi.spyOn(prototype, 'onChannel').mockImplementation(function (
    this: WorkerClient,
    type: 'event' | 'reply',
    channel: string,
    listener: EventListener,
  ) {
    if (type === 'reply') {
      return onChannel.call(this, type, channel, listener);
    }

    return onChannel.call(this, type, channel, async (message, socket) => {
      isHolding ||= isFirstHeldMessage(message);

      if (isHolding) {
        heldPromise.resolve();
        await releasedPromise;
      }

      return listener(message, socket);
    });
  });

  try {
    await callback({
      heldPromise,
      release: () => releasedPromise.resolve(),
    });
  } finally {
    releasedPromise.resolve();
    onChannelSpy.mockRestore();
  }
}

export function getPreflightAssessment(resources: {
  method: HttpMethod;
  platform: HttpInterceptorPlatform;
  type: HttpInterceptorType;
}) {
  const { method, platform, type } = resources;

  const canIncludePreflight = method === 'OPTIONS' && platform === 'browser' && type === 'remote';

  return {
    overridesPreflightResponse: method === 'OPTIONS' && type === 'remote',

    // Browsers may skip CORS preflights, so each request may or may not be preceded by one. Preflights are not
    // distinguishable from requests in the worker because browsers drop the forbidden `access-control-request-*`
    // headers when deserializing them. The function below returns the possible numbers of requests including a
    // preflight, from the original number of requests (0 preflight requests) up to the maximum of one preflight request
    // per original request.
    getNumbersOfRequestsIncludingPreflight(numberOfRequestsWithoutPreflight: number) {
      const maximumNumberOfRequests = canIncludePreflight
        ? numberOfRequestsWithoutPreflight * 2 // At most, each request will be preceded by one preflight request.
        : numberOfRequestsWithoutPreflight;

      const rangeFromMinimumToMaximumNumberOfRequests = Array.from(
        { length: maximumNumberOfRequests - numberOfRequestsWithoutPreflight + 1 },
        (_, index) => numberOfRequestsWithoutPreflight + index,
      );

      return rangeFromMinimumToMaximumNumberOfRequests;
    },
  };
}
