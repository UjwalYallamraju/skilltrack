// Date ranges for the Daily table's filters. Days are 'YYYY-MM-DD' (IST).
import { addDays } from './dates'

export const mondayOf = (iso) => addDays(iso, -((new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7))

export const RANGES = [
  { value: '7', label: 'Last 7 days' },
  { value: '15', label: 'Last 15 days' },
  { value: 'week', label: 'This week' },
  { value: 'lastweek', label: 'Last week' },
  { value: 'month', label: 'This month' },
  { value: 'lastmonth', label: 'Last month' },
  { value: 'custom', label: 'Custom' },
]

// [from, to] inclusive for a range key, as of `today`
export function rangeOf(key, today, custom = {}) {
  switch (key) {
    case '7': return [addDays(today, -6), today]
    case '15': return [addDays(today, -14), today]
    case 'week': return [mondayOf(today), today]
    case 'lastweek': { const m = addDays(mondayOf(today), -7); return [m, addDays(m, 6)] }
    case 'month': return [today.slice(0, 8) + '01', today]
    case 'lastmonth': { const end = addDays(today.slice(0, 8) + '01', -1); return [end.slice(0, 8) + '01', end] }
    default: return [custom.from, custom.to]
  }
}
