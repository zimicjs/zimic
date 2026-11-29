import { createWebSocketInterceptor } from '@zimic/interceptor/experimental/ws';
import { joinURL } from '@zimic/utils/url';
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';

import { INTERCEPTOR_SERVER_URL } from '@tests/constants';

import { WebSocketClientTestSchema } from './utils';

// Remote interceptors serve sockets through a real server in both Node and browsers, so the clients use native
// sockets. The test files share the server, so each one uses its own path.
export const interceptor = createWebSocketInterceptor<WebSocketClientTestSchema>({
  type: 'remote',
  baseURL: joinURL(INTERCEPTOR_SERVER_URL, `path-${crypto.randomUUID()}`).replace(/^http/, 'ws'),
});

// Each test file that imports this module registers these hooks. Vitest runs `afterEach` hooks in reverse order, so
// the hooks of the test file, which close its client, run before these.

beforeAll(async () => {
  await interceptor.start();
});

beforeEach(async () => {
  await interceptor.clear();
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.useRealTimers();

  await interceptor.checkTimes();
});

afterAll(async () => {
  await interceptor.stop();
});
