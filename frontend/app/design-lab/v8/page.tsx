import Link from 'next/link'

export default function V8Index() {
  return (
    <div className="v8-container v8-section">
      <h1 className="v8-h2">Design lab v8</h1>
      <p className="v8-lead" style={{ marginTop: 12 }}>Dev only. These pages answer 404 in a production build.</p>
      <ul style={{ marginTop: 24, display: 'grid', gap: 8, padding: 0, listStyle: 'none' }}>
        {[['/design-lab/v8/system', 'System: every token and component'], ['/design-lab/v8/home', 'Home: the hero with the live Trade Inspector'], ['/design-lab/v8/app', 'App Home in the v8 shell']].map(([href, text]) => (
          <li key={href}><Link className="v8-btn" data-variant="secondary" data-size="md" href={href}>{text}</Link></li>
        ))}
      </ul>
    </div>
  )
}
