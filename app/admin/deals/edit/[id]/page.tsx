'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import { safeMessage } from '@/lib/safe-error';
import { useIsBrowser } from '@/lib/use-browser';
import { useRouter, useParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import parse from 'html-react-parser';
import {
  ArrowLeft, Save, Loader2, X, AlertCircle, CheckCircle, Trash2, Sparkles,
  Tag, Search, TrendingUp, AlertTriangle, Check, Circle, CircleAlert,
  CircleCheck, Upload, Edit, Gift, Link as LinkIcon, DollarSign,
  Star, Calendar, CreditCard, Users, FolderOpen, Image as ImageIcon,
  Eye, EyeOff,
} from 'lucide-react';

import CountrySelect from '@/components/ui/CountrySelect';

import { CKEditor } from '@ckeditor/ckeditor5-react';
import {
  ClassicEditor, Essentials, Bold, Italic, Underline, Strikethrough, Heading,
  List, BlockQuote, Link as CKLink, Image as CKImage, ImageToolbar, ImageCaption,
  ImageStyle, ImageInsert, Table, TableToolbar, Alignment, Undo, RemoveFormat, Paragraph,
} from 'ckeditor5';
import 'ckeditor5/ckeditor5.css';

import { parse as parseHtml } from 'node-html-parser';
import readingTime from 'reading-time';
import ItemTermsFields, { termsFrom, type TermsValues } from '@/components/admin/ItemTermsFields';
import { ITEM_FIELDS } from '@/lib/item-terms';
import {
  AudienceField, ConditionField, FormSection, ItemPreview, PaymentBlock, RewardBlock,
  appendReward, emptyRewardValues, rewardFrom, rewardProblem, type RewardValues,
} from '@/components/admin/ItemFormParts';
import { FaqSection, HowItWorksSection } from '@/components/admin/GuideFormParts';
import { emptyGuide, guideFrom, guideProblem, guideToForm, type GuideValues } from '@/lib/item-guide';
import { useAdmin } from '@/app/admin/layout';

// Payout label options (pay_name)
const PAY_NAME_OPTIONS = [
  'Earning Potential',
  'Signup Bonus',
  'Loan Amount',
  'Coverage Amount',
  'Price',
  'Discount',
  'Sale Price',
  'Cashback',
  'Reward',
  'Subscription Price',
  'Trial Offer',
  'Course Price',
  'Offer Value',
];

// ============================================================
// TOAST
// ============================================================
function Toast({ message, type, onClose }: { message: string; type: 'success' | 'error' | 'info' | 'warning'; onClose: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onClose, 5000);
    return () => clearTimeout(timer);
  }, [onClose]);

  const styles = {
    success: { bg: 'bg-[#15803d]', bar: 'bg-emerald-700/30', title: 'Success!', iconBg: 'bg-white text-[#15803d]', icon: <Check size={18} strokeWidth={3} /> },
    error: { bg: 'bg-[#b91c1c]', bar: 'bg-rose-900/30', title: 'Error!', iconBg: 'bg-white text-[#b91c1c]', icon: <X size={18} strokeWidth={3} /> },
    info: { bg: 'bg-[#1d4ed8]', bar: 'bg-blue-900/30', title: 'Info!', iconBg: 'bg-white text-[#1d4ed8]', icon: <span className="font-bold text-lg italic">i</span> },
    warning: { bg: 'bg-[#a16207]', bar: 'bg-amber-950/20', title: 'Warning!', iconBg: 'bg-white text-[#a16207]', icon: <span className="font-bold text-lg">!</span> },
  };

  const current = styles[type] || styles.info;

  return (
    <>
      <style jsx>{`
        @keyframes shrinkBar { 0% { width: 100%; } 100% { width: 0%; } }
        .animate-shrink { animation: shrinkBar 5s linear forwards; }
      `}</style>
      <div role={type === 'error' ? 'alert' : 'status'} className={`fixed top-20 left-4 right-4 sm:left-auto sm:right-6 z-50 sm:w-full sm:max-w-md ${current.bg} text-white rounded-none shadow-2xl overflow-hidden flex flex-col`}>
        <div className="p-4 flex items-start gap-4 relative">
          <div className={`w-9 h-9 rounded-full ${current.iconBg} flex items-center justify-center shrink-0 shadow-sm mt-0.5`}>
            {current.icon}
          </div>
          <div className="flex-1 pr-8">
            <h4 className="font-bold text-base tracking-wide mb-0.5">{current.title}</h4>
            <p className="text-sm opacity-95 leading-relaxed">{message}</p>
          </div>
          <button onClick={onClose} className="absolute top-0 right-0 flex h-11 w-11 items-center justify-center text-white/90 hover:text-white transition-colors" aria-label="Close">
            <X size={16} strokeWidth={2.5} />
          </button>
        </div>
        <div className={`w-full h-1.5 ${current.bar} relative overflow-hidden`}>
          <div className="absolute top-0 left-0 bottom-0 bg-white/50 animate-shrink" />
        </div>
      </div>
    </>
  );
}

// ============================================================
// CKEditor Upload Adapter (deals)
// ============================================================
function CustomUploadAdapterPlugin(editor: any) {
  editor.plugins.get('FileRepository').createUploadAdapter = (loader: any) => {
    return {
      upload: () => {
        return new Promise(async (resolve, reject) => {
          try {
            const file = await loader.file;
            if (!file) { reject('No file selected'); return; }
            if (!file.type.startsWith('image/')) { reject('Please upload an image file'); return; }
            if (file.size > 5 * 1024 * 1024) { reject('Image too large. Max 5MB allowed'); return; }

            const formData = new FormData();
            formData.append('file', file);
            formData.append('type', 'deals');

            const response = await fetch('/api/admin/upload', {
              method: 'POST',
              body: formData,
            });

            const data = await response.json();
            if (!response.ok) { reject(data.error || 'Upload failed'); return; }

            resolve({ default: data.url });
          } catch (error) {
            reject('Upload failed');
          }
        });
      },
      abort: () => {},
    };
  };
}

