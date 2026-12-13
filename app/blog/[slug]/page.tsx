import { notFound } from 'next/navigation';
import Image from '@/components/ui/SiteImage';
import Link from 'next/link';
import { Clock, Calendar, ChevronRight, Award, ShieldCheck, ThumbsUp, ArrowLeft, Eye, Flame } from 'lucide-react';
import {
  getArticleBySlug,
  getCommentsByArticleSlug,
  getAllArticleSlugs,
  getOffersByRefs,
  getDealsByRefs,
  getRelatedForArticle,
} from '@/lib/queries';
import ViewBeacon from '@/components/ui/ViewBeacon';
import { hasSponsoredLinks, prepareContent } from '@/lib/content-html';
import { AFFILIATE_TEXT_NOTICE } from '@/lib/affiliate';
import { DEFAULT_ARTICLE_CATEGORY } from '@/lib/category-rules';
import BlogCard from '@/components/ui/BlogCard';
import OfferCard from '@/components/ui/OfferCard';
import FeaturedDealCard from '@/components/ui/FeaturedDealCard';
import CommentsSection from './CommentsSection';
import { formatDate } from '@/lib/utils';
import { categoryLinkSlug } from '@/lib/listing';
import parse, { domToReact } from 'html-react-parser';
import AuthorSection from './AuthorSection';
import { formatNumberAbbreviated } from '@/lib/utils';
import { SponsorAd, DisplayAd } from '@/components/ui/ServerAds';
import OnBreakpoint from '@/components/ui/OnBreakpoint';

export const revalidate = 3600;

interface PageProps {
  params: Promise<{ slug: string }>;
}

// Tolerant on purpose: without a database at build time, nothing is prebuilt and each
// page is rendered on its first request instead.
export async function generateStaticParams() {
  try {
    const rows = await getAllArticleSlugs();
    return rows.map((a) => ({ slug: a.slug }));
  } catch (error) {
    console.warn('generateStaticParams /blog/[slug] skipped:', (error as { code?: string }).code ?? 'query failed');
    return [];
  }
}

// ============================================================
// SMART KEYWORD FUNCTIONS
// ============================================================

function getRelatedArticles(current: any, allArticles: any[]) {
  const getWords = (item: any) => {
    const text = `${item.title} ${item.description || ''} ${item.category}`.toLowerCase();
    return new Set(
      text
        .replace(/[^\w\s]/g, '')
        .split(/\s+/)
        .filter(w => w.length > 3 && !['with', 'this', 'from', 'your', 'about', 'guide', 'online', 'earn', 'money', 'free', 'best', 'complete'].includes(w))
    );
  };
  const currentWords = getWords(current);
  return allArticles
    .filter(item => item.id !== current.id)
    .map(item => {
      const itemWords = getWords(item);
      let overlapCount = 0;
      currentWords.forEach(word => { if (itemWords.has(word)) overlapCount++; });
      if (item.category === current.category) overlapCount += 3;
      return { item, score: overlapCount };
    })
    .sort((a, b) => b.score - a.score)
    .map(entry => entry.item)
    .slice(0, 3);
}

function getRelatedOffers(current: any, allOffers: any[]) {
  const getWords = (item: any) => {
    const text = `${item.title} ${item.description || ''} ${item.type}`.toLowerCase();
    return new Set(
      text
        .replace(/[^\w\s]/g, '')
        .split(/\s+/)
        .filter(w => w.length > 3 && !['with', 'this', 'from', 'your', 'about', 'guide', 'online', 'earn', 'money', 'free', 'best', 'complete'].includes(w))
    );
  };
  const currentWords = getWords(current);
  return allOffers
    .map(item => {
      const itemWords = getWords(item);
      let overlapCount = 0;
      currentWords.forEach(word => { if (itemWords.has(word)) overlapCount++; });
      return { item, score: overlapCount };
    })
    .sort((a, b) => b.score - a.score)
    .map(entry => entry.item)
    .slice(0, 6);
}

function getRelatedDeals(current: any, allDeals: any[]) {
  const getWords = (item: any) => {
    const text = `${item.title} ${item.description || ''} ${item.category}`.toLowerCase();
    return new Set(
      text
        .replace(/[^\w\s]/g, '')
        .split(/\s+/)
        .filter(w => w.length > 3 && !['with', 'this', 'from', 'your', 'about', 'guide', 'online', 'earn', 'money', 'free', 'best', 'complete'].includes(w))
    );
  };
  const currentWords = getWords(current);
  return allDeals
    .map(item => {
      const itemWords = getWords(item);
      let overlapCount = 0;
      currentWords.forEach(word => { if (itemWords.has(word)) overlapCount++; });
      return { item, score: overlapCount };
    })
    .sort((a, b) => b.score - a.score)
    .map(entry => entry.item)
    .slice(0, 6);
}

