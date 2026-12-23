import type {
  WebSocketInterceptorProtocol,
  WebSocketInterceptorProtocolClientOptions,
  WebSocketInterceptorProtocolConnection,
  WebSocketInterceptorProtocolContext,
} from '../interceptor/types/protocol';
import SharedSocketIOProtocolError from './errors/SharedSocketIOProtocolError';
import { SocketIOEngine, type SocketIOEngineOptions, startSocketIOEngine } from './SocketIOEngine';
import type { SocketIOMessage } from './types/messages';

class SocketIOProtocol<ServerMessage extends SocketIOMessage> implements WebSocketInterceptorProtocol<ServerMessage> {
  private context!: WebSocketInterceptorProtocolContext<ServerMessage>;
  private engine?: SocketIOEngine;

  private isRunning = false;

  constructor(private options: SocketIOEngineOptions & { namespace: string }) {}

  get interceptor() {
    return this.context.interceptor;
  }

  get namespace() {
    return this.options.namespace;
  }

  get polling() {
    return this.options.polling;
  }

  get parser() {
    return this.options.parser;
  }

  async start(context: WebSocketInterceptorProtocolContext<ServerMessage>) {
    if (this.isRunning) {
      throw new SharedSocketIOProtocolError();
    }

    this.isRunning = true;
    this.context = context;

    try {
      const { engine, engineStart } = await startSocketIOEngine(context.interceptor, this);
      this.engine = engine;

      await engineStart;
    } catch (error) {
      await this.stop();
      throw error;
    }
  }

  async stop() {
    try {
      await this.engine?.stop(this);
    } finally {
      this.engine = undefined;
      this.isRunning = false;
    }
  }

  clear() {
    this.engine?.clear(this);
  }

  claimConnection(connection: WebSocketInterceptorProtocolConnection) {
    return this.engine?.claimConnection(connection);
  }

  openClient(options: WebSocketInterceptorProtocolClientOptions<ServerMessage>) {
    return this.context.openClient(options);
  }
}

export default SocketIOProtocol;
