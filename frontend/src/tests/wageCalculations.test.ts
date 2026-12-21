import { describe, expect, it } from 'vitest';
import {
  computeDailyGross,
  computeOvertimePay,
  computePieceRatePay,
  computeNet,
  computeOutstandingAdvance,
  round2,
} from '../utils/wageCalculations';

describe('wageCalculations', () => {
  it('rounds to 2 decimals without float drift', () => {
    expect(round2(10.005)).toBeCloseTo(10.01, 2);
    expect(round2(0.1 + 0.2)).toBe(0.3);
  });

  it('computes daily gross including half days', () => {
    expect(computeDailyGross(10, 0, 600)).toBe(6000);
    expect(computeDailyGross(10, 2, 600)).toBe(6600); // 2 half days = 1 extra full day worth
  });

  it('computes overtime pay with multiplier', () => {
    expect(computeOvertimePay(4, 85, 1.5)).toBe(510);
  });

  it('computes piece-rate pay as sum of quantity * rate', () => {
    const entries = [
      { quantity: 20, rateSnapshot: 18 },
      { quantity: 15, rateSnapshot: 21 },
    ];
    expect(computePieceRatePay(entries)).toBe(20 * 18 + 15 * 21);
  });

  it('computes net pay as gross + extras - deductions', () => {
    const net = computeNet(6000, 510, 0, 1200, 250);
    expect(net).toBe(6000 + 510 - 1200 - 250);
  });

  it('never lets outstanding advance balance go negative', () => {
    expect(computeOutstandingAdvance(2000, 2500)).toBe(0);
    expect(computeOutstandingAdvance(2000, 500)).toBe(1500);
  });
});
