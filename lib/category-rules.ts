// A category page with fewer active items than this has too little to offer a search
// engine: it is "noindex" and left out of the sitemap. It still opens for visitors.
export const MIN_CATEGORY_ITEMS = 3;

export const isThinCategory = (activeItems: number): boolean => activeItems < MIN_CATEGORY_ITEMS;

// The label shown on an article that has no category. Display only: nothing is stored.
export const DEFAULT_ARTICLE_CATEGORY = 'General';
