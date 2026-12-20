'use client';

import { usePathname } from 'next/navigation';
import { Header } from './header';
import { MobileOrderBar } from './MobileOrderBar';
import { summarizeCartItems, useCartStore } from '@/stores/cart.store';
import { Footer } from './Footer';

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isPrivateRoute = pathname?.startsWith('/admin') || pathname === '/login';

  if (isPrivateRoute) return <>{children}</>;

  return (
    <Storefront isMenu={pathname === '/'}>
      <main className="flex-1 w-full">{children}</main>
      <Footer />
    </Storefront>
  );
}

function Storefront({ children, isMenu }: { children: React.ReactNode; isMenu: boolean }) {
  const items = useCartStore(state => state.items);
  const { itemCount, subtotal } = summarizeCartItems(items);

  return (
    <>
      <Header isMenu={isMenu} cartCount={itemCount} />
      {children}
      {isMenu && itemCount > 0 && <MobileOrderBar itemCount={itemCount} subtotal={subtotal} />}
    </>
  );
}
