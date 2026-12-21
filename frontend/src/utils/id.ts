let counter = 0;

/** Deterministic-ish id generator for mock data and new records created in the UI. */
export function makeId(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter}`;
}

export function makeClientEventId(): string {
  // Stand-in for a client-generated UUID (idempotency key), design.md §4.4.1
  return `evt-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
}
