import type { WebSocketSchema } from '@zimic/ws';

/** @see {@link https://zimic.dev/docs/interceptor/guides/ws/socket-io#enabling-socketio-in-a-websocket-interceptor Enabling Socket.IO in a WebSocket interceptor} */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Parameters are contravariant, so only `any` accepts events with typed parameters.
export type SocketIOEventsMap = Record<string, (...args: any[]) => void>;

/** An object type of any shape, including interfaces. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Interfaces have no implicit index signature, so only `any` values accept them.
type LooseSocketIORecord = Record<string, any>;

type SocketIOAckCallback = SocketIOEventsMap[string];

type SocketIOEventParameters<Event> = Event extends (...args: infer EventParameters) => void ? EventParameters : never;

// Events declared with rest parameters, as in the default events map, have no known arguments.
type SocketIOArguments<Arguments extends unknown[]> = number extends Arguments['length']
  ? { data?: unknown; args?: unknown[] }
  : Arguments extends [infer Data, ...infer Rest]
    ? Rest extends []
      ? { data: Data }
      : { data: Data; args: Rest }
    : { data?: undefined };

// A trailing callback, required or optional, declares the acknowledgement of the event instead of an argument.
type SocketIOEventArguments<EventParameters extends unknown[]> =
  Required<EventParameters> extends [...infer Arguments, SocketIOAckCallback] ? Arguments : EventParameters;

type SocketIOEventAckId<EventParameters extends unknown[]> = number extends EventParameters['length']
  ? { ackId?: number }
  : EventParameters extends [...unknown[], SocketIOAckCallback]
    ? { ackId: number }
    : Required<EventParameters> extends [...unknown[], SocketIOAckCallback]
      ? { ackId?: number }
      : unknown;

// Interceptors send server events, which expect no acknowledgement from clients. User code may bypass this type, so the
// protocol also rejects an `ackId` at runtime.
type SocketIOServerEventMessages<Events extends LooseSocketIORecord> = {
  [Type in keyof Events & string]: { type: Type; ackId?: never } & SocketIOArguments<
    SocketIOEventArguments<SocketIOEventParameters<Events[Type]>>
  >;
}[keyof Events & string];

type SocketIOClientEventMessages<Events extends LooseSocketIORecord> = {
  [Type in keyof Events & string]: { type: Type } & SocketIOArguments<
    SocketIOEventArguments<SocketIOEventParameters<Events[Type]>>
  > &
    SocketIOEventAckId<SocketIOEventParameters<Events[Type]>>;
}[keyof Events & string];

type SocketIOAckMessageFromParameters<EventParameters extends unknown[]> = number extends EventParameters['length']
  ? { ackId: number } & SocketIOArguments<unknown[]>
  : Required<EventParameters> extends [...unknown[], (...args: infer AckArguments) => void]
    ? { ackId: number } & SocketIOArguments<AckArguments>
    : never;

type SocketIOAckMessages<Events extends LooseSocketIORecord> = {
  [Type in keyof Events & string]: SocketIOAckMessageFromParameters<SocketIOEventParameters<Events[Type]>>;
}[keyof Events & string];

/** @see {@link https://zimic.dev/docs/interceptor/guides/ws/socket-io#enabling-socketio-in-a-websocket-interceptor Enabling Socket.IO in a WebSocket interceptor} */
export type SocketIOSchema<
  ServerToClientEvents extends LooseSocketIORecord = SocketIOEventsMap,
  ClientToServerEvents extends LooseSocketIORecord = ServerToClientEvents,
  Auth extends LooseSocketIORecord = Record<string, unknown>,
> = WebSocketSchema<{
  '/': {
    connection: {
      auth: Auth;
      error: { message: string; data?: unknown };
      // Socket.IO clients request no subprotocols. Declaring none also makes the connection share a key with
      // `WebSocketConnectionSchema`, whose keys are all optional, so TypeScript accepts it.
      protocols?: never;
    };
    // The server acknowledges client events, so acks are server messages.
    serverMessage: SocketIOServerEventMessages<ServerToClientEvents> | SocketIOAckMessages<ClientToServerEvents>;
    clientMessage: SocketIOClientEventMessages<ClientToServerEvents>;
  };
}>;
