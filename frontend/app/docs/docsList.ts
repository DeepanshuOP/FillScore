/** The documents of the docs shell (IA v4), in the order of the hub and the left list. */
export const DOCS = [
  { href: '/docs/quickstart', title: 'Quickstart', line: 'Read your measured orders with an API key: curl, TypeScript and Python.' },
  { href: '/docs/api', title: 'API reference', line: 'Every route, its key scope and an interactive console (OpenAPI 3.1).' },
  { href: '/docs/webhooks', title: 'Webhooks', line: 'Signed messages when a sync or an AI review finishes, with the signature check in Node and Python.' },
  { href: '/docs/mcp', title: 'MCP client', line: 'Connect the read-only FillScore tools to an AI client.' },
  { href: '/docs/package', title: 'Metrics package', line: 'The measurement formulas as a small library with no dependencies.' },
  { href: '/evals', title: 'Evaluation', line: 'What the offline evaluation of the AI review measured, from committed result files, with command, sources and date.' },
  { href: '/methodology', title: 'Methodology', line: 'The method and the scoring version, generated from the code.' },
] as const
