import type { Metadata } from 'next'
import Link from 'next/link'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CodeBlock, CodeCard } from '../CodeCard'

export const metadata: Metadata = { title: 'Webhooks — FillScore Docs' }

const EXAMPLES = [
  { id: 'node', title: 'Node.js / TypeScript', file: 'verify.ts' },
  { id: 'python', title: 'Python', file: 'verify.py' },
] as const

const SAMPLE = `POST /fillscore-webhook HTTP/1.1
Content-Type: application/json
User-Agent: FillScore-Webhooks/1
FillScore-Event: sync.completed
FillScore-Delivery: 6750d1b2c3a4f5e6d7c8b9a0
FillScore-Signature: t=1700000000,v1=1073af5d1958ef6a56e107bbb90e258b79dc8830083d1fd162c1623af602ee0a

{"id":"evt_…","event":"sync.completed","createdAt":"2026-12-05T10:00:00.000Z","data":{"syncId":"…","jobId":"…","state":"done","tradesIngested":2,"tradesScored":2,"fillScore":90,"grade":"A"}}`

/** The two verify programs below are the files in app/docs/webhooks/examples; verify.test.ts runs both against a signature made by Python's hmac module. */
export default function WebhooksDoc() {
  const dir = join(process.cwd(), 'app/docs/webhooks/examples')
  return (
    <div className="d-prose">
      <h1>Webhooks</h1>
      <p>
        A webhook endpoint receives a signed message when one of your syncs or full AI reviews finishes. Add one in{' '}
        <Link href="/app/settings?section=webhooks">Settings, Webhooks</Link>. The page shows the signing secret once and lists every
        delivery attempt with its time, the HTTP status your endpoint answered with, and how long it took.
      </p>

      <h2 id="events">Events</h2>
      <ul>
        <li><code>sync.completed</code>: a sync job ended. <code>data</code> holds <code>syncId</code>, <code>jobId</code>, <code>state</code> (done, partial or needs_attention) and, when the sync scored trades, <code>tradesIngested</code>, <code>tradesScored</code>, <code>fillScore</code> and <code>grade</code> as the audit stored them.</li>
        <li><code>audit.ready</code>: a full AI review job ended. <code>data</code> holds <code>jobId</code>, <code>runId</code>, <code>symbol</code> and <code>mode</code>. Read the review with the run id.</li>
        <li><code>webhook.test</code>: sent by the Send test event button.</li>
      </ul>
      <p>A message holds ids, states and counts only. It never holds an exchange key, a trade row or the text of a review.</p>

      <h2 id="the-request">The request</h2>
      <CodeBlock title="HTTP" code={SAMPLE} testid="webhook-sample" />
      <p>
        The body is JSON with <code>id</code> (the event id), <code>event</code>, <code>createdAt</code> and <code>data</code>.
        Answer with any 2xx status within 5 seconds. A redirect is not followed and counts as a failed attempt. The answer you send is not kept.
        A delivery record (the body sent and its attempt log) is deleted 30 days after it was created.
      </p>

      <h2 id="check-the-signature">Check the signature</h2>
      <p>
        <code>FillScore-Signature</code> is <code>t=&lt;unix seconds&gt;,v1=&lt;hex&gt;</code>. The hex is HMAC-SHA256 of the text
        <code> &lt;t&gt;.&lt;raw body&gt;</code> with your endpoint&apos;s signing secret as the key. The time is part of the signed text, so a captured request cannot be sent again
        with a new time. Refuse a request whose time is more than 5 minutes from your clock. Compute the check over the raw bytes you received, and compare in constant time.
      </p>
      <CodeCard files={EXAMPLES.map((e) => ({ ...e, code: readFileSync(join(dir, e.file), 'utf8') }))} />

      <h2 id="retries-and-repeats">Retries and repeats</h2>
      <p>
        Delivery is at least once. A failed attempt (a non-2xx answer, a timeout or a connection error) is tried again after 30 seconds, then 1, 2 and 4 minutes: 5 attempts in all, then the delivery is
        marked failed in the log. The same event can therefore reach you twice, for example when your endpoint answered after the timeout. Each request carries <code>FillScore-Delivery</code>,
        and the body carries the event <code>id</code>: keep the ids you have handled and ignore a repeat.
      </p>

      <h2 id="which-addresses-are-called">Which addresses are called</h2>
      <p>
        https addresses on the public internet, with no user name or password in the address. An address that points to a private, local or link-local network, a cloud metadata address, or any name
        that resolves to one, is refused when you add it and again at every attempt. Rotating a secret means removing the endpoint and adding it again.
      </p>
    </div>
  )
}
