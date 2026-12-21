// Deterministic wage math helpers — mirrors the *shape* of the backend's
// pure-function Wage Engine (design.md §3, §10). In production these numbers
// come from Python Decimal arithmetic server-side; here they are produced by
// plain deterministic TypeScript against mock data, never by the AI assistant.
// Rounding uses a fixed-point-style round-half-up to 2 decimals to avoid
// float drift, matching the "never use floating point for money" principle.

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function computeDailyGross(daysPresent: number, halfDays: number, baseRate: number): number {
  return round2(daysPresent * baseRate + halfDays * baseRate * 0.5);
}

export function computeOvertimePay(hours: number, hourlyRate: number, multiplier: number): number {
  return round2(hours * hourlyRate * multiplier);
}

export function computePieceRatePay(entries: Array<{ quantity: number; rateSnapshot: number }>): number {
  return round2(entries.reduce((sum, e) => sum + e.quantity * e.rateSnapshot, 0));
}

export function computeNet(
  gross: number,
  overtimePay: number,
  pieceRatePay: number,
  advancesRecovered: number,
  deductionsTotal: number,
): number {
  return round2(gross + overtimePay + pieceRatePay - advancesRecovered - deductionsTotal);
}

export function computeOutstandingAdvance(amount: number, recovered: number): number {
  return round2(Math.max(0, amount - recovered));
}
