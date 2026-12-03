import net from 'node:net'
import { env } from '../../config/env.js'

export interface MalwareScanResult {
  status: 'CLEAN' | 'QUARANTINED' | 'PENDING' | 'FAILED'
  signature?: string
  reason?: string
}

/**
 * Connects to ClamAV clamd daemon via TCP INSTREAM protocol.
 * If ClamAV is disabled or unreachable, returns PENDING/FAILED honestly — never fabricates CLEAN.
 */
export async function scanBufferWithClamAV(buffer: Buffer): Promise<MalwareScanResult> {
  if (!env.ENABLE_MALWARE_SCAN) {
    return { status: 'PENDING', reason: 'Malware scanning disabled in configuration (ENABLE_MALWARE_SCAN=false)' }
  }

  return new Promise((resolve) => {
    const socket = net.createConnection({ host: env.CLAMAV_HOST, port: env.CLAMAV_PORT })
    let responseData = ''
    let settled = false

    const finish = (res: MalwareScanResult) => {
      if (settled) return
      settled = true
      socket.destroy()
      resolve(res)
    }

    socket.setTimeout(8000)

    socket.on('connect', () => {
      socket.write('zINSTREAM\0')
      const chunkSize = 64 * 1024
      for (let offset = 0; offset < buffer.length; offset += chunkSize) {
        const slice = buffer.subarray(offset, offset + chunkSize)
        const lenBuf = Buffer.alloc(4)
        lenBuf.writeUInt32BE(slice.length, 0)
        socket.write(lenBuf)
        socket.write(slice)
      }
      const endBuf = Buffer.alloc(4)
      endBuf.writeUInt32BE(0, 0)
      socket.write(endBuf)
    })

    socket.on('data', (chunk) => {
      responseData += chunk.toString('utf8')
    })

    socket.on('end', () => {
      const cleaned = responseData.replace(/\0/g, '').trim()
      if (cleaned.includes('FOUND')) {
        const sig = cleaned.replace(/^stream:\s*/i, '').replace(/\s*FOUND$/i, '')
        finish({ status: 'QUARANTINED', signature: sig, reason: `ClamAV signature matched: ${sig}` })
      } else if (cleaned.endsWith('OK')) {
        finish({ status: 'CLEAN' })
      } else {
        finish({ status: 'FAILED', reason: `Unexpected clamd response: ${cleaned}` })
      }
    })

    socket.on('timeout', () => finish({ status: 'FAILED', reason: 'ClamAV scan timed out' }))
    socket.on('error', () =>
      finish({ status: 'FAILED', reason: `ClamAV daemon unreachable at ${env.CLAMAV_HOST}:${env.CLAMAV_PORT}` })
    )
  })
}

const DLP_PATTERNS: { type: string; regex: RegExp }[] = [
  { type: 'API_KEY_OR_SECRET', regex: /(?:sk-|AIza|ghp_|xoxb-|AKIA)[A-Za-z0-9_-]{12,}/ },
  { type: 'PRIVATE_KEY_BLOCK', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { type: 'CREDIT_CARD_PATTERN', regex: /\b(?:\d[ -]*?){13,16}\b/ },
  { type: 'SSN_PATTERN', regex: /\b\d{3}-\d{2}-\d{4}\b/ },
]

export function detectSensitiveDlpPatterns(text: string): string[] {
  const matched: string[] = []
  for (const p of DLP_PATTERNS) {
    if (p.regex.test(text)) matched.push(p.type)
  }
  return matched
}
