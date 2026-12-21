import { useRef, useState, useEffect } from 'react';
import { Send, Sparkles, Loader2, Info, Bot, User as UserIcon } from 'lucide-react';
import Card from './Card';
import Button from './Button';
import type { AssistContext } from '../../data/assistResponses';
import { getAssistResponse, suggestedQuestions } from '../../data/assistResponses';
import type { AssistLanguage, AssistMessage } from '../../types';
import { makeId } from '../../utils/id';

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
        "Hi! I'm Karmic Assist. I can explain your attendance and wage numbers in plain language — ask me anything, or try a suggestion below.",
    },
  ]);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, isThinking]);

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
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

    // Simulated "thinking" delay — no network call is made; see data/assistResponses.ts
    setTimeout(() => {
      const { text: replyText, isFallback } = getAssistResponse(trimmed, language, context);
      const reply: AssistMessage = {
        id: makeId('msg'),
        role: 'assistant',
        language,
        content: replyText,
        isFallback,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, reply]);
      setIsThinking(false);
    }, 850);
  };

  return (
    <Card padded={false} className="flex flex-col h-[600px] max-h-[75vh] overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-ink-100 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="rounded-lg bg-karmic-50 text-karmic-700 p-2">
            <Sparkles size={18} />
          </div>
          <div>
            <p className="text-sm font-semibold text-ink-900">Karmic Assist</p>
            <p className="text-xs text-ink-400">Explains numbers already computed — never calculates wages itself</p>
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

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-5 py-4 space-y-4 scrollbar-thin bg-ink-50/50">
        {messages.map((m) => (
          <div key={m.id} className={`flex gap-2.5 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}>
            <div
              className={`shrink-0 h-7 w-7 rounded-full flex items-center justify-center ${
                m.role === 'user' ? 'bg-ink-700 text-white' : 'bg-karmic-700 text-white'
              }`}
            >
              {m.role === 'user' ? <UserIcon size={13} /> : <Bot size={13} />}
            </div>
            <div className={`max-w-[80%] ${m.role === 'user' ? 'items-end' : 'items-start'} flex flex-col`}>
              <div
                className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-karmic-700 text-white rounded-tr-sm'
                    : 'bg-white border border-ink-100 text-ink-700 rounded-tl-sm shadow-card'
                }`}
              >
                {m.content}
              </div>
              {m.isFallback && (
                <span className="mt-1 flex items-center gap-1 text-[11px] text-amber-600">
                  <Info size={11} /> Template answer — smart assistant had limited context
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

      <div className="border-t border-ink-100 px-5 py-3">
        <div className="flex flex-wrap gap-1.5 mb-2.5">
          {suggestedQuestions[language].slice(0, 3).map((q) => (
            <button
              key={q}
              onClick={() => send(q)}
              className="text-xs rounded-full border border-ink-200 px-3 py-1.5 text-ink-600 hover:bg-ink-50 hover:border-karmic-300 transition-colors"
            >
              {q}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
          className="flex gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={language === 'en' ? 'Ask about your wages or attendance…' : 'अपनी तनख्वाह या हाज़िरी के बारे में पूछें…'}
            className="input flex-1"
            aria-label="Message Karmic Assist"
          />
          <Button type="submit" disabled={!input.trim()} icon={<Send size={15} />} aria-label="Send message" />
        </form>
      </div>
    </Card>
  );
}
