import { WebSocketSchema } from '@zimic/ws';
import color from 'picocolors';
import { expect } from 'vitest';

import { formatValueToLog } from '@/utils/logging';

import {
  LocalWebSocketInterceptorOptions,
  RemoteWebSocketInterceptorOptions,
  WebSocketInterceptorPlatform,
  WebSocketInterceptorType,
} from '../../types/options';
import { LocalWebSocketInterceptor, RemoteWebSocketInterceptor } from '../../types/public';

// Shared suites reuse these options across schemas, so they omit the schema-typed protocol.
export type WebSocketInterceptorOptionsWithoutProtocol =
  | Omit<LocalWebSocketInterceptorOptions<WebSocketSchema>, 'protocol'>
  | Omit<RemoteWebSocketInterceptorOptions<WebSocketSchema>, 'protocol'>;

export interface RuntimeSharedWebSocketInterceptorTestsOptions {
  platform: WebSocketInterceptorPlatform;
  type: WebSocketInterceptorType;
  getBaseURL: () => string;
  getOtherBaseURL?: () => string;
  getInterceptorOptions: () => WebSocketInterceptorOptionsWithoutProtocol;
  startServer?: () => Promise<void>;
  stopServer?: () => Promise<void>;
}

export function declareWebSocketInterceptorTypes<Schema extends WebSocketSchema>(
  _callback: (interceptor: LocalWebSocketInterceptor<Schema> | RemoteWebSocketInterceptor<Schema>) => void,
) {
  // Type tests are compile-only, so the callback is type-checked and never called.
}

export async function verifyUnhandledMessageWarning(
  warnArguments: unknown[],
  options: {
    data: unknown;
    url: string;
    platform: WebSocketInterceptorPlatform;
  },
) {
  const { data, url, platform } = options;

  const message = warnArguments.join(' ');

  expect(message).toMatch(/^[^\s]*\[@zimic\/interceptor\][^\s]* Warning: Message was not handled\.\n/);
  expect(message).toContain(`Message was not handled.\n\n  ${url} \n    Data: `);

  // Browsers receive the raw message data to render it in the console.
  if (platform === 'node') {
    expect(message).toContain((await formatValueToLog(data)) as string);
  } else {
    expect(warnArguments).toContainEqual(data);
  }

  expect(warnArguments.at(-1)).toBe('\n\nLearn more: https://zimic.dev/docs/interceptor/guides/ws/unhandled-messages');
}

const UNHANDLED_CONNECTION_FIRST_LINES = {
  accept: `Warning: Connection was not handled and was ${color.yellow('accepted')}.\n\n `,
  reject: `Error: Connection was not handled and was ${color.red('rejected')}.\n\n `,
  close: `Error: Connection was not handled and was ${color.red('closed')}.\n\n `,
};

export async function verifyUnhandledConnectionMessage(
  messageArguments: unknown[],
  options: {
    url: string;
    searchParams: Record<string, string | string[]>;
    protocols: string[];
    auth?: Record<string, unknown>;
    namespace?: string;
    type: 'accept' | 'reject' | 'close';
  },
) {
  const { url, searchParams, protocols, auth, namespace, type } = options;

  expect(messageArguments).toEqual([
    color.cyan('[@zimic/interceptor]'),
    UNHANDLED_CONNECTION_FIRST_LINES[type],
    url,
    '\n    Search params:',
    await formatValueToLog(searchParams),
    '\n    Protocols:',
    await formatValueToLog(protocols),
    ...(auth ? ['\n    Auth:', await formatValueToLog(auth)] : []),
    ...(namespace ? ['\n    Namespace:', await formatValueToLog(namespace)] : []),
    '\n\nLearn more: https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections',
  ]);
}
