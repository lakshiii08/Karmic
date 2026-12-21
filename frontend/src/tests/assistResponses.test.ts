import { describe, expect, it } from 'vitest';
import { getAssistResponse } from '../data/assistResponses';
import type { WageStatement } from '../types';

const statement: WageStatement = {
  id: 'stmt-1',
  workerId: 'u-wrk-1',
  periodStart: '2025-01-01',
  periodEnd: '2025-01-14',
  daysPresent: 10,
  daysAbsent: 1,
  gross: 6000,
  overtimePay: 500,
  pieceRatePay: 0,
  advancesRecovered: 1200,
  deductionsTotal: 250,
  net: 5050,
  generatedAt: '2025-01-14T20:00:00.000Z',
  policySnapshotRef: 'wp-1b',
};

describe('Karmic Assist mock response engine', () => {
  it('grounds a pay question in the real statement numbers, not an invented figure', () => {
    const { text, isFallback } = getAssistResponse('Why is my pay lower this period?', 'en', {
      workerName: 'Arun',
      statement,
    });
    expect(isFallback).toBe(false);
    expect(text).toContain('₹5,050'.replace(',', ',')); // net pay appears in the explanation
  });

  it('responds in Hindi when the Hindi language is selected', () => {
    const { text } = getAssistResponse('मेरे एडवांस पर कितना बकाया है?', 'hi', {
      workerName: 'Arun',
      statement,
      outstandingAdvance: 1800,
    });
    expect(text).toMatch(/[\u0900-\u097F]/); // contains Devanagari script
  });

  it('falls back to a template answer for unrecognized questions, and flags it as a fallback', () => {
    const { isFallback } = getAssistResponse('What is the weather today?', 'en', {
      workerName: 'Arun',
      statement,
    });
    expect(isFallback).toBe(true);
  });
});
