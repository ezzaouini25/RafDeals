'use server';

import pool from '@/lib/db';

// Notes that a choice was made. It holds nothing about the visitor: no address, no browser.
export async function saveCookieConsent(choice: 'accepted' | 'rejected') {
  if (choice !== 'accepted' && choice !== 'rejected') return { success: false };

  try {
    const consentId = 'consent_' + Math.random().toString(36).substring(2, 15);

    // The two empty values are the old address and browser columns of the table
    await pool.execute(
      'INSERT INTO cookie_consents (consent_id, choice, ip_address, user_agent) VALUES (?, ?, ?, ?)',
      [consentId, choice, '', '']
    );

    return { success: true };
  } catch (error) {
    console.error('Failed to save cookie consent:', error);
    return { success: false };
  }
}
