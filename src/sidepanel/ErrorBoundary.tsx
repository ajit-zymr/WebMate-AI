import { Component, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  failed: boolean
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="flex h-full flex-col gap-3 bg-zinc-100 p-4 text-sm text-zinc-800 dark:bg-zinc-950 dark:text-zinc-100">
        <p className="font-semibold">WebMate hit a problem and stopped this view.</p>
        <p>Your API key is not shown here. Reload the panel and try again.</p>
        <button type="button" className="btn btn-primary w-fit" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    )
  }
}
