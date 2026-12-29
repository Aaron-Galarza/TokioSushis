import { changeOne, individualizeExtras, mergeLines } from '../../../lib/orderLines';
import type { LineItem } from '../hooks/useQuickOrder';

function configuration(line: LineItem) {
  return JSON.stringify([
    line.originalIndex, line.productId, line.price,
    line.ingredientes.map(i => [i.grupoId, i.ingredienteId, i.cantidad, i.precio ?? 0]).sort(),
    line.addons.map(a => [a.addonId, a.quantity, a.price]).sort(),
  ]);
}

export function changeAddon(items: LineItem[], lineId: string, addon: { _id: string; title: string; price: number }, delta: number, remainderId: string) {
  const index = items.findIndex(line => line.lineId === lineId);
  const existing = items[index]?.addons.find(a => a.addonId === addon._id);
  if (index < 0 || !delta || (!existing && delta < 0)) return items;
  const changed = changeOne(items, index, line => {
    const addons = existing
      ? line.addons.map(a => a === existing ? { ...a, quantity: a.quantity + delta } : a).filter(a => a.quantity > 0)
      : [...line.addons, { addonId: addon._id, title: addon.title, price: addon.price, quantity: delta }];
    return { ...line, addons };
  }, (line, quantity) => ({ ...line, quantity, lineId: remainderId }));
  return groupManualLines(changed);
}

export function manualUnits(line: LineItem) {
  return individualizeExtras(line, (unit, index) => ({
    ...unit, lineId: index ? line.lineId + ':' + index : line.lineId,
  }));
}

export function groupManualLines(items: LineItem[], restoreOriginal = false) {
  const keys = new Map(items.map(line => [line.lineId, configuration(line)]));
  return mergeLines(items,
    (a, b) => (!a.addons.length || (restoreOriginal && a.originalIndex !== undefined)) &&
      a.quantity + b.quantity <= 999 && keys.get(a.lineId) === keys.get(b.lineId),
    (line, quantity) => ({ ...line, quantity }),
  );
}

export function changeManualQuantity(items: LineItem[], lineId: string, delta: number, newId: string) {
  return items.flatMap(line => {
    if (line.lineId !== lineId) return [line];
    if (delta === 1 && line.addons.length) return [line, { ...line, lineId: newId }];
    const quantity = Math.min(999, line.quantity + delta);
    return quantity > 0 ? [{ ...line, quantity }] : [];
  });
}
