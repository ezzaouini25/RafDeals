import { ChevronDown } from 'lucide-react';
import { faqOf, stepsOf } from '@/lib/item-guide';

interface Guide {
  how_it_works?: string | null;
  faq?: string | null;
}

// The optional "How it works" steps and the FAQ of an offer or deal, as plain text. Nothing is
// shown until somebody filled something in (or while the database has no such columns).
// The FAQ is made of <details> elements, so it needs no script. No structured data is added
// for it.
export default function ItemGuide({ item }: { item: Guide }) {
  const steps = stepsOf(item.how_it_works);
  const faq = faqOf(item.faq);
  if (steps.length === 0 && faq.length === 0) return null;

  const wrap = 'mx-4 sm:mx-10 mt-6 sm:mt-10';

  return (
    <>
      {steps.length > 0 && (
        <section aria-labelledby="how-it-works" className={wrap}>
          <h2 id="how-it-works" className="text-lg font-black text-navy">How it works</h2>
          <ol className="mt-4 space-y-3">
            {steps.map((step, index) => (
              <li key={index} className="flex items-start gap-3">
                <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center bg-navy text-sm font-black text-white">{index + 1}</span>
                <span className="min-w-0 break-words pt-1 text-base leading-relaxed text-navy">{step}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {faq.length > 0 && (
        <section aria-labelledby="item-faq" className={wrap}>
          <h2 id="item-faq" className="text-lg font-black text-navy">FAQ</h2>
          <div className="mt-4 divide-y divide-border-gray border border-border-gray bg-white">
            {faq.map((pair, index) => (
              <details key={index} className="group">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-base font-bold text-navy [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 break-words">{pair.question}</span>
                  <ChevronDown size={18} aria-hidden className="shrink-0 transition-transform group-open:rotate-180" />
                </summary>
                <p className="whitespace-pre-line break-words px-4 pb-4 text-base leading-relaxed text-gray-text">{pair.answer}</p>
              </details>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
