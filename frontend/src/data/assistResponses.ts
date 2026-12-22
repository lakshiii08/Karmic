// Karmic Assist — mock response engine (design.md §7). This is a FRONTEND
// SIMULATION of "AI explains, deterministic code computes." There is no real
// AI call here: a question is matched against a few topics by keyword, and
// the answer is built from the numbers already passed in (a worker's actual
// wage statement / attendance), never invented. If nothing matches, a
// template fallback is shown — mirroring the backend's graceful-degradation
// behavior when Ollama is unreachable (requirement 4.5.3). This must never
// be presented as verified financial advice; it explains figures already
// computed elsewhere.

import type { AssistLanguage, WageStatement } from '../types';
import { formatCurrency } from '../utils/formatters';

export interface AssistContext {
  workerId?: string;
  workerName: string;
  statement?: WageStatement;
  outstandingAdvance?: number;
  overtimeHours?: number;
}

export const suggestedQuestions: Record<AssistLanguage, string[]> = {
  en: [
    'Why is my pay lower this period?',
    'How is overtime calculated?',
    'How much do I still owe on my advance?',
    'What were my total deductions?',
    'When was my last payment recorded?',
  ],
  hi: [
    'इस बार मेरी तनख्वाह कम क्यों है?',
    'ओवरटाइम की गणना कैसे होती है?',
    'मेरे एडवांस पर कितना बकाया है?',
    'कुल कटौती कितनी थी?',
    'मेरा आखिरी भुगतान कब दर्ज हुआ था?',
  ],
};

interface Topic {
  keywords: string[];
  build: (ctx: AssistContext, lang: AssistLanguage) => string;
}

const topics: Topic[] = [
  {
    keywords: ['pay', 'low', 'less', 'तनख्वाह', 'कम', 'salary'],
    build: (ctx, lang) => {
      const s = ctx.statement;
      if (!s) return fallback(ctx, lang);
      if (lang === 'hi') {
        return `${ctx.workerName} जी, आपकी इस अवधि की कुल कमाई ${formatCurrency(
          s.gross + s.overtimePay + s.pieceRatePay,
        )} थी। इसमें से ${formatCurrency(s.advancesRecovered)} एडवांस वसूली और ${formatCurrency(
          s.deductionsTotal,
        )} कटौती के रूप में घटाए गए, इसलिए आपको ${formatCurrency(s.net)} मिले। ये आंकड़े वेज इंजन द्वारा तय किए गए हैं, AI ने कोई संख्या नहीं बनाई।`;
      }
      return `Hi ${ctx.workerName}, your total earnings this period were ${formatCurrency(
        s.gross + s.overtimePay + s.pieceRatePay,
      )} (${formatCurrency(s.gross)} base + ${formatCurrency(s.overtimePay)} overtime + ${formatCurrency(
        s.pieceRatePay,
      )} piece-rate). After ${formatCurrency(s.advancesRecovered)} advance recovery and ${formatCurrency(
        s.deductionsTotal,
      )} other deductions, your net pay was ${formatCurrency(s.net)}. These numbers come directly from the Wage Engine — I'm only explaining them, not calculating them.`;
    },
  },
  {
    keywords: ['overtime', 'ओवरटाइम'],
    build: (ctx, lang) => {
      const hours = ctx.overtimeHours ?? 0;
      const pay = ctx.statement?.overtimePay ?? 0;
      if (lang === 'hi') {
        return `ओवरटाइम की गणना इस तरह होती है: काम किए गए अतिरिक्त घंटे × सामान्य प्रति-घंटा दर × 1.5। आपके इस अवधि में ${hours} घंटे ओवरटाइम दर्ज हुए, जिसके लिए आपको ${formatCurrency(
          pay,
        )} मिले।`;
      }
      return `Overtime is calculated as: extra hours worked × your normal hourly rate × 1.5. You logged ${hours} overtime hour(s) this period, which added ${formatCurrency(
        pay,
      )} to your pay.`;
    },
  },
  {
    keywords: ['advance', 'owe', 'एडवांस', 'बकाया'],
    build: (ctx, lang) => {
      const outstanding = ctx.outstandingAdvance ?? 0;
      if (lang === 'hi') {
        return outstanding > 0
          ? `आपके ऊपर अभी भी ${formatCurrency(outstanding)} एडवांस बकाया है। हर भुगतान चक्र में इसमें से कुछ राशि अपने आप काटी जाएगी, जब तक यह शून्य न हो जाए।`
          : `अच्छी खबर — आपका कोई भी एडवांस बकाया नहीं है।`;
      }
      return outstanding > 0
        ? `You currently have ${formatCurrency(outstanding)} outstanding on your advance. A portion is recovered automatically each pay cycle until it reaches zero.`
        : `Good news — you don't have any outstanding advance right now.`;
    },
  },
  {
    keywords: ['deduction', 'कटौती'],
    build: (ctx, lang) => {
      const total = ctx.statement?.deductionsTotal ?? 0;
      if (lang === 'hi') {
        return `इस अवधि में कुल ${formatCurrency(total)} की कटौती हुई (एडवांस वसूली के अलावा)। हर कटौती का कारण पेमेंट हिस्ट्री में दर्ज है।`;
      }
      return `Total deductions this period (excluding advance recovery) were ${formatCurrency(
        total,
      )}. Each one has a recorded reason visible in your payment history.`;
    },
  },
  {
    keywords: ['payment', 'last', 'भुगतान', 'आखिरी'],
    build: (ctx, lang) => {
      if (lang === 'hi') {
        return `आपका आखिरी भुगतान रिकॉर्ड "भुगतान इतिहास" टैब में तारीख़ और तरीके (नकद/बैंक/UPI) के साथ देखा जा सकता है।`;
      }
      return `You can see your last recorded payment — including the date and method (cash/bank/UPI) — in the Payment History tab.`;
    },
  },
];

