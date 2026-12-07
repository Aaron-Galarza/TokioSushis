import { AdminCard } from './ui/AdminCard';
import { OrdersPanel } from './OrdersPanel';
import { useRef, useState } from 'react';
import { QuickOrderForm } from './QuickOrderForm';
import type { useAdminOrders } from '../hooks/useAdminOrders';
import type { useAdminMenu } from '../hooks/useAdminMenu';
import type { AdminRange } from '@/services/admin.service';

type OrdersHook = ReturnType<typeof useAdminOrders>;
type MenuHook   = ReturnType<typeof useAdminMenu>;

// 📅 Agregado "Ayer" a los filtros temporales de pedidos
const TIME_FILTERS: { v: AdminRange; l: string }[] = [
  { v: 'hoy', l: 'Hoy' },
  { v: 'ayer', l: 'Ayer' },
  { v: 'semana', l: 'Esta semana' },
  { v: 'mes', l: 'Este mes' },
];

export function OrdersTab({ hook, menu }: { hook: OrdersHook; menu: MenuHook }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [decision, setDecision] = useState<((restore: boolean) => Promise<void>) | null>(null);
  const [error, setError] = useState('');
  async function act(id: string, status?: string) {
    const order = hook.orders.find(o => o._id === id);
    const run = async (restore?: boolean) => {
      try {
        setError('');
        if (status) await hook.updateStatus(id, status, restore);
        else await hook.removeOrder(id, restore);
      } catch { setError('No se pudo actualizar el pedido. Revisá su estado e intentá de nuevo.'); await hook.reload(); }
    };
    if ((!status || status === 'cancelled') && !order?.stockRestored && order?.items.some((i: {stockDebited?: number}) => (i.stockDebited ?? 0) > 0)) {
      setDecision(() => run);
      dialog.current?.showModal();
    } else await run();
  }
  return (
    <AdminCard>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <h2 className="font-semibold text-white text-sm">Panel de Pedidos</h2>
        
        {/* Selector de Rango Temporal */}
        <div className="flex bg-[#0A0A0A] border border-[#2A2A2A] rounded-lg p-0.5 text-xs font-medium self-start sm:self-auto">
          {TIME_FILTERS.map(f => (
            <button
              key={f.v}
              type="button"
              onClick={() => hook.setTRange(f.v)}
              className={`px-3 py-1.5 rounded-md transition-all ${
                hook.tRange === f.v 
                  ? 'bg-primary text-black font-semibold' 
                  : 'text-white/40 hover:text-white'
              }`}
            >
              {f.l}
            </button>
          ))}
        </div>
      </div>

      <QuickOrderForm
        products={menu.products}
        addons={menu.addons}
        onSuccess={hook.reload}
      />

      <dialog ref={dialog} className="m-auto rounded-xl bg-zinc-900 text-white p-5 backdrop:bg-black/70">
        <p>¿Querés reponer las unidades descontadas de este pedido?</p>
        <form method="dialog" className="mt-4 flex flex-wrap gap-4">
          <button autoFocus>Volver</button>
          <button onClick={() => void decision?.(false)}>Conservar stock</button>
          <button onClick={() => void decision?.(true)}>Reponer stock</button>
        </form>
      </dialog>
      {hook.stale && <p role="status">No pudimos actualizar la lista de pedidos.</p>}
      {error && <p role="alert">{error}</p>}
      <OrdersPanel
        sFilter={hook.sFilter}
        setSFilter={hook.setSFilter}
        oCounts={hook.oCounts}
        filteredOrders={hook.filteredOrders}
        expandedId={hook.expandedId}
        setExpandedId={hook.setExpandedId}
        updateStatus={act}
        onDelete={id => act(id)}
        onRefresh={hook.reload}
      />
      {(hook.page > 1 || hook.hasMore) && <nav aria-label="Páginas de pedidos" className="mt-3 flex items-center justify-between">
        <button disabled={hook.page === 1} onClick={() => hook.setPage(hook.page - 1)}>Anterior</button>
        <span>Página {hook.page}</span>
        <button disabled={!hook.hasMore} onClick={() => hook.setPage(hook.page + 1)}>Siguiente</button>
      </nav>}
    </AdminCard>
  );
}