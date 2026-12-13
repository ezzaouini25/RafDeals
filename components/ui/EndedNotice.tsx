import Link from 'next/link';

// Shown instead of the button when the end date has passed. The page stays open.
export default function EndedNotice({ section, related }: {
  section: 'offers' | 'deals';
  related: { id: number; slug: string; title: string }[];
}) {
  return (
    <div className="border border-navy/20 bg-light-gray p-4">
      <p className="text-lg font-black text-navy">This {section === 'deals' ? 'deal' : 'offer'} has ended</p>
      <p className="mt-2 text-sm font-semibold text-gray-text">You may like these instead:</p>
      <ul className="mt-1">
        {related.map((item) => (
          <li key={item.id}>
            <Link href={`/${section}/${item.slug}`} className="block py-2 text-sm text-navy underline underline-offset-4 break-words">
              {item.title}
            </Link>
          </li>
        ))}
        <li>
          <Link href={`/${section}`} className="block py-2 text-sm font-bold text-navy underline underline-offset-4">
            See all current {section}
          </Link>
        </li>
      </ul>
    </div>
  );
}
