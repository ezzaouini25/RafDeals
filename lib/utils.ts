import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Dates and numbers are formatted in lib/format.ts, with a fixed locale and time zone
export { formatDate, formatNumber, formatNumberAbbreviated } from './format';

// ============================================================
// CATEGORY LABEL HELPER
// ============================================================

export function getCategoryLabel(category: string): string {
  const labels: Record<string, string> = {
    'get-paid-to': 'Get Paid To',
    'no-skills': 'No Skills Required',
    'side-hustles': 'Side Hustles',
    'scam-or-legit': 'Scam or Legit',
    'passive-income': 'Passive Income',
    'freelancing': 'Freelancing',
    'surveys': 'Surveys',
    'reviews': 'Reviews',
  };
  return labels[category] || category.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
}

// ============================================================
// CATEGORY COLOR HELPER
// ============================================================

export function getCategoryColor(category: string): string {
  const colors: Record<string, string> = {
    'get-paid-to': 'bg-yellow/20 text-navy border-yellow/30',
    'no-skills': 'bg-blue-100 text-blue-700 border-blue-200',
    'side-hustles': 'bg-purple-100 text-purple-700 border-purple-200',
    'scam-or-legit': 'bg-red-100 text-red-700 border-red-200',
    'passive-income': 'bg-emerald-100 text-emerald-700 border-emerald-200',
    'freelancing': 'bg-indigo-100 text-indigo-700 border-indigo-200',
    'surveys': 'bg-amber-100 text-amber-700 border-amber-200',
    'reviews': 'bg-rose-100 text-rose-700 border-rose-200',
  };
  return colors[category] || 'bg-gray-100 text-gray-700 border-gray-200';
}