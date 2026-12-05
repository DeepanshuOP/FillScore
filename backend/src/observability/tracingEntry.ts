// Imported FIRST by index.ts: tracing must patch http, express and mongodb before anything requires them. Reads the environment as dotenv
// loads it, so a local .env can hold OTEL_EXPORTER_OTLP_ENDPOINT. A no-op without one.
import 'dotenv/config';
import { startTracing } from './tracing';

export const tracingHandle = startTracing();
