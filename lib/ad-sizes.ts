// Slot sizes per device, shared by the ad components and the server-side loaders.

export type Device = 'mobile' | 'tablet' | 'desktop';
type Sizes = Record<Device, string>;

// Sponsor banners (AdPlacement). Mobile below 640px, tablet below 1024px.
export const SPONSOR_SIZES = {
  'home': { mobile: '300x250', tablet: '728x90', desktop: '970x250' },
  'blog': { mobile: '320x100', tablet: '728x90', desktop: '970x90' },
  'offers': { mobile: '320x100', tablet: '728x90', desktop: '970x90' },
  'deals': { mobile: '320x100', tablet: '728x90', desktop: '970x90' },
  'article-content': { mobile: '320x100', tablet: '728x90', desktop: '970x90' },
  'offer-content': { mobile: '320x100', tablet: '728x90', desktop: '970x90' },
  'sidebar': { mobile: '200x300', tablet: '240x400', desktop: '350x600' },
} satisfies Record<string, Sizes>;

// Advertisements (GoogleAdSense). Mobile below 768px, tablet below 1024px.
export const AD_SIZES = {
  home: { mobile: '320x100', tablet: '728x90', desktop: '970x250' },
  sidebar: { mobile: '300x250', tablet: '336x280', desktop: '300x600' },
  in_content_top: { mobile: '336x280', tablet: '336x280', desktop: '970x250' },
  in_content_middle: { mobile: '336x280', tablet: '336x280', desktop: '970x250' },
  in_content_bottom: { mobile: '336x280', tablet: '336x280', desktop: '970x250' },
  article_top: { mobile: '320x50', tablet: '320x100', desktop: '728x90' },
  article_bottom: { mobile: '320x50', tablet: '320x100', desktop: '728x90' },
  offer_top: { mobile: '320x50', tablet: '320x100', desktop: '728x90' },
  offer_bottom: { mobile: '320x50', tablet: '320x100', desktop: '728x90' },
} satisfies Record<string, Sizes>;

// 'contact' has no sponsor size, so that slot stays empty.
export type SponsorPlacement = keyof typeof SPONSOR_SIZES | 'contact';
export type AdSlot = keyof typeof AD_SIZES;

export interface Sponsor {
  id: number;
  name: string;
  size: string;
  code: string;
  is_active: boolean;
  is_boosted: boolean;
  impressions: number;
  clicks: number;
}

export interface Ad {
  id: number;
  name: string;
  ad_data: string;
  size: string;
  is_active: number;
}
