import { describe, expectTypeOf, it } from 'vitest';

import { JSONStringified } from '@/types/json';
import { WebSocketSchema, WebSocketSchemaMessage } from '@/types/schema';

import { WebSocketClient } from '../WebSocketClient';
import { WebSocketClientTestSchema as Schema } from './utils';

describe('WebSocketClient > Types', () => {
  type MultiPathSchema = WebSocketSchema<{
    '/rooms/:roomId': {
      message: { type: 'chat'; text: string };
    };
    '/users/:userId': {
      message: { type: 'presence'; online: boolean };
    };
  }>;

  type UserMessage = WebSocketSchemaMessage<MultiPathSchema, '/users/:userId'>;

  it('should not require a path type argument if the schema has a single path', () => {
    function declareClient(url: string, socket: WebSocket) {
      const client = new WebSocketClient<Schema>(url);
      new WebSocketClient<Schema>(socket);

      client.send(JSON.stringify({ type: 'count', data: 1 }));

      // @ts-expect-error The message is not declared in the schema.
      client.send(JSON.stringify({ type: 'unknown' }) as JSONStringified<{ type: 'unknown' }>);
    }

    expectTypeOf(declareClient).toBeFunction();
  });

  it('should require a path type argument if the schema has multiple paths', () => {
    function declareClient(url: string, socket: WebSocket) {
      // @ts-expect-error The schema has multiple paths, so the client must declare its path.
      new WebSocketClient<MultiPathSchema>(url);

      // @ts-expect-error The schema has multiple paths, so the client must declare its path.
      new WebSocketClient<MultiPathSchema>(socket);
    }

    expectTypeOf(declareClient).toBeFunction();
  });

  it('should type messages from the declared path', () => {
    function declareClient(url: string) {
      const client = new WebSocketClient<MultiPathSchema, '/rooms/:roomId'>(url);

      client.send(JSON.stringify({ type: 'chat', text: 'hello' }));

      // @ts-expect-error The message belongs to another path.
      client.send(JSON.stringify({ type: 'presence', online: true }) as JSONStringified<UserMessage>);
    }

    expectTypeOf(declareClient).toBeFunction();
  });

  it('should not accept undeclared paths', () => {
    // @ts-expect-error The path is not declared in the schema.
    expectTypeOf<WebSocketClient<MultiPathSchema, '/unknown'>>().not.toBeAny();
  });
});
