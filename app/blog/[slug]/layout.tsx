import { notFound } from 'next/navigation';
import { Metadata } from 'next';
import { getArticleBySlug } from '@/lib/queries';
import { SITE_NAME, SITE_URL, absoluteUrl, pageMetadata, summary } from '@/lib/seo';
import { breadcrumbs, graph, isoDate, organization, webPage } from '@/lib/structured-data';
import JsonLd from '@/components/JsonLd';
import { categoryLinkSlug } from '@/lib/listing';
import type { Article } from '@/types';

interface LayoutProps {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: LayoutProps): Promise<Metadata> {
  const { slug } = await params;
  const article = await getArticleBySlug(slug);

  if (!article) {
    return {
      title: 'Article Not Found',
      description: 'The requested guide could not be found.',
    };
  }

  return pageMetadata({
    title: article.meta_title || article.title,
    description:
      summary(article.meta_description || article.description || article.content) ||
      summary(`${article.title}: an article from RafDeals about online offers, deals and saving money, and what to check before you sign up.`),
    path: `/blog/${article.slug}`,
    image: article.cover_image,
    article: {
      // ISO 8601 with a time zone, like the dates in the page's structured data
      publishedTime: isoDate(article.created_at),
      modifiedTime: isoDate(article.updated_at || article.created_at),
      authors: article.author_name ? [article.author_name] : undefined,
    },
  });
}

// ============================================================
// JSON-LD STRUCTURED DATA
// ============================================================
function ArticleJsonLd({ article }: { article: Article }) {
  const path = `/blog/${article.slug}`;
  const categoryName = article.category?.name || null;
  const categorySlug = categoryLinkSlug(article.category, 'articles');
  const trail: [string, string][] = [['Blog', '/blog']];
  if (categoryName && categorySlug) trail.push([categoryName, `/blog/category/${categorySlug}`]);
  trail.push([article.title, path]);

  const author = article.author_name
    ? { '@type': 'Person', name: article.author_name }
    : { '@type': 'Organization', name: SITE_NAME };
  const headline = article.meta_title || article.title;
  const description = summary(article.meta_description || article.description || article.content);
  const dates = { datePublished: isoDate(article.created_at), dateModified: isoDate(article.updated_at || article.created_at) };
  const about = categoryName ? { about: { '@type': 'Thing', name: categoryName } } : {};

  return (
    <JsonLd
      data={graph(
        webPage({ path, name: headline, description, image: article.cover_image, extra: { ...about, ...dates, author } }),
        breadcrumbs(path, trail),
        {
          '@type': 'Article',
          '@id': `${SITE_URL}${path}#article`,
          headline,
          description,
          image: absoluteUrl(article.cover_image),
          ...dates,
          author,
          publisher: organization,
          mainEntityOfPage: { '@id': `${SITE_URL}${path}#webpage` },
          ...about,
          ...(article.read_time && { timeRequired: `PT${article.read_time}M` }),
        },
      )}
    />
  );
}

// ============================================================
// LAYOUT COMPONENT
// ============================================================
export default async function BlogDetailLayout({ children, params }: LayoutProps) {
  const { slug } = await params;
  const article = await getArticleBySlug(slug);

  if (!article) notFound();

  return (
    <>
      <ArticleJsonLd article={article} />
      {children}
    </>
  );
}

// ============================================================
// REVALIDATE
// ============================================================
export const revalidate = 3600;