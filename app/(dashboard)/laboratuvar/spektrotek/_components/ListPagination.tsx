'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import styles from '@/app/styles/table.module.css';

export default function ListPagination({ page, totalPages, total, onPageChange, className = '' }: {
  page: number;
  totalPages: number;
  total: number;
  onPageChange: (page: number) => void;
  className?: string;
}) {
  const count = Math.max(1, totalPages);
  const pages: (number | string)[] = [];
  for (let n = 1; n <= count; n++) {
    if (n === 1 || n === count || Math.abs(n - page) <= 1) pages.push(n);
    else if (pages.at(-1) !== '…') pages.push('…');
  }
  return <div className={`${styles.pagination} ${className}`} aria-label="Sayfalama">
    <button className={styles.pageBtn} aria-label="Önceki sayfa" disabled={page <= 1} onClick={() => onPageChange(page - 1)}><ChevronLeft size={14}/></button>
    {pages.map((n, index) => typeof n === 'number'
      ? <button key={n} className={`${styles.pageBtn} ${page === n ? styles.pageBtnActive : ''}`} aria-current={page === n ? 'page' : undefined} onClick={() => onPageChange(n)}>{n}</button>
      : <span className={styles.pageDots} key={`gap-${index}`}>{n}</span>)}
    <button className={styles.pageBtn} aria-label="Sonraki sayfa" disabled={page >= count || total === 0} onClick={() => onPageChange(page + 1)}><ChevronRight size={14}/></button>
    <span className={styles.pageInfo}>Sayfa {page} / {count}</span>
  </div>;
}
