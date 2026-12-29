import type { iCartItem } from './orders.model'

function extras(item: iCartItem) {
  return (item.addons ?? []).reduce((sum, a) => sum + a.price * a.quantity, 0)
}

export function lineAmount(item: iCartItem) {
  return (item.price + (item.precioIngredientes ?? 0)) * item.quantity + extras(item)
}

// Solo convertir cantidades anteriores cuando el subtotal guardado confirma el cobro por unidad.
export function savedLines(order: { items: iCartItem[]; subtotal: number }): iCartItem[] {
  const total = order.items.reduce((sum, item) => sum + lineAmount(item), 0)
  if (Math.abs(total - order.subtotal) < 0.005) return order.items
  const previous = order.items.reduce((sum, item) => sum + (item.quantity - 1) * extras(item), total)
  if (Math.abs(previous - order.subtotal) >= 0.005) return order.items
  return order.items.map(item => ({
    ...item, addons: item.addons?.map(a => ({ ...a, quantity: a.quantity * item.quantity })),
  }))
}
