import { createInterceptorSavingSafeLimitExceededMessage } from '@/interceptor/errors/savingSafeLimit';

/** @see {@link https://zimic.dev/docs/interceptor/api/websocket-interceptor#interceptormessagesaving `interceptor.messageSaving` API reference} */
class MessageSavingSafeLimitExceededError extends TypeError {
  constructor(numberOfSavedMessages: number, safeLimit: number) {
    super(
      createInterceptorSavingSafeLimitExceededMessage({
        resourceName: 'messages',
        optionName: 'messageSaving',
        numberOfSavedResources: numberOfSavedMessages,
        safeLimit,
        learnMoreURL: 'https://zimic.dev/docs/interceptor/api/websocket-interceptor#interceptormessagesaving',
      }),
    );
    this.name = 'MessageSavingSafeLimitExceededError';
  }
}

export default MessageSavingSafeLimitExceededError;
