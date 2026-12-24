// A stand-in for the two free-plan services while they are stopped: it takes every request and never answers, which is what a visitor's
// browser sees for the 20 seconds and more that a service needs to wake up. It keeps the list of what was asked: GET /__asked.
import { createServer } from 'node:http'

const asked = []
createServer((req, res) => {
  if (req.url === '/__asked') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(asked)); return }
  asked.push(`${req.method} ${req.url}`)
}).listen(Number(process.env.PORT), '127.0.0.1')
