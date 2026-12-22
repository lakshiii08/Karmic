import { useRef, useState, useEffect } from 'react';
import { Send, Sparkles, Loader2, Info, Bot, User as UserIcon } from 'lucide-react';
import Card from './Card';
import Button from './Button';
import type { AssistContext } from '../../data/assistResponses';
import { suggestedQuestions } from '../../data/assistResponses';
import type { AssistLanguage, AssistMessage } from '../../types';
import { makeId } from '../../utils/id';
import { askAssistant } from '../../lib/api/assist';
import { ApiError } from '../../lib/apiClient';

export default function KarmicAssistPanel({ context }: { context: AssistContext }) {
  const [language, setLanguage] = useState<AssistLanguage>('en');
  const [input, setInput] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [messages, setMessages] = useState<AssistMessage[]>([
    {
      id: makeId('msg'),
      role: 'assistant',
      language: 'en',
      timestamp: new Date().toISOString(),
      content:
        "Hi! I'm Karmic Assist. I explain verified attendance and wage figures in plain language. Select a worker if needed, then ask a question.",
    },
  ]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const canAsk = Boolean(context.workerId);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, isThinking]);

  const send = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isThinking) return;

    if (!context.workerId) {
      setMessages((prev) => [
        ...prev,
        {
          id: makeId('msg'),
          role: 'assistant',
          language,
          content: language === 'hi'
            ? 'पहले उस कर्मचारी को चुनें जिसकी जानकारी आप समझना चाहते हैं।'
            : 'Select a worker first so I can load authorized wage and attendance figures.',
          isFallback: true,
          timestamp: new Date().toISOString(),
        },
      ]);
      return;
    }

    const userMsg: AssistMessage = {
      id: makeId('msg'),
      role: 'user',
      language,
      content: trimmed,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsThinking(true);

    try {
      // The backend ignores client-provided money values and derives an
      // authorized worker context from its own statement/payment records.
      const result = await askAssistant(trimmed, language, context.workerId);
      const reply: AssistMessage = {
        id: makeId('msg'),
        role: 'assistant',
        language,
        content: result.answer,
        isFallback: result.is_fallback,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, reply]);
    } catch (err) {
      const message = err instanceof ApiError
        ? (err.isNetworkError ? 'Could not reach the server.' : err.message)
        : 'Something went wrong.';
      setMessages((prev) => [
        ...prev,
        {
          id: makeId('msg'),
          role: 'assistant',
          language,
          content: language === 'hi' ? `माफ़ कीजिए, अभी जवाब नहीं दे पा रहा: ${message}` : `Sorry, I couldn't answer that: ${message}`,
          isFallback: true,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setIsThinking(false);
    }
  };

  return (
    // On phones the card fills what is left under the header and above the
    // bottom bar (so the conversation gets real room and the composer stays on
    // screen); from `md` up it keeps the original fixed 600px height.
    <Card
      padded={false}
      className="flex flex-col h-[calc(100dvh-17rem)] min-h-[24rem] md:h-[600px] md:min-h-0 md:max-h-[75vh] overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3 border-b border-ink-100 px-4 sm:px-5 py-3 sm:py-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="shrink-0 rounded-lg bg-karmic-50 text-karmic-700 p-2">
            <Sparkles size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink-900">Karmic Assist</p>
            <p className="text-xs text-ink-400">
              Explains server-verified figures — never calculates wages itself
            </p>
          </div>
        </div>
        <div className="flex rounded-lg border border-ink-200 p-0.5 shrink-0">
          {(['en', 'hi'] as AssistLanguage[]).map((lng) => (
            <button
              key={lng}
              onClick={() => setLanguage(lng)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                language === lng ? 'bg-karmic-700 text-white' : 'text-ink-500 hover:text-ink-700'
              }`}
            >
              {lng === 'en' ? 'EN' : 'हिं'}
            </button>
          ))}
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-4 space-y-4 scrollbar-thin bg-ink-50/50">
        {messages.map((message) => (
          <div key={message.id} className={`flex gap-2.5 ${message.role === 'user' ? 'flex-row-reverse' : ''}`}>
            <div
              className={`shrink-0 h-7 w-7 rounded-full flex items-center justify-center ${
                message.role === 'user' ? 'bg-ink-700 text-white' : 'bg-karmic-700 text-white'
              }`}
            >
              {message.role === 'user' ? <UserIcon size={13} /> : <Bot size={13} />}
            </div>
            <div className={`max-w-[80%] ${message.role === 'user' ? 'items-end' : 'items-start'} flex flex-col`}>
              <div
                className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                  message.role === 'user'
                    ? 'bg-karmic-700 text-white rounded-tr-sm'
                    : 'bg-white border border-ink-100 text-ink-700 rounded-tl-sm shadow-card'
                }`}
              >
                {message.content}
              </div>
              {message.isFallback && (
                <span className="mt-1 flex items-center gap-1 text-[11px] text-amber-600">
                  <Info size={11} /> Verified template summary — local AI is unavailable
                </span>
              )}
            </div>
          </div>
        ))}
        {isThinking && (
          <div className="flex gap-2.5">
            <div className="shrink-0 h-7 w-7 rounded-full bg-karmic-700 text-white flex items-center justify-center">
              <Bot size={13} />
            </div>
            <div className="rounded-2xl rounded-tl-sm bg-white border border-ink-100 px-4 py-2.5 shadow-card flex items-center gap-1.5">
              <Loader2 size={14} className="animate-spin text-ink-400" />
              <span className="text-sm text-ink-400">Thinking…</span>
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-ink-100 px-4 sm:px-5 py-3">
        {!canAsk && (
          <p className="mb-2.5 text-xs text-amber-700">Select a worker to load their authorized wage and attendance data.</p>
        )}
        <div className="flex flex-wrap gap-1.5 mb-2.5">
          {suggestedQuestions[language].slice(0, 3).map((question) => (
            <button
              key={question}
              onClick={() => send(question)}
              disabled={!canAsk || isThinking}
              className="text-xs rounded-full border border-ink-200 px-3 py-1.5 text-ink-600 hover:bg-ink-50 hover:border-karmic-300 transition-colors disabled:cursor-not-allowed disabled:opacity-50"
            >
              {question}
            </button>
          ))}
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            send(input);
          }}
          className="flex gap-2"
        >
          <input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={language === 'en' ? 'Ask about wages or attendance…' : 'तनख्वाह या हाज़िरी के बारे में पूछें…'}
            className="input flex-1"
            aria-label="Message Karmic Assist"
            disabled={!canAsk || isThinking}
          />
          <Button type="submit" disabled={!input.trim() || !canAsk || isThinking} icon={<Send size={15} />} aria-label="Send message" />
        </form>
      </div>
    </Card>
  );
}
