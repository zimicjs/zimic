import {
  createFetch,
  type Fetch,
  type FetchOptions,
  type FetchDefaults,
  type InferFetchSchema,
  type FetchInput,
  type FetchRequestConstructor,
  FetchRequest,
  type FetchRequestObject,
  type FetchRequestInit,
  FetchResponse,
  type FetchResponseConstructor,
  type FetchResponseInit,
  type FetchResponseStatusCode,
  type FetchResponsePerStatusCode,
  type FetchResponseObject,
  type JSONStringified,
  FetchResponseError,
  type FetchResponseErrorObject,
  type FetchResponseErrorObjectOptions,
  type FetchResponseObjectOptions,
  type FetchRequestObjectOptions,
} from '@zimic/fetch';
import {
  type JSONValue,
  type JSONSerialized,
  type HttpBody,
  type HttpRequest,
  type HttpResponse,
  type HttpPathParamsSchema,
  type HttpPathParamsSerialized,
  HttpHeaders,
  type HttpHeadersInit,
  type HttpHeadersSchema,
  type HttpHeadersSchemaTuple,
  type HttpHeadersSchemaName,
  type HttpHeadersSerialized,
  type StrictHeaders,
  HttpSearchParams,
  type HttpSearchParamsInit,
  type HttpSearchParamsSchema,
  type HttpSearchParamsSchemaTuple,
  type HttpSearchParamsSchemaName,
  type HttpSearchParamsSerialized,
  type StrictURLSearchParams,
  HttpFormData,
  type HttpFormDataSchema,
  type HttpFormDataSchemaName,
  type HttpFormDataSerialized,
  type StrictFormData,
  type HttpSchema,
  type HttpMethod,
  type HttpStatusCode,
  type HttpMethodsSchema,
  type HttpMethodSchema,
  type HttpRequestSchema,
  type HttpResponseSchemaByStatusCode,
  type HttpResponseSchema,
  type HttpResponseSchemaStatusCode,
  type HttpSchemaMethod,
  type HttpSchemaPath,
  type InferPathParams,
  type MergeHttpResponsesByStatusCode,
  type AllowAnyStringInPathParams,
  HTTP_METHODS,
  type HttpRequestBodySchema,
  type HttpRequestHeadersSchema,
  type HttpRequestSearchParamsSchema,
  type HttpResponseBodySchema,
  type HttpResponseHeadersSchema,
  type LiteralHttpSchemaPathFromNonLiteral,
  parseHttpBody,
  InvalidFormDataError as HttpInvalidFormDataError,
  InvalidJSONError as HttpInvalidJSONError,
} from '@zimic/http';
import {
  createWebSocketInterceptor,
  type WebSocketInterceptor,
  type LocalWebSocketInterceptor,
  type RemoteWebSocketInterceptor,
  type WebSocketInterceptorPlatform,
  type WebSocketInterceptorType,
  type WebSocketInterceptorAuthOptions,
  type WebSocketInterceptorOptions,
  type LocalWebSocketInterceptorOptions,
  type RemoteWebSocketInterceptorOptions,
  type WebSocketInterceptorMessageSaving,
  type WebSocketInterceptorConnectionSaving,
  type InferWebSocketInterceptorSchema,
  type InterceptedWebSocketInterceptorMessage,
  type WebSocketInterceptorClient,
  type WebSocketInterceptorServer,
  type WebSocketInterceptorServerSendOptions,
  type WebSocketInterceptorProtocol,
  type WebSocketMessageHandler,
  type LocalWebSocketMessageHandler,
  type RemoteWebSocketMessageHandler,
  type SyncedRemoteWebSocketMessageHandler,
  type PendingRemoteWebSocketMessageHandler,
  type WebSocketMessageHandlerMessageCallback,
  type WebSocketMessageHandlerMessageContext,
  type WebSocketMessageHandlerMessageStaticDeclaration,
  type WebSocketMessageHandlerMessageComputedDeclaration,
  type WebSocketMessageHandlerMessageDeclaration,
  type WebSocketMessageHandlerDelayFactory,
  type WebSocketMessageHandlerRestriction,
  type WebSocketMessageHandlerStaticRestriction,
  type WebSocketMessageHandlerStaticRestrictionOptions,
  type WebSocketMessageHandlerComputedRestriction,
  type WebSocketMessageHandlerSenderRestriction,
  type WebSocketInterceptorConnectionRequest,
  type UnhandledWebSocketInterceptorConnectionRequest,
  type WebSocketInterceptorMessageData,
  type WebSocketInterceptorPathMessage,
  type WebSocketConnectionHandler,
  type LocalWebSocketConnectionHandler,
  type RemoteWebSocketConnectionHandler,
  type SyncedRemoteWebSocketConnectionHandler,
  type PendingRemoteWebSocketConnectionHandler,
  type WebSocketConnectionHandlerConnectionCallback,
  type WebSocketConnectionHandlerResponseStaticDeclaration,
  type WebSocketConnectionHandlerResponseComputedDeclaration,
  type WebSocketConnectionHandlerResponseDeclaration,
  type WebSocketConnectionHandlerDelayFactory,
  type WebSocketConnectionHandlerRestriction,
  type WebSocketConnectionHandlerStaticRestriction,
  type WebSocketConnectionHandlerComputedRestriction,
  type UnhandledMessageStrategy,
  type UnhandledConnectionStrategy,
  RunningWebSocketInterceptorError,
  NotRunningWebSocketInterceptorError,
  UnknownWebSocketInterceptorPlatformError,
  UnknownWebSocketInterceptorTypeError,
  MessageSavingSafeLimitExceededError,
  ConnectionSavingSafeLimitExceededError,
  UnregisteredBrowserServiceWorkerError as WebSocketUnregisteredBrowserServiceWorkerError,
  DisabledMessageSavingError,
  DisabledConnectionSavingError,
  WebSocketTimesCheckError,
} from '@zimic/interceptor/experimental/ws';
import {
  createSocketIOProtocol,
  type SocketIOSchema,
  type SocketIOEventMessage,
  type SocketIOAckMessage,
  type SocketIOMessage,
  type SocketIOParser,
  type SocketIOPollingSchema,
  type SocketIOProtocolOptions,
  SharedSocketIOProtocolError,
  MismatchedSocketIOProtocolOptionsError,
  InvalidSocketIOPollingInterceptorError,
} from '@zimic/interceptor/experimental/ws/socket.io';
import {
  createHttpInterceptor,
  type HttpInterceptor,
  type LocalHttpInterceptor,
  type RemoteHttpInterceptor,
  type HttpInterceptorPlatform,
  type HttpInterceptorType,
  type HttpInterceptorAuthOptions,
  type HttpInterceptorOptions,
  type LocalHttpInterceptorOptions,
  type RemoteHttpInterceptorOptions,
  type UnhandledRequestStrategy,
  type InferHttpInterceptorSchema,
  type HttpInterceptorRequest,
  type HttpInterceptorResponse,
  type InterceptedHttpInterceptorRequest,
  type UnhandledHttpInterceptorRequest,
  type HttpRequestHandler,
  type LocalHttpRequestHandler,
  type RemoteHttpRequestHandler,
  type SyncedRemoteHttpRequestHandler,
  type PendingRemoteHttpRequestHandler,
  type HttpRequestHandlerResponseDeclaration,
  type HttpRequestHandlerResponseStaticDeclaration,
  type HttpRequestHandlerResponseComputedDeclaration,
  type HttpRequestHandlerResponseDeclarationFactory,
  type HttpRequestHandlerResponseDelayFactory,
  type HttpRequestHandlerRestriction,
  type HttpRequestHandlerComputedRestriction,
  type HttpRequestHandlerHeadersStaticRestriction,
  type HttpRequestHandlerSearchParamsStaticRestriction,
  type HttpRequestHandlerStaticRestriction,
  type HttpRequestHandlerBodyStaticRestriction,
  RunningHttpInterceptorError,
  NotRunningHttpInterceptorError,
  UnknownHttpInterceptorPlatformError,
  UnknownHttpInterceptorTypeError,
  RequestSavingSafeLimitExceededError,
  InvalidFormDataError as InterceptorInvalidFormDataError,
  InvalidJSONError as InterceptorInvalidJSONError,
  UnregisteredBrowserServiceWorkerError as HttpUnregisteredBrowserServiceWorkerError,
  DisabledRequestSavingError,
  HttpTimesCheckError,
  TimesCheckError,
} from '@zimic/interceptor/http';
import {
  WebSocketClient,
  WebSocketTimeoutError,
  WebSocketOpenTimeoutError,
  WebSocketCloseTimeoutError,
  type JSONStringified as WebSocketJSONStringified,
  type LiteralWebSocketSchemaPathFromNonLiteral,
  type InferPathParams as WebSocketInferPathParams,
  type WebSocketConnectionProtocolSchema,
  type WebSocketConnectionSchema,
  type WebSocketConnectionSearchParamsSchema,
  type WebSocketMessageSchema,
  type WebSocketPathSchema,
  type WebSocketSchema,
  type WebSocketSchemaMessage,
  type WebSocketSchemaPath,
  type JSONValue as WebSocketJSONValue,
  type HttpSearchParamsSchema as WebSocketHttpSearchParamsSchema,
} from '@zimic/ws';
import { describe, expect, expectTypeOf, it } from 'vitest';

