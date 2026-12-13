// The optional "How it works" steps and the FAQ of an offer or deal (columns how_it_works and
// faq of docs/migrations/2026-12-reward-payment-fields.sql). Each column holds a small JSON
// text. Plain text only: no HTML, so "<" and ">" are refused. No database here, so the admin
// forms and the public pages use the same checks as the server.

export const GUIDE_FIELDS = ['how_it_works', 'faq'] as const;
export type GuideField = (typeof GUIDE_FIELDS)[number];

export const GUIDE_LIMITS = {
  steps: 8,
  step: 200,
  faqs: 6,
  question: 150,
  answer: 600,
} as const;

export interface FaqItem {
  question: string;
  answer: string;
}

export interface GuideValues {
  steps: string[];
  faq: FaqItem[];
}

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

const MARKUP = /[<>]/;
// Control characters other than a line break
const CONTROL = /[\u0000-\u0009\u000B-\u001F\u007F]/;

// One line: runs of white space become one space
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
// An answer keeps its line breaks, but not more than one empty line in a row
const answerText = (text: string) =>
  text.replace(/\r\n?/g, '\n').split('\n').map((line) => line.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();

function checkText(text: string, label: string, max: number): string | null {
  if (MARKUP.test(text)) return `${label} cannot contain "<" or ">"`;
  if (CONTROL.test(text)) return `${label} has a character that is not allowed`;
  if (text.length > max) return `${label} can be at most ${max} characters`;
  return null;
}

// What the form holds, cleaned: empty steps and empty pairs are dropped
export function checkGuide(values: GuideValues): { ok: true; value: GuideValues } | { ok: false; error: string } {
  const steps: string[] = [];
  for (const raw of values.steps) {
    const text = oneLine(String(raw ?? ''));
    if (!text) continue;
    const problem = checkText(text, `Step ${steps.length + 1}`, GUIDE_LIMITS.step);
    if (problem) return { ok: false, error: problem };
    steps.push(text);
  }
  if (steps.length > GUIDE_LIMITS.steps) return { ok: false, error: `How it works can have at most ${GUIDE_LIMITS.steps} steps` };

  const faq: FaqItem[] = [];
  for (const raw of values.faq) {
    const question = oneLine(String(raw?.question ?? ''));
    const answer = answerText(String(raw?.answer ?? ''));
    if (!question && !answer) continue;
    const number = faq.length + 1;
    if (!question || !answer) return { ok: false, error: `FAQ ${number} needs both a question and an answer` };
    const problem = checkText(question, `Question ${number}`, GUIDE_LIMITS.question) ?? checkText(answer, `Answer ${number}`, GUIDE_LIMITS.answer);
    if (problem) return { ok: false, error: problem };
    faq.push({ question, answer });
  }
  if (faq.length > GUIDE_LIMITS.faqs) return { ok: false, error: `The FAQ can have at most ${GUIDE_LIMITS.faqs} questions` };
  return { ok: true, value: { steps, faq } };
}

const parse = (raw: unknown): unknown => {
  if (typeof raw !== 'string' || raw.trim() === '') return [];
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

// The text that is stored for one field of the form: a JSON text, or null when it is empty
export function checkGuideField(name: GuideField, raw: string): Checked<string | null> {
  const parsed = parse(raw);
  if (!Array.isArray(parsed)) return { ok: false, error: `${name === 'faq' ? 'FAQ' : 'How it works'} is not valid` };
  if (name === 'how_it_works') {
    if (parsed.some((step) => typeof step !== 'string')) return { ok: false, error: 'How it works is not valid' };
    const checked = checkGuide({ steps: parsed as string[], faq: [] });
    if (!checked.ok) return checked;
    return { ok: true, value: checked.value.steps.length ? JSON.stringify(checked.value.steps) : null };
  }
  if (parsed.some((pair) => typeof pair !== 'object' || pair === null || Array.isArray(pair))) {
    return { ok: false, error: 'FAQ is not valid' };
  }
  const checked = checkGuide({ steps: [], faq: parsed as FaqItem[] });
  if (!checked.ok) return checked;
  return { ok: true, value: checked.value.faq.length ? JSON.stringify(checked.value.faq) : null };
}

// Reads the fields that a form sent. A field that was not sent is left out; an empty one is NULL.
export function readGuideFields(
  form: { get(name: string): unknown },
): { error: string } | { error?: undefined; values: [GuideField, string | null][] } {
  const values: [GuideField, string | null][] = [];
  for (const name of GUIDE_FIELDS) {
    const raw = form.get(name);
    if (raw === null || raw === undefined) continue;
    if (typeof raw !== 'string') return { error: `${name} must be text` };
    const checked = checkGuideField(name, raw);
    if (!checked.ok) return { error: checked.error };
    values.push([name, checked.value]);
  }
  return { values };
}

// What a page shows: whatever is stored and valid. Anything that does not pass is left out,
// so a hand-edited row can never put markup or an endless text on the page.
export function stepsOf(raw: unknown): string[] {
  const parsed = parse(raw);
  if (!Array.isArray(parsed)) return [];
  const checked = checkGuide({ steps: parsed.filter((step): step is string => typeof step === 'string'), faq: [] });
  return checked.ok ? checked.value.steps : [];
}

export function faqOf(raw: unknown): FaqItem[] {
  const parsed = parse(raw);
  if (!Array.isArray(parsed)) return [];
  const pairs = parsed.filter(
    (pair): pair is FaqItem => typeof pair === 'object' && pair !== null && typeof pair.question === 'string' && typeof pair.answer === 'string',
  );
  const checked = checkGuide({ steps: [], faq: pairs });
  return checked.ok ? checked.value.faq : [];
}

// ---------- for the admin forms ----------

export const emptyGuide = (): GuideValues => ({ steps: [], faq: [] });

// The stored values of an offer or deal, or null when the database has no such columns
export function guideFrom(item: Record<string, unknown>): GuideValues | null {
  if (!('how_it_works' in item)) return null;
  return { steps: stepsOf(item.how_it_works), faq: faqOf(item.faq) };
}

// The text of the first problem in what is typed, as the server would say it; null if there is none
export function guideProblem(values: GuideValues): string | null {
  const checked = checkGuide(values);
  return checked.ok ? null : checked.error;
}

// The two form fields to send
export function guideToForm(values: GuideValues): Record<GuideField, string> {
  const checked = checkGuide(values);
  const clean = checked.ok ? checked.value : values;
  return { how_it_works: JSON.stringify(clean.steps), faq: JSON.stringify(clean.faq) };
}
