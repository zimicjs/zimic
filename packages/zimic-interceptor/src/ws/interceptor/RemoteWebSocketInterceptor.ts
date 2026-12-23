import { WebSocketSchema, WebSocketSchemaPath } from '@zimic/ws';

import RemoteWebSocketConnectionHandler from '../connectionHandler/RemoteWebSocketConnectionHandler';
import RemoteWebSocketMessageHandler from '../messageHandler/RemoteWebSocketMessageHandler';
import RunningWebSocketInterceptorError from './errors/RunningWebSocketInterceptorError';
import {
  WebSocketInterceptorClient as PublicWebSocketInterceptorClient,
  WebSocketInterceptorServer as PublicWebSocketInterceptorServer,
} from './types/messages';
import {
  RemoteWebSocketInterceptorOptions,
  UnhandledConnectionStrategy,
  UnhandledMessageStrategy,
} from './types/options';
import {
  RemoteWebSocketInterceptor as PublicRemoteWebSocketInterceptor,
  WebSocketInterceptorConnectionSaving,
  WebSocketInterceptorMessageSaving,
} from './types/public';
import { WebSocketInterceptorHandlerPath } from './types/schema';
import WebSocketInterceptorImplementation from './WebSocketInterceptorImplementation';
import WebSocketInterceptorStore from './WebSocketInterceptorStore';

class RemoteWebSocketInterceptor<Schema extends WebSocketSchema> implements PublicRemoteWebSocketInterceptor<Schema> {
  private store = new WebSocketInterceptorStore();
  implementation: WebSocketInterceptorImplementation<Schema>;
  #auth?: RemoteWebSocketInterceptorOptions<Schema>['auth'];

  constructor(options: RemoteWebSocketInterceptorOptions<Schema>) {
    const baseURL = new URL(options.baseURL);

    this.implementation = new WebSocketInterceptorImplementation<Schema>({
      type: 'remote',
      baseURL,
      messageSaving: options.messageSaving,
      connectionSaving: options.connectionSaving,
      onUnhandledConnection: options.onUnhandledConnection,
      onUnhandledMessage: options.onUnhandledMessage,
      protocol: options.protocol,
      MessageHandler: RemoteWebSocketMessageHandler,
      ConnectionHandler: RemoteWebSocketConnectionHandler,
      createWorker: () => {
        return this.store.getOrCreateRemoteWorker({
          serverURL: this.implementation.baseURL,
          auth: this.#auth,
        });
      },
      deleteWorker: () => {
        this.store.deleteRemoteWorker(this.implementation.baseURL, { auth: this.#auth });
      },
    });

    this.auth = options.auth;
  }

  get type() {
    return 'remote' as const;
  }

  get baseURL() {
    return this.implementation.baseURLAsString;
  }

  set baseURL(baseURL: RemoteWebSocketInterceptorOptions<Schema>['baseURL']) {
    this.implementation.baseURL = new URL(baseURL);
  }

  get auth() {
    return this.#auth;
  }

  set auth(auth: RemoteWebSocketInterceptorOptions<Schema>['auth'] | undefined) {
    const cannotChangeAuthWhileRunningMessage =
      'Did you forget to call `await interceptor.stop()` before changing the authentication parameters?';

    if (this.isRunning || this.implementation.isStarting) {
      throw new RunningWebSocketInterceptorError(cannotChangeAuthWhileRunningMessage);
    }

    if (!auth) {
      this.#auth = undefined;
      return;
    }

    this.#auth = new Proxy(
      { ...auth },
      {
        set: (target, property, value) => {
          if (this.isRunning || this.implementation.isStarting) {
            throw new RunningWebSocketInterceptorError(cannotChangeAuthWhileRunningMessage);
          }
          return Reflect.set(target, property, value);
        },
      },
    );
  }

  get platform() {
    return this.implementation.platform;
  }

  get isRunning() {
    return this.implementation.isRunning;
  }

  get messageSaving() {
    return this.implementation.messageSaving;
  }

  set messageSaving(messageSaving: WebSocketInterceptorMessageSaving) {
    this.implementation.messageSaving = messageSaving;
  }

  get connectionSaving() {
    return this.implementation.connectionSaving;
  }

  set connectionSaving(connectionSaving: WebSocketInterceptorConnectionSaving) {
    this.implementation.connectionSaving = connectionSaving;
  }

  get onUnhandledConnection() {
    return this.implementation.onUnhandledConnection;
  }

  set onUnhandledConnection(onUnhandledConnection: UnhandledConnectionStrategy | undefined) {
    this.implementation.onUnhandledConnection = onUnhandledConnection;
  }

  get onUnhandledMessage() {
    return this.implementation.onUnhandledMessage;
  }

  set onUnhandledMessage(onUnhandledMessage: UnhandledMessageStrategy | undefined) {
    this.implementation.onUnhandledMessage = onUnhandledMessage;
  }

  message<Path extends WebSocketSchemaPath.NonLiteral<Schema> = never>(path?: Path) {
    return this.implementation.message<WebSocketInterceptorHandlerPath<Schema, Path>>(
      path,
    ) as RemoteWebSocketMessageHandler<Schema, WebSocketInterceptorHandlerPath<Schema, Path>>;
  }

  connection<Path extends WebSocketSchemaPath.NonLiteral<Schema> = never>(path?: Path) {
    return this.implementation.connection<WebSocketInterceptorHandlerPath<Schema, Path>>(
      path,
    ) as RemoteWebSocketConnectionHandler<Schema, WebSocketInterceptorHandlerPath<Schema, Path>>;
  }

  get server(): PublicWebSocketInterceptorServer<Schema> {
    return this.implementation.server;
  }

  get clients(): readonly PublicWebSocketInterceptorClient<Schema>[] {
    return this.implementation.clients;
  }

  async start() {
    await this.implementation.start();
  }

  async stop() {
    await this.implementation.stop();
  }

  async checkTimes() {
    this.implementation.checkTimes();
    return Promise.resolve();
  }

  async clear() {
    await this.implementation.clear();
  }
}

export default RemoteWebSocketInterceptor;
