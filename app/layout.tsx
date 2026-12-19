import './globals.css'
import type { Metadata, Viewport } from 'next'
import { Bodoni_Moda, Public_Sans } from 'next/font/google'

const serif = Bodoni_Moda({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--serif', display: 'swap' })
const sans = Public_Sans({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--sans', display: 'swap' })

export const metadata: Metadata = { title: 'Son Blok', description: 'Block auctions for locked token packages on Monad testnet.' }
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0E2A22' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" className={`${serif.variable} ${sans.variable}`}><body>{children}</body></html>
}
