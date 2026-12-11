'use client';

import { useState } from 'react';
import { ProductConfigurator } from '@/features/menu/components/ProductConfigurator';
import type { Product } from '@/types';

import { Plus, Minus, X, ShoppingBag, Loader2, ChevronDown, Landmark } from 'lucide-react';
import { AddressAutocomplete } from '@/features/checkout/components/AddressAutocomplete';
import { useQuickOrder, type EditableOrder } from '../hooks/useQuickOrder';
import type { AddressResult } from '@/features/checkout/hooks/useAddressSearch';
import { PAYMENT_LABELS, TRANSFER_INFO } from '@/constants/admin';

interface Props {
  products: any[];
  addons: any[];
  onSuccess: () => void;
  original?: EditableOrder;
  onClose?: () => void;
}

export function QuickOrderForm({ products, addons, onSuccess, original, onClose }: Props) {
  const [configuring, setConfiguring] = useState<{ product: Product; lineId?: string } | null>(null);
  const {
    open,
    setOpen,
    customer,
    setCustomer,
    deliveryType,
    setDeliveryType,
    paymentMethod,
    setPaymentMethod,
    address,
    setDestination,
    deliveryCost,
    shippingInput,
    setShippingInput,
    suggestedDeliveryCost,
    deliveryLoading,
    deliveryError,
    items,
    setItems,
    specialPrice,
    setSpecialPrice,
    couponCode,
    setCouponCode,
    couponMatches,
    notes,
    setNotes,
    specialPriceTooLow,
    submitting,
    error,
    total,
    regularTotal,
    discountAmount,
    discountPercent,
    priceAdjustmentAmount,
    priceAdjustmentPercent,
    addProduct,
    updateQty,
    updateAddonQty,
    handleSubmit,
  } = useQuickOrder(products, onSuccess, original);

  return (
    <div className="mb-4">
      {!original && <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary/15 hover:bg-primary/25 text-primary border border-primary/30 text-sm font-semibold transition-all active:scale-95 w-full sm:w-auto justify-center sm:justify-start"
      >
        <ShoppingBag className="w-4 h-4" />
        Nuevo pedido manual
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>}

      {open && (
        <div className="mt-3 bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl p-3 sm:p-4 space-y-4 animate-in fade-in slide-in-from-top-2 duration-150">
          
          {original && (
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-white">Editar pedido #{original._id.slice(-4)}</h3>
              <button type="button" disabled={submitting} onClick={onClose} className="text-sm text-white/70">Cerrar edición</button>
            </div>
          )}
          {/* Cliente */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              placeholder="Nombre del cliente *"
              value={customer.name}
              onChange={(e) => setCustomer((p) => ({ ...p, name: e.target.value }))}
              className="bg-[#111] border border-white/10 rounded-lg px-3 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-primary/50 w-full"
            />
            <input
              placeholder="Teléfono *"
              value={customer.phone}
              onChange={(e) => setCustomer((p) => ({ ...p, phone: e.target.value }))}
              className="bg-[#111] border border-white/10 rounded-lg px-3 py-2.5 text-sm text-white placeholder:text-white/30 focus:outline-none focus:border-primary/50 w-full"
            />
          </div>

          {/* Delivery/Pickup + Selector de Métodos de Pago */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {/* Tipo de entrega */}
            <div className="flex rounded-lg overflow-hidden border border-white/10 text-xs font-semibold h-[38px]">
              {(['pickup', 'delivery'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    if (deliveryType === t) return;
                    setDeliveryType(t);
                    setDestination('', null);
                  }}
                  className={`flex-1 px-2 py-2 transition-all ${
                    deliveryType === t ? 'bg-primary text-black' : 'bg-[#111] text-white/40 hover:text-white'
                  }`}
                >
                  {t === 'pickup' ? 'Retiro' : 'Delivery'}
                </button>
              ))}
            </div>

            {/* Selector de Pago */}
            <div className="flex rounded-lg overflow-hidden border border-white/10 text-xs font-semibold h-[38px]">
              {Object.entries(PAYMENT_LABELS).map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setPaymentMethod(v as any)}
                  className={`flex-1 px-1 py-2 transition-all text-center whitespace-nowrap ${
                    paymentMethod === v ? 'bg-primary text-black' : 'bg-[#111] text-white/40 hover:text-white'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>

          {paymentMethod === 'transferencia' && (
            <div className="flex items-center gap-2 bg-[#111] border border-primary/20 rounded-lg px-3 py-2 text-xs text-white/70">
              <Landmark className="w-3.5 h-3.5 text-primary shrink-0" />
              Recordá al cliente: <span className="font-semibold text-white">{TRANSFER_INFO.alias}</span> — Titular {TRANSFER_INFO.holder}
            </div>
          )}

          {/* Dirección */}
          {deliveryType === 'delivery' && (
            <div>
              <AddressAutocomplete
                value={address}
                onChange={(r: AddressResult) => setDestination(
                  r.placeName,
                  r.lat !== undefined && r.lng !== undefined ? { lat: r.lat, lng: r.lng } : null
                )}
                onClear={() => setDestination('', null)}
                placeholder="Dirección de entrega"
              />
              {deliveryLoading && (
                <p className="text-xs text-white/40 mt-1 flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" /> Calculando envío...
                </p>
              )}
              {deliveryError && <p className="text-xs text-red-400 mt-1">{deliveryError}</p>}
              <label className="mt-2 block text-xs text-white/60">
                Costo de envío
                <input type="number" min="0" max={100000000} step="0.01" inputMode="decimal"
                  value={shippingInput ?? suggestedDeliveryCost?.toString() ?? ''} onChange={e => setShippingInput(e.target.value)}
                  placeholder={suggestedDeliveryCost === null ? 'Sin importe definido' : 'Usar importe guardado o calculado'}
                  className="mt-1 block w-full rounded-lg border border-white/10 bg-[#111] px-3 py-2 text-sm text-white" />
                <span className="mt-1 block text-white/45">Dejalo vacío para usar el costo guardado o calculado. Ingresá $0 si va sin cargo.</span>
              </label>
            </div>
          )}

          {/* Selector de productos */}
          <div>
            <p className="text-[10px] text-white/30 uppercase tracking-wider mb-2">Productos</p>
            <select
              onChange={(e) => {
                if (e.target.value) {
                  const selected = products.find(p => p._id === e.target.value);
                  if (selected?.tipoProducto === 'configurable') {
                    setConfiguring({ product: { ...selected, id: selected._id, category: typeof selected.category === 'object' ? selected.category?._id : selected.category } });
                  } else addProduct(e.target.value);
                  e.target.value = '';
                }
              }}
              className="w-full bg-[#111] border border-white/10 rounded-lg px-3 py-2.5 text-sm text-white focus:outline-none focus:border-primary/50"
              defaultValue=""
            >
              <option value="" disabled>+ Agregar producto</option>
              {products
                .filter((p: any) => p.active)
                .map((p: any) => (
                  <option key={p._id} value={p._id}>
                    {p.title} — ${p.price?.toLocaleString('es-AR')}
                  </option>
                ))}
            </select>
          </div>

          {/* Lista de items del carrito manual */}
          {items.length > 0 && (
            <div className="space-y-2">
              {items.map((item) => {
                const product = products.find(p => p._id === item.productId);
                const category = typeof product?.category === 'object' ? product.category?._id : product?.category;
                const applicableAddons = addons.filter(a => a.active && (!a.categories?.length ||
                  a.categories.some((c: any) => (typeof c === 'object' ? c?._id : c) === category)));
                const addonOptions = [
                  ...item.addons.map(addon => ({ _id: addon.addonId, title: addon.title, price: addon.price })),
                  ...applicableAddons.filter(addon => !item.addons.some(saved => saved.addonId === addon._id)),
                ];
                return (
                  <div key={item.lineId} className="bg-[#111] border border-white/5 rounded-lg p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm text-white font-medium truncate flex-1 min-w-0">
                        {item.title}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-xs text-primary hidden xs:inline">
                          ${item.price.toLocaleString('es-AR')}
                        </span>
                        <button
                          onClick={() => updateQty(item.lineId, -1)}
                          className="w-6 h-6 rounded-md bg-white/5 hover:bg-white/10 text-white/60 hover:text-white flex items-center justify-center transition-all shrink-0"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="text-sm text-white w-4 text-center shrink-0">{item.quantity}</span>
                        <button
                          onClick={() => updateQty(item.lineId, 1)}
                          className="w-6 h-6 rounded-md bg-white/5 hover:bg-white/10 text-white/60 hover:text-white flex items-center justify-center transition-all shrink-0"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => setItems(items.filter((i) => i.lineId !== item.lineId))}
                          className="w-6 h-6 rounded-md bg-red-500/10 hover:bg-red-500/20 text-red-400 flex items-center justify-center transition-all shrink-0"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {item.ingredientes.length > 0 && <p className="mt-1 pl-2 text-xs text-white/50">{item.ingredientes.map(entry => `${entry.cantidad}× ${entry.ingredienteNombre}`).join(' · ')}</p>}

                    {product?.active && product.tipoProducto === 'configurable' && (
                      <button type="button" className="mt-1 text-xs text-primary"
                        onClick={() => setConfiguring({ product: { ...product, id: product._id, category }, lineId: item.lineId })}>
                        Editar personalización
                      </button>
                    )}

                    {/* Lista de Addons filtrada por categoría del producto */}
                    {addonOptions.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {addonOptions.map((a: any) => {
                          const currentAddon = item.addons.find((ad) => ad.addonId === a._id);
                          const quantity = currentAddon?.quantity ?? 0;

                          return (
                            <div
                              key={a._id}
                              className={`flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border transition-all ${
                                quantity > 0
                                  ? 'bg-primary text-black border-primary'
                                  : 'bg-white/5 text-white/40 border-white/10 hover:border-white/30'
                              }`}
                            >
                              <span
                                onClick={() => {
                                  if (quantity === 0) updateAddonQty(item.lineId, a, 1);
                                }}
                                className={quantity === 0 ? 'cursor-pointer' : ''}
                              >
                                {a.title} +${a.price?.toLocaleString('es-AR')}
                              </span>

                              {quantity > 0 && (
                                <div className="flex items-center gap-1 ml-1 pl-1 border-l border-black/20">
                                  <button
                                    type="button"
                                    onClick={() => updateAddonQty(item.lineId, a, -1)}
                                    className="w-3.5 h-3.5 rounded-sm bg-black/10 hover:bg-black/20 flex items-center justify-center text-black"
                                  >
                                    <Minus className="w-2 h-2" />
                                  </button>
                                  <span className="font-bold min-w-[8px] text-center">{quantity}</span>
                                  <button
                                    type="button"
                                    onClick={() => updateAddonQty(item.lineId, a, 1)}
                                    className="w-3.5 h-3.5 rounded-sm bg-black/10 hover:bg-black/20 flex items-center justify-center text-black"
                                  >
                                    <Plus className="w-2 h-2" />
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1 text-xs text-white/60">
              Cupón (opcional)
              <input value={couponCode} maxLength={100} onChange={e => setCouponCode(e.target.value)}
                className="rounded-lg border border-white/10 bg-[#111] px-3 py-2 text-sm text-white" />
            </label>
            <label className="grid gap-1 text-xs text-white/60">
              Notas
              <textarea value={notes} maxLength={320} onChange={e => setNotes(e.target.value)}
                className="rounded-lg border border-white/10 bg-[#111] px-3 py-2 text-sm text-white" />
            </label>
          </div>

          {/* Total + Confirmación */}
          {items.length > 0 && (
            <div className="space-y-3 pt-3 border-t border-white/5">
              <label className="block text-xs text-white/50">
                Precio especial (opcional)
                <div className="mt-1.5 flex items-center rounded-lg border border-white/10 bg-[#111] px-3 focus-within:border-primary/50">
                  <span className="text-sm text-white/40">$</span>
                  <input
                    type="number"
                    min="0"
                    max={100000000}
                    step="0.01"
                    inputMode="decimal"
                    aria-invalid={specialPriceTooLow}
                    value={specialPrice}
                    onChange={e => setSpecialPrice(e.target.value)}
                    placeholder={`Normal: ${regularTotal.toLocaleString('es-AR')}`}
                    className="w-full bg-transparent px-2 py-2.5 text-sm text-white placeholder:text-white/25 focus:outline-none"
                  />
                </div>
                <span className="mt-1 block text-[11px] text-white/35">
                  Ingresá el total final acordado. La diferencia se calcula y guarda automáticamente.
                </span>
              </label>
              {specialPriceTooLow && <p role="alert" className="text-xs text-red-400">El precio especial no puede ser inferior al costo de envío. Ajustalo en Costo de envío o ingresá $0 si va sin cargo.</p>}
              {couponCode.trim() && !couponMatches && <p className="text-xs text-white/60">El cupón se valida y el descuento se calcula al guardar.</p>}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="text-sm text-white/50">
                  {discountAmount > 0 && (
                    <p className="mb-1 text-xs text-emerald-400">
                      Precio normal ${regularTotal.toLocaleString('es-AR')} · Descuento {discountPercent.toFixed(2)}% (−${discountAmount.toLocaleString('es-AR')})
                    </p>
                  )}
                  {priceAdjustmentAmount > 0 && (
                    <p className="mb-1 text-xs text-amber-400">
                      Precio normal ${regularTotal.toLocaleString('es-AR')} · Ajuste +${priceAdjustmentAmount.toLocaleString('es-AR')}{regularTotal > 0 ? ` (+${priceAdjustmentPercent.toFixed(2)}%)` : ''}
                    </p>
                  )}
                  {couponCode.trim() && !couponMatches ? 'Total antes del cupón' : 'Total final'}:{' '}
                  <span className="text-primary font-bold text-base">
                    ${total.toLocaleString('es-AR')}
                  </span>
                  {deliveryCost > 0 && <span className="text-xs ml-1 text-white/30">(incl. envío)</span>}
                </div>
                <button
                  onClick={handleSubmit}
                  disabled={submitting || (deliveryLoading && !shippingInput?.trim())}
                  className="flex items-center justify-center gap-2 px-4 py-2.5 bg-primary text-black font-bold rounded-lg text-sm hover:bg-primary/90 active:scale-95 transition-all disabled:opacity-50 w-full sm:w-auto"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {original ? 'Guardar cambios' : 'Confirmar pedido'}
                </button>
              </div>
            </div>
          )}

          {error && <p role="alert" className="text-red-400 text-xs">{error}</p>}
        </div>
      )}
      {configuring && <ProductConfigurator product={configuring.product}
        initial={items.find(item => item.lineId === configuring.lineId)?.ingredientes}
        onClose={() => setConfiguring(null)}
        onConfirm={(ingredientes, detail) => {
          if (configuring.lineId) {
            setItems(current => current.map(item => item.lineId === configuring.lineId
              ? { ...item, ingredientes, price: item.originalIndex === undefined ? detail.price : item.price }
              : item));
          } else addProduct(configuring.product.id, ingredientes, detail);
          setConfiguring(null);
        }} />}
    </div>
  );
}
