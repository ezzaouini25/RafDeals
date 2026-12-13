import { notFound } from 'next/navigation';
import Image from '@/components/ui/SiteImage';
import Link from 'next/link';
import {
  ExternalLink, ChevronRight, ShieldCheck, Eye, Globe,
  MessageSquare, Calendar, Clock, Tag as TagIcon, TrendingUp,
} from 'lucide-react';
import { getOfferBySlug, getRelatedOffers, getReviewsByOfferId, getAllOfferSlugs } from '@/lib/queries';
import OfferCard from '@/components/ui/OfferCard';
import Reviews from '@/components/ui/Reviews';
import { formatDate, formatNumberAbbreviated } from '@/lib/utils';
import { categoryLinkSlug } from '@/lib/listing';
import parse, { domToReact } from 'html-react-parser';
import OfferClickTracker from '@/components/ui/OfferClickTracker';
import ItemSummary from '@/components/ui/ItemSummary';
import { mainCondition } from '@/lib/item-condition';
import TermsChecked from '@/components/ui/TermsChecked';
import ItemGuide from '@/components/ui/ItemGuide';
import EndedNotice from '@/components/ui/EndedNotice';
import { formatDay, hasEnded, verifiedDay } from '@/lib/item-terms';
import { itemFacts, rewardText } from '@/lib/offer-display';
import ViewBeacon from '@/components/ui/ViewBeacon';
import { hasSponsoredLinks, prepareContent } from '@/lib/content-html';
import { AFFILIATE_TEXT_NOTICE } from '@/lib/affiliate';
import { BackLink, CategoryCrumb } from '@/components/ui/FromCategoryNav';
import AuthorSection from './AuthorSection';
import Flag from '@/components/ui/Flag';
import { Countries } from 'countries-states-cities-service/countries';
import { SponsorAd, DisplayAd } from '@/components/ui/ServerAds';
import OnBreakpoint from '@/components/ui/OnBreakpoint';

const ALL_COUNTRIES = Countries.getCountries();

export const revalidate = 3600;

interface PageProps {
  params: Promise<{ slug: string }>;
}

// Tolerant on purpose: without a database at build time, nothing is prebuilt and each
// page is rendered on its first request instead.
export async function generateStaticParams() {
  try {
    const rows = await getAllOfferSlugs();
    return rows.map((o) => ({ slug: o.slug }));
  } catch (error) {
    console.warn('generateStaticParams /offers/[slug] skipped:', (error as { code?: string }).code ?? 'query failed');
    return [];
  }
}

