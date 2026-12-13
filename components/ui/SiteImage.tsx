import NextImage, { type ImageProps } from 'next/image';
import { skipsOptimizer } from '@/lib/images';

// next/image, except that uploaded WebP files are not optimized a second time (lib/images.ts)
export default function SiteImage({ unoptimized, alt, ...props }: ImageProps) {
  return <NextImage {...props} alt={alt} unoptimized={unoptimized || skipsOptimizer(props.src)} />;
}
