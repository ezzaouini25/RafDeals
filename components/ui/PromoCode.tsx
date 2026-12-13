'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

// A promo code the visitor can copy. Nothing is tracked and nothing is sent anywhere.
export default function PromoCode({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard not allowed: the code is still on the screen to type
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="border border-dashed border-navy/40 bg-light-gray px-3 py-2 font-mono text-base font-bold tracking-wide text-navy break-all">{code}</code>
      <button
        type="button"
        onClick={copy}
        className="inline-flex min-h-11 items-center gap-1.5 border border-navy px-3 text-sm font-bold text-navy transition-colors hover:bg-navy hover:text-white"
      >
        {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
        {copied ? 'Copied' : 'Copy code'}
      </button>
      <span className="sr-only" role="status">{copied ? 'Code copied' : ''}</span>
    </div>
  );
}
