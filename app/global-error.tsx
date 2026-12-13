'use client';

// Shown when the root layout itself fails. It replaces the whole document, so it brings
// its own <html> and <body> and uses inline styles only.
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          background: '#ffffff',
          color: '#0f0e47',
          fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
          textAlign: 'center',
        }}
      >
        <main style={{ maxWidth: 420 }}>
          <h1 style={{ fontSize: 24, margin: '0 0 12px' }}>Something went wrong</h1>
          <p style={{ fontSize: 16, lineHeight: 1.5, margin: '0 0 24px' }}>
            We could not load RafDeals just now. Please try again in a moment.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            style={{
              background: '#0f0e47',
              color: '#ffffff',
              border: 0,
              padding: '12px 28px',
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
