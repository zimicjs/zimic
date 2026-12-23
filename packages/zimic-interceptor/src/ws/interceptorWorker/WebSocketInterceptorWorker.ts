import { HttpSearchParams } from '@zimic/utils/http';
import { PossiblePromise } from '@zimic/utils/types';
import { createRegexFromPath, validatePathParams } from '@zimic/utils/url';
import { WebSocketMessageData, WebSocketMessageSchema, WebSocketSchema } from '@zimic/ws';

import type { ClearCheck } from '@/interceptor/RemoteClearTracker';
import { removeArrayElement } from '@/utils/arrays';
import { isClientSide } from '@/utils/environment';
import { prepareUnhandledConnectionLog } from '@/utils/logging';
import { createPathMatchingURL, parsePathParams } from '@/utils/urls';

import type { WebSocketConnectionHandlerRejectDeclaration } from '../connectionHandler/types/public';
import type { WebSocketConnectionHandshake } from '../connectionHandler/types/restrictions';
import type {
  AnyWebSocketConnectionHandlerImplementation,
  WebSocketConnectionHandlerConnectionMatch,
} from '../connectionHandler/WebSocketConnectionHandlerImplementation';
import {
  WebSocketInterceptorMessageData,
  WebSocketInterceptorClient,
  WebSocketInterceptorConnectionRequest,
} from '../interceptor/types/messages';
import { WebSocketInterceptorPlatform } from '../interceptor/types/options';
import type {
  WebSocketInterceptorProtocolClientOptions,
  WebSocketInterceptorProtocolConnection,
  WebSocketInterceptorProtocolConnectionClaim,
  WebSocketInterceptorProtocolInterceptor,
  WebSocketInterceptorProtocolOpenClientResult,
} from '../interceptor/types/protocol';
import {
  createWebSocketInterceptorClient,
  InternalWebSocketInterceptorClient,
} from '../interceptor/WebSocketInterceptorHandle';
import WebSocketInterceptorImplementation, {
  AnyWebSocketInterceptorImplementation,
} from '../interceptor/WebSocketInterceptorImplementation';
import type {
  AnyWebSocketMessageHandlerImplementation,
  WebSocketMessageHandlerApplyContext,
  WebSocketMessageHandlerMessageMatch,
} from '../messageHandler/WebSocketMessageHandlerImplementation';
import { normalizeWebSocketMessageData } from '../utils/messageData';

interface WebSocketMessageHandler {
  interceptor: AnyWebSocketInterceptorImplementation;
  implementation: AnyWebSocketMessageHandlerImplementation;
  pathRegex: RegExp | undefined;
}

interface WebSocketConnectionHolder {
  interceptor: WebSocketInterceptorImplementation<WebSocketSchema>;
  client: InternalWebSocketInterceptorClient;
  // The clear generation of the interceptor when the message arrived or, for clients of protocols, when the client
  // started being decided.
  clearGeneration: object;
}

// A client opened by a protocol, from the moment its connection starts being decided.
interface ProtocolWebSocketClient {
  // Kept in the order the interceptors started. Interceptors that let the client go are removed.
  holders: WebSocketConnectionHolder[];
  onRelease: () => void;
}

interface RegisteredWebSocketConnectionHolder {
  registeredInterceptor: { interceptor: AnyWebSocketInterceptorImplementation };
  client: WebSocketInterceptorClient;
}

interface FailedWebSocketMessageMatch {
  handler: AnyWebSocketMessageHandlerImplementation;
  holder: WebSocketConnectionHolder;
  messageMatch: Extract<WebSocketMessageHandlerMessageMatch, { success: false }>;
}

interface WebSocketConnectionHandler {
  interceptor: AnyWebSocketInterceptorImplementation;
  implementation: AnyWebSocketConnectionHandlerImplementation;
  pathRegex: RegExp | undefined;
}

