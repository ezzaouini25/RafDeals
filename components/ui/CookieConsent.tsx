'use client';

import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Cookie, X } from 'lucide-react';
import { saveCookieConsent } from '@/app/actions/cookie';
import Button from '@/components/ui/Button';
import Link from 'next/link';
import { OPEN_COOKIE_SETTINGS } from '@/lib/consent';
import { chooseConsent, currentConsent } from '@/lib/use-consent';

export default function CookieConsent() {
  const [isVisible, setIsVisible] = useState(false);

  // Set when the footer link opened the banner: focus then moves into it
  const asked = useRef(false);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reopen = () => {
      asked.current = true;
      setIsVisible(true);
      panel.current?.focus();
    };
    window.addEventListener(OPEN_COOKIE_SETTINGS, reopen);

    // Delay presentation slightly for better user experience
    const timer = currentConsent() ? undefined : setTimeout(() => setIsVisible(true), 1500);

    return () => {
      window.removeEventListener(OPEN_COOKIE_SETTINGS, reopen);
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (isVisible && asked.current) panel.current?.focus();
  }, [isVisible]);

  const handleChoice = async (choice: 'accepted' | 'rejected') => {
    asked.current = false;
    setIsVisible(false);
    chooseConsent(choice);
    await saveCookieConsent(choice);
  };

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          id="cookie-consent-banner"
          initial={{ y: 100, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 100, opacity: 0 }}
          transition={{ type: 'spring', damping: 25, stiffness: 150 }}
          className="fixed bottom-6 left-6 right-6 md:left-auto md:right-6 md:max-w-md z-50"
        >
          <div ref={panel} tabIndex={-1} role="region" aria-label="Cookie settings" className="bg-white border border-border-gray shadow-xl rounded-card p-6 flex flex-col gap-4 relative">
            <button
              onClick={() => handleChoice('rejected')}
              className="absolute top-2 right-2 text-gray-text hover:text-navy transition-colors min-h-11 min-w-11 flex items-center justify-center rounded-full hover:bg-light-gray"
              aria-label="Close consent popup"
            >
              <X size={16} />
            </button>
            
            <div className="flex items-start gap-3.5 pr-8">
              <div className="p-2.5 bg-yellow/10 text-yellow rounded-full shrink-0">
                <Cookie size={22} className="text-navy" />
              </div>
              <div>
                <h3 className="font-bold text-navy text-base">We Use Cookies</h3>
                <p className="text-sm sm:text-xs text-gray-text mt-1 leading-relaxed">
                  If you accept, we load Google Analytics to count visits and any advertising scripts we use. If you decline, they are not loaded. You can change this at any time with &quot;Cookie settings&quot; at the bottom of the page. <Link href="/legal/cookie-policy" className="underline">Cookie Policy</Link>
                </p>
              </div>
            </div>

            {/* The two answers look the same: declining is as easy as accepting */}
            <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-border-gray/50">
              {(['rejected', 'accepted'] as const).map((choice) => (
                <Button
                  key={choice}
                  variant="black"
                  size="sm"
                  onClick={() => handleChoice(choice)}
                  className="text-xs font-bold min-h-11 w-full"
                >
                  {choice === 'accepted' ? 'Accept All' : 'Reject All'}
                </Button>
              ))}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
