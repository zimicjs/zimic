import { describe, expect, it, vi } from 'vitest';

vi.mock(
  '@zimic/ws',
  /* istanbul ignore next -- @preserve
   * Ignoring because this function runs only if the entrypoint loads the peer dependency, which fails the test. */
  () => {
    throw new Error('The HTTP entrypoint loaded the WebSocket peer dependency.');
  },
);

describe('HTTP entrypoint', () => {
  it('should not import @zimic/ws', async () => {
    await expect(import('@/http')).resolves.toBeDefined();
  });
});
