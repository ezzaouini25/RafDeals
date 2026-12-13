import Footer from './Footer';
import { currentYear } from '@/lib/format';

export default function FooterWrapper() {
  return <Footer year={currentYear()} />;
}