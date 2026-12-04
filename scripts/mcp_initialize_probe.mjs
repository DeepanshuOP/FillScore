// Starts an MCP server over stdio and sends a JSON-RPC `initialize` and `tools/list`, then checks the answers.
//   node scripts/mcp_initialize_probe.mjs <path to server.mjs> <expected tool count>
// Used by scripts/release_check.sh on the server installed from the `npm pack` tarball. No network: the dummy API address is never called.
import { spawn } from 'node:child_process'

const [, , serverPath, expected] = process.argv
if (!serverPath || !expected) { console.error('usage: mcp_initialize_probe.mjs <server.mjs> <tool count>'); process.exit(2) }

const child = spawn(process.execPath, [serverPath], {
  env: { PATH: process.env.PATH, FILLSCORE_API_URL: 'http://127.0.0.1:9', FILLSCORE_API_KEY: 'fsk_00000000_' + 'A'.repeat(43) },
  stdio: ['pipe', 'pipe', 'inherit'],
})
const pending = new Map()
let buf = ''
child.stdout.on('data', (d) => {
  buf += d
  for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1)
    if (!line.trim()) continue
    const msg = JSON.parse(line)
    pending.get(msg.id)?.(msg)
  }
})
const call = (id, method, params) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`no answer to ${method} in 15 s`)), 15_000)
  pending.set(id, (m) => { clearTimeout(timer); resolve(m) })
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
})

try {
  const init = await call(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'release-check', version: '0.0.0' } })
  if (init.result?.serverInfo?.name !== 'fillscore') throw new Error(`unexpected serverInfo: ${JSON.stringify(init.result?.serverInfo)}`)
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
  const list = await call(2, 'tools/list', {})
  const names = (list.result?.tools ?? []).map((t) => t.name)
  if (names.length !== Number(expected)) throw new Error(`expected ${expected} tools, got ${names.length}: ${names.join(', ')}`)
  console.log(`OK: ${init.result.serverInfo.name} ${init.result.serverInfo.version}, ${names.length} tools: ${names.join(', ')}`)
} catch (e) {
  console.error(`FAIL: ${e.message}`)
  process.exitCode = 1
} finally {
  child.kill()
}
