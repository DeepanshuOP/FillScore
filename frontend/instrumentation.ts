// Next.js calls register() once when the server starts (nextjs.org/docs/app/guides/open-telemetry). Tracing is for the Node.js runtime only and
// is off unless OTEL_EXPORTER_OTLP_ENDPOINT is set; the dynamic import keeps the SDK out of the edge runtime and out of the browser bundle.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  if (!(process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT || process.env.OTEL_EXPORTER_OTLP_ENDPOINT || '').trim()) return
  const { startServerTracing } = await import('./lib/serverTracing')
  startServerTracing()
}
