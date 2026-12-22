import { describe, expect, it, vi } from 'vitest';

vi.mock(
  '@zimic/http',
  /* istanbul ignore next -- @preserve
   * Ignoring because this function runs only if the entrypoint loads the peer dependency, which fails the test. */
  () => {
    throw new Error('The WebSocket entrypoint loaded the HTTP peer dependency.');
  },
);

describe('WebSocket entrypoint', () => {
  it('should not import @zimic/http', async () => {
    await expect(import('@/ws')).resolves.toBeDefined();
  });
});
