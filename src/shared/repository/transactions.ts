export type TransactionRunner = <T>(fn: () => Promise<T>) => Promise<T>;

const transactionRunners = new WeakMap<object, TransactionRunner>();

export function registerTransactionRunner(target: object, runner: TransactionRunner): void {
  transactionRunners.set(target, runner);
}

export function isTransactional(target: object): boolean {
  return transactionRunners.has(target);
}

export async function runWithTransaction<T>(target: object, fn: () => Promise<T>): Promise<T> {
  const runner = transactionRunners.get(target);
  if (!runner) {
    return fn();
  }
  return runner(fn);
}
