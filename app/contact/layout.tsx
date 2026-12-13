import { SITE_URL, pageMetadata } from '@/lib/seo';
import JsonLd from '@/components/JsonLd';

export const metadata = pageMetadata({
  title: 'Contact Us About Offers, Deals and Partnerships',
  description: 'Contact the RafDeals team with a question about an offer or deal, to report a broken link or a wrong term, or about advertising and partnerships.',
  path: '/contact',
});

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'ContactPage',
          name: 'Contact RafDeals',
          description: metadata.description,
          url: `${SITE_URL}/contact`,
        }}
      />
      <div className="contact-section-wrapper min-h-[70vh] bg-gray-50 py-10 px-4 sm:px-6 lg:px-8" id="contact-section-wrapper">
        <div className="max-w-7xl mx-auto">
          {children}
        </div>
      </div>
    </>
  );
}