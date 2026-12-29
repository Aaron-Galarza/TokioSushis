import { combineExtras, ingredientKey, lineTotal, mergeLines } from '../../../lib/orderLines';
import type { EditableOrder, LineItem } from '../hooks/useQuickOrder';

export function manualTotal(i: LineItem) {
  return lineTotal(i.price, i.quantity, i.ingredientes, i.addons.reduce((s, a) => s + a.price * a.quantity, 0));
}

export function changeAddon(items: LineItem[], lineId: string, addon: { _id: string; title: string; price: number }, delta: number) {
  return items.map(line => {
    if (line.lineId !== lineId) return line;
    const addons = combineExtras(line.addons, [
      { addonId: addon._id, title: addon.title, price: addon.price, quantity: delta },
    ], a => a.addonId).filter(a => a.quantity > 0);
    return { ...line, addons };
  });
}

function origins(line: LineItem) {
  return line.origins ?? (line.originalIndex === undefined ? [] : [line.originalIndex]);
}

export function groupManualLines(items: LineItem[]) {
  return mergeLines(items,
    (a, b) => a.productId === b.productId && a.price === b.price &&
      a.quantity + b.quantity <= 999 &&
      !a.addons.some(x => b.addons.some(y => x.addonId === y.addonId && x.price !== y.price)) &&
      ingredientKey(a.ingredientes) === ingredientKey(b.ingredientes),
    (line, quantity, incoming) => ({
      ...line, quantity,
      originalIndex: line.originalIndex ?? incoming.originalIndex,
      origins: Array.from(new Set([...origins(line), ...origins(incoming)])),
      addons: combineExtras(line.addons, incoming.addons, a => a.addonId),
    }),
  );
}

export function changeManualQuantity(items: LineItem[], lineId: string, delta: number) {
  return items.map(line => line.lineId === lineId ? { ...line, quantity: Math.min(999, line.quantity + delta) } : line)
    .filter(line => line.quantity > 0);
}

export function changeIngredients(items: LineItem[], id: string, ingredientes: LineItem['ingredientes'], price: number, newId: string) {
  return groupManualLines(items.flatMap(line => {
    if (line.lineId !== id) return [line];
    const updated = { ...line, ingredientes, price: line.originalIndex === undefined ? price : line.price };
    if (line.quantity === 1) return [updated];
    return [{ ...line, quantity: line.quantity - 1 }, { ...updated, lineId: newId, quantity: 1, addons: [] }];
  }));
}

// Conservar las referencias al editar pedidos guardados en varias filas.
// El desglose solo se usa al guardar y al comparar con el pedido original.
export function submissionLines(items: LineItem[], original: EditableOrder['items']) {
  const available = original.map(item => item.quantity);
  return items.flatMap(line => {
    const sources = origins(line);
    if (!sources.length) return [line];
    const parts: LineItem[] = [];
    let pending = line.quantity;
    for (const index of sources) {
      const quantity = Math.min(pending, available[index]);
      if (quantity === 0) continue;
      parts.push({ ...line, originalIndex: index, quantity, addons: [] });
      available[index] -= quantity;
      pending -= quantity;
    }
    if (!parts.length) return [line];
    parts[0].quantity += pending;
    for (const addon of line.addons) {
      let left = addon.quantity;
      for (const part of parts) {
        const prior = original[part.originalIndex!].addons?.find(a => a.addonId === addon.addonId);
        if (!prior || !left) continue;
        const quantity = Math.min(prior.quantity, left);
        part.addons.push({ ...addon, quantity });
        left -= quantity;
      }
      if (left) {
        const target = parts.find(part => part.addons.some(a => a.addonId === addon.addonId)) ?? parts[0];
        target.addons = combineExtras(target.addons, [{ ...addon, quantity: left }], a => a.addonId);
      }
    }
    return parts;
  });
}
