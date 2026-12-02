import { jsonContains, jsonEquals } from '@zimic/utils/data';
import { HttpSearchParams } from '@zimic/utils/http';
import { JSONValue } from '@zimic/utils/types';
import { WebSocketSchema } from '@zimic/ws';

import { WebSocketInterceptorConnectionRequest } from '../interceptor/types/messages';
import { WebSocketInterceptorProtocolClientOptions } from '../interceptor/types/protocol';
import {
  WebSocketConnectionHandlerRestrictionDiff,
  WebSocketConnectionHandlerStaticRestriction,
  WebSocketConnectionHandlerStaticRestrictionDiffs,
} from './types/restrictions';

/** The handshake of a connection, as compared by static connection restrictions. */
export interface WebSocketConnectionHandshake {
  searchParams: HttpSearchParams;
  protocols: readonly string[];
  auth?: WebSocketInterceptorProtocolClientOptions<unknown>['auth'];
}

/** A static connection restriction of any schema, as compared at runtime. */
type LooseWebSocketConnectionHandlerStaticRestriction = WebSocketConnectionHandlerStaticRestriction<
  WebSocketSchema,
  string
> &
  Pick<WebSocketConnectionHandshake, 'auth'>;

export type WebSocketConnectionHandlerStaticRestrictionMatch =
  { success: true } | { success: false; diff: WebSocketConnectionHandlerStaticRestrictionDiffs };

type WebSocketConnectionHandlerStaticRestrictionFieldMatch<Value> =
  { success: true } | { success: false; diff: WebSocketConnectionHandlerRestrictionDiff<Value> };

function matchesSearchParamsRestriction(
  handshake: WebSocketConnectionHandshake,
  restriction: LooseWebSocketConnectionHandlerStaticRestriction,
): WebSocketConnectionHandlerStaticRestrictionFieldMatch<HttpSearchParams> {
  if (restriction.searchParams === undefined) {
    return { success: true };
  }

  const restrictedSearchParams = new HttpSearchParams(restriction.searchParams);

  const matchesRestriction = restriction.exact
    ? handshake.searchParams.equals(restrictedSearchParams)
    : handshake.searchParams.contains(restrictedSearchParams);

  return matchesRestriction
    ? { success: true }
    : { success: false, diff: { expected: restrictedSearchParams, received: handshake.searchParams } };
}

function matchesProtocolsRestriction(
  handshake: WebSocketConnectionHandshake,
  restriction: LooseWebSocketConnectionHandlerStaticRestriction,
): WebSocketConnectionHandlerStaticRestrictionFieldMatch<readonly string[]> {
  if (restriction.protocols === undefined) {
    return { success: true };
  }

  const restrictedProtocols = restriction.protocols;

  // Requested subprotocols are listed in the client's order of preference, so their order is part of an exact match.
  const matchesRestriction = restriction.exact
    ? restrictedProtocols.length === handshake.protocols.length &&
      restrictedProtocols.every((protocol, index) => handshake.protocols[index] === protocol)
    : restrictedProtocols.every((protocol) => handshake.protocols.includes(protocol));

  return matchesRestriction
    ? { success: true }
    : { success: false, diff: { expected: restrictedProtocols, received: handshake.protocols } };
}

function matchesAuthRestriction(
  handshake: WebSocketConnectionHandshake,
  restriction: LooseWebSocketConnectionHandlerStaticRestriction,
): WebSocketConnectionHandlerStaticRestrictionFieldMatch<WebSocketConnectionHandshake['auth']> {
  if (restriction.auth === undefined) {
    return { success: true };
  }

  // Auth payloads are compared as JSON, as the default Socket.IO parser sends them.
  const handshakeAuth = handshake.auth as JSONValue;
  const restrictedAuth = restriction.auth as JSONValue;

  const matchesRestriction = restriction.exact
    ? jsonEquals(handshakeAuth, restrictedAuth)
    : jsonContains(handshakeAuth, restrictedAuth);

  return matchesRestriction
    ? { success: true }
    : { success: false, diff: { expected: restriction.auth, received: handshake.auth } };
}

/**
 * Matches the handshake of a connection against a static connection restriction. Each declared field must be met, and
 * `exact` applies to all of them.
 */
export function matchesWebSocketConnectionHandlerStaticRestriction<Schema extends WebSocketSchema, Path extends string>(
  typedHandshake: Pick<WebSocketInterceptorConnectionRequest<Schema, Path>, 'searchParams' | 'protocols' | 'auth'>,
  typedRestriction: WebSocketConnectionHandlerStaticRestriction<Schema, Path>,
): WebSocketConnectionHandlerStaticRestrictionMatch {
  // Static restrictions compare runtime values, so the schema that typed them does not apply here.
  const handshake = typedHandshake as WebSocketConnectionHandshake;
  const restriction = typedRestriction as LooseWebSocketConnectionHandlerStaticRestriction;

  const searchParamsMatch = matchesSearchParamsRestriction(handshake, restriction);
  const protocolsMatch = matchesProtocolsRestriction(handshake, restriction);
  const authMatch = matchesAuthRestriction(handshake, restriction);

  if (searchParamsMatch.success && protocolsMatch.success && authMatch.success) {
    return { success: true };
  }

  return {
    success: false,
    diff: {
      searchParams: searchParamsMatch.success ? undefined : searchParamsMatch.diff,
      protocols: protocolsMatch.success ? undefined : protocolsMatch.diff,
      auth: authMatch.success ? undefined : authMatch.diff,
    },
  };
}