describe('Exports', () => {
  describe('@zimic/http', () => {
    it('exports all expected resources from @zimic/http', () => {
      expectTypeOf<JSONValue>().not.toBeAny();
      expectTypeOf<JSONValue<never>>().not.toBeAny();
      expectTypeOf<JSONSerialized<never>>().not.toBeAny();
      expectTypeOf<HttpHeadersSerialized<never>>().not.toBeAny();
      expectTypeOf<HttpSearchParamsSerialized<never>>().not.toBeAny();

      expectTypeOf<HttpBody>().not.toBeAny();
      expectTypeOf<HttpBody.Loose>().not.toBeAny();
      expectTypeOf<HttpRequest>().not.toBeAny();
      expectTypeOf<HttpResponse>().not.toBeAny();

      expectTypeOf<HttpPathParamsSchema>().not.toBeAny();
      expectTypeOf<HttpPathParamsSerialized<never>>().not.toBeAny();

      expectTypeOf<HttpHeaders>().not.toBeAny();
      expect(new HttpHeaders()).toBeInstanceOf(Headers);
      expectTypeOf<HttpHeadersInit<never>>().not.toBeAny();
      expectTypeOf<HttpHeadersSchema>().not.toBeAny();
      expectTypeOf<HttpHeadersSchemaTuple<never>>().not.toBeAny();
      expectTypeOf<HttpHeadersSchemaName<never>>().not.toBeAny();
      expectTypeOf<HttpHeadersSerialized<never>>().not.toBeAny();
      expectTypeOf<StrictHeaders<never>>().not.toBeAny();

      expectTypeOf<HttpSearchParams>().not.toBeAny();
      expect(new HttpSearchParams()).toBeInstanceOf(URLSearchParams);
      expectTypeOf<HttpSearchParamsInit<never>>().not.toBeAny();
      expectTypeOf<HttpSearchParamsSchema>().not.toBeAny();
      expectTypeOf<HttpSearchParamsSchemaTuple<never>>().not.toBeAny();
      expectTypeOf<HttpSearchParamsSchemaName<never>>().not.toBeAny();
      expectTypeOf<HttpSearchParamsSchemaName.Array<never>>().not.toBeAny();
      expectTypeOf<HttpSearchParamsSchemaName.NonArray<never>>().not.toBeAny();
      expectTypeOf<HttpSearchParamsSerialized<never>>().not.toBeAny();
      expectTypeOf<StrictURLSearchParams<never>>().not.toBeAny();

      expectTypeOf<HttpFormData>().not.toBeAny();
      expect(new HttpFormData()).toBeInstanceOf(FormData);
      expectTypeOf<HttpFormDataSchema>().not.toBeAny();
      expectTypeOf<HttpFormDataSchemaName<never>>().not.toBeAny();
      expectTypeOf<HttpFormDataSerialized<never>>().not.toBeAny();
      expectTypeOf<StrictFormData<never>>().not.toBeAny();

      expectTypeOf<HttpSchema<never>>().not.toBeAny();
      expectTypeOf<HttpSchema.Methods<never>>().not.toBeAny();
      expectTypeOf<HttpSchema.Method<never>>().not.toBeAny();
      expectTypeOf<HttpSchema.Request<never>>().not.toBeAny();
      expectTypeOf<HttpSchema.ResponseByStatusCode<never>>().not.toBeAny();
      expectTypeOf<HttpSchema.Response<never>>().not.toBeAny();
      expectTypeOf<HttpSchema.Headers<never>>().not.toBeAny();
      expectTypeOf<HttpSchema.Body<never>>().not.toBeAny();
      expectTypeOf<HttpSchema.SearchParams<never>>().not.toBeAny();
      expectTypeOf<HttpSchema.PathParams<never>>().not.toBeAny();
      expectTypeOf<HttpSchema.FormData<never>>().not.toBeAny();

      expectTypeOf<HttpMethod>().not.toBeAny();
      expectTypeOf<HttpStatusCode>().not.toBeAny();
      expectTypeOf<HttpStatusCode.Information>().not.toBeAny();
      expectTypeOf<HttpStatusCode.Success>().not.toBeAny();
      expectTypeOf<HttpStatusCode.Redirection>().not.toBeAny();
      expectTypeOf<HttpStatusCode.ClientError>().not.toBeAny();
      expectTypeOf<HttpStatusCode.ServerError>().not.toBeAny();
      expectTypeOf<HttpMethodsSchema>().not.toBeAny();
      expectTypeOf<HttpMethodSchema>().not.toBeAny();
      expectTypeOf<HttpRequestSchema>().not.toBeAny();
      expectTypeOf<HttpResponseSchemaByStatusCode>().not.toBeAny();
      expectTypeOf<HttpResponseSchema>().not.toBeAny();
      expectTypeOf<HttpResponseSchemaStatusCode<never>>().not.toBeAny();

      expectTypeOf<HttpSchemaMethod<never>>().not.toBeAny();
      expectTypeOf<HttpSchemaPath<never, never>>().not.toBeAny();
      expectTypeOf<HttpSchemaPath.Literal<never, never>>().not.toBeAny();
      expectTypeOf<HttpSchemaPath.NonLiteral<never, never>>().not.toBeAny();
      expectTypeOf<InferPathParams<never>>().not.toBeAny();
      expectTypeOf<MergeHttpResponsesByStatusCode<never>>().not.toBeAny();
      expectTypeOf<AllowAnyStringInPathParams<never>>().not.toBeAny();
      expect(Array.isArray(HTTP_METHODS)).toBe(true);
      expectTypeOf<HttpRequestBodySchema<never>>().not.toBeAny();
      expectTypeOf<HttpRequestHeadersSchema<never>>().not.toBeAny();
      expectTypeOf<HttpRequestSearchParamsSchema<never>>().not.toBeAny();
      expectTypeOf<HttpResponseBodySchema<never, never>>().not.toBeAny();
      expectTypeOf<HttpResponseHeadersSchema<never, never>>().not.toBeAny();
      expectTypeOf<LiteralHttpSchemaPathFromNonLiteral<never, never, never>>().not.toBeAny();

      expectTypeOf(parseHttpBody).not.toBeAny();
      expect(typeof parseHttpBody).toBe('function');

      expectTypeOf<HttpInvalidJSONError>().not.toBeAny();
      expect(typeof HttpInvalidJSONError).toBe('function');

      expectTypeOf<HttpInvalidFormDataError>().not.toBeAny();
      expect(typeof HttpInvalidFormDataError).toBe('function');
    });

    it('should return an HttpSearchParams instance when parsing URL-encoded bodies', async () => {
      const request = new Request('http://localhost/resource', {
        method: 'POST',
        body: new URLSearchParams('tag=first&tag=second'),
      });

      const body = await parseHttpBody(request);
      expect(body).toBeInstanceOf(HttpSearchParams);
    });

    it('should return an HttpFormData instance when parsing multipart bodies', async () => {
      const formData = new FormData();
      formData.append('message', 'hello');
      const request = new Request('http://localhost/resource', {
        method: 'POST',
        body: formData,
      });

      const body = await parseHttpBody(request);
      expect(body).toBeInstanceOf(HttpFormData);
    });

    it('should reject invalid JSON with an HttpInvalidJSONError', async () => {
      const request = new Request('http://localhost/resource', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{invalid}',
      });

      await expect(parseHttpBody(request)).rejects.toBeInstanceOf(HttpInvalidJSONError);
    });
  });

  describe('@zimic/fetch', () => {
    it('exports all expected resources from @zimic/fetch', () => {
      expect(typeof createFetch).toBe('function');
      expectTypeOf<Fetch<never>>().not.toBeAny();
      expectTypeOf<Fetch.Loose>().not.toBeAny();
      expectTypeOf<FetchOptions<never>>().not.toBeAny();
      expectTypeOf<FetchDefaults<never>>().not.toBeAny();
      expectTypeOf<InferFetchSchema<never>>().not.toBeAny();
      expectTypeOf<FetchInput<never, never, never>>().not.toBeAny();
      expectTypeOf<FetchRequest<never, never, never>>().not.toBeAny();
      expect(typeof FetchRequest).toBe('function');
      expectTypeOf<FetchRequestObject>().not.toBeAny();
      expectTypeOf<FetchRequestObjectOptions>().not.toBeAny();
      expectTypeOf<FetchRequestObjectOptions.WithBody>().not.toBeAny();
      expectTypeOf<FetchRequestObjectOptions.WithoutBody>().not.toBeAny();
      expectTypeOf<FetchRequestConstructor<never>>().not.toBeAny();
      expectTypeOf<FetchRequestInit<never, never, never>>().not.toBeAny();
      expectTypeOf<FetchRequestInit.Defaults<never>>().not.toBeAny();
      expectTypeOf<FetchRequestInit.DefaultHeaders<never>>().not.toBeAny();
      expectTypeOf<FetchRequestInit.DefaultSearchParams<never>>().not.toBeAny();
      expectTypeOf<FetchRequestInit.DefaultBody<never>>().not.toBeAny();
      expectTypeOf<FetchRequestInit.Loose>().not.toBeAny();
      expectTypeOf<FetchResponse<never, never, never>>().not.toBeAny();
      expect(typeof FetchResponse).toBe('function');
      expectTypeOf<FetchResponseConstructor>().not.toBeAny();
      expectTypeOf<FetchResponseInit<never, never, never>>().not.toBeAny();
      expectTypeOf<FetchResponseStatusCode<never, never, never>>().not.toBeAny();
      expectTypeOf<FetchResponsePerStatusCode<never, never, never, never>>().not.toBeAny();
      expectTypeOf<FetchResponseObject>().not.toBeAny();
      expectTypeOf<FetchResponseObjectOptions>().not.toBeAny();
      expectTypeOf<FetchResponseObjectOptions.WithBody>().not.toBeAny();
      expectTypeOf<FetchResponseObjectOptions.WithoutBody>().not.toBeAny();
      expectTypeOf<FetchResponseError<never, never, never>>().not.toBeAny();
      expect(typeof FetchResponseError).toBe('function');
      expectTypeOf<FetchResponseErrorObject>().not.toBeAny();
      expectTypeOf<FetchResponseErrorObjectOptions>().not.toBeAny();
      expectTypeOf<FetchResponseErrorObjectOptions.WithBody>().not.toBeAny();
      expectTypeOf<FetchResponseErrorObjectOptions.WithoutBody>().not.toBeAny();
      expectTypeOf<JSONStringified<never>>().not.toBeAny();
    });
  });

  describe('@zimic/ws', () => {
    it('exports all expected resources from @zimic/ws', () => {
      expectTypeOf<WebSocketClient<never>>().not.toBeAny();
      expect(typeof WebSocketClient).toBe('function');

      expectTypeOf<WebSocketTimeoutError>().not.toBeAny();
      expect(typeof WebSocketTimeoutError).toBe('function');

      expectTypeOf<WebSocketOpenTimeoutError>().not.toBeAny();
      expect(typeof WebSocketOpenTimeoutError).toBe('function');

      expectTypeOf<WebSocketCloseTimeoutError>().not.toBeAny();
      expect(typeof WebSocketCloseTimeoutError).toBe('function');

      expectTypeOf<WebSocketJSONStringified<never>>().not.toBeAny();
      expectTypeOf<WebSocketSchemaPath<never>>().not.toBeAny();
      expectTypeOf<WebSocketSchemaMessage<never>>().not.toBeAny();
      expectTypeOf<WebSocketSchemaMessage.Server<never>>().not.toBeAny();
      expectTypeOf<WebSocketSchemaMessage.Client<never>>().not.toBeAny();
      expectTypeOf<WebSocketInferPathParams<never>>().not.toBeAny();
      expectTypeOf<WebSocketPathSchema>().not.toBeAny();
      expectTypeOf<WebSocketConnectionSchema>().not.toBeAny();
      expectTypeOf<WebSocketMessageSchema>().not.toBeAny();
      expectTypeOf<LiteralWebSocketSchemaPathFromNonLiteral<never, never>>().not.toBeAny();
      expectTypeOf<WebSocketConnectionSearchParamsSchema<never>>().not.toBeAny();
      expectTypeOf<WebSocketConnectionProtocolSchema<never>>().not.toBeAny();
      expectTypeOf<WebSocketJSONValue>().not.toBeAny();
      expectTypeOf<WebSocketHttpSearchParamsSchema>().not.toBeAny();
      expectTypeOf<WebSocketSchema.Path<never>>().not.toBeAny();
      expectTypeOf<WebSocketSchema.Connection<never>>().not.toBeAny();
      expectTypeOf<WebSocketSchema.Message<never>>().not.toBeAny();
      expectTypeOf<WebSocketSchema.SearchParams<never>>().not.toBeAny();
      expectTypeOf<WebSocketSchema.PathParams<never>>().not.toBeAny();
    });
  });

  describe('@zimic/interceptor', () => {
    it('exports all expected resources from @zimic/interceptor/http', () => {
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      expectTypeOf<InterceptorInvalidJSONError>().not.toBeAny();
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      expect(typeof InterceptorInvalidJSONError).toBe('function');

      // eslint-disable-next-line @typescript-eslint/no-deprecated
      expectTypeOf<InterceptorInvalidFormDataError>().not.toBeAny();
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      expect(typeof InterceptorInvalidFormDataError).toBe('function');

      expectTypeOf(createHttpInterceptor).not.toBeAny();
      expect(typeof createHttpInterceptor).toBe('function');

      expectTypeOf<UnhandledRequestStrategy>().not.toBeAny();
      expectTypeOf<UnhandledRequestStrategy.Action>().not.toBeAny();
      expectTypeOf<UnhandledRequestStrategy.Declaration>().not.toBeAny();
      expectTypeOf<UnhandledRequestStrategy.DeclarationFactory>().not.toBeAny();
      expectTypeOf<UnhandledRequestStrategy.Local>().not.toBeAny();
      expectTypeOf<UnhandledRequestStrategy.LocalDeclaration>().not.toBeAny();
      expectTypeOf<UnhandledRequestStrategy.LocalDeclarationFactory>().not.toBeAny();
      expectTypeOf<UnhandledRequestStrategy.Remote>().not.toBeAny();
      expectTypeOf<UnhandledRequestStrategy.RemoteDeclaration>().not.toBeAny();
      expectTypeOf<UnhandledRequestStrategy.RemoteDeclarationFactory>().not.toBeAny();

      expectTypeOf<HttpInterceptor<never>>().not.toBeAny();
      expectTypeOf<LocalHttpInterceptor<never>>().not.toBeAny();
      expectTypeOf<RemoteHttpInterceptor<never>>().not.toBeAny();
      expectTypeOf<HttpInterceptorPlatform>().not.toBeAny();
      expectTypeOf<HttpInterceptorType>().not.toBeAny();
      expectTypeOf<HttpInterceptorAuthOptions>().not.toBeAny();
      expectTypeOf<HttpInterceptorOptions>().not.toBeAny();
      expectTypeOf<LocalHttpInterceptorOptions>().not.toBeAny();
      expectTypeOf<RemoteHttpInterceptorOptions>().not.toBeAny();
      expectTypeOf<InferHttpInterceptorSchema<never>>().not.toBeAny();
      expectTypeOf<HttpInterceptorRequest<never, never>>().not.toBeAny();
      expectTypeOf<HttpInterceptorResponse<never, never>>().not.toBeAny();
      expectTypeOf<InterceptedHttpInterceptorRequest<never, never>>().not.toBeAny();
      expectTypeOf<UnhandledHttpInterceptorRequest>().not.toBeAny();

      expectTypeOf<HttpRequestHandler<never, never, never>>().not.toBeAny();
      expectTypeOf<LocalHttpRequestHandler<never, never, never>>().not.toBeAny();
      expectTypeOf<RemoteHttpRequestHandler<never, never, never>>().not.toBeAny();
      expectTypeOf<SyncedRemoteHttpRequestHandler<never, never, never>>().not.toBeAny();
      expectTypeOf<PendingRemoteHttpRequestHandler<never, never, never>>().not.toBeAny();
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      expectTypeOf<HttpRequestHandlerResponseDeclaration<never, never>>().not.toBeAny();
      expectTypeOf<HttpRequestHandlerResponseStaticDeclaration<never, never>>().not.toBeAny();
      expectTypeOf<HttpRequestHandlerResponseComputedDeclaration<never, never, never>>().not.toBeAny();
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      expectTypeOf<HttpRequestHandlerResponseDeclarationFactory<never, never, never>>().not.toBeAny();
      expectTypeOf<HttpRequestHandlerResponseDelayFactory<never, never>>().not.toBeAny();

      expectTypeOf<HttpRequestHandlerRestriction<never, never, never>>().not.toBeAny();
      expectTypeOf<HttpRequestHandlerComputedRestriction<never, never, never>>().not.toBeAny();
      expectTypeOf<HttpRequestHandlerHeadersStaticRestriction<never, never, never>>().not.toBeAny();
      expectTypeOf<HttpRequestHandlerSearchParamsStaticRestriction<never, never, never>>().not.toBeAny();
      expectTypeOf<HttpRequestHandlerStaticRestriction<never, never, never>>().not.toBeAny();
      expectTypeOf<HttpRequestHandlerBodyStaticRestriction<never, never, never>>().not.toBeAny();

      expectTypeOf<RunningHttpInterceptorError>().not.toBeAny();
      expect(typeof RunningHttpInterceptorError).toBe('function');

      expectTypeOf<NotRunningHttpInterceptorError>().not.toBeAny();
      expect(typeof NotRunningHttpInterceptorError).toBe('function');

      expectTypeOf<UnknownHttpInterceptorPlatformError>().not.toBeAny();
      expect(typeof UnknownHttpInterceptorPlatformError).toBe('function');

      expectTypeOf<UnknownHttpInterceptorTypeError>().not.toBeAny();
      expect(typeof UnknownHttpInterceptorTypeError).toBe('function');

      expectTypeOf<RequestSavingSafeLimitExceededError>().not.toBeAny();
      expect(typeof RequestSavingSafeLimitExceededError).toBe('function');

      expectTypeOf<HttpUnregisteredBrowserServiceWorkerError>().not.toBeAny();
      expect(typeof HttpUnregisteredBrowserServiceWorkerError).toBe('function');

      expectTypeOf<DisabledRequestSavingError>().not.toBeAny();
      expect(typeof DisabledRequestSavingError).toBe('function');

      expectTypeOf<HttpTimesCheckError>().not.toBeAny();
      expect(typeof HttpTimesCheckError).toBe('function');

      // eslint-disable-next-line @typescript-eslint/no-deprecated
      expectTypeOf<TimesCheckError>().not.toBeAny();
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      expect(typeof TimesCheckError).toBe('function');
    });

    it('exports all expected resources from @zimic/interceptor/experimental/ws/socket.io', () => {
      expectTypeOf(createSocketIOProtocol).not.toBeAny();
      expect(typeof createSocketIOProtocol).toBe('function');

      expectTypeOf<SocketIOSchema>().not.toBeAny();
      expectTypeOf<SocketIOEventMessage>().not.toBeAny();
      expectTypeOf<SocketIOAckMessage>().not.toBeAny();
      expectTypeOf<SocketIOMessage>().not.toBeAny();
      expectTypeOf<SocketIOParser>().not.toBeAny();
      expectTypeOf<SocketIOPollingSchema>().not.toBeAny();
      expectTypeOf<SocketIOProtocolOptions>().not.toBeAny();

      expectTypeOf<SharedSocketIOProtocolError>().not.toBeAny();
      expect(typeof SharedSocketIOProtocolError).toBe('function');

      expectTypeOf<MismatchedSocketIOProtocolOptionsError>().not.toBeAny();
      expect(typeof MismatchedSocketIOProtocolOptionsError).toBe('function');

      expectTypeOf<InvalidSocketIOPollingInterceptorError>().not.toBeAny();
      expect(typeof InvalidSocketIOPollingInterceptorError).toBe('function');
    });

    it('exports all expected resources from @zimic/interceptor/experimental/ws', () => {
      expectTypeOf(createWebSocketInterceptor).not.toBeAny();
      expect(typeof createWebSocketInterceptor).toBe('function');

      expectTypeOf<WebSocketInterceptor<never>>().not.toBeAny();
      expectTypeOf<LocalWebSocketInterceptor<never>>().not.toBeAny();
      expectTypeOf<RemoteWebSocketInterceptor<never>>().not.toBeAny();
      expectTypeOf<WebSocketInterceptorPlatform>().not.toBeAny();
      expectTypeOf<WebSocketInterceptorType>().not.toBeAny();
      expectTypeOf<WebSocketInterceptorAuthOptions>().not.toBeAny();
      expectTypeOf<WebSocketInterceptorOptions<never>>().not.toBeAny();
      expectTypeOf<LocalWebSocketInterceptorOptions<never>>().not.toBeAny();
      expectTypeOf<RemoteWebSocketInterceptorOptions<never>>().not.toBeAny();
      expectTypeOf<WebSocketInterceptorMessageSaving>().not.toBeAny();
      expectTypeOf<WebSocketInterceptorConnectionSaving>().not.toBeAny();
      expectTypeOf<UnhandledMessageStrategy>().not.toBeAny();
      expectTypeOf<UnhandledMessageStrategy.Declaration>().not.toBeAny();
      expectTypeOf<UnhandledMessageStrategy.DeclarationFactory>().not.toBeAny();
      expectTypeOf<UnhandledConnectionStrategy>().not.toBeAny();
      expectTypeOf<UnhandledConnectionStrategy.Action>().not.toBeAny();
      expectTypeOf<UnhandledConnectionStrategy.Declaration>().not.toBeAny();
      expectTypeOf<UnhandledConnectionStrategy.DeclarationFactory>().not.toBeAny();
      expectTypeOf<InferWebSocketInterceptorSchema<never>>().not.toBeAny();
      expectTypeOf<InterceptedWebSocketInterceptorMessage<never>>().not.toBeAny();
      expectTypeOf<WebSocketInterceptorClient<never>>().not.toBeAny();
      expectTypeOf<WebSocketInterceptorServer<never>>().not.toBeAny();
      expectTypeOf<WebSocketInterceptorServerSendOptions<never>>().not.toBeAny();
      expectTypeOf<WebSocketInterceptorProtocol<never>>().not.toBeAny();

      expectTypeOf<WebSocketMessageHandler<never>>().not.toBeAny();
      expectTypeOf<LocalWebSocketMessageHandler<never>>().not.toBeAny();
      expectTypeOf<RemoteWebSocketMessageHandler<never>>().not.toBeAny();
      expectTypeOf<SyncedRemoteWebSocketMessageHandler<never>>().not.toBeAny();
      expectTypeOf<PendingRemoteWebSocketMessageHandler<never>>().not.toBeAny();
      expectTypeOf<WebSocketMessageHandlerMessageCallback<never>>().not.toBeAny();
      expectTypeOf<WebSocketMessageHandlerMessageContext<never>>().not.toBeAny();
      expectTypeOf<WebSocketMessageHandlerMessageStaticDeclaration<never>>().not.toBeAny();
      expectTypeOf<WebSocketMessageHandlerMessageComputedDeclaration<never, never>>().not.toBeAny();
      expectTypeOf<WebSocketMessageHandlerMessageDeclaration<never, never>>().not.toBeAny();
      expectTypeOf<WebSocketMessageHandlerDelayFactory<never>>().not.toBeAny();
      expectTypeOf<WebSocketMessageHandlerRestriction<never>>().not.toBeAny();
      expectTypeOf<WebSocketMessageHandlerStaticRestriction<never>>().not.toBeAny();
      expectTypeOf<WebSocketMessageHandlerStaticRestrictionOptions>().not.toBeAny();
      expectTypeOf<WebSocketMessageHandlerComputedRestriction<never>>().not.toBeAny();
      expectTypeOf<WebSocketMessageHandlerSenderRestriction>().not.toBeAny();

      expectTypeOf<WebSocketInterceptorConnectionRequest>().not.toBeAny();
      expectTypeOf<UnhandledWebSocketInterceptorConnectionRequest>().not.toBeAny();
      expectTypeOf<WebSocketInterceptorMessageData<never>>().not.toBeAny();
      expectTypeOf<WebSocketInterceptorPathMessage.Client<never, never>>().not.toBeAny();
      expectTypeOf<WebSocketInterceptorPathMessage.Server<never, never>>().not.toBeAny();
      expectTypeOf<WebSocketConnectionHandler<never>>().not.toBeAny();
      expectTypeOf<LocalWebSocketConnectionHandler<never>>().not.toBeAny();
      expectTypeOf<RemoteWebSocketConnectionHandler<never>>().not.toBeAny();
      expectTypeOf<SyncedRemoteWebSocketConnectionHandler<never>>().not.toBeAny();
      expectTypeOf<PendingRemoteWebSocketConnectionHandler<never>>().not.toBeAny();
      expectTypeOf<WebSocketConnectionHandlerConnectionCallback<never>>().not.toBeAny();
      expectTypeOf<WebSocketConnectionHandlerResponseStaticDeclaration>().not.toBeAny();
      expectTypeOf<WebSocketConnectionHandlerResponseComputedDeclaration>().not.toBeAny();
      expectTypeOf<WebSocketConnectionHandlerResponseDeclaration>().not.toBeAny();
      expectTypeOf<WebSocketConnectionHandlerDelayFactory>().not.toBeAny();
      expectTypeOf<WebSocketConnectionHandlerRestriction>().not.toBeAny();
      expectTypeOf<WebSocketConnectionHandlerStaticRestriction>().not.toBeAny();
      expectTypeOf<WebSocketConnectionHandlerComputedRestriction>().not.toBeAny();

      expectTypeOf<RunningWebSocketInterceptorError>().not.toBeAny();
      expect(typeof RunningWebSocketInterceptorError).toBe('function');

      expectTypeOf<NotRunningWebSocketInterceptorError>().not.toBeAny();
      expect(typeof NotRunningWebSocketInterceptorError).toBe('function');

      expectTypeOf<UnknownWebSocketInterceptorPlatformError>().not.toBeAny();
      expect(typeof UnknownWebSocketInterceptorPlatformError).toBe('function');

      expectTypeOf<UnknownWebSocketInterceptorTypeError>().not.toBeAny();
      expect(typeof UnknownWebSocketInterceptorTypeError).toBe('function');

      expectTypeOf<MessageSavingSafeLimitExceededError>().not.toBeAny();
      expect(typeof MessageSavingSafeLimitExceededError).toBe('function');

      expectTypeOf<ConnectionSavingSafeLimitExceededError>().not.toBeAny();
      expect(typeof ConnectionSavingSafeLimitExceededError).toBe('function');

      expectTypeOf<WebSocketUnregisteredBrowserServiceWorkerError>().not.toBeAny();
      expect(typeof WebSocketUnregisteredBrowserServiceWorkerError).toBe('function');

      expectTypeOf<DisabledMessageSavingError>().not.toBeAny();
      expect(typeof DisabledMessageSavingError).toBe('function');

      expectTypeOf<DisabledConnectionSavingError>().not.toBeAny();
      expect(typeof DisabledConnectionSavingError).toBe('function');

      expectTypeOf<WebSocketTimesCheckError>().not.toBeAny();
      expect(typeof WebSocketTimesCheckError).toBe('function');
    });
  });
});
