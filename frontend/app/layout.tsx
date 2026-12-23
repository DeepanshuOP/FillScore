import type { Metadata, Viewport } from 'next'
import './globals.css'
import './ui/v8/v8.css'
import './ui/v8/site.css'
import { fontVariables } from './fonts'
import { AuthProvider } from './context/AuthContext'
import OAuthRedirectHandler from './components/OAuthRedirectHandler'
import { Providers } from './providers'

// Design v9: Cal Sans for headlines, Geist for text, Geist Mono for figures (app/fonts.ts); tokens in app/ui/tokens.css.
export const metadata: Metadata = {
  title: 'FillScore: an audit of past crypto executions',
  description: 'FillScore grades how past crypto orders were executed, against the public market prints of the same seconds. It audits the past; it never advises.',
}

export const viewport: Viewport = {
  themeColor: [{ media: '(prefers-color-scheme: light)', color: '#FFFFFF' }, { media: '(prefers-color-scheme: dark)', color: '#0C0C0D' }],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={fontVariables}>
      <body suppressHydrationWarning>
        <Providers>
          <AuthProvider>
            <OAuthRedirectHandler />
            {children}
          </AuthProvider>
        </Providers>
      </body>
    </html>
  )
}