interface FailedWebSocketConnectionMatch {
  handler: WebSocketConnectionHandler;
  request: WebSocketInterceptorConnectionRequest;
  connectionMatch: Extract<WebSocketConnectionHandlerConnectionMatch, { success: false }>;
}

interface AcceptedWebSocketConnectionHandling {
  action: 'accept';
  // The handler that accepted the connection, whose effects run with the request it parsed once its interceptor lists
  // the client.
  acceptance?: {
    handler: WebSocketConnectionHandler;
    request: WebSocketInterceptorConnectionRequest;
  };
}

export type WebSocketConnectionHandling =
  AcceptedWebSocketConnectionHandling | WebSocketConnectionHandlerRejectDeclaration;

export type WebSocketClearTarget =
  | AnyWebSocketInterceptorImplementation
  | AnyWebSocketMessageHandlerImplementation
  | AnyWebSocketConnectionHandlerImplementation;

// Handlers cleared after a message or connection was sent are skipped as if they were not declared.
interface WebSocketHandlerMatchingOptions {
  wasCleared?: ClearCheck<WebSocketClearTarget>;
}

interface WebSocketConnectionHandlingOptions extends WebSocketHandlerMatchingOptions {
  wasClosedWhileDeciding?: () => boolean;
}

type UnparsedWebSocketConnectionHandshake = Omit<WebSocketConnectionHandshake, 'searchParams'> & {
  url: string;
  namespace?: string;
};

abstract class WebSocketInterceptorWorker {
  platform: WebSocketInterceptorPlatform | null = null;
  isRunning = false;

  private startingPromise?: Promise<void>;
  private stoppingPromise?: Promise<void>;

  private runningInterceptors: AnyWebSocketInterceptorImplementation[] = [];
  private messageHandlers: WebSocketMessageHandler[] = [];
  private connectionHandlers: WebSocketConnectionHandler[] = [];
  private protocolClients = new Set<ProtocolWebSocketClient>();

  // Protocols decode messages and open clients while they handle a frame, so remote workers set this for that time.
  protected wasClearedAfterClaimedFrame?: ClearCheck<WebSocketClearTarget>;

  abstract start(): Promise<void>;

  protected async sharedStart(internalStart: () => Promise<void>) {
    if (this.stoppingPromise) {
      await this.stoppingPromise;
    }

    if (this.isRunning) {
      return;
    }

    if (this.startingPromise) {
      return this.startingPromise;
    }

    try {
      this.startingPromise = internalStart();
      await this.startingPromise;
    } catch (error) {
      /* istanbul ignore if -- @preserve
       * The test matrix runs on one platform at a time, so only one branch can be exercised in a given coverage run. */
      if (!isClientSide()) {
        console.error(error);
      }

      await this.stop();
      throw error;
    } finally {
      this.startingPromise = undefined;
    }
  }

  abstract stop(): Promise<void>;

  protected async sharedStop(internalStop: () => Promise<void>) {
    if (!this.isRunning) {
      return;
    }

    if (this.stoppingPromise) {
      return this.stoppingPromise;
    }

    this.stoppingPromise = internalStop();

    try {
      await this.stoppingPromise;
    } finally {
      this.stoppingPromise = undefined;
    }
  }

  registerRunningInterceptor(interceptor: AnyWebSocketInterceptorImplementation) {
    this.runningInterceptors.push(interceptor);
  }

  unregisterRunningInterceptor(interceptor: AnyWebSocketInterceptorImplementation) {
    removeArrayElement(this.runningInterceptors, interceptor);
  }

  get numberOfRunningInterceptors() {
    return this.runningInterceptors.length;
  }

  abstract use<Schema extends WebSocketSchema>(
    interceptor: AnyWebSocketInterceptorImplementation<Schema>,
  ): PossiblePromise<void>;

  useMessageHandler<Schema extends WebSocketSchema>(
    interceptor: AnyWebSocketInterceptorImplementation<Schema>,
    handler: AnyWebSocketMessageHandlerImplementation,
  ) {
    this.messageHandlers.push({
      interceptor,
      implementation: handler,
      pathRegex: this.createHandlerPathRegex(handler),
    });
  }

