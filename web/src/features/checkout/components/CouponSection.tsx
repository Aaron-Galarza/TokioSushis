import { CheckCircle } from 'lucide-react';
import type { Coupon } from '@/types';

interface Props {
  couponCode: string;
  couponLoading: boolean;
  couponError: string;
  appliedCoupon: Coupon | null;
  couponProductAvailable: boolean;
  couponPromotionAvailable: boolean;
  onInput: (v: string) => void;
  onApply: () => void;
  onRemove: () => void;
}

export function CouponSection({ couponCode, couponLoading, couponError, appliedCoupon, couponProductAvailable, couponPromotionAvailable, onInput, onApply, onRemove }: Props) {
  return (
    <div className="bg-[#161616] border border-white/10 rounded-2xl p-4 flex flex-col gap-2">
      <div className="flex gap-2">
        <input disabled={couponLoading} type="text" placeholder="Código de cupón" value={couponCode} onChange={e => onInput(e.target.value)}
          className="flex-1 bg-[#0A0A0A] border border-white/10 rounded-xl px-3 py-2.5 text-white placeholder-white/30 text-sm" />
        <button onClick={onApply} disabled={couponLoading || !couponCode.trim()}
          className="bg-primary/20 border border-primary/30 text-primary font-bold px-4 rounded-xl text-sm hover:bg-primary/30 disabled:opacity-40 transition-colors">
          {couponLoading ? '...' : 'Aplicar'}
        </button>
      </div>
      {couponError && <p className="text-red-400 text-xs">{couponError}</p>}
      {appliedCoupon && (
        <>
          <div className={`flex items-center gap-2 text-xs ${couponProductAvailable ? 'text-green-400' : 'text-amber-400'}`}>
            <CheckCircle className="w-3.5 h-3.5 shrink-0" />
            <span>Cupón: <span className="font-bold">{appliedCoupon.discountPercent}%{appliedCoupon.discountType === 'second-unit' ? ' en la 2.ª unidad' : ' de descuento'}{appliedCoupon.productTitle ? ` · ${appliedCoupon.productTitle}` : ''}</span></span>
            <button type="button" onClick={onRemove} className="ml-auto underline underline-offset-2">Quitar</button>
          </div>
          <p className="text-xs text-white/60">El descuento se aplica al precio base, sin adicionales ni ingredientes extra.</p>
          {!couponProductAvailable && <p role="alert" className="text-amber-400 text-xs">Agregá un producto participante al carrito o quitá el cupón para continuar.</p>}
          {couponProductAvailable && !couponPromotionAvailable && <p role="alert" className="text-amber-400 text-xs">Agregá al menos 2 unidades del mismo producto participante o quitá el cupón para continuar.</p>}
        </>
      )}
    </div>
  );
}
