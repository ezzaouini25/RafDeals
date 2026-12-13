import 'server-only';
import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { getActiveCategories, getFooterLegalPages } from './queries';
import { getActiveHeaderScripts } from './header-scripts';

// The data every page needs (menus, footer links, injected scripts), cached across
// requests. The admin clears it early with revalidateTag (see lib/revalidate.ts).
const options = (part: string) => ({ tags: ['site-shell', part], revalidate: 3600 });

const cachedCategories = unstable_cache(() => getActiveCategories(), ['site-shell', 'categories'], options('categories'));
const cachedLegalPages = unstable_cache(() => getFooterLegalPages(), ['site-shell', 'legal-pages'], options('legal-pages'));
const cachedHeaderScripts = unstable_cache(() => getActiveHeaderScripts(), ['site-shell', 'header-scripts'], options('header-scripts'));

// The queries throw on error, so unstable_cache never stores an empty result over a
// good one and keeps serving the old entry. This catch is reached only when there is
// nothing cached: the page then renders without that part instead of failing.
async function orEmpty<T>(load: () => Promise<T[]>, part: string): Promise<T[]> {
  try {
    return await load();
  } catch (error) {
    console.error(`Site shell: no cached ${part} and the query failed:`, error);
    return [];
  }
}

export const getSiteShell = cache(async () => {
  const [categories, footerLegalPages, headerScripts] = await Promise.all([
    orEmpty(cachedCategories, 'categories'),
    orEmpty(cachedLegalPages, 'footer legal pages'),
    orEmpty(cachedHeaderScripts, 'header scripts'),
  ]);
  return { categories, footerLegalPages, headerScripts };
});
