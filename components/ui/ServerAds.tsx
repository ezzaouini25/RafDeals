// Server side of the ad slots: load the data during the page render and hand it to the
// client components as props.
import AdPlacement from '@/components/ui/AdPlacement';
import GoogleAdSense from '@/components/ui/GoogleAdSense';
import { getAds, getSponsors } from '@/lib/ads';
import type { AdSlot, SponsorPlacement } from '@/lib/ad-sizes';

export async function SponsorAd({ placement, className }: { placement: SponsorPlacement; className?: string }) {
  return <AdPlacement placement={placement} className={className} sponsors={await getSponsors(placement)} />;
}

export async function DisplayAd({ placement, className }: { placement: AdSlot; className?: string }) {
  return <GoogleAdSense placement={placement} className={className} ads={await getAds(placement)} />;
}
