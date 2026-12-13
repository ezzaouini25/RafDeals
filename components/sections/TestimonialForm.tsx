'use client';

import { useState, useEffect, useRef } from 'react';
import Image from '@/components/ui/SiteImage';
import {
  Star, X, Upload, MessageSquare, AlertCircle,
  CheckCircle2, Clock, Loader2, DollarSign, User, Users,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import Button from '@/components/ui/Button';
import {
  submitTestimonial,
  checkUserBlocked,
} from '@/app/actions/testimonial';
import { useDeviceFingerprint } from '@/lib/use-browser';

export interface CategoryOption {
  id: number;
  name: string;
  slug: string;
  type: string;
}

// The server action takes 4 MB for the whole form (next.config.ts), text fields included.
const MAX_PHOTO_BYTES = 3.5 * 1024 * 1024;

const NEEDS_RATING = 'Please choose a star rating.';

// The "Share Your Story" button and the form it opens
export default function TestimonialForm({ categories }: { categories: CategoryOption[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | ''>('');
  const [occupation, setOccupation] = useState('');
  const [rating, setRating] = useState(0);
  const [message, setMessage] = useState('');
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutType, setPayoutType] = useState('');
  const [proofImage, setProofImage] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [captchaOps, setCaptchaOps] = useState({ num1: 0, num2: 0 });
  const [formError, setFormError] = useState('');
  const ratingRef = useRef<HTMLDivElement>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  const fingerprint = useDeviceFingerprint();
  const [isBlocked, setIsBlocked] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  // Asked when the visitor starts using the form, not on page load.
  const blockAsked = useRef(false);
  const checkBlock = async (): Promise<boolean> => {
    if (blockAsked.current || !fingerprint) return false;
    blockAsked.current = true;
    try {
      const result = await checkUserBlocked(fingerprint);
      if (result.blocked) {
        setIsBlocked(true);
        setRemainingSeconds(result.remaining_seconds || 86400);
        return true;
      }
    } catch (error) {
      console.error('Failed to check block status:', error);
    }
    return false;
  };

  useEffect(() => {
    if (!isBlocked || remainingSeconds <= 0) return;
    const timer = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          setIsBlocked(false);
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [isBlocked, remainingSeconds]);

  const formatCountdown = (seconds: number) => {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const refreshCaptcha = () => {
    const num1 = Math.floor(Math.random() * 9) + 1;
    const num2 = Math.floor(Math.random() * 9) + 1;
    setCaptchaOps({ num1, num2 });
    setCaptchaAnswer('');
  };

  const handleOpenModal = () => {
    setIsOpen(true);
    void checkBlock();
    refreshCaptcha();
    setFormError('');
    setSubmitSuccess(null);
  };

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > MAX_PHOTO_BYTES) {
        setFormError('That photo is too large. Please choose an image under 3.5 MB.');
        e.target.value = '';
        return;
      }
      setFormError('');
      setProofImage(file);
      const reader = new FileReader();
      reader.onloadend = () => setProofPreview(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setIsSubmitting(true);

    if (isBlocked || (await checkBlock())) {
      setFormError('You are blocked. Please wait before submitting again.');
      setIsSubmitting(false);
      return;
    }

    if (!rating) {
      setFormError(NEEDS_RATING);
      ratingRef.current?.scrollIntoView({ block: 'center' });
      setIsSubmitting(false);
      return;
    }

    const expected = captchaOps.num1 + captchaOps.num2;
    if (Number(captchaAnswer.trim()) !== expected) {
      setFormError('Incorrect CAPTCHA answer. Please try again.');
      setIsSubmitting(false);
      return;
    }

    try {
      const formData = new FormData();
      formData.append('name', name);
      formData.append('gender', gender);
      formData.append('occupation', occupation);
      formData.append('rating', String(rating));
      formData.append('message', message);
      formData.append('payoutAmount', payoutAmount);
      formData.append('payoutType', payoutType);
      formData.append('device_fingerprint', fingerprint);
      if (proofImage) formData.append('proofImage', proofImage);

      const result = await submitTestimonial(formData);

      if (result.success) {
        setSubmitSuccess(result.message || 'Your testimonial has been submitted successfully!');
        setName('');
        setGender('');
        setOccupation('');
        setRating(0);
        setMessage('');
        setPayoutAmount('');
        setPayoutType('');
        setProofImage(null);
        setProofPreview(null);
        setCaptchaAnswer('');
        // The action revalidates the homepage, which sends the current list with its reply.
      } else if (result.blocked) {
        setIsBlocked(true);
        setRemainingSeconds(result.remaining_seconds || 86400);
        setFormError(result.error || 'You have been blocked for 24 hours.');
      } else {
        setFormError(result.error || 'Failed to submit.');
      }
    } catch (err) {
      setFormError('An unexpected error occurred. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <Button
        onClick={handleOpenModal}
        variant="primary"
        disabled={isBlocked}
        className="inline-flex items-center gap-2 px-6 shadow-md shadow-navy/10 hover:shadow-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isBlocked ? (
          <>
            <Clock size={16} />
            Blocked ({formatCountdown(remainingSeconds)})
          </>
        ) : (
          <>
            <MessageSquare size={16} />
            Share Your Story
          </>
        )}
      </Button>

      <AnimatePresence>
        {isOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 text-left">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsOpen(false)}
              className="absolute inset-0 bg-navy/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="relative w-full max-w-lg sm:max-w-xl bg-white rounded-none overflow-hidden shadow-2xl border border-border-gray max-h-[92vh] sm:max-h-[90vh] flex flex-col z-10"
            >
              <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-border-gray/60 bg-light-gray/50 shrink-0">
                <div className="flex items-center gap-2">
                  <MessageSquare className="text-navy" size={18} />
                  <h3 className="font-extrabold text-navy text-base sm:text-lg">Share Your Story</h3>
                </div>
                <button
                  onClick={() => setIsOpen(false)}
                  className="text-gray-text hover:text-navy p-1 transition-colors rounded-none hover:bg-border-gray/40"
                  aria-label="Close"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="p-4 sm:p-6 overflow-y-auto flex-1">
                {isBlocked && (
                  <div className="mb-4 p-3 bg-red-50/80 border border-red-200 rounded-none flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <AlertCircle size={16} className="text-red-500" />
                      <span className="text-sm font-medium text-red-700">Blocked</span>
                      <span className="text-xs text-red-500">•</span>
                      <span className="text-xs text-red-500">Please wait</span>
                    </div>
                    <div className="bg-white px-3 py-1 rounded-none border border-red-200">
                      <span className="font-mono text-sm font-bold text-red-600">
                        {formatCountdown(remainingSeconds)}
                      </span>
                    </div>
                  </div>
                )}

                {submitSuccess ? (
                  <div className="text-center py-8">
                    <div className="inline-flex items-center justify-center w-12 h-12 bg-emerald-100 text-emerald-600 rounded-none mb-4">
                      <CheckCircle2 size={24} />
                    </div>
                    <h4 className="text-lg font-bold text-navy mb-2">Thank You!</h4>
                    <p className="text-sm text-gray-text max-w-sm mx-auto leading-relaxed">{submitSuccess}</p>
                    <div className="mt-8">
                      <Button onClick={() => setIsOpen(false)} variant="primary">Close</Button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-4">
                    {formError && (
                      <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-none flex items-start gap-2">
                        <AlertCircle className="shrink-0 text-red-500 mt-0.5" size={14} />
                        <span>{formError}</span>
                      </div>
                    )}

                    <div>
                      <label className="block text-sm sm:text-xs font-bold text-navy uppercase tracking-wider mb-1.5">Your Name *</label>
                      <input
                        type="text" required disabled={isBlocked} value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. John Doe"
                        className="w-full px-3 sm:px-4 py-2.5 rounded-none border border-border-gray focus:outline-none focus:ring-2 focus:ring-navy/25 focus:border-navy text-sm text-navy disabled:opacity-40 disabled:cursor-not-allowed"
                      />
                    </div>

                    <div>
                      <label className="block text-sm sm:text-xs font-bold text-navy uppercase tracking-wider mb-1.5">Gender *</label>
                      <div className="flex flex-wrap gap-4">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input type="radio" name="gender" value="male" required checked={gender === 'male'}
                            onChange={() => setGender('male')} disabled={isBlocked} className="w-4 h-4 accent-navy" />
                          <User size={16} className="text-navy" />
                          <span className="text-sm text-navy">Male</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input type="radio" name="gender" value="female" checked={gender === 'female'}
                            onChange={() => setGender('female')} disabled={isBlocked} className="w-4 h-4 accent-navy" />
                          <Users size={16} className="text-navy" />
                          <span className="text-sm text-navy">Female</span>
                        </label>
                      </div>
                    </div>

                      <div>
                        <label className="block text-sm sm:text-xs font-bold text-navy uppercase tracking-wider mb-1.5">Your Occupation *</label>
                        <select required disabled={isBlocked} value={occupation}
                          onChange={(e) => setOccupation(e.target.value)}
                          className="w-full px-3 sm:px-4 py-2.5 rounded-none border border-border-gray focus:outline-none focus:ring-2 focus:ring-navy/25 focus:border-navy text-sm text-navy bg-white disabled:opacity-40 disabled:cursor-not-allowed">
                          <option value="">Select your occupation</option>
                          <option value="Student">Student</option>
                          <option value="Employee">Employee</option>
                          <option value="Freelancer">Freelancer</option>
                          <option value="Parent">Parent</option>
                          <option value="Business Owner">Business Owner</option>
                          <option value="Retired">Retired</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>

                    <div>
                      <label className="block text-sm sm:text-xs font-bold text-navy uppercase tracking-wider mb-1.5">How much did you earn? *</label>
                      <div className="relative">
                        <DollarSign size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-text" />
                        <input type="text" required disabled={isBlocked} value={payoutAmount}
                          onChange={(e) => setPayoutAmount(e.target.value)}
                          placeholder="e.g. +$140.00"
                          className="w-full pl-10 pr-3 sm:pr-4 py-2.5 rounded-none border border-border-gray focus:outline-none focus:ring-2 focus:ring-navy/25 focus:border-navy text-sm text-navy disabled:opacity-40 disabled:cursor-not-allowed" />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm sm:text-xs font-bold text-navy uppercase tracking-wider mb-1.5">Categories *</label>
                      <select required disabled={isBlocked} value={payoutType}
                        onChange={(e) => setPayoutType(e.target.value)}
                        className="w-full px-3 sm:px-4 py-2.5 rounded-none border border-border-gray focus:outline-none focus:ring-2 focus:ring-navy/25 focus:border-navy text-sm text-navy bg-white disabled:opacity-40 disabled:cursor-not-allowed">
                        <option value="">
                          {categories.length === 0 ? 'No payout types available' : 'Select payout type'}
                        </option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <p className="text-sm sm:text-[11px] text-gray-text mt-1">
                        {categories.length === 0
                          ? 'There is no category to pick right now, so the form cannot be sent. Please try again later.'
                          : 'Pick the category of the payout you received.'}
                      </p>
                    </div>

                    <div ref={ratingRef}>
                      <label className="block text-sm sm:text-xs font-bold text-navy uppercase tracking-wider mb-1.5">Your Rating *</label>
                      <div className="flex gap-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button key={star} type="button" disabled={isBlocked}
                            onClick={() => setRating(star)}
                            className="p-1 text-yellow-500 hover:scale-110 transition-transform disabled:opacity-40 disabled:cursor-not-allowed">
                            <Star size={24} fill={star <= rating ? 'currentColor' : 'none'}
                              className={star <= rating ? 'text-yellow' : 'text-gray-300'} />
                          </button>
                        ))}
                      </div>
                      {formError === NEEDS_RATING && !rating && (
                        <p className="mt-1 text-sm font-medium text-red-600">{NEEDS_RATING}</p>
                      )}
                    </div>

                    <div>
                      <label className="block text-sm sm:text-xs font-bold text-navy uppercase tracking-wider mb-1.5">Your Message *</label>
                      <textarea required disabled={isBlocked} rows={3} value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="Tell us about your experience..."
                        className="w-full px-3 sm:px-4 py-2.5 rounded-none border border-border-gray focus:outline-none focus:ring-2 focus:ring-navy/25 focus:border-navy text-sm text-navy resize-none disabled:opacity-40 disabled:cursor-not-allowed" />
                    </div>

                    <div>
                      <label className="block text-sm sm:text-xs font-bold text-navy uppercase tracking-wider mb-1.5">
                        Payment Proof (Optional)
                      </label>
                      <p className="text-sm sm:text-[11px] text-gray-text mb-2 leading-relaxed">
                        This image is <strong>not shown</strong> on the website. Our moderation team uses it to check your
                        testimonial. It is stored at a hard-to-guess web address, so cover account numbers and other personal
                        details before you upload it.
                      </p>
                      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                        <label className={`flex flex-col items-center justify-center px-4 py-3 border border-dashed border-border-gray hover:border-navy bg-light-gray/40 rounded-none cursor-pointer transition-colors w-full sm:w-auto ${isBlocked ? 'opacity-40 cursor-not-allowed' : ''}`}>
                          <Upload className="text-gray-text mb-1" size={16} />
                          <span className="text-[11px] font-bold text-navy">Choose file</span>
                          <input type="file" accept="image/*" onChange={handleImageChange}
                            className="hidden" disabled={isBlocked} />
                        </label>
                        {proofPreview && (
                          <div className="relative w-16 h-16 border border-border-gray rounded-none overflow-hidden bg-light-gray shrink-0">
                            <Image src={proofPreview} alt="Proof preview" fill className="object-cover" unoptimized />
                            <button type="button"
                              onClick={() => { setProofImage(null); setProofPreview(null); }}
                              className="absolute top-0.5 right-0.5 bg-navy/80 text-white rounded-none p-0.5 hover:bg-navy">
                              <X size={10} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="bg-light-gray/50 p-3 sm:p-4 rounded-none border border-border-gray/80">
                      <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
                        <label className="block text-sm sm:text-xs font-bold text-navy uppercase tracking-wider">Are you a human? Solve: *</label>
                        <button type="button" onClick={refreshCaptcha} disabled={isBlocked}
                          className="text-[11px] font-bold text-navy hover:underline disabled:opacity-40 disabled:cursor-not-allowed">
                          Refresh
                        </button>
                      </div>
                      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                        <span className="text-sm font-extrabold text-navy tracking-wide bg-white px-3 py-1.5 rounded-none border border-border-gray/60 shadow-sm">
                          {captchaOps.num1} + {captchaOps.num2} = ?
                        </span>
                        <input type="text" required disabled={isBlocked} value={captchaAnswer}
                          onChange={(e) => setCaptchaAnswer(e.target.value)} placeholder="Answer"
                          className="w-full sm:w-24 px-3 py-1.5 rounded-none border border-border-gray focus:outline-none focus:ring-2 focus:ring-navy/25 text-sm text-navy font-bold text-center disabled:opacity-40 disabled:cursor-not-allowed" />
                      </div>
                    </div>

                    <div className="pt-2">
                      <Button type="submit" disabled={isBlocked || isSubmitting}
                        className="w-full py-2.5 text-sm font-bold shadow-lg">
                        {isSubmitting ? (
                          <><Loader2 size={16} className="animate-spin mr-2" />Submitting...</>
                        ) : isBlocked ? (
                          <><Clock size={16} className="mr-2" />Blocked ({formatCountdown(remainingSeconds)})</>
                        ) : (
                          'Submit Testimonial'
                        )}
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
