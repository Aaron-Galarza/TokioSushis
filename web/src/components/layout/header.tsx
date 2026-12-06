'use client';

import { ShoppingCart, Lock } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useCartStore } from '@/stores/cart.store';
import styles from './Header.module.css';

const emptySubscribe = () => () => {};

export function Header() {
  const router = useRouter();
  const pathname = usePathname();
  const isMenu = pathname === '/';
  const headerRef = useRef<HTMLElement>(null);
  const [headerHidden, setHeaderHidden] = useState(false);
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const cartCount = useCartStore((state) => state.getTotals().itemCount);

  useEffect(() => {
    if (!isMenu || !headerRef.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      setHeaderHidden(!entry.isIntersecting);
    });
    observer.observe(headerRef.current);
    return () => observer.disconnect();
  }, [isMenu]);

  return (
    <header ref={headerRef} className={`${isMenu ? styles.menuHeader : 'sticky top-0 backdrop-blur-md'} z-40 w-full border-b border-white/10 bg-black/95`}>
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-2 px-3 sm:px-4">

        {/* Izquierda: Admin — oculto en mobile */}
        <button
          onClick={() => router.push('/admin')}
          className="hidden sm:flex rounded-lg border border-white/10 bg-white/5 p-2 text-primary transition-all hover:bg-white/10 active:scale-95 shrink-0"
          aria-label="Ir al panel admin"
        >
          <Lock size={18} strokeWidth={2} />
        </button>

        {/* Centro: Logo + texto */}
        <button
          onClick={() => router.push('/')}
          className="group flex flex-1 items-center justify-center gap-2 transition-opacity hover:opacity-80 min-w-0"
          aria-label="Ir al inicio"
        >
          <img
            src="/tokyoSushis.webp"
            alt="Tokyo Sushis"
            width={32}
            height={32}
            className="h-8 w-8 object-contain shrink-0"
          />
          <span className="font-heading text-lg sm:text-xl font-bold tracking-wide text-primary truncate">
            TOKYO SUSHIS
          </span>
        </button>

        {/* Derecha: Carrito */}
        <div className="h-11 w-11 shrink-0">
          <button
            type="button"
            onClick={() => router.push('/cart')}
            data-floating={isMenu && headerHidden}
            className={`${isMenu ? styles.menuCart : ''} relative flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-black/95 text-white hover:border-primary/50 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary`}
            aria-label={mounted && cartCount > 0 ? `Abrir carrito, ${cartCount} ${cartCount === 1 ? 'producto' : 'productos'}` : 'Abrir carrito'}
          >
            <ShoppingCart size={22} strokeWidth={2} />
            {mounted && cartCount > 0 && (
              <span aria-hidden="true" className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full border border-black bg-primary px-1 text-[10px] font-black text-black">
                {cartCount}
              </span>
            )}
          </button>
        </div>

      </div>
    </header>
  );
}
