// When the popup ad may appear on a phone. Larger screens keep their own delay (PopupAd.tsx).
export const PHONE_QUERY = '(max-width: 767px)';
export const PHONE_STAY_MS = 30_000;

const FIRST_PAGE = 'visit_first_page';
const PAST_FIRST_PAGE = 'visit_past_first_page';
const SHOWN = 'popup_shown_session';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

// Call on every page. True once the visitor has opened a second page in this tab's visit.
export function pastFirstPage(session: Store, pathname: string): boolean {
  const first = session.getItem(FIRST_PAGE);
  if (first === null) {
    session.setItem(FIRST_PAGE, pathname);
    return false;
  }
  if (first !== pathname) session.setItem(PAST_FIRST_PAGE, '1');
  return session.getItem(PAST_FIRST_PAGE) === '1';
}

export const shownThisSession = (session: Store) => session.getItem(SHOWN) === '1';
export const markShown = (session: Store) => session.setItem(SHOWN, '1');

// Half of the way down. A page that cannot scroll never counts; the 30 seconds still do.
export function scrolledHalf(scrollY: number, viewportHeight: number, pageHeight: number): boolean {
  const scrollable = pageHeight - viewportHeight;
  return scrollable > 0 && scrollY / scrollable >= 0.5;
}
