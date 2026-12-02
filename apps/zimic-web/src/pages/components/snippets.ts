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
      request: { searchParams: { q?: string } };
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
beforeEach(() => interceptor.clear());
afterEach(() => interceptor.checkTimes());
afterAll(() => interceptor.stop());

test('lists users', async () => {
  interceptor.get('/users')
    .with({ searchParams: { q: 'u' } })
    .respond({ status: 200, body: [{ username: 'me' }] })
    .times(1);

  const response = await fetch('http://localhost:3000/users?q=u');
  console.log(await response.json()); // [{ username: 'me' }]
});
`;

export const webSocketInterceptor = `
import { createWebSocketInterceptor } from '@zimic/interceptor/experimental/ws';
import type { Schema } from './chat';

const interceptor = createWebSocketInterceptor<Schema>({
  baseURL: 'ws://localhost:3000',
});

beforeAll(() => interceptor.start());
beforeEach(() => interceptor.clear());
afterEach(() => interceptor.checkTimes());
afterAll(() => interceptor.stop());

test('answers with typing', async () => {
  interceptor.message()
    .with({ type: 'message' })
    .respond({ type: 'typing' })
    .times(1);

  const socket = new WebSocket('ws://localhost:3000');

  socket.addEventListener('open', () => {
    socket.send(
      JSON.stringify({ type: 'message', data: { text: 'Hi!' } }),
    );
  });

  const message = await new Promise((resolve) => {
    socket.addEventListener('message', (event) => {
      resolve(JSON.parse(event.data));
    });
  });
  console.log(message); // { type: 'typing' }
});
`;
