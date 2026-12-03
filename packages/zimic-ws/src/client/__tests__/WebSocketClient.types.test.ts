import { describe, expectTypeOf, it } from 'vitest';

import { JSONStringified } from '@/types/json';
import { WebSocketMessageData, WebSocketSchema, WebSocketSchemaMessage } from '@/types/schema';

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

  type DirectionalSchema = WebSocketSchema<{
    '/rooms/:roomId': {
      message: { type: 'ping' };
      serverMessage: { type: 'chat:received'; text: string };
      clientMessage: { type: 'chat:send'; text: string };
    };
  }>;

  type DirectionalServerMessage = WebSocketSchemaMessage.Server<DirectionalSchema>;
  type DirectionalClientMessage = WebSocketSchemaMessage.Client<DirectionalSchema>;

  it('should send the client messages on the client side', () => {
    function declareClient(client: WebSocketClient<DirectionalSchema>) {
      client.send(JSON.stringify({ type: 'ping' }));
      client.send(JSON.stringify({ type: 'chat:send', text: 'hello' }));

      const serverOnlyMessage = JSON.stringify({ type: 'chat:received', text: 'hello' }) as JSONStringified<{
        type: 'chat:received';
        text: string;
      }>;

      // @ts-expect-error Only the server sends this message.
      client.send(serverOnlyMessage);
    }

    expectTypeOf(declareClient).toBeFunction();
  });

  it('should receive the server messages on the client side', () => {
    expectTypeOf<WebSocketClient.MessageEvent<DirectionalSchema>['data']>().toEqualTypeOf<
      WebSocketMessageData<DirectionalServerMessage>
    >();

    function declareClient(client: WebSocketClient<DirectionalSchema>) {
      client.onmessage = (event) => {
        expectTypeOf(event.data).toEqualTypeOf<WebSocketMessageData<DirectionalServerMessage>>();
      };

      client.addEventListener('message', (event) => {
        expectTypeOf(event.data).toEqualTypeOf<WebSocketMessageData<DirectionalServerMessage>>();
      });
    }

    expectTypeOf(declareClient).toBeFunction();
  });

  it('should send the server messages on the server side', () => {
    function declareClient(client: WebSocketClient<DirectionalSchema, '/rooms/:roomId', 'server'>) {
      client.send(JSON.stringify({ type: 'ping' }));
      client.send(JSON.stringify({ type: 'chat:received', text: 'hello' }));

      const clientOnlyMessage = JSON.stringify({ type: 'chat:send', text: 'hello' }) as JSONStringified<{
        type: 'chat:send';
        text: string;
      }>;

      // @ts-expect-error Only the client sends this message.
      client.send(clientOnlyMessage);
    }

    expectTypeOf(declareClient).toBeFunction();
  });

  it('should receive the client messages on the server side', () => {
    expectTypeOf<WebSocketClient.MessageEvent<DirectionalSchema, '/rooms/:roomId', 'server'>['data']>().toEqualTypeOf<
      WebSocketMessageData<DirectionalClientMessage>
    >();

    function declareClient(client: WebSocketClient<DirectionalSchema, '/rooms/:roomId', 'server'>) {
      client.onmessage = (event) => {
        expectTypeOf(event.data).toEqualTypeOf<WebSocketMessageData<DirectionalClientMessage>>();
      };

      client.addEventListener('message', (event) => {
        expectTypeOf(event.data).toEqualTypeOf<WebSocketMessageData<DirectionalClientMessage>>();
      });
    }

    expectTypeOf(declareClient).toBeFunction();
  });
});
