// Keep lines at most 56 characters long, except imports, so that the snippets do not scroll horizontally on desktop.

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
import { Schema } from './schema';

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
  '/chat': {
    message:
      | { type: 'message'; data: { text: string } }
      | { type: 'typing'; data: { username: string } };
  };
}>;

const client = new WebSocketClient<Schema>(
  'ws://localhost:3000/chat',
);

await client.open();

client.addEventListener('message', (event) => {
  const message = JSON.parse(event.data);
  // highlight-next-line
  console.log(message.type); // 'message' | 'typing'
});

client.send(
  JSON.stringify({
    type: 'message',
    data: { text: 'Hello!' },
  }),
);
`;

export const httpInterceptor = `
import { createHttpInterceptor } from '@zimic/interceptor/http';
import { Schema } from './schema';

const interceptor = createHttpInterceptor<Schema>({
  baseURL: 'http://localhost:3000',
});

beforeAll(() => interceptor.start());
beforeEach(() => interceptor.clear());
afterEach(() => interceptor.checkTimes());
afterAll(() => interceptor.stop());

test('searches users', async () => {
  // highlight-start
  interceptor
    .get('/users')
    .with({ searchParams: { query: 'u' } })
    .respond({ status: 200, body: [{ username: 'me' }] })
    .times(1);
  // highlight-end

  expect(await searchUsers('u')).toHaveLength(1);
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

test('shows who is typing', async () => {
  // highlight-start
  interceptor
    .message('/chat')
    .with({ type: 'message' })
    .respond({
      type: 'typing',
      data: { username: 'bot' },
    })
    .times(1);
  // highlight-end

  await sendChatMessage('Hello!');
  expect(await findTypingUsername()).toBe('bot');
});
`;
