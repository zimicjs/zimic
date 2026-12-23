import type { SocketIOProtocolOptions } from '../types/options';

/** @see {@link https://zimic.dev/docs/interceptor/guides/ws/socket-io#namespaces Socket.IO namespaces} */
class MismatchedSocketIOProtocolOptionsError extends Error {
  constructor(optionName: keyof Pick<SocketIOProtocolOptions, 'parser' | 'polling'>, baseURL: string) {
    super(`The Socket.IO protocols sharing connections to ${baseURL} must use the same \`${optionName}\` option.`);
    this.name = 'MismatchedSocketIOProtocolOptionsError';
  }
}

export default MismatchedSocketIOProtocolOptionsError;
