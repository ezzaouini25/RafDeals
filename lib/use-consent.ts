'use client';

import { useSyncExternalStore } from 'react';
import { CONSENT_CHANGED, readConsent, writeConsent, type ConsentChoice } from './consent';

// Kept for this visit when the browser blocks storage
let remembered: ConsentChoice | null = null;

export function currentConsent(): ConsentChoice | null {
  try {
    return readConsent(window.localStorage) ?? remembered;
  } catch {
    return remembered;
  }
}

export function chooseConsent(choice: ConsentChoice): void {
  remembered = choice;
  try {
    writeConsent(window.localStorage, choice);
  } catch {
    // The choice then lasts until the page is closed
  }
  window.dispatchEvent(new Event(CONSENT_CHANGED));
}

export function onConsentChange(callback: () => void): () => void {
  window.addEventListener(CONSENT_CHANGED, callback);
  window.addEventListener('storage', callback); // changed in another tab
  return () => {
    window.removeEventListener(CONSENT_CHANGED, callback);
    window.removeEventListener('storage', callback);
  };
}

// null on the server and until the visitor chooses
export const useConsent = (): ConsentChoice | null => useSyncExternalStore(onConsentChange, currentConsent, () => null);
