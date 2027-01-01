export type RateLimitResult =
  { allowed: true } | { allowed: false; retryAfterSeconds: number }

interface RateLimitEntry {
  count: number
  resetAt: number
}

export interface RateLimiter {
  check: (key: string, now?: number) => RateLimitResult
}

export function createRateLimiter({
  limit,
  windowMs,
}: {
  limit: number
  windowMs: number
}): RateLimiter {
  const entries = new Map<string, RateLimitEntry>()

  return {
    check(key, now = Date.now()) {
      for (const [entryKey, entry] of entries) {
        if (entry.resetAt <= now) entries.delete(entryKey)
      }

      const existing = entries.get(key)
      if (!existing || existing.resetAt <= now) {
        entries.set(key, { count: 1, resetAt: now + windowMs })
        return { allowed: true }
      }

      if (existing.count >= limit) {
        return {
          allowed: false,
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((existing.resetAt - now) / 1000),
          ),
        }
      }

      existing.count += 1
      return { allowed: true }
    },
  }
}
