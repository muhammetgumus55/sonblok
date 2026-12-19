import './globals.css'
import type { Metadata, Viewport } from 'next'

export const metadata: Metadata = { title: 'Son Blok', description: 'Block auctions for locked token packages on Monad testnet.' }
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0E2A22' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>
}
