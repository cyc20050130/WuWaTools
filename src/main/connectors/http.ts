export type FetchLike = typeof fetch

export const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

export const stripBom = (text: string): string => text.replace(/^\uFEFF/, '')

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

export function parseJsonField<T = unknown>(raw: unknown): T | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw !== 'string') return raw as T
  const clean = stripBom(raw).trim()
  if (!clean) return null
  try {
    return JSON.parse(clean) as T
  } catch {
    return null
  }
}

export function isTimeoutError(err: unknown): boolean {
  return (
    err instanceof Error &&
    (err.name === 'TimeoutError' || err.name === 'AbortError' || /timeout|aborted/i.test(err.message))
  )
}

export function isNetworkError(err: unknown): boolean {
  return (
    err instanceof Error &&
    /fetch failed|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT/i.test(err.message)
  )
}

/**
 * 优先使用 Electron net.fetch（自动遵循 Windows 系统代理/VPN/PAC/系统根证书），
 * 在 Vitest / 纯 Node 环境降级为 globalThis.fetch。
 */
export function getSystemAwareFetch(): FetchLike {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const electron = require('electron') as { net?: { fetch?: FetchLike } }
    if (electron?.net && typeof electron.net.fetch === 'function') {
      return electron.net.fetch.bind(electron.net) as FetchLike
    }
  } catch {
    // non-Electron runtime
  }
  return globalThis.fetch
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  useSystemNet = false
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('timeout')), timeoutMs)
  try {
    const fetcher = useSystemNet ? getSystemAwareFetch() : globalThis.fetch
    return await fetcher(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}
