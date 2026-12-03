import { ENV_CONFIG } from '@/config/env'

export interface ApiRequestOptions extends RequestInit {
  params?: Record<string, string | number | boolean | undefined>
}

interface BackendEnvelope<T> {
  success: boolean
  data: T
  message?: string
  error?: { code: string; message: string; requestId?: string }
}

class SynapseApiClient {
  private baseUrl: string
  private accessToken: string | null = null
  private refreshingPromise: Promise<string | null> | null = null

  constructor() {
    this.baseUrl = ENV_CONFIG.apiBaseUrl.replace(/\/+$/, '')
  }

  public setBaseUrl(url: string): void {
    this.baseUrl = url.replace(/\/+$/, '')
  }

  public getBaseUrl(): string {
    return this.baseUrl
  }

  public setAccessToken(token: string | null): void {
    this.accessToken = token
  }

  public getAccessToken(): string | null {
    return this.accessToken
  }

  public async tryRefreshToken(): Promise<string | null> {
    if (this.refreshingPromise) return this.refreshingPromise
    this.refreshingPromise = (async () => {
      try {
        const res = await fetch(`${this.baseUrl}/api/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
        })
        if (!res.ok) return null
        const json = (await res.json()) as BackendEnvelope<{ accessToken: string }>
        if (json.success && json.data?.accessToken) {
          this.accessToken = json.data.accessToken
          return this.accessToken
        }
        return null
      } catch {
        return null
      } finally {
        this.refreshingPromise = null
      }
    })()
    return this.refreshingPromise
  }

  public async request<T>(endpoint: string, options?: ApiRequestOptions): Promise<T> {
    const query = options?.params
      ? '?' +
        new URLSearchParams(
          Object.entries(options.params)
            .filter(([, v]) => v !== undefined)
            .map(([k, v]) => [k, String(v)])
        ).toString()
      : ''

    const executeFetch = (token: string | null) => {
      const isFormData = typeof FormData !== 'undefined' && options?.body instanceof FormData
      return fetch(`${this.baseUrl}${endpoint}${query}`, {
        ...options,
        credentials: 'include',
        headers: {
          ...(!isFormData ? { 'Content-Type': 'application/json' } : {}),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...options?.headers,
        },
      })
    }

    let res = await executeFetch(this.accessToken)
    if (
      res.status === 401 &&
      !endpoint.startsWith('/api/auth/login') &&
      !endpoint.startsWith('/api/auth/refresh')
    ) {
      const nextToken = await this.tryRefreshToken()
      if (nextToken) {
        res = await executeFetch(nextToken)
      }
    }

    const parsed = (await res.json().catch(() => null)) as BackendEnvelope<T> | null
    if (!res.ok || (parsed && parsed.success === false)) {
      const errMsg = parsed?.error?.message || `API ${res.status}: ${res.statusText}`
      throw new Error(errMsg)
    }

    return parsed && 'data' in parsed ? parsed.data : ((parsed as unknown) as T)
  }

  public async downloadBlob(endpoint: string): Promise<Blob> {
    const res = await fetch(`${this.baseUrl}${endpoint}`, {
      credentials: 'include',
      headers: this.accessToken ? { Authorization: `Bearer ${this.accessToken}` } : {},
    })
    if (!res.ok) {
      const err = await res.json().catch(() => null)
      throw new Error(err?.error?.message || `Download failed (${res.status})`)
    }
    return res.blob()
  }
}

export const apiClient = new SynapseApiClient()
