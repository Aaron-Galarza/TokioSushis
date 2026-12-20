'use client';

import { useEffect, useRef } from 'react';
import { ShoppingCart } from 'lucide-react';
import Link from 'next/link';
import { formatPrice } from '@/lib/format';
import styles from './MobileOrderBar.module.css';

interface MobileOrderBarProps {
  itemCount: number;
  subtotal: number;
}

export function MobileOrderBar({ itemCount, subtotal }: MobileOrderBarProps) {
  const previousCount = useRef(itemCount);
  const orderLink = useRef<HTMLAnchorElement>(null);
  const badge = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const previous = previousCount.current;
    previousCount.current = itemCount;
    if (itemCount <= previous || !orderLink.current || !badge.current) return;
    if (!orderLink.current.animate || !window.matchMedia('(width < 48rem) and (prefers-reduced-motion: no-preference)').matches) return;

    const timing = { duration: 340, easing: 'ease-out' };
    const bounce = orderLink.current.animate(
      { transform: ['translateY(0)', 'translateY(-5px)', 'translateY(1px)', 'translateY(0)'] },
      timing
    );
    const pulse = badge.current.animate(
      { transform: ['scale(1)', 'scale(1.24)', 'scale(1)'] },
      timing
    );
    return () => {
      bounce.cancel();
      pulse.cancel();
    };
  }, [itemCount]);

  return (
    <div className={styles.orderSpace}>
      <div className={styles.orderBar}>
        <Link
          ref={orderLink}
          href="/cart"
          className="mx-auto flex min-h-14 w-full max-w-2xl items-center gap-3 rounded-2xl bg-primary px-4 py-3 font-heading text-sm font-bold text-primary-foreground shadow-lg transition-transform active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary motion-reduce:transition-none"
        >
          <span aria-hidden="true" className="relative mr-1 shrink-0">
            <ShoppingCart size={21} />
            <span ref={badge} className="absolute -right-2.5 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full border border-primary bg-black px-1 text-[11px] text-primary">{itemCount}</span>
          </span>
          <span>Ver mi pedido</span>
          <span className="ml-auto text-base tabular-nums whitespace-nowrap" aria-live="polite" aria-atomic="true">
            <span className="sr-only">{itemCount} {itemCount === 1 ? 'producto' : 'productos'}, subtotal </span>{formatPrice(subtotal)}
          </span>
        </Link>
      </div>
    </div>
  );
}
