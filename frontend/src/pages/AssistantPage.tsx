import { useState, type FormEvent } from 'react'
import { ArrowLeftRight, Bot, Send, Sparkles, User } from 'lucide-react'
import {
  fetchFoodAlternatives,
  sendAssistantChat,
} from '../api/assistant_reports'
import { getApiErrorMessage } from '../api/client'
import { Alert } from '../components/common/Alert'
import type {
  ChatMessage,
  FoodAlternativeResponse,
} from '../types/assistant_reports'

const QUICK_PROMPTS = [
  'What workout should I do today?',
  'Suggest a healthy breakfast.',
  'How much protein have I consumed?',
  'What can I eat instead of parotta?',
  'Summarise my workout this week.',
  'Am I following my selected fitness goal?',
]

export function AssistantPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content:
        'Hello! I am your FitTrack AI Fitness & Nutrition Assistant. Ask me about today’s workout, your logged protein/calories, healthy South Indian or Indian breakfasts, or food alternatives.',
      source: 'system',
    },
  ])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)

  // Food swap comparator state
  const [swapFood, setSwapFood] = useState('Parotta')
  const [swapNote, setSwapNote] = useState('')
  const [swapping, setSwapping] = useState(false)
  const [swapResult, setSwapResult] = useState<FoodAlternativeResponse | null>(null)

  const [error, setError] = useState<string | null>(null)

  const handleSend = async (promptText: string) => {
    const trimmed = promptText.trim()
    if (!trimmed) return
    setError(null)
    const userMsg: ChatMessage = { role: 'user', content: trimmed }
    const nextHistory = [...messages, userMsg]
    setMessages(nextHistory)
    setInput('')
    setSending(true)

    try {
      const apiHistory = nextHistory
        .filter((m) => m.source !== 'system')
        .slice(-8)
        .map((m) => ({ role: m.role, content: m.content }))
      const res = await sendAssistantChat(trimmed, apiHistory)
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.reply,
          source: res.source,
          referenced_data_note: res.referenced_data_note,
        },
      ])
    } catch (err) {
      setError(getApiErrorMessage(err, 'Unable to reach AI assistant.'))
    } finally {
      setSending(false)
    }
  }

  const handleChatSubmit = async (e: FormEvent) => {
    e.preventDefault()
    await handleSend(input)
  }

  const handleFindAlternatives = async (e: FormEvent) => {
    e.preventDefault()
    if (!swapFood.trim()) return
    setError(null)
    setSwapping(true)
    try {
      const data = await fetchFoodAlternatives(swapFood.trim(), swapNote.trim())
      setSwapResult(data)
    } catch (err) {
      setError(getApiErrorMessage(err, 'Could not compare food alternatives.'))
    } finally {
      setSwapping(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          AI Fitness &amp; Nutrition Assistant
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Conversational guidance grounded strictly in your PostgreSQL workout, food, and
          goal records.
        </p>
      </div>

      {error && <Alert variant="error" message={error} />}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Conversational Chat */}
        <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <div className="mb-3 flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={sending}
                onClick={() => void handleSend(prompt)}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 disabled:opacity-50"
              >
                <Sparkles className="h-3 w-3 text-emerald-600" />
                {prompt}
              </button>
            ))}
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50 p-4 max-h-[28rem] min-h-[20rem]">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex gap-2.5 ${
                  msg.role === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                {msg.role === 'assistant' && (
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                    <Bot className="h-4 w-4" />
                  </div>
                )}
                <div
                  className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-200 bg-white text-slate-800'
                  }`}
                >
                  <p className="whitespace-pre-line">{msg.content}</p>
                  {msg.referenced_data_note && (
                    <p className="mt-1.5 text-[11px] text-slate-400">
                      {msg.referenced_data_note} ({msg.source})
                    </p>
                  )}
                </div>
                {msg.role === 'user' && (
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-300 text-slate-700">
                    <User className="h-4 w-4" />
                  </div>
                )}
              </div>
            ))}
            {sending && (
              <p className="text-xs text-slate-500">Thinking with your activity data...</p>
            )}
          </div>

          <form onSubmit={(e) => void handleChatSubmit(e)} className="mt-4 flex gap-2.5">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about your workouts, protein, breakfast ideas, or goal..."
              className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          </form>

          <p className="mt-2.5 text-[11px] text-slate-400">
            General wellness support only, not medical advice. Real metrics come directly
            from your FitTrack AI database.
          </p>
        </section>

        {/* Verified Food Replacement Comparator */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <ArrowLeftRight className="h-4 w-4 text-emerald-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Food Replacement Finder
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Compare verified nutrition alternatives aligned with your calorie goal,
            dietary preference, and allergies.
          </p>

          <form onSubmit={(e) => void handleFindAlternatives(e)} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Food to Replace
              </label>
              <input
                type="text"
                required
                value={swapFood}
                onChange={(e) => setSwapFood(e.target.value)}
                placeholder="e.g. Parotta, Masala Dosa, White Rice"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">
                Preference Note (Optional)
              </label>
              <input
                type="text"
                value={swapNote}
                onChange={(e) => setSwapNote(e.target.value)}
                placeholder="e.g. Higher protein or lighter dinner"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={swapping}
              className="w-full rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {swapping ? 'Comparing...' : 'Compare Alternatives'}
            </button>
          </form>

          {swapResult && (
            <div className="space-y-3 border-t border-slate-100 pt-3 text-xs">
              <div className="rounded-xl bg-slate-50 p-3">
                <span className="text-[11px] font-semibold uppercase text-slate-400">
                  Original
                </span>
                <p className="font-semibold text-slate-900">
                  {swapResult.original_food.name}
                </p>
                <p className="text-slate-600">
                  {swapResult.original_food.calories_per_serving} kcal · P{' '}
                  {swapResult.original_food.protein_g}g ·{' '}
                  {swapResult.original_food.serving_unit}
                </p>
              </div>

              <div className="space-y-2">
                {swapResult.alternatives.map((comp) => (
                  <div
                    key={comp.alternative.id}
                    className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3"
                  >
                    <p className="font-semibold text-emerald-950">
                      {comp.alternative.name}
                    </p>
                    <p className="mt-0.5 text-slate-700">
                      {comp.alternative.calories_per_serving} kcal · P{' '}
                      {comp.alternative.protein_g}g
                    </p>
                    <p className="mt-0.5 font-medium text-emerald-700">
                      {comp.comparison_summary}
                    </p>
                  </div>
                ))}
              </div>

              <p className="text-[11px] text-slate-500">{swapResult.explanation}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
