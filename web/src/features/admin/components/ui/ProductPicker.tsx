import { useMemo, useState } from 'react';
import { ChevronDown, Plus, X } from 'lucide-react';
import type { AdminCouponProduct as Product } from '@/types';
import { formatPrice } from '@/lib/format';

export type PickerCategory = { _id: string; name: string };
type Props = { products: Product[]; categories: PickerCategory[] } & (
  | { multiple?: false; onChange: (id: string) => void }
  | { multiple: true; selected: string[]; onChange: (ids: string[]) => void }
);

const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function groupProducts(products: Product[], categories: PickerCategory[], includeInactive: boolean) {
  const names = new Map(categories.map(c => [c._id, c.name]));
  const groups = new Map<string, { id: string; name: string; products: Product[] }>();
  for (const product of products) {
    if (!includeInactive && !product.active) continue;
    const category = product.category;
    const id = (typeof category === 'string' ? category : category?._id) ?? '';
    const name = names.get(id) || (typeof category === 'object' && category?.name) || 'Sin categoría';
    const group = groups.get(id) ?? { id, name, products: [] as Product[] };
    group.products.push(product);
    groups.set(id, group);
  }
  const sorted = [...groups.values()].sort((a, b) => collator.compare(a.name, b.name));
  for (const group of sorted) group.products.sort((a, b) => collator.compare(a.title, b.title));
  return sorted;
}

export function ProductPicker(props: Props) {
  const { products, categories, multiple } = props;
  const groups = useMemo(() => groupProducts(products, categories, !!multiple), [products, categories, multiple]);
  const [search, setSearch] = useState('');
  const query = normalize(search.trim());
  const field = 'w-full rounded-lg border border-white/10 bg-[#111] px-3 py-2.5 text-sm text-white focus:border-primary/50';

  if (!props.multiple) return (
    <select aria-label="Agregar producto" className={field} value="" onChange={e => props.onChange(e.target.value)}>
      <option value="" disabled>+ Agregar producto</option>
      {groups.map(group => (
        <optgroup key={group.id} label={group.name} className="text-primary">
          {group.products.map(p => (
            <option key={p._id} value={p._id} className="text-white">{p.title} — {formatPrice(p.price ?? 0)}</option>
          ))}
        </optgroup>
      ))}
    </select>
  );

  const selected = new Set(props.selected);
  const visible = groups.map(group => ({
    ...group,
    matches: group.products.filter(p => normalize(group.name + ' ' + p.title).includes(query)),
  })).filter(group => group.matches.length);
  const titles = new Map(products.map(p => [p._id, p.title]));
  const toggle = (ids: string[], checked: boolean) => {
    const next = new Set(selected);
    for (const id of ids) {
      if (checked) next.add(id);
      else next.delete(id);
    }
    props.onChange([...next]);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-white/85">Productos que participan</span>
        {selected.size > 0 && <button type="button" className="text-primary" onClick={() => props.onChange([])}>Limpiar ({selected.size})</button>}
      </div>
      {selected.size > 0 && (
        <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
          {props.selected.map(id => (
            <button key={id} type="button" onClick={() => toggle([id], false)}
              className="flex max-w-full items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2 py-1.5 text-xs text-primary"
              aria-label={'Quitar ' + (titles.get(id) ?? 'producto no disponible')}>
              <span className="truncate">{titles.get(id) ?? 'Producto no disponible'}</span><X size={14} className="shrink-0" />
            </button>
          ))}
        </div>
      )}
      <details className="group rounded-lg border border-white/10 bg-[#111]" onToggle={e => { if (!e.currentTarget.open) setSearch(''); }}>
        <summary className="flex cursor-pointer list-none items-center gap-2 p-3 text-sm text-white">
          <Plus size={16} className="text-primary" />Agregar producto
          <ChevronDown size={16} className="ml-auto text-primary group-open:rotate-180" />
        </summary>
        <div className="border-t border-white/10 p-2">
          <input className={field} aria-label="Buscar producto o categoría" placeholder="Buscar producto o categoría" type="search"
            value={search} onChange={e => setSearch(e.target.value)} />
          <div className="mt-2 max-h-60 overflow-y-auto overscroll-contain">
            {!visible.length && <p className="p-3 text-xs text-white/60">Sin resultados</p>}
            {visible.map(group => {
              const ids = group.products.map(p => p._id);
              const count = ids.filter(id => selected.has(id)).length;
              return (
                <section key={group.id}>
                  <label className="flex cursor-pointer items-center gap-2 border-y border-primary/20 bg-primary/10 px-2 py-2.5 text-xs font-semibold text-primary">
                    <input type="checkbox" className="accent-primary" checked={count === ids.length}
                      ref={input => { if (input) input.indeterminate = count > 0 && count < ids.length; }}
                      onChange={e => toggle(ids, e.target.checked)} />
                    {group.name}<span className="ml-auto">{count}/{ids.length}</span>
                  </label>
                  {group.matches.map(p => (
                    <label key={p._id} className="flex cursor-pointer items-center gap-2 py-2.5 pl-5 pr-2 text-sm text-white/85 hover:bg-white/5">
                      <input type="checkbox" className="accent-primary" checked={selected.has(p._id)} onChange={e => toggle([p._id], e.target.checked)} />
                      {p.title}{!p.active && <span className="text-xs text-white/50">Inactivo</span>}
                    </label>
                  ))}
                </section>
              );
            })}
          </div>
          <button type="button" className="mt-2 w-full rounded-lg bg-primary py-2 text-sm font-semibold text-black"
            onClick={e => e.currentTarget.closest('details')?.removeAttribute('open')}>Listo</button>
        </div>
      </details>
      <p className="text-[11px] text-white/60">{selected.size ? 'Marcar una categoría incluye todos sus productos actuales.' : 'Sin selección, el cupón aplica a todos los productos.'}</p>
    </div>
  );
}
