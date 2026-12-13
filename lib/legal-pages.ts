// What the "Verified" badge means. Shown on the About page and nowhere else.
export const VERIFIED_MEANING =
  'Where we mark an offer or deal "Verified", we checked that the offer page and the stated terms were available on the date shown. We do not guarantee the result.';

// The six legal pages of the site. Their text is stored in the database and edited in admin.
export const LEGAL_PAGES = [
  {
    slug: 'about-rafdeals',
    title: 'About RafDeals',
    summary: 'What this site is and what it does.',
    description: 'About RafDeals: what the site lists, what we check before we state a term, how offers reach the site and how to get in touch with us.',
  },
  {
    slug: 'affiliate-disclosure',
    title: 'Affiliate Disclosure',
    summary: 'How we may earn money from links on this site.',
    description: 'How RafDeals may earn a commission when you use a link on this site, which links this applies to and what it means for what you pay.',
  },
  {
    slug: 'privacy-policy',
    title: 'Privacy Policy',
    summary: 'What information we collect and how it is used.',
    description: 'The RafDeals privacy policy: what information is collected when you use the site or send a form, what it is used for and your choices.',
  },
  {
    slug: 'cookie-policy',
    title: 'Cookie Policy',
    summary: 'The cookies this site uses and how to control them.',
    description: 'The RafDeals cookie policy: which cookies and similar storage the site uses, when analytics or advertising cookies are set and how to refuse.',
  },
  {
    slug: 'terms-of-service',
    title: 'Terms of Service',
    summary: 'The rules for using this site.',
    description: 'The terms of service for using RafDeals, including what you can expect from the offers and deals listed and the rules for content you send us.',
  },
  {
    slug: 'financial-disclaimer',
    title: 'Financial and Insurance Disclaimer',
    summary: 'Our content is not financial or insurance advice.',
    description: 'The RafDeals financial and insurance disclaimer: the information on this site is general, is not advice and does not replace the provider’s terms.',
  },
] as const;
