type OutboxClearHandler = (accountId: string) => Promise<void>;

let clearHandler: OutboxClearHandler | null = null;

export function registerOutboxClearHandler(handler: OutboxClearHandler | null) {
  clearHandler = handler;
}

export async function clearOutboxAccount(accountId: string): Promise<void> {
  if (clearHandler) {
    await clearHandler(accountId);
  }
}
