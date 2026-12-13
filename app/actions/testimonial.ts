'use server';

import { headers } from 'next/headers';
import { clientIp } from '@/lib/client-ip';
import pool from '@/lib/db';
import { errorKind } from '@/lib/safe-error';
import { checkBlockStatus } from '@/lib/queries';
import { revalidatePath } from 'next/cache';
import { storeImage } from '@/lib/image-upload';

export async function checkUserBlocked(device_fingerprint: string) {
  try {
    const headersList = await headers();
    const ip = clientIp(headersList);
    return await checkBlockStatus(ip, device_fingerprint);
  } catch (error) {
    console.error('Error checking block status:', errorKind(error));
    return { blocked: false };
  }
}

export async function submitTestimonial(formData: FormData) {
  try {
    const headersList = await headers();
    const ip = clientIp(headersList);

    const name = formData.get('name') as string;
    const gender = formData.get('gender') as string;
    const occupation = formData.get('occupation') as string;
    const rating = Number(formData.get('rating'));
    const message = formData.get('message') as string;
    const payoutAmount = formData.get('payoutAmount') as string;
    const payoutType = formData.get('payoutType') as string; // ← will now be a category name
    const device_fingerprint = formData.get('device_fingerprint') as string;
    const proofImage = formData.get('proofImage') as File | null;

    const blockStatus = await checkBlockStatus(ip, device_fingerprint);
    if (blockStatus.blocked) {
      return {
        success: false,
        blocked: true,
        error: 'You are blocked. Please wait.',
        remaining_seconds: blockStatus.remaining_seconds,
      };
    }

    if (!name || !gender || !occupation || !message || !payoutAmount || !payoutType) {
      return { success: false, error: 'All fields are required' };
    }

    let imagePath = null;

    if (proofImage && proofImage.size > 0) {
      const image = await storeImage(proofImage, 'testimonials', 'testimonial');
      if (!image.ok) {
        return { success: false, error: image.error };
      }

      // Full Blob URL — admin panel renders it directly; public card never shows it
      imagePath = image.url;
    }

    await pool.execute(
      `INSERT INTO comments_testimonials 
       (type, author_name, gender, occupation, content, rating, payout_amount, payout_type, image_path, ip_address, device_fingerprint, is_approved) 
       VALUES ('testimonial', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      [
        name.trim(),
        gender,
        occupation.trim(),
        message.trim(),
        rating,
        payoutAmount.trim(),
        payoutType.trim(), // ← category name, e.g. "Sign Up Bonus"
        imagePath,
        ip,
        device_fingerprint,
      ]
    );

    revalidatePath('/');

    return {
      success: true,
      message:
        'Your testimonial has been submitted successfully! It will appear after review.',
    };
  } catch (error: any) {
    // A database or storage message can quote the image address: log the kind only
    console.error('Error submitting testimonial:', errorKind(error));

    if (error.message && error.message.includes('SPAM_BLOCKED')) {
      return {
        success: false,
        blocked: true,
        error: 'You have been blocked for 24 hours due to excessive submissions.',
        remaining_seconds: 86400,
      };
    }

    return { success: false, error: 'Failed to submit testimonial. Please try again.' };
  }
}