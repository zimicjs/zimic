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

function stringifySpecialValueToLog(value: unknown): string | undefined {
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

  return undefined;
}

// Marks the values written by `stringifySpecialValueToLog` inside a JSON, such as `undefined` and files, so their quotes
// can be removed after stringifying.
const UNQUOTED_JSON_VALUE_MARKER = '\u0000@zimic/interceptor:unquoted\u0000';

const JSON_STRING_PATTERN = /"(?:[^"\\]|\\.)*"/g;

function stringifyJSONToLog(value: unknown): string {
  return JSON.stringify(
    value,
    (_key, value: unknown) => {
      // JSON keeps the quotes of strings only, so the string `'1'` and the number `1` are logged differently.
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        return value;
      }

      const stringifiedValue = stringifySpecialValueToLog(value);
      return stringifiedValue === undefined ? value : `${UNQUOTED_JSON_VALUE_MARKER}${stringifiedValue}`;
    },
    2,
  )
    .replace(/\n\s*/g, ' ')
    .replace(JSON_STRING_PATTERN, (stringifiedString) => {
      const string = JSON.parse(stringifiedString) as string;

      return string.startsWith(UNQUOTED_JSON_VALUE_MARKER)
        ? string.slice(UNQUOTED_JSON_VALUE_MARKER.length)
        : stringifiedString;
    });
}

export function stringifyValueToLog(value: unknown, options: { fallback?: (value: unknown) => string } = {}): string {
  const { fallback = stringifyJSONToLog } = options;
  return stringifySpecialValueToLog(value) ?? fallback(value);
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
