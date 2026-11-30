/**
 * WebSocket interceptors are experimental. The API is subject to change without a major version bump. Use with caution.
 *
 * @see {@link https://zimic.dev/docs/interceptor/guides/ws/socket-io#handling-event-messages Handling event messages}
 */
export interface SocketIOEventMessage<
  Type extends string = string,
  Data = unknown,
  Args extends unknown[] = unknown[],
> {
  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/socket-io#handling-event-messages Handling event messages} */
  type: Type;
  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/socket-io#handling-event-messages Handling event messages} */
  data?: Data;
  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/socket-io#handling-event-messages Handling event messages} */
  args?: Args;
  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/socket-io#acknowledging-event-messages Acknowledging event messages} */
  ackId?: number;
}

/**
 * WebSocket interceptors are experimental. The API is subject to change without a major version bump. Use with caution.
 *
 * @see {@link https://zimic.dev/docs/interceptor/guides/ws/socket-io#acknowledging-event-messages Acknowledging event messages}
 */
export interface SocketIOAckMessage<Data = unknown, Args extends unknown[] = unknown[]> {
  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/socket-io#acknowledging-event-messages Acknowledging event messages} */
  ackId: number;
  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/socket-io#acknowledging-event-messages Acknowledging event messages} */
  data?: Data;
  /** @see {@link https://zimic.dev/docs/interceptor/guides/ws/socket-io#acknowledging-event-messages Acknowledging event messages} */
  args?: Args;
}

/**
 * WebSocket interceptors are experimental. The API is subject to change without a major version bump. Use with caution.
 *
 * @see {@link https://zimic.dev/docs/interceptor/guides/ws/socket-io#handling-event-messages Handling event messages}
 */
export type SocketIOMessage = SocketIOEventMessage | SocketIOAckMessage;
