import Image from '@/components/ui/SiteImage';
import Link from 'next/link';
import { Clock, Calendar, ArrowRight, Eye } from 'lucide-react';
import { categoryLinkSlug, type ArticleCardData } from '@/lib/listing';
import { DEFAULT_ARTICLE_CATEGORY } from '@/lib/category-rules';
import { cn, formatDate } from '@/lib/utils';

interface BlogCardProps {
  article: ArticleCardData;
  className?: string;
}

// ✅ Format number: 1000 → 1k, 10000 → 10k, 19200 → 19.2k, 1000000 → 1M
const formatViews = (views: number): string => {
  if (views >= 1000000) {
    return (views / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
  }
  if (views >= 1000) {
    return (views / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  }
  return String(views);
};

export default function BlogCard({ article, className }: BlogCardProps) {
  // ✅ SAFE: Check if article exists first
  if (!article) {
    return null;
  }

  // ✅ Get category from database - safe with optional chaining
  const categoryName = article?.category?.name || article?.category_name || DEFAULT_ARTICLE_CATEGORY;
  const categorySlug = article.category
    ? categoryLinkSlug(article.category, 'articles')
    : article.category_slug || null;

  const category = categorySlug ? (
    <Link
      href={`/blog/category/${categorySlug}`}
      className="relative z-10 -my-3 truncate py-3 text-xs font-bold uppercase tracking-wider text-navy/70 hover:text-navy hover:underline"
    >
      {categoryName}
    </Link>
  ) : (
    <span className="truncate text-xs font-bold uppercase tracking-wider text-navy/70">{categoryName}</span>
  );

  return (
    <article
      className={cn(
        'group relative flex h-full flex-col overflow-hidden border border-border-gray bg-white shadow-sm transition-shadow hover:shadow-md focus-within:shadow-md',
        className
      )}
    >
      <div className="relative aspect-[16/10] overflow-hidden bg-light-gray">
        <Image
          src={article.cover_image || 'https://picsum.photos/seed/placeholder/800/500'}
          alt=""
          fill
          referrerPolicy="no-referrer"
          className="object-cover"
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
        />
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
        <div className="flex min-h-5 items-center">{category}</div>

        {/* One link per card: the title link covers the whole card. The category link sits above it. */}
        <h3 className="line-clamp-2 min-h-[2.75rem] text-base font-bold leading-snug text-navy group-hover:underline">
          <Link href={`/blog/${article.slug}`} className="after:absolute after:inset-0 after:content-['']">
            {article.title}
          </Link>
        </h3>

        {article.description && (
          <p className="line-clamp-2 text-sm leading-relaxed text-gray-text">{article.description}</p>
        )}

        <div className="mt-auto flex flex-col gap-3 pt-1">
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-text">
            {article.read_time && (
              <span className="flex items-center gap-1.5">
                <Clock size={14} aria-hidden />
                {article.read_time} min read
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <Calendar size={14} aria-hidden />
              {formatDate(article.created_at)}
            </span>
            {article.views > 0 && (
              <span className="flex items-center gap-1.5">
                <Eye size={14} aria-hidden />
                {formatViews(article.views)}
              </span>
            )}
          </p>
          <span className="inline-flex min-h-11 w-full items-center justify-center gap-2 bg-navy px-5 py-2.5 text-sm font-bold text-white transition-colors group-hover:bg-slate-800">
            Read article <ArrowRight size={16} aria-hidden />
          </span>
        </div>
      </div>
    </article>
  );
}
