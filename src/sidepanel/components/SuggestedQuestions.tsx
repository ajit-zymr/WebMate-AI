const QUESTIONS = ['Summarize this page', 'Find contact details', 'Explain this page', 'What are the key points?']

export function SuggestedQuestions({ onAsk }: { onAsk: (question: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {QUESTIONS.map((question) => (
        <button
          key={question}
          type="button"
          className="rounded-xl border border-zinc-200 bg-white px-2.5 py-2 text-left text-xs font-medium text-zinc-700 hover:border-brand-700/40 hover:bg-brand-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          onClick={() => onAsk(question)}
        >
          {question}
        </button>
      ))}
    </div>
  )
}
