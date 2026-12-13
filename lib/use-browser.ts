'use client';

import { useSyncExternalStore } from 'react';
import { generateDeviceFingerprint } from './fingerprint';

// Values only the browser knows. On the server, and while React takes over the server
// HTML, they have their empty value, so both renders match.

const neverChanges = () => () => {};

export const useIsBrowser = () => useSyncExternalStore(neverChanges, () => true, () => false);

let fingerprint = '';

export const useDeviceFingerprint = () =>
  useSyncExternalStore(neverChanges, () => (fingerprint ||= generateDeviceFingerprint()), () => '');
