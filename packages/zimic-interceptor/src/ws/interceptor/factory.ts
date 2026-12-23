import { assertEnum, assertTypeOf } from '@zimic/utils/validation';
import { WebSocketSchema } from '@zimic/ws';

import UnknownWebSocketInterceptorTypeError from './errors/UnknownWebSocketInterceptorTypeError';
import LocalWebSocketInterceptor from './LocalWebSocketInterceptor';
import RemoteWebSocketInterceptor from './RemoteWebSocketInterceptor';
import {
  WebSocketInterceptorOptions,
  LocalWebSocketInterceptorOptions,
  RemoteWebSocketInterceptorOptions,
  UnhandledConnectionStrategy,
} from './types/options';
import {
  LocalWebSocketInterceptor as PublicLocalWebSocketInterceptor,
  RemoteWebSocketInterceptor as PublicRemoteWebSocketInterceptor,
} from './types/public';

function isLocalWebSocketInterceptorOptions<Schema extends WebSocketSchema>(
  options: WebSocketInterceptorOptions<Schema>,
): options is LocalWebSocketInterceptorOptions<Schema> {
  return options.type === undefined || options.type === 'local';
}

function isRemoteWebSocketInterceptorOptions<Schema extends WebSocketSchema>(
  options: WebSocketInterceptorOptions<Schema>,
): options is RemoteWebSocketInterceptorOptions<Schema> {
  return options.type === 'remote';
}

/**
 * WebSocket interceptors are experimental. The API is subject to change without a major version bump. Use with caution.
 *
 * @see {@link https://zimic.dev/docs/interceptor/api/create-websocket-interceptor `createWebSocketInterceptor()` API reference}
 */
export function createWebSocketInterceptor<Schema extends WebSocketSchema>(
  options: LocalWebSocketInterceptorOptions<Schema>,
): PublicLocalWebSocketInterceptor<Schema>;
/**
 * WebSocket interceptors are experimental. The API is subject to change without a major version bump. Use with caution.
 *
 * @see {@link https://zimic.dev/docs/interceptor/api/create-websocket-interceptor `createWebSocketInterceptor()` API reference}
 */
export function createWebSocketInterceptor<Schema extends WebSocketSchema>(
  options: RemoteWebSocketInterceptorOptions<Schema>,
): PublicRemoteWebSocketInterceptor<Schema>;
/**
 * WebSocket interceptors are experimental. The API is subject to change without a major version bump. Use with caution.
 *
 * @see {@link https://zimic.dev/docs/interceptor/api/create-websocket-interceptor `createWebSocketInterceptor()` API reference}
 */
export function createWebSocketInterceptor<Schema extends WebSocketSchema>(
  options: WebSocketInterceptorOptions<Schema>,
): PublicLocalWebSocketInterceptor<Schema> | PublicRemoteWebSocketInterceptor<Schema>;
export function createWebSocketInterceptor<Schema extends WebSocketSchema>(
  options: WebSocketInterceptorOptions<Schema>,
): PublicLocalWebSocketInterceptor<Schema> | PublicRemoteWebSocketInterceptor<Schema> {
  assertTypeOf('options.baseURL', options.baseURL, 'string');

  assertTypeOf('options.messageSaving', options.messageSaving, 'object', { optional: true });
  assertTypeOf('options.messageSaving.enabled', options.messageSaving?.enabled, 'boolean', { optional: true });
  assertTypeOf('options.messageSaving.safeLimit', options.messageSaving?.safeLimit, 'number', { optional: true });

  assertTypeOf('options.connectionSaving', options.connectionSaving, 'object', { optional: true });
  assertTypeOf('options.connectionSaving.enabled', options.connectionSaving?.enabled, 'boolean', { optional: true });
  assertTypeOf('options.connectionSaving.safeLimit', options.connectionSaving?.safeLimit, 'number', { optional: true });

  assertTypeOf('options.onUnhandledConnection', options.onUnhandledConnection, ['object', 'function'], {
    optional: true,
  });

  if (typeof options.onUnhandledConnection === 'object') {
    const validActions: UnhandledConnectionStrategy.Action[] = ['accept', 'reject'];

    assertEnum('options.onUnhandledConnection.action', options.onUnhandledConnection.action, validActions);
    assertTypeOf('options.onUnhandledConnection.log', options.onUnhandledConnection.log, 'boolean', { optional: true });
  }

  assertTypeOf('options.onUnhandledMessage', options.onUnhandledMessage, ['object', 'function'], { optional: true });

  // Unlike HTTP, unhandled message declarations have no action to validate.
  if (typeof options.onUnhandledMessage === 'object') {
    assertTypeOf('options.onUnhandledMessage.log', options.onUnhandledMessage.log, 'boolean', { optional: true });
  }

  assertTypeOf('options.protocol', options.protocol, 'object', { optional: true });

  // Local interceptors do not authenticate, so they ignore the authentication option.
  if (isRemoteWebSocketInterceptorOptions(options)) {
    assertTypeOf('options.auth', options.auth, 'object', { optional: true });

    if (options.auth) {
      assertTypeOf('options.auth.token', options.auth.token, 'string');
    }
  }

  const type = options.type;

  if (isLocalWebSocketInterceptorOptions(options)) {
    return new LocalWebSocketInterceptor<Schema>(options);
  } else if (isRemoteWebSocketInterceptorOptions(options)) {
    return new RemoteWebSocketInterceptor<Schema>(options);
  }

  throw new UnknownWebSocketInterceptorTypeError(type);
}
