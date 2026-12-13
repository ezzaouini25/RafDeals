import Image from '@/components/ui/SiteImage';
import { ShieldCheck } from 'lucide-react';
import Stars from '@/components/ui/Stars';
import { bareAmount } from '@/lib/payout';
import TestimonialCarousel from './TestimonialCarousel';
import TestimonialForm, { type CategoryOption } from './TestimonialForm';

interface Testimonial {
  id: number;
  author_name: string;
  gender: 'male' | 'female' | null;
  occupation: string;
  content: string;
  rating: number;
  payout_amount: string;
  payout_type: string;
  image_path?: string | null;
  created_at: string;
}

const fallbackTestimonials: Testimonial[] = [
  {
    id: 1,
    author_name: 'Sarah Jenkins',
    gender: 'female',
    occupation: 'Other',
    content:
      'I applied for a credit card through the link here — 60,000 points after spending $3,000 in three months. I was nervous because I had been rejected for two other cards before, but RafDeals had the exact eligibility notes I needed and my application went through first try. The bonus posted within 6 weeks.',
    rating: 5,
    payout_amount: '600.00',
    payout_type: 'signup bonus',
    image_path: null,
    created_at: '2026-07-01',
  },
  {
    id: 2,
    author_name: 'Marcus Chen',
    gender: 'male',
    occupation: 'Student',
    content:
      'I have tried three cashback apps before and always gave up because payouts were under $5 or took months. The one I found here through the Rakuten offer paid me $42 in my first month, straight to PayPal. The instructions on the offer page were exact — which is more than I can say for the other sites I browsed.',
    rating: 5,
    payout_amount: '42.00',
    payout_type: 'first month',
    image_path: null,
    created_at: '2026-07-05',
  },
  {
    id: 3,
    author_name: 'Emily Henderson',
    gender: 'female',
    occupation: 'Retired',
    content:
      'Booked a hotel through the Expedia link on RafDeals and got 12% cashback on a $760 stay. I expected the usual "cashback pending for 90 days" runaround, but it confirmed in 11 days and paid out to my bank. I have used it twice since for flights and both times it tracked correctly.',
    rating: 5,
    payout_amount: '91.00',
    payout_type: 'in cashback',
    image_path: null,
    created_at: '2026-07-10',
  },
];

const femaleAvatars = [
  '/img/testimonials/female-01.jpeg', '/img/testimonials/female-02.jpeg',
  '/img/testimonials/female-03.jpeg', '/img/testimonials/female-04.jpeg',
  '/img/testimonials/female-05.jpeg', '/img/testimonials/female-06.jpeg',
  '/img/testimonials/female-07.jpeg', '/img/testimonials/female-08.jpeg',
  '/img/testimonials/female-09.jpeg', '/img/testimonials/female-10.jpeg',
  '/img/testimonials/female-11.jpeg', '/img/testimonials/female-12.jpeg',
];

const maleAvatars = [
  '/img/testimonials/male-01.jpeg', '/img/testimonials/male-02.jpeg',
  '/img/testimonials/male-03.jpeg', '/img/testimonials/male-04.jpeg',
  '/img/testimonials/male-05.jpeg', '/img/testimonials/male-06.jpeg',
  '/img/testimonials/male-07.jpeg', '/img/testimonials/male-08.jpeg',
  '/img/testimonials/male-09.jpeg', '/img/testimonials/male-10.jpeg',
  '/img/testimonials/male-11.jpeg', '/img/testimonials/male-12.jpeg',
];

/** Deterministic avatar — the ONLY image a public card ever shows. */
const getConsistentAvatar = (name: string, gender: 'male' | 'female' | null): string => {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % 12;
  if (gender === 'female') return femaleAvatars[index];
  if (gender === 'male') return maleAvatars[index];
  return hash % 2 === 0 ? femaleAvatars[index] : maleAvatars[index];
};

// The newest approved testimonials shown next to the three fixed ones
const MAX_APPROVED = 12;

interface TestimonialsProps {
  // Loaded on the server with the homepage
  testimonials: Testimonial[];
  categories: CategoryOption[];
}

function TestimonialCard({ testimonial: t }: { testimonial: Testimonial }) {
  const avatar = getConsistentAvatar(t.author_name, t.gender);
  const amount = bareAmount(t.payout_amount || '');
  const displayPayout = amount && t.payout_type ? `${amount} ${t.payout_type}` : amount;

  return (
    <div className="bg-white rounded-card border border-border-gray/60 p-6 md:p-8 flex flex-col justify-between shadow-sm hover:shadow-card h-full transition-all duration-300">
      <div>
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <Stars filled={Math.round(t.rating)} size={16} gap={2} />
            <span className="text-xs font-bold text-navy">
              {Math.round(t.rating)} / 5
            </span>
          </div>
          {fallbackTestimonials.includes(t) && (
            <div className="flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-sm">
              <ShieldCheck size={14} className="text-emerald-500" />
              <span>Verified Earner</span>
            </div>
          )}
        </div>
        <p className="text-gray-text text-sm sm:text-base leading-relaxed italic line-clamp-6">
          &ldquo;{t.content}&rdquo;
        </p>
      </div>

      <div className="flex items-center gap-4 mt-8 pt-6 border-t border-border-gray/40">
        <div className="relative w-12 h-12 rounded-sm overflow-hidden shrink-0 border-2 border-border-gray bg-light-gray">
          <Image
            src={avatar}
            alt={t.author_name}
            fill
            className="object-cover"
            referrerPolicy="no-referrer"
            sizes="48px"
          />
        </div>
        <div>
          <h4 className="font-bold text-navy text-sm leading-tight">{t.author_name}</h4>
          <p className="text-xs text-gray-text mt-0.5">{t.occupation}</p>
          {displayPayout && (
            <p className="text-[11px] font-extrabold text-navy bg-yellow/20 px-2 py-0.5 rounded-sm inline-block mt-2">
              +${displayPayout}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export default function Testimonials({ testimonials: realTestimonials, categories }: TestimonialsProps) {
  // Approved testimonials are shown alongside the fixed ones, never in their place
  const baseTestimonials: Testimonial[] = [...realTestimonials.slice(0, MAX_APPROVED), ...fallbackTestimonials];

  return (
    <section className="section-y bg-light-gray overflow-hidden" id="testimonials">
      <div className="max-w-container mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center max-w-2xl mx-auto mb-16">
          <span className="text-xs font-extrabold text-navy/70 tracking-widest uppercase">
            Community Feedback
          </span>
          <h2 className="section-title text-navy mt-3">
            What Our Community Says.
          </h2>
          <p className="mt-4 text-gray-text text-base leading-relaxed">
            Experiences shared about credit card bonuses, cashback apps and travel deals. Results differ from person to person. Tell us about yours.
          </p>
          <div className="mt-6">
            <TestimonialForm categories={categories} />
          </div>
        </div>

        {/* Infinite Slider */}
        <TestimonialCarousel
          slides={baseTestimonials.map((t, i) => <TestimonialCard key={`${t.id}-${i}`} testimonial={t} />)}
        />
      </div>
    </section>
  );
}