export default async function OfferDetailPage({ params }: PageProps) {
  const { slug } = await params;

  const offer = await getOfferBySlug(slug);
  if (!offer) notFound();

  const initialReviews = await getReviewsByOfferId(offer.id);
  const relatedOffers = await getRelatedOffers(offer.id, offer.type);

  const withdrawMethods = offer.withdraw_method
    ? offer.withdraw_method.split(',').map((m) => m.trim())
    : [];

  const getCountryCodes = (): string[] => {
    if (!offer.country) return [];
    if (Array.isArray(offer.country)) return offer.country;
    return offer.country.split(',').filter(Boolean);
  };
  const countryCodes = getCountryCodes();
  const countryNames = countryCodes.map((code) => {
    const name = ALL_COUNTRIES.find((c) => c.iso2 === code)?.name;
    return name === 'United States' ? 'USA' : name || code;
  });

  const authorId = offer.author_id;
  const authorName = offer.author_name || 'RafDeals Team';
  const authorPicture = offer.author_picture || null;
  const authorBio = offer.author_bio || null;

  const categoryName = offer.category?.name || offer.category_name || null;
  const categorySlug = categoryLinkSlug(offer.category, 'offers');

  const ended = hasEnded(offer);
  // An ended item shows no "Verified": nothing says it is still as checked
  const checkedOn = ended ? null : verifiedDay(offer);

  // The structured reward when there is one, else the old text exactly as stored
  const rewardNow = rewardText(offer);
  const nameOf = (code: string) => {
    const name = ALL_COUNTRIES.find((c) => c.iso2 === code)?.name;
    return name === 'United States' ? 'USA' : name || code;
  };
  const facts = [
    ...itemFacts(offer, nameOf),
    ...(!ended && formatDay(offer.expires_at) ? [{ label: 'Ends', value: formatDay(offer.expires_at) as string }] : []),
    ...(!ended && formatDay(offer.last_checked_at)
      ? [{ label: 'Last checked', value: `${formatDay(offer.last_checked_at)}${offer.checked_by ? ` by ${offer.checked_by}` : ''}` }]
      : []),
  ];

  const payLabel = offer.pay_name?.trim() || 'Offer Value';

  const content = prepareContent(offer.content);

  const insertAdsIntoContent = (html: string) => {
    if (!html) return '';

    const headingRegex = /(<h2[^>]*>.*?<\/h2>|<h3[^>]*>.*?<\/h3>)/gi;
    const headings = html.match(headingRegex) || [];

    if (headings.length === 0) {
      const paragraphs = html.split('</p>');
      const totalP = paragraphs.length;
      if (totalP < 3) {
        return html + '<div class="my-8 ad-placeholder-1"></div>';
      }
      const partSize = Math.floor(totalP / 3);
      let result = '';
      let adCount = 0;
      for (let i = 0; i < paragraphs.length; i++) {
        result += paragraphs[i];
        if (i < paragraphs.length - 1) result += '</p>';
        if (i === partSize && adCount === 0) {
          result += '<div class="my-8 ad-placeholder-1"></div>';
          adCount++;
        } else if (i === partSize * 2 && adCount === 1) {
          result += '<div class="my-8 ad-placeholder-2"></div>';
          adCount++;
        }
      }
      return result;
    }

    const totalHeadings = headings.length;
    let ad1Position = 0;
    let ad2Position = 0;
    if (totalHeadings >= 3) { ad1Position = 1; ad2Position = 3; }
    else if (totalHeadings === 2) { ad1Position = 1; ad2Position = 2; }
    else { ad1Position = 1; ad2Position = 1; }

    let result = '';
    let headingIndex = 0;
    let adCount = 0;
    const allParts = html.split(headingRegex);
    for (let i = 0; i < allParts.length; i++) {
      const part = allParts[i];
      if (part && (part.startsWith('<h2') || part.startsWith('<h3'))) {
        headingIndex++;
        result += part;
        if (headingIndex === ad1Position && adCount === 0) {
          result += '<div class="my-8 ad-placeholder-1"></div>';
          adCount++;
        } else if (headingIndex === ad2Position && adCount === 1 && ad1Position !== ad2Position) {
          result += '<div class="my-8 ad-placeholder-2"></div>';
          adCount++;
        }
      } else {
        result += part;
      }
    }
    if (adCount === 1) result += '<div class="my-8 ad-placeholder-2"></div>';
    if (adCount === 0) result += '<div class="my-8 ad-placeholder-1"></div><div class="my-8 ad-placeholder-2"></div>';
    return result;
  };

  const contentWithAds = insertAdsIntoContent(content);

  return (
    <div className="bg-white min-h-screen">
      <ViewBeacon type="offer" id={offer.id} />

      {/* HERO */}
      <section className="relative overflow-hidden bg-navy">
        {offer.cover_image && (
          <div className="absolute inset-0 z-0">
            <Image
              src={offer.cover_image}
              alt={offer.title}
              fill
              priority
              className="object-cover opacity-30 scale-105"
              sizes="100vw"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-navy/80 via-navy/90 to-navy" />
            <div className="absolute inset-0 bg-gradient-to-r from-navy/80 to-transparent" />
          </div>
        )}
        <div aria-hidden className="absolute -top-40 -right-40 w-[500px] h-[500px] bg-yellow/10 blur-[120px] pointer-events-none z-0" />

        <div className="relative z-30 max-w-container mx-auto px-4 sm:px-6 lg:px-8 pt-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <nav className="flex items-center gap-2 text-xs sm:text-sm text-white/60">
              <Link href="/" className="hover:text-yellow transition-colors">Home</Link>
              <ChevronRight size={12} className="text-white/30" />
              <Link href="/offers" className="hover:text-yellow transition-colors">Offers</Link>
              <CategoryCrumb
                href={categorySlug ? `/offers/category/${categorySlug}` : null}
                name={categoryName}
              />
              <ChevronRight size={12} className="text-white/30" />
              <span className="text-white/90 font-medium line-clamp-1 max-w-[180px]">{offer.title}</span>
            </nav>

            <BackLink
              listHref="/offers"
              listLabel="Back to Offers"
              categoryHref={categorySlug ? `/offers/category/${categorySlug}` : null}
              categoryName={categorySlug ? categoryName : null}
            />
          </div>
        </div>

        <div className="relative z-20 max-w-container mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-10 sm:pt-12 sm:pb-16">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 mb-5">
              {categorySlug ? (
                <Link
                  href={`/offers/category/${categorySlug}`}
                  className="relative inline-flex items-center gap-1.5 px-3 py-1 bg-yellow/10 text-yellow text-xs font-black uppercase tracking-wider border border-yellow/40 hover:bg-yellow hover:text-navy transition-colors after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']"
                >
                  <TagIcon size={11} /> {categoryName}
                </Link>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-yellow/10 text-yellow text-xs font-black uppercase tracking-wider border border-yellow/40">
                  <TagIcon size={11} /> {categoryName || offer.type?.replace(/-/g, ' ') || 'Offer'}
                </span>
              )}
              {offer.is_boosted === 1 && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-white/10 text-white text-xs font-black uppercase tracking-wider border border-white/20">
                  <TrendingUp size={11} /> Featured
                </span>
              )}
            </div>

            <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-black text-white leading-[1.05] tracking-tight">
              {offer.title}
            </h1>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mt-6 text-white/70 text-sm">
              {ended ? (
                <span className="flex items-center gap-1.5 font-bold text-white">
                  <Clock size={15} className="text-yellow" />
                  Ended
                </span>
              ) : checkedOn && (
                <span className="flex items-center gap-1.5">
                  <ShieldCheck size={15} className="text-yellow" />
                  Verified Offer
                </span>
              )}
              {checkedOn && (
                <span className="flex items-center gap-1.5">
                  <Calendar size={14} className="text-yellow/80" />
                  Verified {checkedOn}
                </span>
              )}
              <span className="flex items-center gap-1.5">
                <Eye size={14} className="text-yellow/80" />
                {formatNumberAbbreviated(offer.views || 0)} views
              </span>
            </div>

            <ItemSummary
              merchant={offer.brand_name}
              rewardLabel={rewardNow.structured ? 'Reward' : payLabel}
              reward={rewardNow.text}
              condition={rewardNow.structured ? mainCondition(offer.requirements, []) : mainCondition(offer.requirements, countryNames)}
              facts={facts}
            >
              {ended ? (
                <EndedNotice section="offers" related={relatedOffers} />
              ) : (
                <OfferClickTracker
                  offerLink={offer.offer_link}
                  slug={slug}
                  id={offer.id}
                  className="flex w-full sm:inline-flex sm:w-auto items-center justify-center gap-2 min-h-12 px-8 py-3 bg-yellow text-navy font-black text-sm uppercase tracking-wider border-2 border-yellow hover:bg-white hover:border-navy transition-all"
                >
                  Visit Offer <ExternalLink size={16} />
                </OfferClickTracker>
              )}
            </ItemSummary>
          </div>
        </div>
      </section>

      {/* MAIN CONTENT */}
      <section className="py-12 sm:py-16 bg-light-gray/40">
        <div className="max-w-container mx-auto px-4 sm:px-6 lg:px-8">

          {/* Each block is written once. Below 1024px the aside has no box of its own, so the
              order classes give: Overview, article, Redemption. From 1024px it is the sidebar. */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">

            <aside className="contents lg:block lg:col-span-4 lg:col-start-9 lg:row-start-1 min-w-0">
              <div className="contents lg:block lg:sticky lg:top-24 lg:space-y-5">

                <div className="order-1 bg-white border border-border-gray shadow-sm overflow-hidden">
                  <div className="bg-navy px-6 py-4 border-b-4 border-yellow">
                    <h3 className="text-sm font-black uppercase tracking-widest text-white">
                      Offer Overview
                    </h3>
                  </div>

                  <div className="p-6 space-y-5">
                    {categoryName && (
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-gray-text">Category</span>
                        {categorySlug ? (
                          <Link
                            href={`/offers/category/${categorySlug}`}
                            className="inline-flex min-h-11 items-center text-sm font-bold text-navy hover:underline"
                          >
                            {categoryName}
                          </Link>
                        ) : (
                          <span className="text-sm font-bold text-navy">{categoryName}</span>
                        )}
                      </div>
                    )}

                    <div className="border-t border-border-gray/40 pt-5">
                      <div className="flex items-center justify-between mb-3">
                        <span className="text-xs font-bold uppercase tracking-wider text-navy">
                          Available In
                        </span>
                        <span className="text-[10px] font-black uppercase tracking-wider text-navy/60 bg-light-gray border border-border-gray/50 px-2 py-0.5">
                          {countryCodes.length > 0
                            ? `${countryCodes.length} ${countryCodes.length === 1 ? 'Country' : 'Countries'}`
                            : 'Global'}
                        </span>
                      </div>

                      {countryCodes.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                          {countryCodes.map((code) => {
                            const country = ALL_COUNTRIES.find((c) => c.iso2 === code);
                            return (
                              <div
                                key={code}
                                className="group flex items-center gap-2 bg-light-gray/80 hover:bg-white border border-border-gray/70 hover:border-navy/40 px-2 py-1.5 shadow-sm transition-all cursor-default select-none"
                                title={country?.name || code}
                              >
                                <div className="relative w-6 h-6 rounded-full overflow-hidden shrink-0 border border-black/15 shadow-inner flex items-center justify-center bg-slate-200">
                                  <span className="absolute inset-0 flex items-center justify-center [&_svg]:w-full [&_svg]:h-full [&_svg]:max-w-none [&_svg]:max-h-none [&_svg]:scale-[1.85] [&_img]:w-full [&_img]:h-full [&_img]:max-w-none [&_img]:max-h-none [&_img]:scale-[1.85] [&_img]:object-cover">
                                    <Flag country={code as any} />
                                  </span>
                                </div>
                                <span className="text-xs font-bold text-navy tracking-tight">
                                  {country?.name === 'United States' ? 'USA' : country?.name || code}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-light-gray border border-border-gray text-xs font-bold text-navy">
                          <Globe size={14} className="text-navy" />
                          Global Availability
                        </div>
                      )}
                    </div>

                    {rewardNow.text && (
                      <div className="flex items-center justify-between gap-3 bg-navy px-3.5 py-2.5 border-l-4 border-yellow">
                        <span className="text-[10px] font-black uppercase tracking-[0.12em] text-yellow leading-tight">
                          {rewardNow.structured ? 'Reward' : payLabel}
                        </span>
                        <span className={`font-black text-white tracking-tight ${rewardNow.structured ? 'text-base leading-snug text-right break-words' : 'text-xl leading-none whitespace-nowrap'}`}>
                          {rewardNow.text}
                        </span>
                      </div>
                    )}

                    <div className="border-t border-border-gray/40 pt-5 space-y-3">
                      {checkedOn && (
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-wider text-gray-text">Verified</span>
                          <span className="text-sm font-bold text-navy">{checkedOn}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-gray-text">Views</span>
                        <span className="text-sm font-bold text-navy flex items-center gap-1.5">
                          <Eye size={14} className="text-navy" />
                          {formatNumberAbbreviated(offer.views || 0)}
                        </span>
                      </div>
                    </div>

                    {!ended && (
                      <OfferClickTracker
                        offerLink={offer.offer_link}
                        slug={slug}
                        id={offer.id}
                        className="flex items-center justify-center gap-2 w-full py-3.5 bg-yellow text-navy font-black text-sm uppercase tracking-wider border-2 border-yellow hover:bg-white hover:border-navy transition-all shadow-sm cursor-pointer"
                      >
                        Visit Offer <ExternalLink size={16} />
                      </OfferClickTracker>
                    )}
                  </div>
                </div>

                {withdrawMethods.length > 0 && (
                  <div className="order-3 bg-white border border-border-gray shadow-sm overflow-hidden">
                    <div className="bg-navy px-6 py-3 border-b-4 border-yellow">
                      <h3 className="text-sm font-black uppercase tracking-widest text-white">Redemption</h3>
                    </div>
                    <div className="p-6">
                      <div className="flex flex-wrap gap-2">
                        {withdrawMethods.map((method, i) => (
                          <span
                            key={i}
                            className="px-3 py-1.5 bg-light-gray text-navy text-xs font-bold border border-border-gray/70"
                          >
                            {method}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <OnBreakpoint at="desktop">
                  <SponsorAd placement="sidebar" />
                </OnBreakpoint>
                <OnBreakpoint at="desktop">
                  <DisplayAd placement="sidebar" />
                </OnBreakpoint>
              </div>
            </aside>

            {/* Main Column */}
            <div className="order-2 lg:col-span-8 lg:col-start-1 lg:row-start-1 space-y-8 min-w-0">
              <article className="bg-white border border-border-gray/50 shadow-sm overflow-hidden">
                <div className="px-6 sm:px-10 pt-6 sm:pt-10">
                  <SponsorAd placement="offer-content" />
                </div>

                {offer.content && (
                  <div className="px-6 sm:px-10 py-8">
                    {hasSponsoredLinks(content) && <p className="mb-4 text-xs font-medium text-gray-text">{AFFILIATE_TEXT_NOTICE}</p>}
                    <div className="article-body-custom w-full max-w-full">
                      {parse(contentWithAds, {
                        replace: (node: any) => {
                          if (node.type === 'tag' && node.name === 'div' && node.attribs?.class?.includes('ad-placeholder-1')) {
                            return <div className="my-8"><DisplayAd placement="in_content_middle" /></div>;
                          }
                          if (node.type === 'tag' && node.name === 'div' && node.attribs?.class?.includes('ad-placeholder-2')) {
                            return <div className="my-8"><DisplayAd placement="in_content_bottom" /></div>;
                          }
                          if (node.type === 'tag' && node.name === 'figure' && node.attribs?.class?.includes('table')) {
                            return (
                              <div
                                className="table-scroll-container my-6"
                                style={{
                                  width: '100%',
                                  maxWidth: '100%',
                                  overflowX: 'auto',
                                  WebkitOverflowScrolling: 'touch',
                                  borderRadius: '8px',
                                  border: '1px solid #E2E8F0',
                                  background: '#ffffff',
                                  boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
                                }}
                              >
                                {domToReact(node.children, {
                                  replace: (childNode: any) => {
                                    if (childNode.type === 'tag' && childNode.name === 'table') {
                                      return (
                                        <table
                                          className="article-table"
                                          style={{
                                            width: '100%',
                                            borderCollapse: 'collapse',
                                            borderSpacing: 0,
                                            margin: 0,
                                            background: '#ffffff',
                                          }}
                                        >
                                          {domToReact(childNode.children, {
                                            replace: (subChild: any) => {
                                              if (subChild.type === 'tag' && (subChild.name === 'td' || subChild.name === 'th' || subChild.name === 'tr')) {
                                                if (subChild.attribs) {
                                                  delete subChild.attribs.width;
                                                  delete subChild.attribs.style;
                                                  delete subChild.attribs.height;
                                                }
                                              }
                                              return subChild;
                                            },
                                          })}
                                        </table>
                                      );
                                    }
                                    return childNode;
                                  },
                                })}
                              </div>
                            );
                          }
                          return node;
                        },
                      })}
                    </div>
                  </div>
                )}

                <ItemGuide item={offer} />

                <TermsChecked item={offer} />

                <div className="px-6 sm:px-10 pb-6">
                  <DisplayAd placement="offer_bottom" />
                </div>

                <div className="px-6 sm:px-10 pb-10">
                  <AuthorSection
                    authorId={authorId}
                    authorName={authorName}
                    authorPicture={authorPicture}
                    authorBio={authorBio}
                    createdAt={offer.created_at}
                  />
                  <Reviews offerId={offer.id} initialReviews={initialReviews} />

                  {/* Below 1024px the sidebar ads go here, under the reviews */}
                  <div className="lg:hidden mt-8 space-y-6 empty:hidden">
                    <OnBreakpoint at="mobile">
                      <SponsorAd placement="sidebar" />
                    </OnBreakpoint>
                    <OnBreakpoint at="mobile">
                      <DisplayAd placement="sidebar" />
                    </OnBreakpoint>
                  </div>
                </div>

                <div className="px-6 sm:px-10 py-6 border-t border-border-gray/30">
                  <SponsorAd placement="offer-content" />
                </div>
              </article>
            </div>

          </div>

        </div>
      </section>

      {/* RELATED OFFERS — Footer section (bottom of page) */}
      {relatedOffers.length > 0 && (
        <section className="bg-white section-y border-t border-border-gray/30">
          <div className="max-w-container mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-end justify-between mb-10">
              <div>
                <span className="inline-block text-xs font-black uppercase tracking-[0.2em] text-amber-700 mb-2">
                  More Like This
                </span>
                <h2 className="section-title text-navy">
                  Similar Opportunities
                </h2>
              </div>
              <Link
                href="/offers"
                className="hidden sm:inline-flex items-center gap-1.5 text-sm font-bold text-navy hover:text-yellow transition-colors"
              >
                View All <ChevronRight size={16} />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {relatedOffers.map((o) => (
                <OfferCard key={o.id} offer={o} />
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}