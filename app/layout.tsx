import type { Metadata, Viewport } from 'next'
import { Lexend } from 'next/font/google'
import './globals.css'
import { AppShell } from '@/components/app-shell'
import { AuthProvider } from '@/components/auth-provider'
import { AnalyticsTracker } from '@/components/analytics-tracker'
import { LeadPopup } from '@/components/lead-popup'

export const metadata: Metadata = {
  title: 'Tenderpreneur App',
  description: 'Scan, track and prepare Zimbabwe eGP (PRAZ) tender documents',
}

const lexend = Lexend({ subsets: ['latin'], variable: '--font-lexend', display: 'swap' })

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#059669',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={lexend.variable}>
      <body className="font-sans">
        <AuthProvider>
          <AnalyticsTracker />
          <AppShell>{children}</AppShell>
          <LeadPopup />
        </AuthProvider>
      </body>
    </html>
  )
}
