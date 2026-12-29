import type { SelectedIngredient } from '@/types';

export function ingredientKey(items: SelectedIngredient[] = []) {
  return JSON.stringify(items.map(i => [i.grupoId, i.ingredienteId, i.cantidad, i.precio ?? 0]).sort());
}

export function lineTotal(price: number, quantity: number, ingredients: SelectedIngredient[] = [], extras: number) {
  return (price + ingredients.reduce((sum, i) => sum + (i.precio ?? 0) * i.cantidad, 0)) * quantity + extras;
}

export function combineExtras<T extends { quantity: number }>(left: T[], right: T[], key: (a: T) => string) {
  const byId = new Map(left.map(a => [key(a), a]));
  for (const extra of right) {
    const current = byId.get(key(extra));
    byId.set(key(extra), current ? { ...current, quantity: current.quantity + extra.quantity } : extra);
  }
  return Array.from(byId.values());
}

type Line = { quantity: number };

export function mergeLines<T extends Line>(items: T[], matches: (a: T, b: T) => boolean, resize: (line: T, quantity: number, incoming: T) => T) {
  const merged: T[] = [];
  for (const item of items) {
    const index = merged.findIndex(other => matches(other, item));
    if (index < 0) merged.push(item);
    else merged[index] = resize(merged[index], merged[index].quantity + item.quantity, item);
  }
  return merged;
}

export const orderLineLimitMessage = 'El pedido admite hasta 100 líneas. Reducí la cantidad de productos o dividí el pedido.';

export const maxExtras = 10;
export function quantityError(items: {quantity: number; addons: {quantity: number}[]}[]) {
  if (items.length > 100) return orderLineLimitMessage;
  if (items.some(i => i.quantity > 999)) return 'El máximo es de 999 unidades por producto.';
  if (items.some(i => i.addons.some(a => a.quantity > maxExtras))) {
    return 'Podés elegir hasta 10 unidades de cada adicional por grupo. Revisá las cantidades.';
  }
  return '';
}
