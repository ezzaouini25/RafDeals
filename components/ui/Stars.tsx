import type { CSSProperties } from 'react';

interface StarsProps {
  // How many of the five stars are filled
  filled: number;
  // Width and height of one star in pixels
  size: number;
  gap?: number;
  // Give a label only where no number next to the stars already says the rating
  label?: string;
  // Empty stars drawn solid gray instead of as an outline
  solidEmpty?: boolean;
}

// Five stars drawn by CSS (.stars in app/globals.css) instead of five inline SVGs each.
export default function Stars({ filled, size, gap = 0, label, solidEmpty }: StarsProps) {
  const style = {
    '--star': `${size}px`,
    '--star-gap': `${gap}px`,
    '--stars': Math.min(Math.max(filled || 0, 0), 5),
  } as CSSProperties;

  return (
    <span
      className={solidEmpty ? 'stars stars-solid' : 'stars'}
      style={style}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    />
  );
}