// ============================================================
// INSERT 2 ADS INSIDE CONTENT
// ============================================================

const insertAdsIntoContent = (html: string) => {
  if (!html) return '';
  const headingRegex = /(<h2[^>]*>.*?<\/h2>|<h3[^>]*>.*?<\/h3>)/gi;
  const headings = html.match(headingRegex) || [];

  if (headings.length === 0) {
    const paragraphs = html.split('</p>');
    const totalP = paragraphs.length;
    if (totalP < 3) return html + '<div class="my-8 ad-placeholder-1"></div>';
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

// ============================================================
// SHARED PARSE REPLACE HANDLER (ads + tables)
// ============================================================

const makeReplaceHandler = (ads: boolean) => function replaceNode(node: any) {
  if (ads) {
    if (node.type === 'tag' && node.name === 'div' && node.attribs?.class?.includes('ad-placeholder-1')) {
      return <div className="my-8"><DisplayAd placement="in_content_middle" /></div>;
    }
    if (node.type === 'tag' && node.name === 'div' && node.attribs?.class?.includes('ad-placeholder-2')) {
      return <div className="my-8"><DisplayAd placement="in_content_bottom" /></div>;
    }
  }

  if (node.type === 'tag' && node.name === 'figure' && node.attribs?.class?.includes('table')) {
    return (
      <div
        className="table-scroll-container my-6"
        style={{
          width: '100%', maxWidth: '100%',
          overflowX: 'auto', WebkitOverflowScrolling: 'touch',
          borderRadius: '8px', border: '1px solid #E2E8F0',
          background: '#ffffff',
          boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)',
        }}
      >
        {domToReact((node as any).children, {
          replace: (childNode: any) => {
            if (childNode.type === 'tag' && childNode.name === 'table') {
              return (
                <table className="article-table" style={{ width: '100%', borderCollapse: 'collapse', borderSpacing: 0, margin: 0, background: '#ffffff' }}>
                  {domToReact((childNode as any).children, {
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

  if (node.type === 'tag' && node.name === 'table') {
    return (
      <div style={{ width: '100%', maxWidth: '100%', overflowX: 'auto', WebkitOverflowScrolling: 'touch', margin: '2rem 0', borderRadius: '8px', border: '1px solid #E2E8F0', background: '#ffffff' }}>
        <table className="article-table" style={{ width: '100%', borderCollapse: 'collapse', borderSpacing: 0, margin: 0, background: '#ffffff' }}>
          {domToReact((node as any).children, {
            replace: (sub: any) => {
              if (sub.type === 'tag' && (sub.name === 'td' || sub.name === 'th' || sub.name === 'tr')) {
                if (sub.attribs) {
                  delete sub.attribs.width;
                  delete sub.attribs.style;
                  delete sub.attribs.height;
                }
              }
              return sub;
            },
          })}
        </table>
      </div>
    );
  }

  return node;
};

// ============================================================
// RENDER CONTENT WITH OFFERS, DEALS AND ADS
// ============================================================

const renderContentWithOffersAndAds = async (content: string) => {
  if (!content) return null;
  const contentWithAds = insertAdsIntoContent(content);
  const parts = contentWithAds.split(/\[(offer|deal):([^\]]+)\]/);

  if (parts.length === 1) {
    return (
      <div className="article-body-custom">
        {parse(contentWithAds, { replace: makeReplaceHandler(true) })}
      </div>
    );
  }

  // Load every embedded offer and deal up front, with one query per type.
  const refs = (type: string) => parts.filter((_, i) => i % 3 === 2 && parts[i - 1] === type);
  const [offersByRef, dealsByRef] = await Promise.all([
    getOffersByRefs(refs('offer')),
    getDealsByRefs(refs('deal')),
  ]);

  const elements = [];
  for (let i = 0; i < parts.length; i += 3) {
    const textPart = parts[i];
    const typePart = parts[i + 1];
    const slugPart = parts[i + 2];

    if (textPart) {
      elements.push(
        <div key={`text-${i}`} className="article-body-custom">
          {parse(textPart, { replace: makeReplaceHandler(true) })}
        </div>
      );
    }
    if (!typePart || !slugPart) continue;

    // A reference that matches no active offer or deal shows nothing.
    if (typePart === 'offer') {
      const offer = offersByRef.get(slugPart);
      if (offer) {
        elements.push(
          <div key={`offer-${i}`} className="my-8 max-w-md mx-auto">
            <OfferCard offer={offer} />
          </div>
        );
      }
    } else if (typePart === 'deal') {
      const deal = dealsByRef.get(slugPart);
      if (deal) {
        elements.push(
          <div key={`deal-${i}`} className="my-10 max-w-sm mx-auto">
            <FeaturedDealCard deal={deal} />
          </div>
        );
      }
    }
  }
  return elements;
};

// ============================================================
// MAIN PAGE
// ============================================================

export default async function BlogDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const article = await getArticleBySlug(slug);
  if (!article) notFound();

  const initialComments = await getCommentsByArticleSlug(slug);
  const {
    articles: relatedArticles,
    offers: relatedOffers,
    deals: relatedDeals,
  } = await getRelatedForArticle(article);

  const body = prepareContent(article.content);
  const contentElements = await renderContentWithOffersAndAds(body);

  const hasActiveAuthor = article.author_id && article.author_name;
  const authorName = hasActiveAuthor ? (article.author_name ?? 'RafDeals Team') : 'RafDeals Team';
  const authorPicture = hasActiveAuthor ? article.author_picture : null;
  const authorBio = hasActiveAuthor ? article.author_bio : null;
  const authorId = article.author_id;

  const categoryName = article?.category?.name || article?.category_name || null;
  const categorySlug = categoryLinkSlug(article?.category, 'articles');
  const categoryDisplay: string = categoryName ?? DEFAULT_ARTICLE_CATEGORY;

  return (
    <div className="bg-white min-h-screen">
      <ViewBeacon type="article" id={article.id} />

      {/* HERO */}
      <div className="relative w-full min-h-[80vh] sm:min-h-[85vh] bg-navy flex items-end overflow-hidden border-b border-border-gray/30 pt-16 sm:pt-20">
        <div className="absolute inset-0 z-0">
          <Image
            src={article.cover_image || 'https://picsum.photos/seed/placeholder/1200/600'}
            alt={article.title}
            fill
            priority
            referrerPolicy="no-referrer"
            className="object-cover transition-transform duration-1000 scale-100 group-hover:scale-102"
            sizes="100vw"
          />
        </div>

        <div className="absolute inset-0 bg-gradient-to-t from-navy via-navy/65 to-navy/15 z-10 pointer-events-none" />
        <div className="absolute inset-0 bg-gradient-to-r from-navy/50 via-transparent to-navy/50 z-10 pointer-events-none" />

        <div className="absolute top-0 left-0 right-0 z-30 pt-4 sm:pt-6 px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-sm text-white/80">
              <Link href="/" className="hover:text-yellow transition-colors">Home</Link>
              <span className="text-white/40">›</span>
              <Link href="/blog" className="hover:text-yellow transition-colors">Blog</Link>
              <span className="text-white/40">›</span>
              <span className="text-white font-semibold line-clamp-1 max-w-[150px] sm:max-w-xs">{article.title}</span>
            </div>
            <Link
              href="/blog"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-white/90 hover:text-yellow transition-colors border border-white/30 px-3 py-1.5 backdrop-blur-sm bg-black/20"
            >
              <ArrowLeft size={14} /> Back to Articles
            </Link>
          </div>
        </div>

        <div className="relative z-20 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-10 sm:pb-16 text-white text-left">
          {categoryDisplay ? (
            categorySlug ? (
              <Link
                href={`/blog/category/${categorySlug}`}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-navy text-yellow text-xs font-extrabold uppercase tracking-widest mb-6 border border-yellow/30 hover:bg-yellow hover:text-navy transition-colors"
              >
                <span className="w-1.5 h-1.5 bg-yellow animate-pulse" />
                {categoryDisplay}
              </Link>
            ) : (
              <span className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-navy text-yellow text-xs font-extrabold uppercase tracking-widest mb-6 border border-yellow/30">
                <span className="w-1.5 h-1.5 bg-yellow animate-pulse" />
                {categoryDisplay}
              </span>
            )
          ) : (
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-yellow text-navy text-xs font-extrabold uppercase tracking-widest mb-6 border border-yellow shadow-md">
              <span className="w-1.5 h-1.5 bg-navy animate-pulse" />
              Article
            </span>
          )}

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black text-white tracking-tight leading-tight mb-6 drop-shadow-md max-w-4xl">
            {article.title}
          </h1>

          <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm font-semibold border-t border-white/20 pt-6">
            {article.read_time && (
              <span className="flex items-center gap-2 bg-white/10 backdrop-blur-md px-3.5 py-1.5 border border-white/10 text-white shadow-sm">
                <Clock size={15} className="text-yellow" />
                <span>{article.read_time} Min Read</span>
              </span>
            )}
            <span className="flex items-center gap-2 bg-white/10 backdrop-blur-md px-3.5 py-1.5 border border-white/10 text-white shadow-sm">
              <Calendar size={15} className="text-yellow" />
              <span>{formatDate(article.created_at)}</span>
            </span>
            <span className="flex items-center gap-2 bg-white/10 backdrop-blur-md px-3.5 py-1.5 border border-white/10 text-white shadow-sm">
              <ShieldCheck size={15} className="text-emerald-400" />
              <span className="text-emerald-300">RafDeals Guide</span>
            </span>
            <span className="flex items-center gap-2 bg-white/10 backdrop-blur-md px-3.5 py-1.5 border border-white/10 text-white shadow-sm">
              <Eye size={15} className="text-yellow" />
              <span>{formatNumberAbbreviated(article.views || 0)} views</span>
            </span>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <DisplayAd placement="article_top" />
      </div>

      {/* Content grid */}
      <div className="bg-light-gray/40 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">

            {/* MAIN COLUMN */}
            <div className="lg:col-span-8 min-w-0">
              <div className="bg-white border border-border-gray/50 p-6 sm:p-10 md:p-12">
                <div className="mb-6">
                  <SponsorAd placement="article-content" />
                </div>

                {/* Article content */}
                <div className="mt-0">
                  {hasSponsoredLinks(body) && <p className="mb-4 text-xs font-medium text-gray-text">{AFFILIATE_TEXT_NOTICE}</p>}
                  {contentElements}
                </div>

                {/* MOBILE ONLY — Article Details BELOW article body, ABOVE comments */}
                <div className="lg:hidden mt-8">
                  <div className="bg-light-gray/60 border border-border-gray p-6">
                    <h3 className="font-bold text-navy text-sm uppercase tracking-wider mb-4 pb-3 border-b border-border-gray/50">
                      Article Details
                    </h3>
                    <div className="space-y-3 text-sm">
                      <div className="flex justify-between">
                        <span className="text-gray-text">Category</span>
                        <span className="font-semibold text-navy">{categoryDisplay}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-text">Author</span>
                        <span className="font-semibold text-navy">{authorName}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-text">Published</span>
                        <span className="font-semibold text-navy">{formatDate(article.created_at)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-text">Read Time</span>
                        <span className="font-semibold text-navy">{article.read_time || 5} min</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-gray-text">Views</span>
                        <span className="font-semibold text-navy">{article.views || 0}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-8">
                  <DisplayAd placement="article_bottom" />
                </div>

                <AuthorSection
                  authorId={authorId}
                  authorName={authorName}
                  authorPicture={authorPicture}
                  authorBio={authorBio}
                  createdAt={article.created_at}
                />

                {/* Comments */}
                <CommentsSection articleSlug={slug} initialComments={initialComments} />

                {/* MOBILE ONLY — Related Offers + Ads + Related Deals UNDER comments */}
                <div className="lg:hidden mt-8 space-y-6">

                  {relatedOffers.length > 0 && (
                    <div className="bg-light-gray/60 border border-border-gray p-6">
                      <div className="flex items-center gap-2 mb-4 pb-3 border-b border-border-gray/50">
                        <ThumbsUp size={18} className="text-navy" />
                        <h3 className="font-bold text-navy text-sm uppercase tracking-wider">Related Offers</h3>
                      </div>
                      <div className="space-y-4">
                        {relatedOffers[0] && <OfferCard key={relatedOffers[0].id} offer={relatedOffers[0]} variant="compact" />}
                        {relatedOffers[1] && <OfferCard key={relatedOffers[1].id} offer={relatedOffers[1]} variant="compact" />}
                        {relatedOffers[2] && <OfferCard key={relatedOffers[2].id} offer={relatedOffers[2]} variant="compact" />}
                      </div>
                    </div>
                  )}

                  <OnBreakpoint at="mobile">
                    <SponsorAd placement="sidebar" />
                  </OnBreakpoint>

                  {relatedDeals.length > 0 && (
                    <div className="bg-light-gray/60 border border-border-gray p-6">
                      <div className="flex items-center gap-2 mb-4 pb-3 border-b border-border-gray/50">
                        <Flame size={18} className="text-navy" />
                        <h3 className="font-bold text-navy text-sm uppercase tracking-wider">Related Deals</h3>
                      </div>
                      <div className="space-y-4">
                        {relatedDeals[0] && (
                          <div>
                            <FeaturedDealCard deal={relatedDeals[0]} />
                          </div>
                        )}
                        {relatedDeals[1] && (
                          <div>
                            <FeaturedDealCard deal={relatedDeals[1]} />
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <OnBreakpoint at="mobile">
                    <DisplayAd placement="sidebar" />
                  </OnBreakpoint>
                </div>
              </div>
            </div>

            {/* DESKTOP ONLY — Sidebar */}
            <div className="lg:col-span-4 min-w-0 hidden lg:block">
              <div className="sticky top-24 space-y-6">

                {/* Article Details */}
                <div className="bg-white border border-border-gray p-6 shadow-card">
                  <h3 className="font-bold text-navy text-sm uppercase tracking-wider mb-4 pb-3 border-b border-border-gray/50">
                    Article Details
                  </h3>
                  <div className="space-y-3 text-sm">
                    <div className="flex justify-between">
                      <span className="text-gray-text">Category</span>
                      <span className="font-semibold text-navy">{categoryDisplay}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-text">Author</span>
                      <span className="font-semibold text-navy">{authorName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-text">Published</span>
                      <span className="font-semibold text-navy">{formatDate(article.created_at)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-text">Read Time</span>
                      <span className="font-semibold text-navy">{article.read_time || 5} min</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-gray-text">Views</span>
                      <span className="font-semibold text-navy">{article.views || 0}</span>
                    </div>
                  </div>
                </div>

                {relatedOffers.length > 0 && (
                  <div className="bg-white border border-border-gray p-6 shadow-card">
                    <div className="flex items-center gap-2 mb-4 pb-3 border-b border-border-gray/50">
                      <ThumbsUp size={18} className="text-navy" />
                      <h3 className="font-bold text-navy text-sm uppercase tracking-wider">Related Offers</h3>
                    </div>
                    <div className="space-y-4">
                      {relatedOffers[0] && <OfferCard key={relatedOffers[0].id} offer={relatedOffers[0]} variant="compact" />}
                      {relatedOffers[1] && <OfferCard key={relatedOffers[1].id} offer={relatedOffers[1]} variant="compact" />}
                      {relatedOffers[2] && <OfferCard key={relatedOffers[2].id} offer={relatedOffers[2]} variant="compact" />}
                    </div>
                  </div>
                )}

                <OnBreakpoint at="desktop">
                  <SponsorAd placement="sidebar" />
                </OnBreakpoint>

                {relatedDeals.length > 0 && (
                  <div className="bg-white border border-border-gray p-6 shadow-card">
                    <div className="flex items-center gap-2 mb-4 pb-3 border-b border-border-gray/50">
                      <Flame size={18} className="text-navy" />
                      <h3 className="font-bold text-navy text-sm uppercase tracking-wider">Related Deals</h3>
                    </div>
                    <div className="space-y-4">
                      {relatedDeals[0] && <div><FeaturedDealCard deal={relatedDeals[0]} /></div>}
                      {relatedDeals[1] && <div><FeaturedDealCard deal={relatedDeals[1]} /></div>}
                    </div>
                  </div>
                )}

                <OnBreakpoint at="desktop">
                  <DisplayAd placement="sidebar" />
                </OnBreakpoint>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <DisplayAd placement="article_bottom" />
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-6">
        <SponsorAd placement="article-content" />
      </div>

      {/* Related Articles */}
      {relatedArticles.length > 0 && (
        <div className="bg-light-gray/25 py-12 border-t border-border-gray/30">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-2.5 mb-6">
              <Award className="text-navy" size={20} />
              <h2 className="text-xl font-black text-navy tracking-tight">Related Strategy Guides</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-3 gap-6">
              {relatedArticles.map((a) => (
                <BlogCard key={a.id} article={a} />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}