// Records website errors in Supabase (table client_errors) so admins can see them in Settings → Health.
// At most 10 reports per page load, and the same message only once, so a broken page can't flood the table.
import { reportClientError } from './data'

const sent = new Set()
let count = 0
const clip = (s, n) => (s == null ? null : String(s).slice(0, n))

export function reportError(error, extra = '') {
  try {
    const message = clip(error?.message || error || 'Unknown error', 500)
    if (!message || sent.has(message) || count >= 10) return
    // Ignore noise that isn't a bug in SkillTrack
    if (/ResizeObserver loop|Loading chunk|Failed to fetch dynamically imported module|NetworkError|Load failed/i.test(message)) return
    sent.add(message)
    count++
    reportClientError({
      message,
      detail: clip([extra, error?.stack].filter(Boolean).join('\n'), 4000),
      page: clip(window.location.hash || window.location.pathname, 300),
      user_agent: clip(navigator.userAgent, 300),
    }).catch(() => {})
  } catch { /* reporting must never break the page */ }
}

let installed = false
export function installErrorReporting() {
  if (installed) return
  installed = true
  window.addEventListener('error', (e) => reportError(e.error || e.message))
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason))
}
