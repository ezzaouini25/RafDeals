'use client';

// The "How it works" and "FAQ" parts of the offer and deal forms. Both are optional. The
// limits and the checks come from lib/item-guide.ts, the same ones the server uses.

import { useId } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { FormSection, hintClass, inputClass, labelClass } from '@/components/admin/ItemFormParts';
import { GUIDE_LIMITS, type GuideValues } from '@/lib/item-guide';

interface PartProps {
  values: GuideValues;
  onChange: (next: GuideValues) => void;
}

const smallButton =
  'inline-flex h-11 w-11 shrink-0 items-center justify-center border border-slate-300 dark:border-white/10 bg-white dark:bg-white/5 text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40 transition-colors';
const addButton =
  'inline-flex min-h-11 items-center gap-2 border border-slate-300 dark:border-white/10 bg-white dark:bg-white/5 px-4 text-sm font-bold text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50 transition-colors';

// "12 / 200", red when over the limit
function Counter({ id, used, max }: { id: string; used: number; max: number }) {
  return (
    <span id={id} className={`text-xs tabular-nums ${used > max ? 'font-bold text-red-700 dark:text-red-400' : 'text-slate-600 dark:text-white/50'}`}>
      {used} / {max}
    </span>
  );
}

function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function HowItWorksSection({ values, onChange }: PartProps) {
  const base = useId();
  const { steps } = values;
  const set = (next: string[]) => onChange({ ...values, steps: next });

  return (
    <FormSection
      title="How it works"
      help={`Optional. The steps the visitor takes, in order, shown as a numbered list after the description. Up to ${GUIDE_LIMITS.steps} steps of ${GUIDE_LIMITS.step} characters. Plain text only: "<" and ">" are not allowed. Leave it empty to show nothing.`}
    >
      {steps.length === 0 && <p className={hintClass}>No steps yet.</p>}
      <ol className="space-y-3">
        {steps.map((step, index) => {
          const id = `${base}-step-${index}`;
          return (
            <li key={index} className="flex flex-wrap items-start gap-2 sm:flex-nowrap">
              <span aria-hidden className="mt-2.5 w-6 shrink-0 text-center text-sm font-black text-slate-700 dark:text-white/70">{index + 1}</span>
              <div className="min-w-0 flex-1">
                <label htmlFor={id} className="sr-only">Step {index + 1}</label>
                <input
                  id={id}
                  type="text"
                  value={step}
                  onChange={(e) => set(steps.map((s, i) => (i === index ? e.target.value : s)))}
                  aria-describedby={`${id}-count`}
                  placeholder="For example: Create an account with the link on this page"
                  className={inputClass}
                />
                <div className="mt-1 text-right"><Counter id={`${id}-count`} used={step.length} max={GUIDE_LIMITS.step} /></div>
              </div>
              <div className="flex gap-1">
                <button type="button" className={smallButton} disabled={index === 0} onClick={() => set(move(steps, index, index - 1))} aria-label={`Move step ${index + 1} up`}>
                  <ArrowUp size={16} aria-hidden />
                </button>
                <button type="button" className={smallButton} disabled={index === steps.length - 1} onClick={() => set(move(steps, index, index + 1))} aria-label={`Move step ${index + 1} down`}>
                  <ArrowDown size={16} aria-hidden />
                </button>
                <button type="button" className={smallButton} onClick={() => set(steps.filter((_, i) => i !== index))} aria-label={`Remove step ${index + 1}`}>
                  <Trash2 size={16} aria-hidden />
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={addButton} disabled={steps.length >= GUIDE_LIMITS.steps} onClick={() => set([...steps, ''])}>
          <Plus size={16} aria-hidden /> Add a step
        </button>
        <span className={hintClass}>{steps.length} of {GUIDE_LIMITS.steps} steps</span>
      </div>
    </FormSection>
  );
}

export function FaqSection({ values, onChange }: PartProps) {
  const base = useId();
  const { faq } = values;
  const set = (next: GuideValues['faq']) => onChange({ ...values, faq: next });
  const change = (index: number, part: 'question' | 'answer', text: string) =>
    set(faq.map((pair, i) => (i === index ? { ...pair, [part]: text } : pair)));

  return (
    <FormSection
      title="FAQ"
      help={`Optional. Questions visitors ask and your answers, shown after the steps. Up to ${GUIDE_LIMITS.faqs} pairs: a question of ${GUIDE_LIMITS.question} characters and an answer of ${GUIDE_LIMITS.answer}. Plain text only: "<" and ">" are not allowed. Leave it empty to show nothing.`}
    >
      {faq.length === 0 && <p className={hintClass}>No questions yet.</p>}
      <div className="space-y-4">
        {faq.map((pair, index) => {
          const q = `${base}-q-${index}`;
          const a = `${base}-a-${index}`;
          return (
            <div key={index} className="border border-slate-200 dark:border-white/10 p-3 sm:p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-slate-900 dark:text-white">Question {index + 1}</p>
                <button type="button" className={smallButton} onClick={() => set(faq.filter((_, i) => i !== index))} aria-label={`Remove question ${index + 1}`}>
                  <Trash2 size={16} aria-hidden />
                </button>
              </div>
              <label htmlFor={q} className={`${labelClass} mt-2`}>Question</label>
              <input id={q} type="text" value={pair.question} onChange={(e) => change(index, 'question', e.target.value)} aria-describedby={`${q}-count`} className={inputClass} />
              <div className="mt-1 text-right"><Counter id={`${q}-count`} used={pair.question.length} max={GUIDE_LIMITS.question} /></div>
              <label htmlFor={a} className={`${labelClass} mt-2`}>Answer</label>
              <textarea id={a} rows={4} value={pair.answer} onChange={(e) => change(index, 'answer', e.target.value)} aria-describedby={`${a}-count`} className={`${inputClass} resize-y`} />
              <div className="mt-1 text-right"><Counter id={`${a}-count`} used={pair.answer.length} max={GUIDE_LIMITS.answer} /></div>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={addButton} disabled={faq.length >= GUIDE_LIMITS.faqs} onClick={() => set([...faq, { question: '', answer: '' }])}>
          <Plus size={16} aria-hidden /> Add a question
        </button>
        <span className={hintClass}>{faq.length} of {GUIDE_LIMITS.faqs} questions</span>
      </div>
    </FormSection>
  );
}
