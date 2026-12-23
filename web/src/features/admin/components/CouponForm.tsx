import { ProductPicker, type PickerCategory } from './ui/ProductPicker';
import { AdminInput } from './ui/AdminInput';
import { PAYS, CDAYS, DS, PAYMENT_LABELS } from '@/constants/admin';
import type { AdminCouponProduct, CouponFormValues } from '@/types';

interface Props {
  cpForm: CouponFormValues;
  setCpForm: React.Dispatch<React.SetStateAction<CouponFormValues>>;
  products: AdminCouponProduct[];
  categories: PickerCategory[];
  cpEditId: string | null;
  cpErr: string;
  compact?: boolean;
  save: () => void;
  cancel: () => void;
  toggleArr: (field: 'validDays' | 'validPaymentMethods', val: string) => void;
}

export function CouponForm({ cpForm, setCpForm, products, categories, cpEditId, cpErr, compact = false, save, cancel, toggleArr }: Props) {
  return (
    <div className="flex flex-col gap-3">
      {cpErr && <p className="text-red-400 text-xs">{cpErr}</p>}
      <div className={compact ? 'flex gap-2' : 'flex flex-col gap-2'}>
        <AdminInput
          placeholder="CÓDIGO"
          value={cpForm.code}
          onChange={e => setCpForm(p => ({ ...p, code: e.target.value.toUpperCase() }))}
          className={compact ? 'flex-1' : ''}
        />
        <AdminInput
          type="number"
          placeholder={cpForm.discountType === 'second-unit' ? '% 2da unidad' : '% descuento'}
          value={cpForm.discountPercent}
          onChange={e => setCpForm(p => ({ ...p, discountPercent: e.target.value }))}
          className={compact ? 'w-32' : ''}
        />
      </div>

      {!compact && (
        <>
          <div className="rounded-lg border border-white/10 bg-[#0A0A0A] p-2.5">
            <p className="mb-1.5 text-xs text-white/40">Tipo de promoción</p>
            <div className="flex gap-1.5">
              {([
                ['general', 'Descuento general'],
                ['second-unit', '2da unidad'],
              ] as const).map(([type, label]) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setCpForm(p => ({ ...p, discountType: type }))}
                  className={`flex-1 rounded-md px-2 py-1.5 text-xs transition-colors ${cpForm.discountType === type ? 'bg-primary text-black font-semibold' : 'bg-white/5 text-white/50 hover:text-white'}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-white/35">
              {cpForm.discountType === 'second-unit'
                ? 'Por cada par del mismo producto se descuenta una unidad, aunque cambien los ingredientes o adicionales. Solo cuenta el precio base.'
                : 'Se descuenta solo el precio base de los productos participantes, sin ingredientes ni adicionales.'}
            </p>
          </div>
          <ProductPicker products={products} categories={categories} multiple
            selected={cpForm.productIds}
            onChange={productIds => setCpForm(p => ({ ...p, productIds }))}
          />
          <div>
            <p className="text-white/40 text-xs mb-1.5">Días válidos (vacío = todos)</p>
            <div className="flex flex-wrap gap-1.5">
              {CDAYS.map(d => (
                <button key={d} type="button" onClick={() => toggleArr('validDays', d)}
                  className={`px-2 py-1 rounded text-xs font-medium ${cpForm.validDays.includes(d) ? 'bg-primary text-black' : 'bg-[#1A1A1A] border border-white/10 text-white/50 hover:text-white'}`}>
                  {DS[d]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-white/40 text-xs mb-1.5">Métodos (vacío = todos)</p>
            <div className="flex gap-1.5">
              {PAYS.map(p => (
                <button key={p} type="button" onClick={() => toggleArr('validPaymentMethods', p)}
                  className={`px-2 py-1 rounded text-xs font-medium ${cpForm.validPaymentMethods.includes(p) ? 'bg-primary text-black' : 'bg-[#1A1A1A] border border-white/10 text-white/50 hover:text-white'}`}>
                  {PAYMENT_LABELS[p] || p}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      <div className="flex gap-2">
        <button onClick={save} className="bg-primary text-black font-bold px-4 py-2 rounded-lg text-sm hover:bg-primary/90 active:scale-95 transition-all">
          {cpEditId ? 'Guardar' : 'Crear cupón'}
        </button>
        {cpEditId && (
          <button onClick={cancel} className="bg-white/5 text-white/50 px-4 py-2 rounded-lg text-sm hover:text-white">
            Cancelar
          </button>
        )}
      </div>
    </div>
  );
}
