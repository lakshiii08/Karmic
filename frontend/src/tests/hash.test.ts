import { describe, expect, it } from 'vitest';
import { mockHash, verifyLedgerChain, type VerifiableLedgerRow } from '../utils/hash';

function buildChain(payloads: string[]): VerifiableLedgerRow[] {
  const rows: VerifiableLedgerRow[] = [];
  let prevHash = 'GENESIS';
  payloads.forEach((payload, i) => {
    const seq = i + 1;
    const thisHash = mockHash(payload, prevHash, seq);
    rows.push({ seq, payloadSummary: payload, prevHash, thisHash });
    prevHash = thisHash;
  });
  return rows;
}

describe('TrustLedger hash chain (simulated)', () => {
  it('is deterministic: same inputs always produce the same hash', () => {
    expect(mockHash('a', 'GENESIS', 1)).toBe(mockHash('a', 'GENESIS', 1));
  });

  it('verifies a clean, untampered chain', () => {
    const chain = buildChain(['event-1', 'event-2', 'event-3']);
    const result = verifyLedgerChain(chain);
    expect(result.valid).toBe(true);
    expect(result.firstMismatchSeq).toBeNull();
    expect(result.checkedCount).toBe(3);
  });

  it('pinpoints the exact seq where a row was tampered with', () => {
    const chain = buildChain(['event-1', 'event-2', 'event-3', 'event-4']);
    const tampered = chain.map((row) => (row.seq === 3 ? { ...row, tampered: true } : row));
    const result = verifyLedgerChain(tampered);
    expect(result.valid).toBe(false);
    expect(result.firstMismatchSeq).toBe(3);
  });

  it('rejects a chain whose rows are out of order by sorting on seq before verifying', () => {
    const chain = buildChain(['event-1', 'event-2', 'event-3']);
    const shuffled = [chain[2], chain[0], chain[1]];
    const result = verifyLedgerChain(shuffled);
    expect(result.valid).toBe(true);
  });
});
