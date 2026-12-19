import './globals.css'
import type { Metadata, Viewport } from 'next'
import { Azeret_Mono, Bricolage_Grotesque, Schibsted_Grotesk } from 'next/font/google'

const display = Bricolage_Grotesque({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--display',
  display: 'swap',
})

const sans = Schibsted_Grotesk({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--sans',
  display: 'swap',
})

const mono = Azeret_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--mono',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Son Blok',
  description: 'Block auctions for locked token packages on Monad testnet.',
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#ECEFF3',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body>{children}</body>
    </html>
  )
}
