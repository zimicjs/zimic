export type ClearCheck<Target> = (...targets: Target[]) => boolean;

// Clears take effect immediately in the interceptor, while items sent before them may still be on their way from the
// server. The server counts the resets of each worker and sends the count with each item, so an item that arrived
// before the reset of a clear carries a lower count than the clear.
class RemoteClearTracker<Target extends object> {
  private numberOfResets = 0;
  private numberOfResetsWhenCleared = new WeakMap<Target, number>();

  recordReset(clearedTargets: Target[]) {
    this.numberOfResets++;

    for (const target of clearedTargets) {
      this.numberOfResetsWhenCleared.set(target, this.numberOfResets);
    }
  }

  createClearCheck(numberOfResets: number): ClearCheck<Target> {
    return (...targets) => {
      return targets.some((target) => (this.numberOfResetsWhenCleared.get(target) ?? 0) > numberOfResets);
    };
  }
}

export default RemoteClearTracker;
