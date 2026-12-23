import { assertTypeOf, ValidationError } from '@zimic/utils/validation';
import { isPacketValid, type Packet, PacketType } from 'socket.io-parser';

import type { WebSocketInterceptorProtocolOpenedClient } from '../interceptor/types/protocol';
import type { SocketIOMessage } from './types/messages';

function printInvalidMessage(message: object) {
  try {
    return JSON.stringify(message);
  } catch {
    // If `JSON.stringify` fails, we render the message as a string anyway.
    // eslint-disable-next-line @typescript-eslint/no-base-to-string
    return String(message);
  }
}

// Parsers are user code, and socket.io-parser accepts non-string event names.
export function receiveEventPacket(client: WebSocketInterceptorProtocolOpenedClient, packet: Packet) {
  if (!isPacketValid(packet)) {
    return;
  }

  // Valid event packets carry arrays of arguments.
  const [type, data, ...args] = packet.data as unknown[];

  if (typeof type !== 'string') {
    return;
  }

  client.receive({
    type,
    data,
    ...(args.length > 0 && { args }),
    ...(packet.id !== undefined && { ackId: packet.id }),
  } satisfies SocketIOMessage);
}

export function createMessagePacket(namespace: string, message: SocketIOMessage): Packet {
  // Messages come from user code that may bypass the schema types.
  const untypedMessage: unknown = message;

  assertTypeOf('message', untypedMessage, 'object');

  const hasAckId = 'ackId' in untypedMessage && untypedMessage.ackId !== undefined;

  if (!('type' in untypedMessage || hasAckId)) {
    throw new ValidationError(
      `Socket.IO messages must be objects with \`type\` or \`ackId\`, but received: ${printInvalidMessage(untypedMessage)}.`,
    );
  }

  if ('type' in message) {
    assertTypeOf('message.type', message.type, 'string');

    // Event packets have no ack ID, so they would drop it.
    if (message.ackId !== undefined) {
      throw new ValidationError(
        `Socket.IO events sent by interceptors must not have an \`ackId\`, but received: ${printInvalidMessage(message)}.`,
      );
    }
  }

  const hasNoArguments = message.data === undefined && message.args === undefined;
  const socketArguments = hasNoArguments ? [] : [message.data, ...(message.args ?? [])];

  const packet: Packet =
    'type' in message
      ? { type: PacketType.EVENT, nsp: namespace, data: [message.type, ...socketArguments] }
      : { type: PacketType.ACK, nsp: namespace, id: message.ackId, data: socketArguments };

  if (!isPacketValid(packet)) {
    throw new ValidationError(
      `Socket.IO messages must not have a reserved \`type\` or a non-integer \`ackId\`, but received: ${printInvalidMessage(message)}.`,
    );
  }

  return packet;
}
