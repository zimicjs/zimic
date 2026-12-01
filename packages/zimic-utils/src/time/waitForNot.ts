import { PossiblePromise } from '@/types';

import waitFor, { WaitForOptions } from './waitFor';

async function waitForNot(callback: () => PossiblePromise<void>, options?: WaitForOptions) {
  try {
    await waitFor(callback, { timeout: 100, ...options });
  } catch {
    // The assertion failing is the expected behavior, so we can return early.
    return;
  }

  throw new Error('Expected assertion to keep failing, but it succeeded.');
}

export default waitForNot;