  private createHandlerPathRegex(handler: { path: string | undefined }) {
    if (handler.path === undefined) {
      return undefined;
    }

    validatePathParams(handler.path);
    return createRegexFromPath(handler.path);
  }

  useConnectionHandler<Schema extends WebSocketSchema>(
    interceptor: AnyWebSocketInterceptorImplementation<Schema>,
    handler: AnyWebSocketConnectionHandlerImplementation,
  ) {
    this.connectionHandlers.push({
      interceptor,
      implementation: handler,
      pathRegex: this.createHandlerPathRegex(handler),
    });
  }

  protected clearInterceptorHandlers<Schema extends WebSocketSchema>(
    interceptor: AnyWebSocketInterceptorImplementation<Schema> | undefined,
  ) {
    this.messageHandlers =
      interceptor === undefined ? [] : this.messageHandlers.filter((handler) => handler.interceptor !== interceptor);

    this.connectionHandlers =
      interceptor === undefined ? [] : this.connectionHandlers.filter((handler) => handler.interceptor !== interceptor);
  }

  // Interceptors that let the connection go while it is decided no longer hold it, as reported by `isHolding`.
  protected async handleConnection(
    connection: UnparsedWebSocketConnectionHandshake,
    isHolding: (interceptor: AnyWebSocketInterceptorImplementation) => boolean,
    options: WebSocketConnectionHandlingOptions,
  ): Promise<WebSocketConnectionHandling> {
    const handling = await this.handleConnectionWithHandlers(connection, isHolding, options);

    if (handling) {
      return handling;
    }

    // As with aborted HTTP requests, no strategy applies to a connection closed by its client, which gets no answer.
    return this.handleUnhandledConnection(connection, (interceptor) => {
      return isHolding(interceptor) && !options.wasClosedWhileDeciding?.();
    });
  }

  // As with messages, the handlers of all interceptors that would hold the connection are tried together, from the last
  // created to the first, and the first match decides the handshake. Resolves to null if the connection is unhandled.
  private async handleConnectionWithHandlers(
    connection: UnparsedWebSocketConnectionHandshake,
    isHolding: (interceptor: AnyWebSocketInterceptorImplementation) => boolean,
    options: WebSocketHandlerMatchingOptions,
  ): Promise<WebSocketConnectionHandling | null> {
    const connectionURL = createPathMatchingURL(connection.url);

    const failedConnectionMatches: FailedWebSocketConnectionMatch[] = [];

    // Handlers can be added or cleared while a connection is decided, so the connection is matched against a copy.
    const candidateHandlers = this.connectionHandlers.toReversed().filter((handler) => {
      return !options.wasCleared?.(handler.interceptor, handler.implementation);
    });

    for (const handler of candidateHandlers) {
      const holder = handler.interceptor;

      if (!isHolding(holder) || !this.matchesHandlerPath(connectionURL, handler)) {
        continue;
      }

      try {
        const request = this.parseConnectionRequest(connection, connectionURL, handler);

        const connectionMatch = await handler.implementation.matchesConnection(request);

        // As with an HTTP handler cleared while matching a request, older handlers are not tried, whatever the match
        // result.
        if (!isHolding(holder)) {
          return null;
        }

        if (!connectionMatch.success) {
          failedConnectionMatches.push({ handler, request, connectionMatch });
          continue;
        }

        const reservation = handler.implementation.reserveConnection();

        if (!reservation.success) {
          failedConnectionMatches.push({ handler, request, connectionMatch: reservation });
          continue;
        }

        const decision = await holder.handleMatchedConnection(handler.implementation, request);

        if (decision === null) {
          return null;
        }

        if (decision.action === 'reject') {
          return decision;
        }

        return { action: 'accept', acceptance: { handler, request } };
      } catch (error) {
        console.error(error);

        // A handler that threw may have already counted the connection, such as toward its `times` limit, so older
        // handlers are not tried.
        return null;
      }
    }

    this.markConnectionAsUnhandled(failedConnectionMatches, isHolding);

    return null;
  }

