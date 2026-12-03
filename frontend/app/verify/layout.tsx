import type { Metadata } from 'next'

/** /verify is a client page (it reads the file in the browser), so its title is set here, by a server layout. */
export const metadata: Metadata = {
  title: { absolute: 'Check a signed report — FillScore' },
  description: 'Check a FillScore signed report in your browser: the file is read here and never uploaded.',
}

export default function VerifyLayout({ children }: { children: React.ReactNode }) {
  return children
}
