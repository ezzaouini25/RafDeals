// Small checks for the public counting endpoints.

const BOT_USER_AGENT =
  /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|facebookexternalhit|embedly|preview|monitor|uptime|curl|wget|python|axios|node-fetch|go-http-client|okhttp|phantomjs/i;

// A request without a user agent is not a browser either.
export function isBotUserAgent(userAgent: string | null): boolean {
  return !userAgent || BOT_USER_AGENT.test(userAgent);
}

// Fixed-window counter held in memory: it is per server instance and starts empty after
// a cold start, so it slows abuse down but is not a strict limit.
export function createRateLimiter(limit: number, windowMs: number, maxKeys = 10_000) {
  const windows = new Map<string, { start: number; count: number }>();

  return function allow(key: string): boolean {
    const now = Date.now();
    const current = windows.get(key);
    if (current && now - current.start < windowMs) {
      current.count += 1;
      return current.count <= limit;
    }
    if (windows.size >= maxKeys) windows.clear();
    windows.set(key, { start: now, count: 1 });
    return true;
  };
}
