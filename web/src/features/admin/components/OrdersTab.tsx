import { formatWhatsAppLink } from '../utils/whatsappMessage';
import { AdminCard } from './ui/AdminCard';
import { OrdersPanel } from './OrdersPanel';
import { useRef, useState } from 'react';
import type { EditableOrder } from '../hooks/useQuickOrder';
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
  const editor = useRef<HTMLDivElement>(null);
  const [editTarget, setEditTarget] = useState<EditableOrder | null>(null);
  const [editSession, setEditSession] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const [decision, setDecision] = useState<((restore: boolean) => Promise<void>) | null>(null);
  const [error, setError] = useState('');
  const cancelDialog = useRef<HTMLDialogElement>(null);
  const [cancelTarget, setCancelTarget] = useState<{ id: string; needsStock: boolean } | null>(null);
  const [reason, setReason] = useState('');
  const [stockChoice, setStockChoice] = useState('');
  const [saving, setSaving] = useState(false);
  const [cancelError, setCancelError] = useState('');

  async function confirmCancellation() {
    if (!cancelTarget || !reason.trim() || saving || (cancelTarget.needsStock && !stockChoice)) return;
    setSaving(true);
    setCancelError('');
    try {
      const updated = await hook.updateStatus(cancelTarget.id, 'cancelled',
        cancelTarget.needsStock ? stockChoice === 'restore' : undefined, reason.trim());
      cancelDialog.current?.close();
      if (window.confirm('Pedido cancelado. ¿Querés avisarle el motivo al cliente por WhatsApp?')) {
        const url = formatWhatsAppLink(updated.customer?.phone ?? '', updated);
        if (url === '#') window.alert('El cliente no tiene un teléfono válido para WhatsApp.');
        else window.open(url, '_blank', 'noopener,noreferrer');
      }
    } catch {
      setCancelError('No se pudo confirmar la cancelación. Revisá el estado del pedido y volvé a intentar.');
      void hook.reload();
    } finally { setSaving(false); }
  }

  async function act(id: string, status?: string) {
    const order = hook.orders.find(o => o._id === id);
    const needsStock = Boolean(!order?.stockRestored && order?.items.some((i: {stockDebited?: number}) => (i.stockDebited ?? 0) > 0));
    if (status === 'cancelled') {
      setCancelTarget({ id, needsStock });
      setReason('');
      setStockChoice('');
      setCancelError('');
      cancelDialog.current?.showModal();
      return;
    }
    const run = async (restore?: boolean) => {
      try {
        setError('');
        if (status) await hook.updateStatus(id, status, restore);
        else await hook.removeOrder(id, restore);
      } catch { setError('No se pudo actualizar el pedido. Revisá su estado e intentá de nuevo.'); await hook.reload(); }
    };
    if (!status && needsStock) {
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

      <div ref={editor} className="scroll-mt-24">
        <div hidden={!!editTarget}>
          <QuickOrderForm products={menu.products} categories={menu.cats} addons={menu.addons} onSuccess={hook.reload} />
        </div>
        {editTarget && (
          <QuickOrderForm key={editSession} original={editTarget}
            products={menu.products} categories={menu.cats} addons={menu.addons}
            onClose={() => { setEditTarget(null); void hook.reload(); }}
            onSuccess={() => { setEditTarget(null); void hook.reload(); }}
          />
        )}
      </div>

      <dialog ref={cancelDialog} aria-labelledby="cancel-title" onCancel={event => { if (saving) event.preventDefault(); }}
        className="m-auto w-[min(92vw,26rem)] rounded-xl bg-zinc-900 p-5 text-white backdrop:bg-black/70">
        <form className="grid gap-4" onSubmit={event => { event.preventDefault(); void confirmCancellation(); }}>
          <h3 id="cancel-title" className="font-semibold">Cancelar pedido</h3>
          <label className="grid gap-2">Motivo de cancelación
            <textarea autoFocus required maxLength={240} rows={3} value={reason} onChange={e => setReason(e.target.value)}
              className="rounded-lg border border-white/20 bg-zinc-950 p-2" />
          </label>
          {cancelTarget?.needsStock && <label className="grid gap-2">Unidades descontadas
            <select required value={stockChoice} onChange={e => setStockChoice(e.target.value)} className="rounded-lg bg-zinc-950 p-2">
              <option value="">Elegí qué hacer con el stock</option>
              <option value="keep">Conservar stock actual</option><option value="restore">Reponer unidades</option>
            </select>
          </label>}
          {cancelError && <p role="alert" className="text-red-400">{cancelError}</p>}
          <div className="flex flex-wrap justify-end gap-4">
            <button type="button" disabled={saving} onClick={() => cancelDialog.current?.close()}>Volver</button>
            <button disabled={saving || !reason.trim()} className="rounded-lg bg-red-700 px-3 py-2 disabled:opacity-50">
              {saving ? 'Cancelando…' : 'Confirmar cancelación'}
            </button>
          </div>
        </form>
      </dialog>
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
        onEdit={order => {
          if (editTarget && !window.confirm('¿Descartar los cambios sin guardar y volver a abrir el editor?')) return;
          setEditSession(current => current + 1);
          setEditTarget(order);
          editor.current?.scrollIntoView({ block: 'start' });
        }}
        onAssignDeliveryCost={hook.assignDeliveryCost}
      />
      {(hook.page > 1 || hook.hasMore) && <nav aria-label="Páginas de pedidos" className="mt-3 flex items-center justify-between">
        <button disabled={hook.page === 1} onClick={() => hook.setPage(hook.page - 1)}>Anterior</button>
        <span>Página {hook.page}</span>
        <button disabled={!hook.hasMore} onClick={() => hook.setPage(hook.page + 1)}>Siguiente</button>
      </nav>}
    </AdminCard>
  );
}