function fallback(ctx: AssistContext, lang: AssistLanguage): string {
  const s = ctx.statement;
  if (lang === 'hi') {
    return s
      ? `मैं अभी विस्तार से समझा नहीं पा रहा, लेकिन यह रहा सीधा सारांश: कुल कमाई ${formatCurrency(
          s.gross + s.overtimePay + s.pieceRatePay,
        )}, कटौती ${formatCurrency(s.deductionsTotal + s.advancesRecovered)}, और नेट भुगतान ${formatCurrency(
          s.net,
        )}। (स्मार्ट सहायक अभी सीमित है — यह एक टेम्पलेट उत्तर है।)`
      : 'मेरे पास अभी इसका उत्तर देने के लिए पर्याप्त जानकारी नहीं है। कृपया सहायक या एडमिन से संपर्क करें।';
  }
  return s
    ? `I can't give a detailed explanation for that right now, but here's a plain summary: total earnings ${formatCurrency(
        s.gross + s.overtimePay + s.pieceRatePay,
      )}, deductions ${formatCurrency(s.deductionsTotal + s.advancesRecovered)}, net pay ${formatCurrency(
        s.net,
      )}. (Smart assistant is limited right now — this is a template answer, not AI-generated.)`
    : "I don't have enough information to answer that yet. Please check with your supervisor or admin.";
}

/**
 * Returns { text, isFallback }. isFallback mirrors the backend behavior of
 * falling back to a template when the "model" (here: topic matcher) can't
 * confidently answer — the UI should show a small note in that case.
 */
export function getAssistResponse(
  question: string,
  language: AssistLanguage,
  ctx: AssistContext,
): { text: string; isFallback: boolean } {
  const lower = question.toLowerCase();
  const topic = topics.find((t) => t.keywords.some((k) => lower.includes(k.toLowerCase())));
  if (topic) {
    return { text: topic.build(ctx, language), isFallback: false };
  }
  return { text: fallback(ctx, language), isFallback: true };
}
