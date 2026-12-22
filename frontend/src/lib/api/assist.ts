import { api } from '../apiClient';
import type { AssistResponseWire } from './wireTypes';

/** The backend derives financial context from authorized server records. */
export function askAssistant(question: string, language: 'en' | 'hi', workerId?: string) {
  return api.post<AssistResponseWire>('/assist/chat', {
    question,
    language,
    worker_id: workerId ?? null,
  });
}
