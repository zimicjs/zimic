import { HttpHeaders, HttpSearchParams, parseHttpBody } from '@zimic/utils/http';
import { createCachedDynamicImport } from '@zimic/utils/import';
import { Logger } from '@zimic/utils/logging';
import color from 'picocolors';

import type { UnhandledRequestStrategy } from '@/http/interceptor/types/options';

import { isClientSide } from './environment';

export const logger = new Logger({
  prefix: color.cyan('[@zimic/interceptor]'),
});

const importUtil = createCachedDynamicImport(() => import('util'));

// `JSON.stringify` omits `undefined` properties and writes non-finite numbers as `null`. Wrapping the text of non-string
// primitives in this token preserves them, and marks which quotes to remove from the output.
const UNQUOTED_LOG_TOKEN = '\u0000zimic:unquoted\u0000';
const UNQUOTED_LOG_VALUE_REGEX = /"\\u0000zimic:unquoted\\u0000(.*?)\\u0000zimic:unquoted\\u0000"/g;

function stringifyJSONToLog(value: unknown): string {
  return JSON.stringify(
    value,
    (_key, value) => {
      if (value === null || typeof value === 'string') {
        return value;
      }

      // eslint-disable-next-line @typescript-eslint/no-use-before-define
      const stringifiedValue = stringifyValueToLog(value, {
        fallback: (value) => value as string,
      });

      return typeof value === 'object'
        ? stringifiedValue
        : `${UNQUOTED_LOG_TOKEN}${stringifiedValue}${UNQUOTED_LOG_TOKEN}`;
    },
    2,
  )
    .replace(/\n\s*/g, ' ')
    .replace(UNQUOTED_LOG_VALUE_REGEX, '$1')
    .replace(/"(File { name: '.*?', type: '.*?', size: \d*? })"/g, '$1')
    .replace(/"(Blob { type: '.*?', size: \d*? })"/g, '$1')
    .replace(/"(\w+ { byteLength: \d*? })"/g, '$1');
}

export function stringifyValueToLog(value: unknown, options: { fallback?: (value: unknown) => string } = {}): string {
  const { fallback = stringifyJSONToLog } = options;

  if (typeof value === 'string') {
    return JSON.stringify(value);
  }

  if (value === null || value === undefined || typeof value !== 'object') {
    return String(value);
  }

  if (value instanceof File) {
    return `File { name: '${value.name}', type: '${value.type}', size: ${value.size} }`;
  }

  if (value instanceof Blob) {
    return `Blob { type: '${value.type}', size: ${value.size} }`;
  }

  if (value instanceof ArrayBuffer) {
    return `ArrayBuffer { byteLength: ${value.byteLength} }`;
  }

  if (ArrayBuffer.isView(value)) {
    return `${value.constructor.name} { byteLength: ${value.byteLength} }`;
  }

  return fallback(value);
}

export async function formatValueToLog(value: unknown, options: { colors?: boolean } = {}) {
  if (isClientSide()) {
    return value;
  }

  const { colors = true } = options;

  const util = await importUtil();

  return util.inspect(value, {
    colors,
    compact: true,
    depth: Infinity,
    maxArrayLength: Infinity,
    maxStringLength: Infinity,
    breakLength: Infinity,
    sorted: true,
  });
}

export async function logUnhandledRequestWarning(request: Request, action: UnhandledRequestStrategy.Action) {
  const body = await parseHttpBody(request.clone()).catch((error: unknown) => {
    logger.error('Failed to parse request body:', error);
    return null;
  });

  const headers = new HttpHeaders(request.headers);
  const searchParams = new HttpSearchParams(new URL(request.url).searchParams);

  const [formattedHeaders, formattedSearchParams, formattedBody] = await Promise.all([
    formatValueToLog(headers.toObject()),
    formatValueToLog(searchParams.toObject()),
    formatValueToLog(body),
  ]);

  logger[action === 'bypass' ? 'warn' : 'error'](
    `${action === 'bypass' ? 'Warning:' : 'Error:'} Request was not handled and was ` +
      `${action === 'bypass' ? color.yellow('bypassed') : color.red('rejected')}.\n\n `,
    `${request.method} ${request.url}`,
    '\n    Headers:',
    formattedHeaders,
    '\n    Search params:',
    formattedSearchParams,
    '\n    Body:',
    formattedBody,
    '\n\nLearn more: https://zimic.dev/docs/interceptor/guides/http/unhandled-requests',
  );
}

export async function logUnhandledMessageWarning(data: unknown, url: string) {
  const formattedData = await formatValueToLog(data);

  logger.warn(
    'Warning: Message was not handled.\n\n ',
    url,
    '\n    Data:',
    formattedData,
    '\n\nLearn more: https://zimic.dev/docs/interceptor/guides/ws/unhandled-messages',
  );
}

const UNHANDLED_CONNECTION_OUTCOMES = {
  accept: color.yellow('accepted'),
  reject: color.red('rejected'),
  close: color.red('closed'),
};

type UnhandledConnectionOutcome = keyof typeof UNHANDLED_CONNECTION_OUTCOMES;

// Formatting is asynchronous, so it is separate from printing. Callers can then check that the outcome still applies
// and print it in one synchronous step.
export async function prepareUnhandledConnectionLog(
  connection: {
    url: string;
    protocols: readonly string[];
    auth?: Record<string, unknown>;
    namespace?: string;
  },
  action: UnhandledConnectionOutcome,
) {
  const { url, protocols, auth, namespace } = connection;
  const searchParams = new HttpSearchParams(new URL(url).searchParams);

  const [formattedSearchParams, formattedProtocols, formattedAuth, formattedNamespace] = await Promise.all([
    formatValueToLog(searchParams.toObject()),
    formatValueToLog(protocols),
    formatValueToLog(auth),
    formatValueToLog(namespace),
  ]);

  return function logUnhandledConnection() {
    logger[action === 'accept' ? 'warn' : 'error'](
      `${action === 'accept' ? 'Warning:' : 'Error:'} Connection was not handled and was ` +
        `${UNHANDLED_CONNECTION_OUTCOMES[action]}.\n\n `,
      url,
      '\n    Search params:',
      formattedSearchParams,
      '\n    Protocols:',
      formattedProtocols,
      ...(auth ? ['\n    Auth:', formattedAuth] : []),
      ...(namespace ? ['\n    Namespace:', formattedNamespace] : []),
      '\n\nLearn more: https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections',
    );
  };
}

export async function logUnhandledSocketIONamespaceConnectionError(url: string, namespace: string) {
  const searchParams = new HttpSearchParams(new URL(url).searchParams);

  const [formattedSearchParams, formattedNamespace] = await Promise.all([
    formatValueToLog(searchParams.toObject()),
    formatValueToLog(namespace),
  ]);

  logger.error(
    `Error: Socket.IO namespace connection was not handled and was ${color.red('rejected')}.\n\n `,
    url,
    '\n    Search params:',
    formattedSearchParams,
    '\n    Namespace:',
    formattedNamespace,
    '\n\nLearn more: https://zimic.dev/docs/interceptor/guides/ws/unhandled-connections',
  );
}

export function logUnexpectedServerDisconnection(serverURL: URL) {
  logger.warn(
    `Warning: The connection to the interceptor server ${serverURL.origin} was closed. ` +
      'Restart your interceptors to reconnect.',
  );
}
