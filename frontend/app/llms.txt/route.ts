import { DOCS } from '../docs/docsList'

export const dynamic = 'force-static'

/** An index of the documents for language models (the llms.txt convention, https://llmstxt.org): a title, a summary, then links with one line each. */
export function GET() {
  const site = (process.env.NEXT_PUBLIC_SITE_URL ?? '').replace(/\/+$/, '')
  const body = [
    '# FillScore',
    '',
    '> FillScore audits past crypto trades: what each order cost against the public trades around it. It does not predict, signal or advise.',
    '',
    'Every figure comes from deterministic code; no language model writes a number. A figure that could not be measured is reported as insufficient data. API keys and the MCP tools can only read.',
    '',
    '## Docs',
    '',
    ...DOCS.map((d) => `- [${d.title}](${site}${d.href}): ${d.line}`),
    `- [OpenAPI 3.1 description](${site}/api/openapi.json): Every route in machine-readable form.`,
    '',
    '## Check it yourself',
    '',
    `- [Check a signed report](${site}/verify): Recomputes the signature and every hash of a report in the browser.`,
    `- [Demo](${site}/demo): Three synthetic traders on real public prices, open without an account.`,
    '',
  ].join('\n')
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
}
