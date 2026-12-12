import { Link } from 'react-router-dom'
import { profileLink } from '@/lib/profile'

// A person's name that opens their profile page (docs/adr/0021). Without a usable id it is plain text.
export default function PersonLink({ id, children, className = '' }) {
  const to = profileLink(id)
  if (!to) return <>{children}</>
  return <Link to={to} className={`underline-offset-2 hover:underline ${className}`}>{children}</Link>
}
