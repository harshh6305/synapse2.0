import type { AccessTokenPayload } from '../utils/crypto.js'

declare global {
  namespace Express {
    interface Request {
      requestId: string
      user?: AccessTokenPayload
    }
  }
}
