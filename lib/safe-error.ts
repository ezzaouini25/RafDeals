// Error text that is safe to show on a screen.
//
// A caught error can carry SQL, a stack, a file path or a host name. None of that
// belongs on a page. The server logs only the kind of error (errorKind) and sends a
// fixed short message; the browser shows an error text only when it reads like a
// sentence for a person (safeMessage), otherwise the fallback.

/** The kind of an error for the server log: its code or name, never its text. */
export function errorKind(error: unknown): string {
  const e = error as { code?: unknown; name?: unknown } | null | undefined;
  if (typeof e?.code === 'string' && e.code) return e.code;
  if (typeof e?.name === 'string' && e.name) return e.name;
  return 'UnknownError';
}

const TECHNICAL =
  /(\bER_[A-Z_]+|SQLSTATE|\bsql\b|\bmysql|errno|\bE(CONN|TIMEDOUT|NOTFOUND|PIPE|ACCES|NOENT)[A-Z]*\b|stack|\bat\s+\S+\s*\(|\.(tsx?|jsx?|mjs|cjs):\d+|node_modules|\.next\b|[a-z]:\\|\/(app|var|usr|home|opt|tmp|vercel)\/|unexpected token|is not valid json|json\.parse|failed to fetch|fetch failed|networkerror|load failed|is not a function|cannot read|is not defined|undefined|\[object )/i;

const MAX_LENGTH = 160;

/** The text of an error if it is fit to show, otherwise the fallback. */
export function safeMessage(error: unknown, fallback: string): string {
  const text = typeof error === 'string' ? error : (error as { message?: unknown } | null | undefined)?.message;
  if (typeof text !== 'string') return fallback;
  const clean = text.trim();
  if (!clean || clean.length > MAX_LENGTH || /[\r\n]/.test(clean)) return fallback;
  if (typeof error !== 'string') {
    const name = (error as { name?: unknown })?.name;
    // Errors raised by the browser or runtime (TypeError, SyntaxError, DOMException...) are never for a person
    if (typeof name === 'string' && name !== 'Error') return fallback;
    if (typeof (error as { code?: unknown })?.code === 'string') return fallback;
  }
  return TECHNICAL.test(clean) ? fallback : clean;
}
