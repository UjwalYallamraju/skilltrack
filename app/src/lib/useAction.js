import { useFeedback } from '../components/ui'
import { useRefresh } from './queries'

// Run a change, show a toast, then refresh the given cached data.
export function useAction() {
  const { toast } = useFeedback()
  const refresh = useRefresh()
  return async (fn, success, keys = []) => {
    try {
      await fn()
      if (success) toast(success)
      await refresh(...keys)
      return true
    } catch (e) {
      toast(e.message || String(e), 'bad')
      return false
    }
  }
}
