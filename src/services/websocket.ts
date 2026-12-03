import { io, type Socket } from 'socket.io-client'
import { apiClient } from '@/services/api/client'

export type WsEventType =
  | 'node:heartbeat'
  | 'node:online'
  | 'node:offline'
  | 'recovery:started'
  | 'recovery:progress'
  | 'recovery:completed'
  | 'recovery:failed'
  | 'security:alert'
  | 'backup:completed'

export interface WsMessage<T = unknown> {
  type: WsEventType
  payload: T
  timestamp: string
}

type Listener = (msg: WsMessage) => void

class SynapseWebSocketService {
  private socket: Socket | null = null
  private listeners = new Set<Listener>()

  public connect() {
    this.disconnect()
    const token = apiClient.getAccessToken()
    if (!token) return

    this.socket = io(apiClient.getBaseUrl(), {
      auth: { token },
      withCredentials: true,
      reconnectionAttempts: 10,
    })

    const events: WsEventType[] = [
      'node:heartbeat',
      'node:online',
      'node:offline',
      'recovery:started',
      'recovery:progress',
      'recovery:completed',
      'recovery:failed',
      'security:alert',
      'backup:completed',
    ]

    for (const ev of events) {
      this.socket.on(ev, (payload: unknown) => {
        this.emit({
          type: ev,
          payload,
          timestamp: new Date().toISOString(),
        })
      })
    }
  }

  public disconnect() {
    if (this.socket) {
      this.socket.disconnect()
      this.socket = null
    }
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit(msg: WsMessage) {
    this.listeners.forEach((fn) => fn(msg))
  }
}

export const synapseWs = new SynapseWebSocketService()
