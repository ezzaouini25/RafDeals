import { revalidatePath, revalidateTag } from 'next/cache';

// Public pages are cached. The admin routes call these after a change, so that it shows
// on the next visit.
//
// A pattern such as /offers/[slug] refreshes every page of that kind. That also covers
// the old address after a slug change, and pages that list the item as "related".
// A refreshed page is rebuilt only when somebody asks for it.

const everyPage = (route: string) => revalidatePath(route, 'page');

// Header, footer, menus and scripts are on every page.
function wholeSite() {
  revalidatePath('/', 'layout');
}

// The homepage: featured items, latest posts, counters, testimonials.
export function refreshHomepage() {
  revalidatePath('/');
}

function refreshItems(section: 'offers' | 'deals') {
  revalidateTag('categories'); // menus list only categories that have items
  refreshHomepage();
  revalidatePath(`/${section}`);
  everyPage(`/${section}/[slug]`);
  everyPage(`/${section}/category/[categorySlug]`);
  everyPage('/blog/[slug]'); // posts can embed offers and deals
  revalidatePath('/sitemap.xml');
}

export function refreshOffers() {
  refreshItems('offers');
}

export function refreshDeals() {
  refreshItems('deals');
}

export function refreshArticles() {
  revalidateTag('categories');
  refreshHomepage();
  revalidatePath('/blog');
  everyPage('/blog/[slug]');
  everyPage('/blog/category/[categorySlug]');
  revalidatePath('/sitemap.xml');
}

export function refreshCategories() {
  revalidateTag('site-shell');
  revalidateTag('categories');
  wholeSite();
}

export function refreshLegalPages() {
  revalidateTag('site-shell');
  revalidateTag('legal-pages');
  wholeSite();
}

export function refreshHeaderScripts() {
  revalidateTag('site-shell');
  revalidateTag('header-scripts');
  wholeSite();
}

// Author names and pictures appear on cards and article pages.
export function refreshAuthors() {
  wholeSite();
}

// Sponsors and advertisements. Pages that show them carry this tag.
export function refreshAds() {
  revalidateTag('ads');
}

// Reviews, comments and testimonials: approve, reject, edit or delete.
export function refreshModeration() {
  refreshHomepage();
  everyPage('/offers/[slug]');
  everyPage('/deals/[slug]');
  everyPage('/blog/[slug]');
}
