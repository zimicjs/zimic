// Keep lines at most 66 characters long, so that the snippets do not scroll horizontally on desktop.

export const httpSchema = `
import { HttpSchema } from '@zimic/http';

interface User {
  username: string;
}

export type Schema = HttpSchema<{
  '/users': {
    POST: {
      request: { body: User };
      response: {
        201: { body: User };
        409: { body: { message: string } };
      };
    };

    GET: {
      request: { searchParams: { query?: string } };
      response: { 200: { body: User[] } };
    };
  };
}>;
`;

export const fetchClient = `
import { createFetch } from '@zimic/fetch';
import type { Schema } from './schema';

const fetch = createFetch<Schema>({
  baseURL: 'http://localhost:3000',
});

const response = await fetch('/users', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: 'me' }),
});

if (!response.ok) {
  throw response.error;
}

// highlight-next-line
const user = await response.json(); // User
`;

export const webSocketClient = `
import { WebSocketClient, WebSocketSchema } from '@zimic/ws';

export type Schema = WebSocketSchema<{
  '/': {
    message:
      | { type: 'message'; data: { text: string } }
      | { type: 'typing' };
  };
}>;

const client = new WebSocketClient<Schema>('ws://localhost:3000');
await client.open();

client.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  // highlight-next-line
  console.log(message.type); // 'message' | 'typing'
});

client.send(
  JSON.stringify({ type: 'message', data: { text: 'Hello!' } }),
);
`;

export const httpInterceptor = `
import { createHttpInterceptor } from '@zimic/interceptor/http';
import type { Schema } from './schema';

const interceptor = createHttpInterceptor<Schema>({
  baseURL: 'http://localhost:3000',
});

beforeAll(() => interceptor.start());
afterAll(() => interceptor.stop());

test('lists users', async () => {
  // highlight-start
  interceptor
    .get('/users')
    .respond({ status: 200, body: [{ username: 'me' }] });
  // highlight-end

  const response = await fetch('http://localhost:3000/users');
  console.log(await response.json()); // [{ username: 'me' }]
});
`;

export const webSocketInterceptor = `
import {
  createWebSocketInterceptor,
} from '@zimic/interceptor/experimental/ws';
import { WebSocketClient } from '@zimic/ws';
import type { Schema } from './chat';

const interceptor = createWebSocketInterceptor<Schema>({
  baseURL: 'ws://localhost:3000',
});

beforeAll(() => interceptor.start());
afterAll(() => interceptor.stop());

test('answers with typing', async () => {
  // highlight-start
  interceptor
    .message()
    .respond({ type: 'typing' });
  // highlight-end

  const chat = new WebSocketClient<Schema>('ws://localhost:3000');
  await chat.open();

  chat.addEventListener('message', (event) => {
    console.log(JSON.parse(event.data)); // { type: 'typing' }
  });

  chat.send(
    JSON.stringify({ type: 'message', data: { text: 'Hello!' } }),
  );
});
`;
