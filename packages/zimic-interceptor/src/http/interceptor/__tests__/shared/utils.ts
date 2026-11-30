import { HttpHeaders, HttpSearchParams, HttpRequest, HttpRequestBodySchema, HttpSchema } from '@zimic/http';
import { PossiblePromise, Replace } from '@zimic/utils/types';
import { expect, expectTypeOf } from 'vitest';

import HttpInterceptorWorker from '@/http/interceptorWorker/HttpInterceptorWorker';
import { formatValueToLog } from '@/utils/logging';

import { HttpInterceptorOptions, HttpInterceptorPlatform, HttpInterceptorType } from '../../types/options';
import { LocalHttpInterceptor, RemoteHttpInterceptor } from '../../types/public';
import { UnhandledHttpInterceptorRequest, UnhandledHttpInterceptorRequestMethodSchema } from '../../types/requests';

export interface SharedHttpInterceptorTestsOptions {
  platform: HttpInterceptorPlatform;
  startServer?: () => PossiblePromise<void>;
  stopServer?: () => PossiblePromise<void>;
  getBaseURL: (type: HttpInterceptorType) => Promise<URL>;
}

export interface RuntimeSharedHttpInterceptorTestsOptions {
  platform: HttpInterceptorPlatform;
  type: HttpInterceptorType;
  getBaseURL: () => string;
  getOtherBaseURL?: () => string;
  getInterceptorOptions: () => HttpInterceptorOptions;
  startServer?: () => Promise<void>;
  stopServer?: () => Promise<void>;
}

export function declareHttpInterceptorTypes<Schema extends HttpSchema>(
  _callback: (interceptor: LocalHttpInterceptor<Schema> | RemoteHttpInterceptor<Schema>) => Promise<void>,
) {
  // Type tests are compile-only, so the callback is type-checked and never called.
}

export async function verifyUnhandledRequestMessage(
  message: string,
  options: {
    request: HttpRequest;
    platform: HttpInterceptorPlatform;
    type: 'bypass' | 'reject';
  },
) {
  const { type, platform, request: rawRequest } = options;

  const request = await HttpInterceptorWorker.parseRawRequest(rawRequest);
  const body: unknown = request.body;

  const firstLineRegex = new RegExp(
    `^[^\\s]*\\[@zimic/interceptor\\][^\\s]* ${type === 'bypass' ? 'Warning:' : 'Error:'} ` +
      `Request was not handled and was [^\\s]*${type === 'bypass' ? 'bypassed' : 'rejected'}[^\\s]*\n`,
  );
  expect(message).toMatch(firstLineRegex);

  expect(message).toContain(`${request.method} ${request.url}`);

  if (platform === 'node') {
    const headersLine = /Headers: (?<headers>[^\n]*)\n/.exec(message)!;
    expect(headersLine).not.toBe(null);

    const formattedHeaders = (await formatValueToLog(request.headers.toObject())) as string;
    const formattedHeadersIgnoringWrapperBrackets = formattedHeaders.slice(1, -1);

    for (const headerKeyValuePair of formattedHeadersIgnoringWrapperBrackets.split(', ')) {
      expect(headersLine.groups!.headers).toContain(headerKeyValuePair.trim());
    }

    expect(message).toContain(`Search params: ${await formatValueToLog(request.searchParams.toObject())}`);
    expect(message).toContain(`Body: ${await formatValueToLog(body)}`);
  } else {
    expect(message).toContain('Headers: [object Object]');
    expect(message).toContain('Search params: [object Object]');

    if (body === null) {
      expect(message).toContain('Body: ');
    } else {
      expect(message).toContain('Body: [object Object]');
    }
  }

  const footer = '\n\nLearn more: https://zimic.dev/docs/interceptor/guides/http/unhandled-requests';
  expect(message.slice(-footer.length)).toBe(footer);
}

export function verifyUnhandledRequest(request: UnhandledHttpInterceptorRequest) {
  expect(request).toBeInstanceOf(Request);
  expect(request).not.toHaveProperty('response');

  expectTypeOf(request.headers).toEqualTypeOf<HttpHeaders<Record<string, string>>>();
  expect(request.headers).toBeInstanceOf(HttpHeaders);

  expectTypeOf(request.searchParams).toEqualTypeOf<HttpSearchParams<Record<string, string | string[]>>>();
  expect(request.searchParams).toBeInstanceOf(HttpSearchParams);

  expectTypeOf(request.pathParams).toEqualTypeOf<{}>();
  expect(request.pathParams).toEqual({});

  type BodySchema = Replace<
    HttpRequestBodySchema<UnhandledHttpInterceptorRequestMethodSchema>,
    ArrayBuffer | ReadableStream,
    Blob
  >;

  expectTypeOf(request.body).toEqualTypeOf<BodySchema>();
  expect(request).toHaveProperty('body');

  expectTypeOf(request.raw).toEqualTypeOf<HttpRequest<BodySchema, Record<string, string>>>();
  expect(request.raw).toBeInstanceOf(Request);
  expect(request.raw.url).toBe(request.url);
  expect(request.raw.method).toBe(request.method);
  expect(Object.fromEntries(request.headers)).toEqual(expect.objectContaining(Object.fromEntries(request.raw.headers)));
}
