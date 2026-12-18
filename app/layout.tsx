import type { Metadata } from 'next'
import './globals.css'
import { AppShell } from '@/components/app-shell'
import { AuthProvider } from '@/components/auth-provider'

export const metadata: Metadata = {
  title: 'Tender Bill App',
  description: 'Scan, track and prepare Zimbabwe eGP (PRAZ) tender documents',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans">
        <AuthProvider>
          <AppShell>{children}</AppShell>
        </AuthProvider>
      </body>
    </html>
  )
}
