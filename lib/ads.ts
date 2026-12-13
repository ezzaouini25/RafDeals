import 'server-only';
import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import pool from './db';
import { AD_SIZES, SPONSOR_SIZES, type Ad, type AdSlot, type Sponsor, type SponsorPlacement } from './ad-sizes';

// Ad data is loaded while a page is rendered and shared by all pages through the data
// cache. One hour matches the longest page revalidation, so it does not shorten any.
const OPTIONS = { tags: ['ads'], revalidate: 3600 };

const allSponsors = unstable_cache(
  async () => {
    const [rows] = await pool.execute(
      `SELECT id, name, size, code, is_active, is_boosted, impressions, clicks
       FROM sponsors
       WHERE is_active = 1
       ORDER BY is_boosted DESC, impressions ASC`
    );
    return rows as Sponsor[];
  },
  ['ads', 'sponsors'],
  OPTIONS
);

const allAds = unstable_cache(
  async () => {
    const [rows] = await pool.execute(
      'SELECT id, name, ad_data, size, is_active FROM advertisements WHERE is_active = 1'
    );
    return rows as Ad[];
  },
  ['ads', 'advertisements'],
  OPTIONS
);

// A failed query never replaces cached ads (the loader throws). With nothing cached, the
// page renders without ads instead of failing.
async function orNone<T>(load: () => Promise<T[]>, what: string): Promise<T[]> {
  try {
    return await load();
  } catch (error) {
    console.error(`No ${what} available:`, error);
    return [];
  }
}

export const getSponsors = cache(async (placement: SponsorPlacement): Promise<Sponsor[]> => {
  if (placement === 'contact') return [];
  const sizes: string[] = Object.values(SPONSOR_SIZES[placement]);
  const sponsors = await orNone(allSponsors, 'sponsors');
  return sponsors.filter((sponsor) => sizes.includes(sponsor.size));
});

export const getAds = cache(async (slot: AdSlot): Promise<Ad[]> => {
  const sizes: string[] = Object.values(AD_SIZES[slot]);
  const ads = await orNone(allAds, 'advertisements');
  return ads.filter((ad) => sizes.includes(ad.size));
});
