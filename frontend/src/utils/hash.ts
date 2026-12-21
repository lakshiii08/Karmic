// Mock, non-cryptographic hash-chain utility for the TrustLedger demo.
// IMPORTANT: this is a frontend simulation only. It demonstrates the *concept*
// of design.md §5 (this_hash = SHA256(payload + prev_hash + seq)) using a fast
// deterministic string hash instead of real SHA-256/Web Crypto, since no data
// here ever touches a real server. Do not treat these hashes as cryptographic
// proof of anything — the UI labels this clearly as a simulated verification.

function djb2(input: string): string {
  let hash = 5381;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 33) ^ input.charCodeAt(i);
  }
  // force unsigned, hex-ish representation
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function mockHash(payloadSummary: string, prevHash: string, seq: number): string {
  return djb2(`${payloadSummary}|${prevHash}|${seq}`);
}

export interface VerifiableLedgerRow {
  seq: number;
  payloadSummary: string;
  prevHash: string;
  thisHash: string;
  tampered?: boolean;
}

export interface VerificationResult {
  valid: boolean;
  checkedCount: number;
  firstMismatchSeq: number | null;
}

/**
 * Recomputes the hash chain in seq order and reports the first point of
 * mismatch, if any — the frontend analogue of design.md §4.3's
 * `GET /ledger/verify`. A row flagged `tampered` simulates its on-disk
 * payload having been altered outside the application after the hash/signature
 * were originally computed, so the recomputed hash no longer matches.
 */
export function verifyLedgerChain(rows: VerifiableLedgerRow[]): VerificationResult {
  const sorted = [...rows].sort((a, b) => a.seq - b.seq);
  for (const row of sorted) {
    const effectivePayload = row.tampered ? `${row.payloadSummary}::ALTERED` : row.payloadSummary;
    const recomputed = mockHash(effectivePayload, row.prevHash, row.seq);
    if (recomputed !== row.thisHash) {
      return { valid: false, checkedCount: sorted.length, firstMismatchSeq: row.seq };
    }
  }
  return { valid: true, checkedCount: sorted.length, firstMismatchSeq: null };
}
