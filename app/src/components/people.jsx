import { Link } from 'react-router-dom'
import { Avatar } from './ui'

export function PersonLink({ person, size = 32, sub }) {
  if (!person) return null
  return (
    <Link to={`/people/${encodeURIComponent(person.id)}`} className="flex items-center gap-3 min-w-0 no-underline text-ink group">
      <Avatar name={person.full_name || person.email} size={size} />
      <span className="min-w-0">
        <span className="block text-sm font-semibold truncate group-hover:text-accent">{person.full_name || person.email}</span>
        {sub && <span className="block text-xs text-muted truncate">{sub}</span>}
      </span>
    </Link>
  )
}
