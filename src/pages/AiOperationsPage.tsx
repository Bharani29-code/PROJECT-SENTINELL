import React, { useState } from 'react';
import { Bot, Send, Sparkles, User } from 'lucide-react';
import { apiRequest } from '../api/client';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  meta?: string;
}

const SUGGESTED_QUESTIONS = [
  'What is the current system health?',
  'Why is the API response time increasing?',
  'Which services are currently unhealthy?',
  'What caused the latest critical incident?',
  'What recovery action do you recommend?',
  'Was the last recovery successful?'
];

export function AiOperationsPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'PROJECT SENTINEL AI Operations Assistant online. Ask about live fleet health, latency spikes, unhealthy services, incident root causes, or recovery verification.',
      meta: 'Grounded in live operational database'
    }
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const sendQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await apiRequest<{
        answer: string;
        modelLabel: string;
        isSimulatedAi: boolean;
        groundedTimestamp: string;
      }>('/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({ question: trimmed })
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.answer,
          meta: `${res.modelLabel} • ${new Date(res.groundedTimestamp).toLocaleTimeString()}`
        }
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: 'Unable to reach AI Operations service. Please verify backend connectivity.'
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendQuestion(input);
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">AI Operations Assistant</h1>
        <p className="mt-1 text-sm text-neutral-600 dark:text-[#A3A3A3]">
          Server-side Google Gemini integration with grounded live telemetry fallback when API credentials are unconfigured.
        </p>
      </div>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-2">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => sendQuestion(q)}
            disabled={loading}
            className="sentinel-btn-secondary text-xs py-1.5"
          >
            <Sparkles className="h-3 w-3" />
            {q}
          </button>
        ))}
      </div>

      {/* Chat Panel */}
      <div className="sentinel-card flex flex-col h-[540px]">
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex items-start gap-3 ${m.role === 'user' ? 'justify-end' : ''}`}
            >
              {m.role === 'assistant' && (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#080808] text-white dark:bg-white dark:text-[#080808]">
                  <Bot className="h-4 w-4" />
                </div>
              )}

              <div
                className={`max-w-2xl rounded-lg px-4 py-3 text-sm whitespace-pre-line ${
                  m.role === 'user'
                    ? 'bg-[#080808] text-white dark:bg-white dark:text-[#080808]'
                    : 'border border-[#E5E5E5] dark:border-neutral-800 bg-neutral-50 dark:bg-[#080808]'
                }`}
              >
                <div>{m.text}</div>
                {m.meta && (
                  <div className="mt-2 text-[10px] font-mono text-neutral-500 dark:text-[#A3A3A3]">
                    {m.meta}
                  </div>
                )}
              </div>

              {m.role === 'user' && (
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#E5E5E5] dark:border-neutral-800">
                  <User className="h-4 w-4" />
                </div>
              )}
            </div>
          ))}
          {loading && (
            <div className="text-xs font-mono text-neutral-500 animate-pulse">
              Correlating live operational metrics and logs...
            </div>
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="border-t border-[#E5E5E5] dark:border-neutral-800 p-4 flex items-center gap-3"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask Sentinel AI about system health, latency, incidents, or recovery..."
            className="sentinel-input flex-1"
          />
          <button type="submit" disabled={loading || !input.trim()} className="sentinel-btn-primary">
            <Send className="h-4 w-4" />
            Ask
          </button>
        </form>
      </div>
    </div>
  );
}