// ============================================================
// SEO ANALYSIS
// ============================================================
function analyzeSEO(content: string, focusKeyword: string, title: string, metaDescription: string, metaKeywords: string) {
  const results = {
    score: 0,
    checks: [] as {
      name: string;
      passed: boolean;
      status: 'success' | 'warning' | 'error';
      message: string;
      icon: any;
      current: number | string;
      target: string;
    }[],
  };

  if (!focusKeyword) {
    results.checks.push({
      name: 'Focus Keyword',
      passed: false,
      status: 'error',
      message: 'Enter a focus keyword for SEO analysis',
      icon: AlertTriangle,
      current: '—',
      target: 'Enter keyword',
    });
    return results;
  }

  const html = parseHtml(content);
  const textContent = html.textContent || '';
  const wordCount = textContent.split(/\s+/).filter(w => w.length > 0).length;
  const readingStats = readingTime(textContent);
  const keywordCount = (textContent.toLowerCase().match(new RegExp(focusKeyword.toLowerCase(), 'g')) || []).length;
  const density = wordCount > 0 ? (keywordCount / wordCount) * 100 : 0;

  const keywordInTitle = title.toLowerCase().includes(focusKeyword.toLowerCase());
  results.checks.push({
    name: 'Keyword in Title',
    passed: keywordInTitle,
    status: keywordInTitle ? 'success' : 'error',
    message: keywordInTitle ? 'Keyword found in title' : 'Add keyword to title',
    icon: keywordInTitle ? Check : X,
    current: keywordInTitle ? 'Found' : 'Not found',
    target: 'Must include keyword',
  });
  if (keywordInTitle) results.score += 15;

  const keywordInMeta = metaDescription?.toLowerCase().includes(focusKeyword.toLowerCase()) || false;
  results.checks.push({
    name: 'Keyword in Meta Description',
    passed: keywordInMeta,
    status: keywordInMeta ? 'success' : 'error',
    message: keywordInMeta ? 'Keyword found in meta description' : 'Add keyword to meta description',
    icon: keywordInMeta ? Check : X,
    current: keywordInMeta ? 'Found' : 'Not found',
    target: 'Must include keyword',
  });
  if (keywordInMeta) results.score += 15;

  const titleLength = title.length;
  const titleStatus = titleLength >= 30 && titleLength <= 60 ? 'success' : titleLength > 60 ? 'error' : 'warning';
  results.checks.push({
    name: 'Title Length',
    passed: titleStatus === 'success',
    status: titleStatus,
    message: titleStatus === 'success' ? `${titleLength} characters (optimal)` :
             titleLength > 60 ? `${titleLength} characters (too long)` : `${titleLength} characters (too short)`,
    icon: titleStatus === 'success' ? Check : titleStatus === 'warning' ? CircleAlert : X,
    current: `${titleLength} chars`,
    target: '30-60 characters',
  });
  if (titleStatus === 'success') results.score += 10;

  const metaLength = metaDescription?.length || 0;
  const metaStatus = metaLength >= 120 && metaLength <= 160 ? 'success' : metaLength > 160 ? 'error' : 'warning';
  results.checks.push({
    name: 'Meta Description Length',
    passed: metaStatus === 'success',
    status: metaStatus,
    message: metaStatus === 'success' ? `${metaLength} characters (optimal)` :
             metaLength > 160 ? `${metaLength} characters (too long)` : `${metaLength} characters (too short)`,
    icon: metaStatus === 'success' ? Check : metaStatus === 'warning' ? CircleAlert : X,
    current: `${metaLength} chars`,
    target: '120-160 characters',
  });
  if (metaStatus === 'success') results.score += 10;

  const contentStatus = wordCount >= 600 ? 'success' : 'warning';
  results.checks.push({
    name: 'Content Length',
    passed: contentStatus === 'success',
    status: contentStatus,
    message: contentStatus === 'success' ? `${wordCount} words (good)` : `${wordCount} words (add more content)`,
    icon: contentStatus === 'success' ? Check : CircleAlert,
    current: `${wordCount} words`,
    target: '600+ words',
  });
  if (contentStatus === 'success') results.score += 15;

  const densityStatus = density >= 1 && density <= 3 ? 'success' : density > 3 ? 'error' : 'warning';
  results.checks.push({
    name: 'Keyword Density',
    passed: densityStatus === 'success',
    status: densityStatus,
    message: densityStatus === 'success' ? `${density.toFixed(1)}% (optimal)` :
             density > 3 ? `${density.toFixed(1)}% (too high)` : `${density.toFixed(1)}% (too low)`,
    icon: densityStatus === 'success' ? Check : densityStatus === 'warning' ? CircleAlert : X,
    current: `${density.toFixed(1)}%`,
    target: '1-3%',
  });
  if (densityStatus === 'success') results.score += 15;

  const countStatus = keywordCount >= 3 && keywordCount <= 5 ? 'success' : keywordCount > 5 ? 'error' : 'warning';
  results.checks.push({
    name: 'Keyword Count',
    passed: countStatus === 'success',
    status: countStatus,
    message: countStatus === 'success' ? `${keywordCount} times (optimal)` :
             keywordCount > 5 ? `${keywordCount} times (too many)` : `${keywordCount} times (too few)`,
    icon: countStatus === 'success' ? Check : countStatus === 'warning' ? CircleAlert : X,
    current: `${keywordCount} times`,
    target: '3-5 times',
  });
  if (countStatus === 'success') results.score += 15;

  const h1s = html.querySelectorAll('h1');
  const h2s = html.querySelectorAll('h2');
  const keywordInH1 = h1s.some(h => h.textContent?.toLowerCase().includes(focusKeyword.toLowerCase()));
  const keywordInH2 = h2s.some(h => h.textContent?.toLowerCase().includes(focusKeyword.toLowerCase()));
  const headingStatus = keywordInH1 || keywordInH2 ? 'success' : 'warning';
  results.checks.push({
    name: 'Keyword in Headings',
    passed: headingStatus === 'success',
    status: headingStatus,
    message: headingStatus === 'success' ? 'Keyword in H1/H2' : 'Add keyword to H1 or H2',
    icon: headingStatus === 'success' ? Check : CircleAlert,
    current: headingStatus === 'success' ? 'Found' : 'Not found',
    target: 'H1 or H2 with keyword',
  });
  if (headingStatus === 'success') results.score += 10;

  const images = html.querySelectorAll('img');
  const imagesWithAlt = images.filter(img => img.getAttribute('alt') && img.getAttribute('alt')?.trim() !== '');
  const altStatus = images.length === 0 || imagesWithAlt.length === images.length ? 'success' : 'warning';
  results.checks.push({
    name: 'Image Alt Text',
    passed: altStatus === 'success',
    status: altStatus,
    message: altStatus === 'success' ? `${imagesWithAlt.length}/${images.length} have alt text` : `${images.length - imagesWithAlt.length} images missing alt text`,
    icon: altStatus === 'success' ? Check : CircleAlert,
    current: `${imagesWithAlt.length}/${images.length}`,
    target: 'All images need alt text',
  });
  if (altStatus === 'success' && images.length > 0) results.score += 5;

  const readTimeMinutes = Math.ceil(readingStats.minutes);
  const readStatus = readTimeMinutes >= 3 ? 'success' : 'warning';
  results.checks.push({
    name: 'Reading Time',
    passed: readStatus === 'success',
    status: readStatus,
    message: readStatus === 'success' ? `${readTimeMinutes} min read (good)` : `${readTimeMinutes} min read (too short)`,
    icon: readStatus === 'success' ? Check : CircleAlert,
    current: `${readTimeMinutes} min`,
    target: '3+ minutes',
  });
  if (readStatus === 'success') results.score += 5;

  const links = html.querySelectorAll('a');
  const linkStatus = links.length > 0 ? 'success' : 'warning';
  results.checks.push({
    name: 'Links',
    passed: linkStatus === 'success',
    status: linkStatus,
    message: linkStatus === 'success' ? `${links.length} links found` : 'Add internal or external links',
    icon: linkStatus === 'success' ? Check : CircleAlert,
    current: `${links.length} links`,
    target: '1+ links',
  });
  if (linkStatus === 'success') results.score += 5;

  const uls = html.querySelectorAll('ul');
  const ols = html.querySelectorAll('ol');
  const listStatus = uls.length > 0 || ols.length > 0 ? 'success' : 'warning';
  results.checks.push({
    name: 'Lists',
    passed: listStatus === 'success',
    status: listStatus,
    message: listStatus === 'success' ? `${uls.length + ols.length} lists found` : 'Add bullet or numbered lists',
    icon: listStatus === 'success' ? Check : CircleAlert,
    current: `${uls.length + ols.length} lists`,
    target: '1+ lists',
  });
  if (listStatus === 'success') results.score += 5;

  const kwStatus = metaKeywords && metaKeywords.length > 0 ? 'success' : 'warning';
  results.checks.push({
    name: 'Meta Keywords',
    passed: kwStatus === 'success',
    status: kwStatus,
    message: kwStatus === 'success' ? 'Meta keywords added' : 'Add meta keywords',
    icon: kwStatus === 'success' ? Check : CircleAlert,
    current: kwStatus === 'success' ? 'Added' : 'Not added',
    target: 'Add keywords',
  });
  if (kwStatus === 'success') results.score += 5;

  return results;
}

