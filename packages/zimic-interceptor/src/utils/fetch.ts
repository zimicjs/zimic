import type { JSONValue } from '@zimic/utils/types';

import type { UnhandledRequestStrategy } from '@/http';
import HttpInterceptorWorker from '@/http/interceptorWorker/HttpInterceptorWorker';

import { convertArrayBufferToBase64, convertBase64ToArrayBuffer } from './data';

export type SerializedHttpRequest = JSONValue<{
  url: string;
  method: string;
  mode: RequestMode;
  headers: Record<string, string>;
  cache: RequestCache;
  credentials: RequestCredentials;
  integrity: string;
  keepalive: boolean;
  redirect: RequestRedirect;
  referrer: string;
  referrerPolicy: ReferrerPolicy;
  body: string | null;
}>;

export async function serializeRequest(request: Request): Promise<SerializedHttpRequest> {
  const requestClone = request.clone();
  const serializedBody = requestClone.body ? convertArrayBufferToBase64(await requestClone.arrayBuffer()) : null;

  return {
    url: request.url,
    method: request.method,
    mode: request.mode,
    headers: Object.fromEntries(request.headers),
    cache: request.cache,
    credentials: request.credentials,
    integrity: request.integrity,
    keepalive: request.keepalive,
    redirect: request.redirect,
    referrer: request.referrer,
    referrerPolicy: request.referrerPolicy,
    body: serializedBody,
  };
}

export function deserializeRequest(serializedRequest: SerializedHttpRequest): Request {
  const deserializedBody = serializedRequest.body ? convertBase64ToArrayBuffer(serializedRequest.body) : null;

  return new Request(serializedRequest.url, {
    method: serializedRequest.method,
    mode: serializedRequest.mode,
    headers: new Headers(serializedRequest.headers),
    cache: serializedRequest.cache,
    credentials: serializedRequest.credentials,
    integrity: serializedRequest.integrity,
    keepalive: serializedRequest.keepalive,
    redirect: serializedRequest.redirect,
    referrer: serializedRequest.referrer,
    referrerPolicy: serializedRequest.referrerPolicy,
    body: deserializedBody,
  });
}

export type SerializedResponse = JSONValue<{
  type: Response['type'];
  action?: UnhandledRequestStrategy.RemoteAction;
  status: number;
  statusText: string;
  headers: Record<string, string>;
  body: string | null;
}>;

export async function serializeResponse(response: Response): Promise<SerializedResponse> {
  const responseClone = response.clone();
  const serializedBody = responseClone.body ? convertArrayBufferToBase64(await responseClone.arrayBuffer()) : null;

  return {
    type: response.type,
    action: HttpInterceptorWorker.isRejectedResponse(response) ? 'reject' : undefined,
    status: response.status,
    statusText: response.statusText,
    headers: Object.fromEntries(response.headers),
    body: serializedBody,
  };
}

export function deserializeResponse(serializedResponse: SerializedResponse): Response {
  let response: Response;

  if (serializedResponse.type === 'error') {
    response = Response.error();
  } else {
    const deserializedBody = serializedResponse.body ? convertBase64ToArrayBuffer(serializedResponse.body) : null;

    response = new Response(deserializedBody, {
      status: serializedResponse.status,
      statusText: serializedResponse.statusText,
      headers: new Headers(serializedResponse.headers),
    });
  }

  if (serializedResponse.action) {
    HttpInterceptorWorker.setResponseAction(response, serializedResponse.action);
  }

  return response;
}
