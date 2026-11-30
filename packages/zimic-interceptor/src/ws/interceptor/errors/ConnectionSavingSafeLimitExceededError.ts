import { createInterceptorSavingSafeLimitExceededMessage } from '@/interceptor/errors/savingSafeLimit';

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-interceptor#interceptorconnectionsaving `interceptor.connectionSaving` API reference} */
class ConnectionSavingSafeLimitExceededError extends TypeError {
  constructor(numberOfSavedConnections: number, safeLimit: number) {
    super(
      createInterceptorSavingSafeLimitExceededMessage({
        resourceName: 'connections',
        optionName: 'connectionSaving',
        numberOfSavedResources: numberOfSavedConnections,
        safeLimit,
        learnMoreURL: 'https://zimic.dev/docs/interceptor/api/websocket-interceptor#interceptorconnectionsaving',
      }),
    );
    this.name = 'ConnectionSavingSafeLimitExceededError';
  }
}

export default ConnectionSavingSafeLimitExceededError;