  // The last started interceptor still holding the connection decides its strategy. Unlike with messages, a cleared
  // interceptor does not decide, because it lets its connections go. If no interceptor is left, the connection is closed
  // whatever the action.
  private async handleUnhandledConnection(
    connection: UnparsedWebSocketConnectionHandshake,
    isHolding: (interceptor: AnyWebSocketInterceptorImplementation) => boolean,
  ): Promise<WebSocketConnectionHandling> {
    for (const interceptor of this.runningInterceptors.toReversed()) {
      if (!isHolding(interceptor)) {
        continue;
      }

      const { action, log } = await interceptor.getUnhandledConnectionStrategy({
        url: connection.url,
        protocols: connection.protocols,
        auth: connection.auth,
        searchParams: new HttpSearchParams(new URL(connection.url).searchParams),
      });

      const logUnhandledConnection = log ? await prepareUnhandledConnectionLog(connection, action) : undefined;

      // The interceptor may have let the connection go while its strategy was computed or its log was prepared. Nothing
      // is awaited after this check, so the log and the action always apply to a connection it holds.
      if (!isHolding(interceptor)) {
        continue;
      }

      logUnhandledConnection?.();

      return { action };
    }

    return { action: 'accept' };
  }

  private matchesHandlerPath(connectionURL: string, handler: WebSocketMessageHandler | WebSocketConnectionHandler) {
    if (handler.pathRegex === undefined) {
      return true;
    }

    const connectionPath = connectionURL.replace(handler.interceptor.baseURLAsString, '');
    return handler.pathRegex.test(connectionPath);
  }

  private parseConnectionRequest(
    connection: UnparsedWebSocketConnectionHandshake,
    connectionURL: string,
    handler: WebSocketConnectionHandler,
  ): WebSocketInterceptorConnectionRequest {
    return {
      url: connection.url,
      protocols: connection.protocols,
      auth: connection.auth,
      searchParams: new HttpSearchParams(new URL(connection.url).searchParams),
      pathParams: parsePathParams({
        url: connectionURL,
        baseURL: handler.interceptor.baseURLAsString,
        pathRegex: handler.pathRegex,
      }),
    };
  }

  // Handlers that failed only on restrictions record their diffs. The newest handler that failed for any other cause
  // keeps older handlers from being counted. If it exceeded its `times` limit, it is still marked as matched to trigger
  // a times check error, as in HTTP. A handler without declarations is not counted: unlike HTTP, where only `respond`
  // enables it and resets the count, `with`, `delay`, and `times` enable it without resetting, so the count would satisfy
  // its later limits. Handlers whose interceptor let the connection go after their match record nothing.
  private markConnectionAsUnhandled(
    failedConnectionMatches: FailedWebSocketConnectionMatch[],
    isHolding: (interceptor: AnyWebSocketInterceptorImplementation) => boolean,
  ) {
    for (const { handler, request, connectionMatch } of failedConnectionMatches) {
      if (!isHolding(handler.interceptor)) {
        continue;
      }

      if (connectionMatch.cause === 'unmatchedRestrictions') {
        handler.implementation.markConnectionAsUnmatched(request, { diff: connectionMatch.diff });
        continue;
      }

      if (connectionMatch.cause !== 'undeclaredHandler') {
        handler.implementation.markConnectionAsMatched();
      }

      break;
    }
  }

