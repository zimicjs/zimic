import { ValidationError } from '@zimic/utils/validation';

import { WebSocketInterceptorType } from '../types/options';

/** @see {@link https://zimic.dev/docs/interceptor/api/create-websocket-interceptor `createWebSocketInterceptor()` API reference} */
class UnknownWebSocketInterceptorTypeError extends ValidationError {
  constructor(unknownType: unknown) {
    super(
      `Unknown WebSocket interceptor type: ${unknownType}. The available options are ` +
        `'${'local' satisfies WebSocketInterceptorType}' and ` +
        `'${'remote' satisfies WebSocketInterceptorType}'.`,
    );
    this.name = 'UnknownWebSocketInterceptorTypeError';
  }
}

export default UnknownWebSocketInterceptorTypeError;
