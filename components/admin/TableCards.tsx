'use client';

import { useEffect } from 'react';

// Under 768 px the admin tables turn into cards (see globals.css). A card row needs the column
// name next to each value, so this copies each header's text onto the cells below it. It
// only reads the page; the tables themselves are drawn by the pages.
export function labelTables(root: ParentNode) {
  root.querySelectorAll('table').forEach((table) => {
    const heads = Array.from(table.querySelectorAll('thead th')).map((th) => (th.textContent || '').trim());
    if (heads.length === 0) return;
    table.setAttribute('data-cards', '');
    table.querySelectorAll('tbody tr').forEach((row) => {
      Array.from(row.children).forEach((cell, index) => {
        if (!(cell instanceof HTMLTableCellElement) || cell.tagName !== 'TD') return;
        if (cell.colSpan > 1) return;
        const label = heads[index] || '';
        if (cell.getAttribute('data-label') !== label) cell.setAttribute('data-label', label);
      });
    });
  });
}

export default function TableCards({ targetId }: { targetId: string }) {
  useEffect(() => {
    const target = document.getElementById(targetId);
    if (!target) return;
    let frame = 0;
    const run = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => labelTables(target));
    };
    run();
    // Rows come and go as the page loads, searches and changes page: watch the children only
    const watcher = new MutationObserver(run);
    watcher.observe(target, { childList: true, subtree: true });
    return () => {
      watcher.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [targetId]);
  return null;
}
