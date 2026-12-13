'use client';

import { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

const AUTO_SLIDE_MS = 4500;
const SLIDE_ANIMATION_MS = 700;

// The cards are drawn on the server and passed in; this only moves them.
export default function TestimonialCarousel({ slides }: { slides: React.ReactNode[] }) {
  const [trackIndex, setTrackIndex] = useState(0);
  const [isAnimating, setIsAnimating] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [windowWidth, setWindowWidth] = useState(1200);

  // Responsive width
  useEffect(() => {
    const onResize = () => setWindowWidth(window.innerWidth);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const cardsPerScreen = windowWidth >= 1024 ? 3 : windowWidth >= 768 ? 2 : 1;
  const baseCount = slides.length;
  const trackItems = baseCount > 0 ? [...slides, ...slides] : [];
  const canSlide = baseCount > cardsPerScreen;

  // Auto-slide
  useEffect(() => {
    if (!canSlide || isPaused) return;
    const timer = setInterval(() => {
      setTrackIndex((prev) => prev + 1);
    }, AUTO_SLIDE_MS);
    return () => clearInterval(timer);
  }, [canSlide, isPaused]);

  // Silent snap-back when reaching the duplicate tail
  useEffect(() => {
    if (baseCount === 0) return;
    if (trackIndex >= baseCount) {
      const snapTimeout = setTimeout(() => {
        setIsAnimating(false);
        setTrackIndex(trackIndex - baseCount);
        requestAnimationFrame(() => {
          requestAnimationFrame(() => setIsAnimating(true));
        });
      }, SLIDE_ANIMATION_MS);
      return () => clearTimeout(snapTimeout);
    }
  }, [trackIndex, baseCount]);

  const nextSlide = () => {
    if (!canSlide) return;
    setTrackIndex((prev) => prev + 1);
  };

  const prevSlide = () => {
    if (!canSlide) return;
    if (trackIndex === 0) {
      setIsAnimating(false);
      setTrackIndex(baseCount);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setIsAnimating(true);
          setTrackIndex(baseCount - 1);
        });
      });
    } else {
      setTrackIndex((prev) => prev - 1);
    }
  };

  const translatePercent = -(trackIndex * (100 / cardsPerScreen));

  return (
    <div
      className="relative"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      {canSlide && (
        <>
          <button
            onClick={prevSlide}
            aria-label="Previous testimonial"
            className="absolute top-1/2 -left-2 sm:-left-4 lg:-left-8 -translate-y-1/2 w-11 h-11 bg-white items-center justify-center shadow-md border border-border-gray text-navy hover:bg-yellow hover:border-yellow transition-colors z-20 flex"
          >
            <ChevronLeft size={24} />
          </button>
          <button
            onClick={nextSlide}
            aria-label="Next testimonial"
            className="absolute top-1/2 -right-2 sm:-right-4 lg:-right-8 -translate-y-1/2 w-11 h-11 bg-white items-center justify-center shadow-md border border-border-gray text-navy hover:bg-yellow hover:border-yellow transition-colors z-20 flex"
          >
            <ChevronRight size={24} />
          </button>
        </>
      )}

      <div className="overflow-hidden -mx-4 px-4 py-4">
        <div
          className="flex"
          style={{
            transform: `translateX(${translatePercent}%)`,
            transition: isAnimating ? `transform ${SLIDE_ANIMATION_MS}ms ease-in-out` : 'none',
          }}
        >
          {trackItems.map((slide, i) => (
            <div key={i} className="w-full md:w-1/2 lg:w-1/3 shrink-0 px-3 sm:px-4">
              {slide}
            </div>
          ))}
        </div>
      </div>

      {canSlide && (
        <div className="flex justify-center mt-6">
          {slides.map((_, idx) => {
            const active = trackIndex % baseCount === idx;
            return (
              <button
                key={idx}
                onClick={() => {
                  setIsAnimating(true);
                  setTrackIndex(idx);
                }}
                className="flex h-11 min-w-8 items-center justify-center px-1.5"
                aria-label={`Go to slide ${idx + 1}`}
              >
                <span className={`block transition-all duration-300 ${active ? 'w-6 h-2.5 bg-navy' : 'w-2.5 h-2.5 bg-navy/40'}`} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
