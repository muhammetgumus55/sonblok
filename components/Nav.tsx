'use client'
import { usePathname } from 'next/navigation'
import './nav.css'

const LINKS = [
  { href: '/', label: 'Live' },
  { href: '/lots', label: 'All lots' },
  { href: '/wallet', label: 'Wallet' },
  { href: '/#sell', label: 'Sell' },
]

export function Nav() {
  const path = usePathname()
  return (
    <nav className="site-nav" aria-label="Main">
      {LINKS.map(l => <a key={l.href} href={l.href} aria-current={path === l.href ? 'page' : undefined}>{l.label}</a>)}
    </nav>
  )
}