  // Effects run once the interceptor of the accepting handler lists the client, and do not delay the handshake, so an
  // effect waiting for a message from its client does not keep the connection from opening. Failures are logged because
  // no caller awaits them.
  protected async applyConnectionEffect(
    handling: AcceptedWebSocketConnectionHandling,
    holders: RegisteredWebSocketConnectionHolder[],
  ) {
    const { acceptance } = handling;

    if (!acceptance) {
      return;
    }

    const acceptingHolder = holders.find((holder) => {
      return holder.registeredInterceptor.interceptor === acceptance.handler.interceptor;
    });

    if (!acceptingHolder) {
      return;
    }

    try {
      await acceptance.handler.implementation.applyConnectionEffect(acceptingHolder.client, acceptance.request);
    } catch (error) {
      console.error(error);
    }
  }

  // A protocol owns the framing of the connections it claims, so it takes them before interceptors without protocols,
  // which could not serve its frames. Among protocols, the newest claiming holder takes the connection, as the newest
  // handler takes precedence, and decides which interceptors hold the clients it opens. Interceptors without protocols
  // share the connections no protocol claims, and a protocol serves only the connections it claims. The protocol closes
  // a claimed connection, so it stays open after its holders let it go. No caller awaits claims, so their errors are
  // logged.
  protected routeConnectionToHolders<Holder extends { interceptor: AnyWebSocketInterceptorImplementation }>(
    connection: WebSocketInterceptorProtocolConnection,
    holders: Holder[],
  ): { claim: WebSocketInterceptorProtocolConnectionClaim } | { claim?: undefined; holders: Holder[] } {
    for (const { interceptor } of holders.toReversed()) {
      try {
        const claim = interceptor.protocol?.claimConnection(connection);

        if (claim) {
          return { claim };
        }
      } catch (error) {
        console.error(error);
      }
    }

    return { holders: holders.filter(({ interceptor }) => interceptor.protocol === undefined) };
  }

  protected async handleRawMessageWithHandlers(
    rawMessage: WebSocketMessageData<WebSocketMessageSchema>,
    holders: WebSocketConnectionHolder[],
    options: WebSocketHandlerMatchingOptions = {},
  ) {
    const message = await normalizeWebSocketMessageData<WebSocketMessageSchema>(rawMessage);
    await this.handleMessageWithHandlers(message, holders, options);
  }

  // Protocols decode messages, so they skip frame normalization.
  private async handleDecodedMessage(holders: WebSocketConnectionHolder[], message: unknown) {
    await this.handleMessageWithHandlers(message as WebSocketInterceptorMessageData<WebSocketMessageSchema>, holders, {
      wasCleared: this.wasClearedAfterClaimedFrame,
    });
  }

  // As with a pending WebSocket connection, an interceptor that lets the client go while it is decided, or before its
  // frame arrives, does not list it.
  async openProtocolClient<ServerMessage>(
    options: WebSocketInterceptorProtocolClientOptions<ServerMessage>,
  ): Promise<WebSocketInterceptorProtocolOpenClientResult> {
    const wasCleared = this.wasClearedAfterClaimedFrame;

    const holdingInterceptors = options.interceptors
      .map((protocolInterceptor) => this.findProtocolInterceptor(protocolInterceptor))
      .filter((interceptor) => interceptor !== undefined)
      .filter((interceptor) => !wasCleared?.(interceptor));

    const protocolClient: ProtocolWebSocketClient = {
      holders: holdingInterceptors.map((interceptor) => ({
        interceptor,
        client: this.createHolderClient(interceptor, options),
        clearGeneration: interceptor.clearGeneration,
      })),
      onRelease: options.onRelease,
    };

    this.protocolClients.add(protocolClient);

    options.signal.addEventListener('abort', () => this.removeProtocolClient(protocolClient), { once: true });

    const handling = await this.handleConnection(
      { url: options.url, protocols: [], auth: options.auth, namespace: options.namespace },
      (interceptor) => protocolClient.holders.some((holder) => holder.interceptor === interceptor),
      { wasCleared },
    );

    if (protocolClient.holders.length === 0) {
      this.protocolClients.delete(protocolClient);
      return { result: 'aborted' };
    }

    if (handling.action === 'reject') {
      this.protocolClients.delete(protocolClient);
      return { result: 'rejected', error: handling.error };
    }

    for (const { interceptor, client } of protocolClient.holders) {
      interceptor.addClient(client);
    }

    options.onOpen({
      receive: (message) => this.handleDecodedMessage(protocolClient.holders, message),
    });

    // Every holder lists the client before the effects run, so an effect that clears another holder makes it let the
    // client go, as with WebSocket connections.
    await this.applyConnectionEffect(
      handling,
      protocolClient.holders.map(({ interceptor, client }) => ({ registeredInterceptor: { interceptor }, client })),
    );

    return { result: 'accepted' };
  }