// ============================================================
// INTERFACES
// ============================================================
interface Category {
  id: number;
  name: string;
  slug: string;
  type: 'deals' | 'articles' | 'both';
}

interface Author {
  id: number;
  name: string;
  picture: string | null;
}

// ============================================================
// COMPONENT
// ============================================================
export default function EditDealPage() {
  const router = useRouter();
  const params = useParams();
  const id = params?.id as string;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const isEditorReady = useIsBrowser(); // CKEditor cannot run on the server
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  const [focusKeyword, setFocusKeyword] = useState('');
  const [activeTab, setActiveTab] = useState<'seo' | 'settings' | 'meta'>('seo');
  const [coverImagePreview, setCoverImagePreview] = useState<string | null>(null);
  const [coverImageFile, setCoverImageFile] = useState<File | null>(null);
  const [removeExistingImage, setRemoveExistingImage] = useState(false);

  // Allow predefined payout labels or a fully custom label.
  const [isCustomPayName, setIsCustomPayName] = useState(false);
  const [customPayName, setCustomPayName] = useState('');

  // ✅ NEW: Preview toggle
  const [showPreview, setShowPreview] = useState(false);

  // ✅ Media Library States
  const [isMediaModalOpen, setIsMediaModalOpen] = useState(false);
  const [mediaImages, setMediaImages] = useState<string[]>([]);
  const [loadingImages, setLoadingImages] = useState(false);
  const [mediaInsertType, setMediaInsertType] = useState<'cover' | 'content'>('cover');

  const editorRef = useRef<any>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [authors, setAuthors] = useState<Author[]>([]);
  const [filterLoading, setFilterLoading] = useState(true);

  // Stays null while the database has no such columns: nothing is shown or sent
  const [terms, setTerms] = useState<TermsValues | null>(null);
  // Stays null while the database has no reward columns: nothing is shown or sent
  const [reward, setReward] = useState<RewardValues | null>(null);
  // Stays null while the database has no "How it works" and FAQ columns: nothing is shown or sent
  const [guide, setGuide] = useState<GuideValues | null>(null);
  const canPublish = useAdmin().can('content.publish');

  const [formData, setFormData] = useState({
    id: '',
    title: '',
    slug: '',
    content: '',
    offer_link: '',
    category_id: '',
    author_id: '',
    payout_amount: '',
    pay_name: '',
    brand_name: '',
    rating: '',
    withdraw_method: '',
    country: [] as string[],
    verified_date: '',
    meta_title: '',
    meta_description: '',
    meta_keywords: '',
    is_active: true,
    is_boosted: false,
    cover_image: '',
  });

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ message, type });
  };

  const generateSlug = (title: string) =>
    title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

  const openMediaLibrary = async (type: 'cover' | 'content') => {
    setMediaInsertType(type);
    setIsMediaModalOpen(true);
    setLoadingImages(true);
    try {
      const res = await fetch('/api/admin/media?folder=deals');
      if (!res.ok) throw new Error('Failed to fetch images');

      const data = await res.json();
      setMediaImages(data.images || []);
    } catch (err) {
      console.error('Error fetching media:', err);
      showToast('Failed to load media library', 'error');
      setMediaImages([]);
    } finally {
      setLoadingImages(false);
    }
  };

  const handleDeleteImage = async (e: React.MouseEvent, url: string) => {
    e.stopPropagation();
    if (!confirm('Are you sure you want to delete this image permanently?')) return;

    try {
      const res = await fetch(`/api/admin/media/delete?url=${encodeURIComponent(url)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error(`Server returned ${res.status}`);

      const data = await res.json();
      if (data.success) {
        setMediaImages((prev) => prev.filter((img) => img !== url));
        showToast('Image deleted successfully', 'success');
      }
    } catch (err: any) {
      console.error('Delete error:', err);
      showToast('Failed to delete image', 'error');
    }
  };

  useEffect(() => {
    (async () => {
      try {
        setFilterLoading(true);
        const catRes = await fetch('/api/admin/categories');
        if (catRes.ok) {
          const catData = await catRes.json();
          const filtered = (catData.categories || []).filter(
            (cat: any) => cat.for_deals === 1
          );
          setCategories(filtered);
        }
        const authRes = await fetch('/api/admin/authors');
        if (authRes.ok) {
          const authData = await authRes.json();
          setAuthors(authData.authors || []);
        }
      } catch (error) {
        console.error('Error fetching filter options:', error);
      } finally {
        setFilterLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    const fetchDeal = async () => {
      if (!id) return;
      setLoading(true);
      try {
        const res = await fetch(`/api/admin/deals/edit?id=${id}`, { cache: 'no-store' });
        if (!res.ok) {
          const errorData = await res.json();
          throw new Error(errorData.error || 'Failed to fetch deal');
        }
        const data = await res.json();
        const deal = data.deal;
        if (!deal) throw new Error('Deal not found');
        setTerms(termsFrom(deal));
        setReward(rewardFrom(deal));
        setGuide(guideFrom(deal));

        setFormData({
          id: String(deal.id),
          title: deal.title || '',
          slug: deal.slug || '',
          content: deal.content || '',
          offer_link: deal.offer_link || '',
          category_id: String(deal.category_id || ''),
          author_id: String(deal.author_id || ''),
          payout_amount: deal.payout_amount || '',
          pay_name: deal.pay_name || '',
          brand_name: deal.brand_name || '',
          rating: deal.rating || '',
          withdraw_method: deal.withdraw_method || '',
          country: deal.country ? deal.country.split(',') : [],
          verified_date: deal.verified_date ? deal.verified_date.split('T')[0] : '',
          meta_title: deal.meta_title || '',
          meta_description: deal.meta_description || '',
          meta_keywords: deal.meta_keywords || '',
          is_active: deal.is_active === 1 || deal.is_active === true,
          is_boosted: deal.is_boosted === 1 || deal.is_boosted === true,
          cover_image: deal.cover_image || '',
        });

        // Preserve existing custom labels when editing older deals.
        const existingPayName = deal.pay_name || '';
        const isPredefinedPayName = PAY_NAME_OPTIONS.includes(existingPayName);
        setIsCustomPayName(Boolean(existingPayName) && !isPredefinedPayName);
        setCustomPayName(!isPredefinedPayName ? existingPayName : '');

        if (deal.cover_image) setCoverImagePreview(deal.cover_image);

        if (deal.meta_keywords) {
          const keywords = deal.meta_keywords.split(',').map((k: string) => k.trim());
          if (keywords.length > 0) setFocusKeyword(keywords[0]);
        }
      } catch (error: any) {
        showToast(safeMessage(error, 'Failed to load deal'), 'error');
      } finally {
        setLoading(false);
      }
    };
    fetchDeal();
  }, [id]);

  const seoResults: any = useMemo(
    () => (focusKeyword ? analyzeSEO(
        formData.content,
        focusKeyword,
        formData.meta_title || formData.title,
        formData.meta_description,
        formData.meta_keywords
      ) : null),
    [formData.content, formData.title, formData.meta_title, formData.meta_description, formData.meta_keywords, focusKeyword]
  );

  const editorConfig = {
    licenseKey: 'GPL',
    plugins: [
      Essentials, Bold, Italic, Underline, Strikethrough, Heading, List, BlockQuote,
      CKLink, CKImage, ImageToolbar, ImageCaption, ImageStyle, ImageInsert,
      CustomUploadAdapterPlugin, Table, TableToolbar, Alignment, Undo, RemoveFormat, Paragraph,
    ],
    toolbar: {
      items: [
        'heading', '|',
        'bold', 'italic', 'underline', 'strikethrough', '|',
        'bulletedList', 'numberedList', '|',
        'blockQuote', 'link', '|',
        'insertImage', 'insertTable', '|',
        'alignment', '|',
        'undo', 'redo', '|',
        'removeFormat',
      ],
    },
    heading: {
      options: [
        { model: 'paragraph', title: 'Paragraph', class: 'ck-heading_paragraph' },
        { model: 'heading1', view: 'h1', title: 'Heading 1', class: 'ck-heading_heading1' },
        { model: 'heading2', view: 'h2', title: 'Heading 2', class: 'ck-heading_heading2' },
        { model: 'heading3', view: 'h3', title: 'Heading 3', class: 'ck-heading_heading3' },
        { model: 'heading4', view: 'h4', title: 'Heading 4', class: 'ck-heading_heading4' },
      ] as any,
    },
    alignment: { options: ['left', 'center', 'right', 'justify'] as any },
    image: { toolbar: ['imageStyle:block', 'imageStyle:side', '|', 'imageTextAlternative'] },
    table: { contentToolbar: ['tableColumn', 'tableRow', 'mergeTableCells'] },
    placeholder: 'Write your deal content here...',
  };

  const handleCoverImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) { showToast('Please upload an image file', 'error'); return; }
    if (file.size > 5 * 1024 * 1024) { showToast('Image too large. Max 5MB allowed', 'error'); return; }

    setCoverImageFile(file);
    setRemoveExistingImage(false);
    const reader = new FileReader();
    reader.onloadend = () => setCoverImagePreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const removeCoverImage = () => {
    if (formData.cover_image) setRemoveExistingImage(true);
    setCoverImagePreview(null);
    setCoverImageFile(null);
  };

  const uploadCoverImage = async (): Promise<string | null> => {
    if (!coverImageFile) return null;
    try {
      const uploadFormData = new FormData();
      uploadFormData.append('file', coverImageFile);
      uploadFormData.append('type', 'deals');

      const res = await fetch('/api/admin/upload', { method: 'POST', body: uploadFormData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      return data.url;
    } catch (error) {
      showToast('Failed to upload cover image', 'error');
      return null;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);

    const missing = [!formData.title && 'Title', !formData.slug && 'Slug', !formData.offer_link && 'Deal link', !formData.content && 'Content'].filter(Boolean);
    if (missing.length > 0) {
      showToast(`Please fill in: ${missing.join(', ')}`, 'error');
      setSaving(false);
      return;
    }
    const guideIssue = guide ? guideProblem(guide) : null;
    if (guideIssue) {
      showToast(guideIssue, 'error');
      setSaving(false);
      return;
    }
    const rewardIssue = reward ? rewardProblem(reward, 'deals') : null;
    if (rewardIssue) {
      showToast(rewardIssue, 'error');
      setSaving(false);
      return;
    }
    if (!formData.category_id) {
      showToast('Please select a category', 'error'); setSaving(false); return;
    }
    if (!formData.author_id) {
      showToast('Please select an author', 'error'); setSaving(false); return;
    }

    // ✅ NEW: Empty content sanity check
    const plainText = formData.content.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, '').trim();
    if (!plainText) {
      showToast('Content is empty — write the deal before saving.', 'error');
      setSaving(false);
      return;
    }

    try {
      let coverImageUrl = formData.cover_image;
      if (removeExistingImage && !coverImageFile) coverImageUrl = '';
      if (coverImageFile) {
        const uploaded = await uploadCoverImage();
        if (uploaded) coverImageUrl = uploaded;
      }

      const submitData = new FormData();
      submitData.append('id', formData.id);
      submitData.append('title', formData.title);
      submitData.append('slug', formData.slug);
      submitData.append('content', formData.content);
      submitData.append('offer_link', formData.offer_link);
      submitData.append('category_id', String(formData.category_id));
      submitData.append('author_id', String(formData.author_id));
      submitData.append('payout_amount', formData.payout_amount || '');
      submitData.append(
        'pay_name',
        isCustomPayName ? customPayName.trim() : (formData.pay_name || '')
      );
      submitData.append('brand_name', formData.brand_name || '');
      submitData.append('rating', formData.rating || '');
      submitData.append('withdraw_method', formData.withdraw_method || '');
      submitData.append('country', formData.country.join(','));
      submitData.append('verified_date', formData.verified_date || '');
      submitData.append('meta_title', formData.meta_title || '');
      submitData.append('meta_description', formData.meta_description || '');
      submitData.append('meta_keywords', formData.meta_keywords || '');
      submitData.append('is_active', String(formData.is_active));
      submitData.append('is_boosted', String(formData.is_boosted));
      submitData.append('cover_image', coverImageUrl);
      submitData.append('remove_image', String(removeExistingImage));

      if (terms) ITEM_FIELDS.forEach((name) => submitData.append(name, terms[name]));
      if (reward) appendReward(submitData, reward, 'deals', formData.country);
      if (guide) Object.entries(guideToForm(guide)).forEach(([name, text]) => submitData.append(name, text));

      const res = await fetch('/api/admin/deals/edit', { method: 'PUT', body: submitData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update deal');

      showToast('Deal updated successfully!', 'success');
      setTimeout(() => router.push('/admin/deals'), 3000);
    } catch (err: any) {
      showToast(safeMessage(err, 'Error updating deal'), 'error');
    } finally {
      setSaving(false);
    }
  };

  // ✅ NEW: Ctrl+S shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        if (!saving) handleSubmit(e as any);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData, saving, isCustomPayName, customPayName]);

  const getStatusColor = (status: string) => status === 'success' ? 'text-emerald-400 border-emerald-500/20 bg-emerald-500/5' : status === 'warning' ? 'text-amber-400 border-amber-500/20 bg-amber-500/5' : 'text-rose-400 border-rose-500/20 bg-rose-500/5';
  const getScoreColor = (score: number) => score >= 80 ? 'text-emerald-400' : score >= 50 ? 'text-amber-400' : 'text-rose-400';
  const getScoreBg = (score: number) => score >= 80 ? 'bg-emerald-500' : score >= 50 ? 'bg-amber-500' : 'bg-rose-500';
  const getScoreLabel = (score: number) => score >= 80 ? 'Excellent' : score >= 60 ? 'Good' : score >= 40 ? 'Needs Improvement' : 'Poor';
  const getStatusIcon = (status: string) => status === 'success' ? <CircleCheck size={16} className="text-emerald-400 shrink-0" /> : status === 'warning' ? <CircleAlert size={16} className="text-amber-400 shrink-0" /> : <Circle size={16} className="text-rose-400 shrink-0" />;

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 size={32} className="animate-spin text-yellow" />
        <span className="ml-3 text-slate-500 dark:text-white/40">Loading deal...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4 sm:p-6">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/admin/deals" className="p-2 text-slate-500 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition-colors">
            <ArrowLeft size={20} />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <Edit size={24} className="text-yellow" />
              Edit Deal
            </h1>
            <p className="text-sm text-slate-500 dark:text-white/50 mt-1">
              Edit deal with real-time SEO optimization
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPreview(!showPreview)}
            className="flex items-center gap-2 px-4 py-2.5 bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-white text-sm font-bold hover:bg-slate-300 dark:hover:bg-white/20 transition-colors"
          >
            {showPreview ? <EyeOff size={16} /> : <Eye size={16} />}
            {showPreview ? 'Edit' : 'Preview'}
          </button>
          <button onClick={handleSubmit} disabled={saving} className="flex items-center gap-2 px-6 py-2.5 bg-yellow text-slate-950 text-sm font-bold hover:bg-yellow/90 transition-colors disabled:opacity-50">
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            {saving ? 'Saving...' : 'Update Deal'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <FormSection title="Basics" help="The title, the address of the page, where it leads, and who wrote it.">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/40 mb-1.5">Title *</label>
                <input
                  type="text" required value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value, slug: formData.slug || generateSlug(e.target.value), meta_title: formData.meta_title || e.target.value })}
                  placeholder="Enter deal title..."
                  className="w-full px-4 py-2.5 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-sm focus:border-yellow focus:ring-1 focus:ring-yellow transition-colors"
                />
                <div className="mt-1 text-xs text-slate-400 dark:text-white/30">{formData.title.length}/255 characters</div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/40 mb-1.5">Slug *</label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <span className="text-slate-500 dark:text-white/30 text-sm shrink-0 hidden sm:block">/deals/</span>
                  <input
                    type="text" required value={formData.slug}
                    onChange={(e) => setFormData({ ...formData, slug: e.target.value })}
                    placeholder="deal-url-slug"
                    className="flex-1 px-4 py-2.5 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-sm focus:border-yellow focus:ring-1 focus:ring-yellow transition-colors"
                  />
                  <button type="button" onClick={() => setFormData({ ...formData, slug: generateSlug(formData.title) })} className="px-4 py-2.5 text-sm text-slate-500 hover:text-slate-700 dark:hover:text-white border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors whitespace-nowrap">
                    Generate
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/40 mb-1.5">Deal Link *</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <LinkIcon size={16} />
                  </div>
                  <input
                    type="url" required value={formData.offer_link}
                    onChange={(e) => setFormData({ ...formData, offer_link: e.target.value })}
                    placeholder="https://example.com/deal"
                    className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-sm focus:border-yellow focus:ring-1 focus:ring-yellow transition-colors"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/40 mb-1.5 flex items-center gap-2">
                    <FolderOpen size={14} /> Category *
                  </label>
                  <select
                    value={formData.category_id} onChange={(e) => setFormData({ ...formData, category_id: e.target.value })}
                    className="w-full px-4 py-2.5 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-sm focus:border-yellow focus:ring-1 focus:ring-yellow transition-colors" required
                  >
                    <option value="">Select a category...</option>
                    {filterLoading ? <option value="" disabled>Loading categories...</option> : categories.length === 0 ? <option value="" disabled>No categories available</option> : categories.map((cat) => (
                      <option key={cat.id} value={String(cat.id)}>{cat.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/40 mb-1.5 flex items-center gap-2">
                    <Users size={14} /> Author *
                  </label>
                  <select
                    value={formData.author_id} onChange={(e) => setFormData({ ...formData, author_id: e.target.value })}
                    className="w-full px-4 py-2.5 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-sm focus:border-yellow focus:ring-1 focus:ring-yellow transition-colors" required
                  >
                    <option value="">Select an author...</option>
                    {filterLoading ? <option value="" disabled>Loading authors...</option> : authors.length === 0 ? <option value="" disabled>No authors available</option> : authors.map((author) => (
                      <option key={author.id} value={String(author.id)}>{author.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/40 mb-1.5">Brand Name</label>
                <input
                  type="text" value={formData.brand_name}
                  onChange={(e) => setFormData({ ...formData, brand_name: e.target.value })}
                  placeholder="e.g. Nike, Swagbucks, PayPal"
                  className="w-full px-4 py-2.5 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-sm focus:border-yellow focus:ring-1 focus:ring-yellow transition-colors"
                />
              </div>
          </FormSection>

          <FormSection title="Reward" help="What the visitor gets. The structured reward builds the headline; the old payout text below is shown only while it is empty.">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/40">Payout Label</label>
                    <button
                      type="button"
                      onClick={() => {
                        if (isCustomPayName && !PAY_NAME_OPTIONS.includes(formData.pay_name)) {
                          setFormData({ ...formData, pay_name: '' });
                        }
                        setIsCustomPayName((current) => !current);
                      }}
                      className="text-xs font-semibold text-yellow hover:underline transition-colors"
                    >
                      {isCustomPayName ? '← Select from options' : '+ Write manually'}
                    </button>
                  </div>

                  {isCustomPayName ? (
                    <input
                      type="text"
                      value={customPayName}
                      onChange={(e) => setCustomPayName(e.target.value)}
                      placeholder="Enter custom payout label..."
                      className="w-full px-4 py-2.5 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-sm focus:border-yellow focus:ring-1 focus:ring-yellow transition-colors"
                    />
                  ) : (
                    <select
                      value={formData.pay_name} onChange={(e) => setFormData({ ...formData, pay_name: e.target.value })}
                      className="w-full px-4 py-2.5 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-sm focus:border-yellow focus:ring-1 focus:ring-yellow transition-colors"
                    >
                      <option value="">Select label...</option>
                      {PAY_NAME_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/40 mb-1.5">Payout Amount</label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <DollarSign size={16} />
                    </div>
                    <input
                      type="text" value={formData.payout_amount}
                      onChange={(e) => setFormData({ ...formData, payout_amount: e.target.value })}
                      placeholder="$5 - $50"
                      className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-sm focus:border-yellow focus:ring-1 focus:ring-yellow transition-colors"
                    />
                  </div>
                </div>
              </div>

              {reward && <RewardBlock values={reward} onChange={setReward} table="deals" />}
          </FormSection>

          <FormSection title="Terms and checking" help="The main condition, the terms you checked, and when. Only real, checked facts.">
              {reward && <ConditionField values={reward} onChange={setReward} />}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/40 mb-1.5">Rating (1.0 - 5.0)</label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Star size={16} />
                    </div>
                    <input
                      type="number" step="0.1" min="0" max="5" value={formData.rating}
                      onChange={(e) => setFormData({ ...formData, rating: e.target.value })}
                      placeholder="4.5"
                      className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-sm focus:border-yellow focus:ring-1 focus:ring-yellow transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/40 mb-1.5">Verified Date</label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Calendar size={16} />
                    </div>
                    <input
                      type="date" value={formData.verified_date}
                      onChange={(e) => setFormData({ ...formData, verified_date: e.target.value })}
                      className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-sm focus:border-yellow focus:ring-1 focus:ring-yellow transition-colors"
                    />
                  </div>
                </div>
              </div>

              {terms && <ItemTermsFields values={terms} onChange={setTerms} />}
          </FormSection>

          <FormSection title="Who and where" help="Who can get it and in which countries. No country chosen means global.">
              {reward && <AudienceField values={reward} onChange={setReward} />}

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/40 mb-1.5">Available Countries</label>
                <CountrySelect
                  value={formData.country}
                  onChange={(newCountries) => setFormData({ ...formData, country: newCountries })}
                />
                <p className="mt-1 text-xs text-slate-400 dark:text-white/30">
                  Select one or multiple countries where this deal is available.
                </p>
              </div>
          </FormSection>

          <FormSection title="Payment and delivery" help="How the visitor can pay or fund the account, and how the reward arrives.">
              {reward && <PaymentBlock values={reward} onChange={setReward} />}

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/40 mb-1.5">Redemption Methods</label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                    <CreditCard size={16} />
                  </div>
                  <input
                    type="text" value={formData.withdraw_method}
                    onChange={(e) => setFormData({ ...formData, withdraw_method: e.target.value })}
                    placeholder="PayPal, Gift Cards, Coupon"
                    className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-sm focus:border-yellow focus:ring-1 focus:ring-yellow transition-colors"
                  />
                </div>
              </div>
          </FormSection>

          <FormSection title="Media" help="The cover image shown on the card and at the top of the page.">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/40 mb-1.5">Cover Image</label>
                <div className="flex flex-col items-center justify-center w-full">
                  {coverImagePreview ? (
                    <div className="relative w-full">
                      <div className="relative w-full aspect-video max-h-[300px] border border-slate-200 dark:border-white/10 overflow-hidden">
                        <Image src={coverImagePreview} alt="Cover preview" fill className="object-cover" />
                      </div>
                      <button type="button" onClick={removeCoverImage} className="absolute top-2 right-2 p-1.5 bg-rose-500/90 hover:bg-rose-600 text-white transition-colors">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ) : (
                    <div className="w-full flex flex-col gap-3">
                      <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-slate-300 dark:border-white/20 cursor-pointer hover:border-yellow/50 transition-colors bg-slate-50 dark:bg-white/5">
                        <div className="flex flex-col items-center justify-center pt-5 pb-6">
                          <Upload size={32} className="text-slate-400 dark:text-white/30 mb-2" />
                          <p className="mb-2 text-sm text-slate-500 dark:text-white/40"><span className="font-semibold">Click to upload</span></p>
                          <p className="text-xs text-slate-400 dark:text-white/30">Auto-compressed to WebP</p>
                        </div>
                        <input type="file" accept="image/*" onChange={handleCoverImageUpload} className="hidden" />
                      </label>

                      <button
                        type="button" onClick={() => openMediaLibrary('cover')}
                        className="w-full py-2.5 bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-white font-bold text-sm hover:bg-slate-300 dark:hover:bg-white/20 transition-colors flex items-center justify-center gap-2"
                      >
                        <ImageIcon size={16} />
                        Browse Cover Image
                      </button>
                    </div>
                  )}
                </div>
              </div>
          </FormSection>

          <div className="bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 p-4 sm:p-6">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-4">Content *</h2>

            <div className="mb-4">
              <button
                type="button"
                onClick={() => openMediaLibrary('content')}
                className="px-4 py-2 bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-white text-sm font-bold border border-slate-200 dark:border-white/10 hover:bg-slate-200 dark:hover:bg-white/10 transition-colors flex items-center gap-2"
              >
                <ImageIcon size={16} />
                Insert Image from Library
              </button>
            </div>

            {!showPreview ? (
              <div className="border border-slate-200 dark:border-white/10 overflow-hidden min-h-[400px]">
                {isEditorReady ? (
                  <CKEditor
                    editor={ClassicEditor} config={editorConfig} data={formData.content}
                    onReady={(editor: any) => { editorRef.current = editor; }}
                    onChange={(_event: any, editor: any) => {
                      const data = editor.getData();
                      setFormData((prev) => ({ ...prev, content: data }));
                    }}
                  />
                ) : (
                  <div className="h-[400px] bg-slate-100 dark:bg-white/5 flex items-center justify-center text-slate-400">
                    <Loader2 size={24} className="animate-spin text-yellow mr-2" />
                    Loading editor...
                  </div>
                )}
              </div>
            ) : (
              <div className="border border-slate-200 dark:border-white/10 min-h-[400px] p-4 sm:p-6 bg-white dark:bg-slate-950">
                {formData.content ? (
                  <div className="article-body-custom">
                    {parse(formData.content)}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center h-full text-slate-400 py-16">
                    <Gift size={48} className="mb-3 opacity-30" />
                    <p className="text-sm">No content yet — switch back to Edit and write the deal.</p>
                  </div>
                )}
              </div>
            )}
          </div>

          {guide && <HowItWorksSection values={guide} onChange={setGuide} />}
          {guide && <FaqSection values={guide} onChange={setGuide} />}
        </div>

        <div className="lg:col-span-1 space-y-6 lg:sticky lg:top-4 lg:self-start lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
          <ItemPreview
            section="deals"
            reward={reward}
            input={{
              title: formData.title, slug: formData.slug, content: formData.content, brand_name: formData.brand_name,
              pay_name: isCustomPayName ? customPayName.trim() : formData.pay_name, payout_amount: formData.payout_amount, country: formData.country,
              cover_image: coverImagePreview, is_boosted: formData.is_boosted && canPublish, verified_date: formData.verified_date,
              category_name: categories.find((c) => String(c.id) === String(formData.category_id))?.name ?? null,
              expires_at: terms?.expires_at, last_checked_at: terms?.last_checked_at,
            }}
          />

          <div className="flex sm:hidden gap-1 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 p-1">
            <button onClick={() => setActiveTab('seo')} className={`flex-1 py-2 text-xs font-bold transition-colors ${activeTab === 'seo' ? 'bg-yellow text-slate-950' : 'text-slate-500 dark:text-white/40'}`}>SEO</button>
{canPublish && (
            <button onClick={() => setActiveTab('settings')} className={`flex-1 py-2 text-xs font-bold transition-colors ${activeTab === 'settings' ? 'bg-yellow text-slate-950' : 'text-slate-500 dark:text-white/40'}`}>Settings</button>
)}
            <button onClick={() => setActiveTab('meta')} className={`flex-1 py-2 text-xs font-bold transition-colors ${activeTab === 'meta' ? 'bg-yellow text-slate-950' : 'text-slate-500 dark:text-white/40'}`}>Meta</button>
          </div>

          <div className={`bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 p-4 sm:p-6 ${activeTab === 'seo' ? 'block' : 'hidden sm:block'}`}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <TrendingUp size={18} className="text-yellow" /> SEO Analysis
              </h2>
              {seoResults && (
                <div className="text-right">
                  <span className={`text-2xl font-bold ${getScoreColor(seoResults.score)}`}>{seoResults.score}/100</span>
                  <div className={`text-xs font-medium ${getScoreColor(seoResults.score)}`}>{getScoreLabel(seoResults.score)}</div>
                </div>
              )}
            </div>

            <div className="mb-4">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/40 mb-1.5">Focus Keyword</label>
              <div className="relative">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input type="text" value={focusKeyword} onChange={(e) => setFocusKeyword(e.target.value)} placeholder="Enter focus keyword..." className="w-full pl-10 pr-4 py-2.5 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-sm focus:border-yellow focus:ring-1 focus:ring-yellow transition-colors" />
              </div>
            </div>

            {seoResults ? (
              <div className="space-y-2 max-h-[400px] overflow-y-auto pr-1">
                {seoResults.checks.map((check: any, index: number) => (
                  <div key={index} className={`flex items-start gap-2 p-2 text-sm border ${getStatusColor(check.status)}`}>
                    {getStatusIcon(check.status)}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium">{check.name}</span>
                        <span className="text-[10px] font-mono opacity-70">{check.current}</span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <span className="text-[10px] opacity-80">{check.message}</span>
                        <span className="text-[9px] opacity-50">{check.target}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-sm text-slate-400 dark:text-white/30 text-center py-8">
                <TrendingUp size={48} className="mx-auto mb-3 opacity-30" />
                <p className="font-medium">Enter a focus keyword</p>
                <p className="text-xs mt-1">Get real-time SEO analysis and score</p>
              </div>
            )}

            {seoResults && (
              <div className="mt-4">
                <div className="w-full bg-slate-200 dark:bg-white/10 h-2">
                  <div className={`h-2 transition-all duration-500 ${getScoreBg(seoResults.score)}`} style={{ width: `${seoResults.score}%` }} />
                </div>
                <div className="mt-1 flex justify-between text-xs">
                  <span className="text-slate-400 dark:text-white/30">0</span>
                  <span className={`font-medium ${getScoreColor(seoResults.score)}`}>{getScoreLabel(seoResults.score)}</span>
                  <span className="text-slate-400 dark:text-white/30">100</span>
                </div>
              </div>
            )}
          </div>

          {canPublish && (
          <div className={`bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 p-4 sm:p-6 ${activeTab === 'settings' ? 'block' : 'hidden sm:block'}`}>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-4">Publish Settings</h2>
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-white/70 cursor-pointer">
                <input type="checkbox" checked={formData.is_active} onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })} className="w-4 h-4 accent-yellow" /> Published (Active)
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-white/70 cursor-pointer">
                <input type="checkbox" checked={formData.is_boosted} onChange={(e) => setFormData({ ...formData, is_boosted: e.target.checked })} className="w-4 h-4 accent-yellow" /> <Sparkles size={14} className="text-yellow" /> Featured (Boosted)
              </label>
            </div>
          </div>
          )}

          <div className={`bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 p-4 sm:p-6 ${activeTab === 'meta' ? 'block' : 'hidden sm:block'}`}>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-4 flex items-center gap-2">
              <Tag size={18} className="text-yellow" /> Meta Tags
            </h2>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/40 mb-1.5">Meta Title</label>
                <input type="text" value={formData.meta_title} onChange={(e) => setFormData({ ...formData, meta_title: e.target.value })} placeholder="SEO title" className="w-full px-4 py-2.5 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-sm focus:border-yellow focus:ring-1 focus:ring-yellow transition-colors" />
                <div className="mt-1 text-xs text-slate-400 dark:text-white/30">{formData.meta_title.length}/150 characters</div>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/40 mb-1.5">Meta Description</label>
                <textarea value={formData.meta_description} onChange={(e) => setFormData({ ...formData, meta_description: e.target.value })} rows={2} placeholder="SEO description (120-160 chars)" className="w-full px-4 py-2.5 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-sm focus:border-yellow focus:ring-1 focus:ring-yellow transition-colors resize-y" />
                <div className="mt-1 text-xs text-slate-400 dark:text-white/30">{formData.meta_description.length}/160 characters</div>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/40 mb-1.5">Meta Keywords</label>
                <input type="text" value={formData.meta_keywords} onChange={(e) => setFormData({ ...formData, meta_keywords: e.target.value })} placeholder="keyword1, keyword2" className="w-full px-4 py-2.5 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-sm focus:border-yellow focus:ring-1 focus:ring-yellow transition-colors" />
              </div>
            </div>
          </div>

          {seoResults && (
            <div className="bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 p-4 sm:p-6 hidden sm:block">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-slate-700 dark:text-white/60">SEO Score</span>
                <div className="flex items-center gap-3">
                  <div className={`w-12 h-12 flex items-center justify-center text-xl font-bold ${getScoreColor(seoResults.score)} border-2 ${getScoreBg(seoResults.score)}/20`}>{seoResults.score}</div>
                  <span className={`text-sm font-medium ${getScoreColor(seoResults.score)}`}>{getScoreLabel(seoResults.score)}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {isMediaModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-white dark:bg-slate-950 border border-slate-200 dark:border-white/10 w-full max-w-4xl max-h-[85vh] flex flex-col shadow-2xl">
            <div className="flex items-center justify-between p-4 border-b border-slate-200 dark:border-white/10">
              <h3 className="text-lg font-bold flex items-center gap-2 text-slate-900 dark:text-white">
                <ImageIcon size={20} className="text-yellow" /> Select Image for {mediaInsertType === 'cover' ? 'Cover' : 'Content'}
              </h3>
              <button onClick={() => setIsMediaModalOpen(false)} className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800"><X size={20} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-6 min-h-[300px]">
              {loadingImages ? (
                <div className="flex flex-col items-center justify-center h-full text-slate-400">
                  <Loader2 size={32} className="animate-spin text-yellow mb-2" />
                  <p>Loading images...</p>
                </div>
              ) : mediaImages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-slate-400">
                  <ImageIcon size={48} className="mb-2 opacity-30" />
                  <p>No images in this folder yet.</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4">
                  {mediaImages.map((img) => (
                    <div
                      key={img}
                      className="group relative aspect-square border border-slate-200 dark:border-white/10 hover:border-yellow transition-colors overflow-hidden bg-slate-100 dark:bg-white/5"
                    >
                      <button
                        type="button"
                        onClick={(e) => handleDeleteImage(e, img)}
                        className="absolute top-2 left-2 z-10 p-1.5 bg-rose-500 text-white opacity-0 group-hover:opacity-100 transition-opacity hover:bg-rose-600 rounded-sm shadow-md"
                        title="Delete Image"
                      >
                        <Trash2 size={14} />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (mediaInsertType === 'cover') {
                            setFormData({ ...formData, cover_image: img });
                            setCoverImagePreview(img);
                            setRemoveExistingImage(false);
                          } else {
                            if (editorRef.current) {
                              editorRef.current.model.change((writer: any) => {
                                const imageElement = writer.createElement('imageBlock', {
                                  src: img,
                                });
                                editorRef.current.model.insertContent(
                                  imageElement,
                                  editorRef.current.model.document.selection
                                );
                              });
                            }
                          }
                          setIsMediaModalOpen(false);
                        }}
                        className="w-full h-full"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element -- admin preview: the image address can be on any host */}
                        <img src={img} alt="Media" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 pointer-events-none" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}