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

export function changeOne<T extends Line>(items: T[], index: number, edit: (item: T) => T, remainder: (item: T, qty: number) => T) {
  const item = items[index];
  if (!item) return items;
  const next = items.slice();
  next[index] = edit({ ...item, quantity: 1 });
  if (item.quantity > 1) next.splice(index + 1, 0, remainder(item, item.quantity - 1));
  return next;
}

export function individualizeExtras<T extends Line & { addons: readonly unknown[] }>(
  line: T, unit: (line: T, index: number) => T,
): T[] {
  if (!line.addons.length || line.quantity <= 1) return [line];
  return Array.from({ length: line.quantity }, (_, index) => unit({ ...line, quantity: 1 }, index));
}

export const orderLineLimitMessage = 'El pedido admite hasta 100 líneas. Reducí la cantidad de productos o dividí el pedido.';