  private findProtocolInterceptor(protocolInterceptor: WebSocketInterceptorProtocolInterceptor) {
    return this.runningInterceptors.find((interceptor) => interceptor.protocolInterceptor === protocolInterceptor);
  }

  // The client left, so its holders are not released and still handle the messages it sent before.
  private removeProtocolClient(protocolClient: ProtocolWebSocketClient) {
    this.protocolClients.delete(protocolClient);

    for (const { interceptor, client } of protocolClient.holders) {
      interceptor.removeClient(client);
    }

    protocolClient.holders = [];
  }

  // As with WebSocket connections, clearing or stopping one interceptor must not affect the others, so a shared client
  // stays connected until its last holder lets it go.
  releaseProtocolClients(interceptor: AnyWebSocketInterceptorImplementation) {
    for (const protocolClient of this.protocolClients) {
      const releasedHolder = protocolClient.holders.find((holder) => holder.interceptor === interceptor);

      if (!releasedHolder) {
        continue;
      }

      protocolClient.holders = protocolClient.holders.filter((holder) => holder !== releasedHolder);
      releasedHolder.interceptor.removeClient(releasedHolder.client);

      if (protocolClient.holders.length === 0) {
        this.protocolClients.delete(protocolClient);
        protocolClient.onRelease();
      }
    }
  }

  // A client retained after its interceptor lets it go does nothing, as with WebSocket connection clients.
  private createHolderClient<ServerMessage>(
    interceptor: AnyWebSocketInterceptorImplementation,
    options: Pick<WebSocketInterceptorProtocolClientOptions<ServerMessage>, 'url' | 'auth' | 'send' | 'close'>,
  ) {
    const client: InternalWebSocketInterceptorClient = createWebSocketInterceptorClient({
      url: options.url,
      protocols: [],
      auth: options.auth,
      send: (message) => {
        if (interceptor.clients.includes(client)) {
          // Clients are schema-erased and user code may bypass types, so protocols validate what they send.
          options.send(message as ServerMessage);
        }
      },
      close: (code, reason) => {
        if (interceptor.clients.includes(client)) {
          options.close(code, reason);
        }
      },
    });

    return client;
  }

