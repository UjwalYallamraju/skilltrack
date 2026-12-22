import { Component } from 'react'
import { TriangleAlert } from 'lucide-react'
import { reportError } from '../lib/errors'

// If a page crashes, show a way out instead of a blank screen, and record what happened
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }
  static getDerivedStateFromError(error) {
    return { error }
  }
  componentDidCatch(error, info) {
    reportError(error, info?.componentStack ? `Component stack:${info.componentStack}` : '')
  }
  componentDidUpdate(prev) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null })
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="card p-8 max-w-lg mx-auto mt-10 flex flex-col items-center text-center gap-3" role="alert">
        <span className="w-11 h-11 rounded-full bg-warn-bg text-warn-fg flex items-center justify-center"><TriangleAlert size={20} aria-hidden /></span>
        <h1 className="m-0 text-lg font-semibold">Something went wrong on this page</h1>
        <p className="m-0 text-sm text-muted">It has been reported. Reloading usually fixes it; if it keeps happening, tell your admin what you were doing.</p>
        <div className="flex gap-2 mt-2">
          <button type="button" onClick={() => window.location.reload()} className="h-10 px-4 rounded-lg font-semibold text-sm bg-accent text-white border-0 cursor-pointer">Reload</button>
          <a href="#/" onClick={() => this.setState({ error: null })} className="h-10 px-4 rounded-lg font-semibold text-sm border border-line text-ink no-underline flex items-center">Go to home</a>
        </div>
      </div>
    )
  }
}