  // The handlers of all interceptors holding the connection are tried together, from the last created to the first, so
  // a newer handler wins regardless of the start order of its interceptor. Holders are ordered from oldest to newest.
  protected async handleMessageWithHandlers(
    message: WebSocketInterceptorMessageData<WebSocketMessageSchema>,
    holders: WebSocketConnectionHolder[],
    options: WebSocketHandlerMatchingOptions,
  ) {
    const failedMessageMatches: FailedWebSocketMessageMatch[] = [];

    // Handlers can be added or cleared while a message is handled, so the message is matched against a copy.
    const candidateHandlers = this.messageHandlers.toReversed().filter((handler) => {
      return !options.wasCleared?.(handler.interceptor, handler.implementation);
    });

    for (const handler of candidateHandlers) {
      // A holder cleared while a newer handler was handling the message no longer handles it.
      const holder = holders.find((holder) => {
        return holder.interceptor === handler.interceptor && !this.wasHolderCleared(holder);
      });

      if (!holder || !this.matchesHandlerPath(createPathMatchingURL(holder.client.url), handler)) {
        continue;
      }

      const context: WebSocketMessageHandlerApplyContext = {
        sender: holder.client,
        receiver: holder.interceptor.server,
      };

      try {
        const messageMatch = await handler.implementation.matchesMessage(message, context);

        // A holder cleared while its handler was matching the message does not handle it. As with an HTTP handler
        // cleared while matching a request, older handlers are not tried, whatever the match result.
        if (this.wasHolderCleared(holder)) {
          await this.logUnhandledMessageIfNecessary(message, holders);
          return;
        }

        if (!messageMatch.success) {
          failedMessageMatches.push({ handler: handler.implementation, holder, messageMatch });
          continue;
        }

        const reservation = handler.implementation.reserveMessage();

        if (!reservation.success) {
          failedMessageMatches.push({ handler: handler.implementation, holder, messageMatch: reservation });
          continue;
        }

        const wasHandled = await holder.interceptor.handleMatchedMessage(handler.implementation, message, context);

        if (!wasHandled) {
          await this.logUnhandledMessageIfNecessary(message, holders);
        }

        return;
      } catch (error) {
        console.error(error);

        // A handler that threw may have already counted the message, such as toward its `times` limit, so older
        // handlers are not tried.
        await this.logUnhandledMessageIfNecessary(message, holders);
        return;
      }
    }

    this.markMessageAsUnhandled(message, failedMessageMatches);
    await this.logUnhandledMessageIfNecessary(message, holders);
  }

  // As in HTTP, the last started interceptor decides the strategy, even if it was cleared while the message was handled.
  // Interceptors that are stopping or stopped do not. If none is left, the message is dropped.
  private async logUnhandledMessageIfNecessary(
    message: WebSocketInterceptorMessageData<WebSocketMessageSchema>,
    holders: WebSocketConnectionHolder[],
  ) {
    const newestRunningHolder = holders.findLast(({ interceptor }) => {
      return this.runningInterceptors.includes(interceptor) && !interceptor.isStopping;
    });

    await newestRunningHolder?.interceptor.logUnhandledMessageIfNecessary(message, newestRunningHolder.client.url);
  }

  // Stopping an interceptor also clears it. A client closing does not count, because a real server still receives the
  // messages sent before the close.
  private wasHolderCleared(holder: WebSocketConnectionHolder) {
    return holder.clearGeneration !== holder.interceptor.clearGeneration;
  }

  // Handlers that failed only on restrictions record their diffs. The newest handler that failed for any other cause
  // keeps older handlers from being counted. If it exceeded its `times` limit, it is still marked as matched to trigger
  // a times check error, as in HTTP. A handler without declarations is not counted: unlike HTTP, where only `respond`
  // enables it and resets the count, `from`, `with`, `delay`, and `times` enable it without resetting, so the count
  // would satisfy its later limits. Handlers whose holder was cleared after their match record nothing.
  private markMessageAsUnhandled(
    message: WebSocketInterceptorMessageData<WebSocketMessageSchema>,
    failedMessageMatches: FailedWebSocketMessageMatch[],
  ) {
    for (const { handler, holder, messageMatch } of failedMessageMatches) {
      if (this.wasHolderCleared(holder)) {
        continue;
      }

      if (messageMatch.cause === 'unmatchedRestrictions') {
        handler.markMessageAsUnmatched(message, { diff: messageMatch.diff });
        continue;
      }

      if (messageMatch.cause !== 'undeclaredHandler') {
        handler.markMessageAsMatched();
      }

      break;
    }
  }

  abstract clearHandlers<Schema extends WebSocketSchema>(options?: {
    interceptor?: AnyWebSocketInterceptorImplementation<Schema>;
    preserveInterceptorRegistration?: boolean;
  }): PossiblePromise<void>;

  abstract reportClearedHandler(
    handler: AnyWebSocketMessageHandlerImplementation | AnyWebSocketConnectionHandlerImplementation,
  ): void;
}

export default WebSocketInterceptorWorker;
