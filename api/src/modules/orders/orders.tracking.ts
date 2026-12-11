import { createHmac, timingSafeEqual } from 'node:crypto';
import { OrderModel } from './orders.model';

const trackingDurationMs = 48 * 60 * 60 * 1000;

export function trackingSigner() {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('Falta configurar la clave de seguimiento');
  return (id: string) => createHmac('sha256', secret).update(`order-tracking:v1:${id}`).digest('hex');
}

export async function findTrackedOrder(authorization?: string) {
  const match = authorization?.match(/^Bearer ([a-f0-9]{24})\.([a-f0-9]{64})$/);
  if (!match) return null;

  const [, id, signature] = match;
  const expected = trackingSigner()(id);
  if (!timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(expected, 'hex'))) return null;

  const order = await OrderModel.findOne({
    _id: id, deleted: { $ne: true }, createdAt: { $gte: new Date(Date.now() - trackingDurationMs) },
  }).select('customer.name customer.address delivery.address deliveryType deliveryPending deliveryCost paymentMethod status notes items subtotal discountAmount discountPercent couponDiscountType specialPriceAdjustmentAmount specialPriceAdjustmentPercent surcharge total couponCode').lean();
  if (!order) return null;

  return {
    orderReference: id.slice(-4),
    customerName: order.customer.name,
    deliveryType: order.deliveryType,
    deliveryAddress: order.deliveryType === 'delivery' ? order.delivery?.address ?? order.customer.address ?? null : null,
    deliveryPending: order.deliveryPending,
    deliveryCost: order.deliveryCost ?? 0,
    paymentMethod: order.paymentMethod,
    status: order.status,
    notes: order.notes ?? '',
    items: order.items.map(item => {
      const addons = (item.addons ?? []).map(addon => ({
        name: addon.title ?? addon.name, quantity: addon.quantity,
      }));
      return {
        title: item.title,
        quantity: item.quantity,
        addons,
        ingredientes: (item.ingredientes ?? []).map(entry => ({ nombre: entry.ingredienteNombre, cantidad: entry.cantidad })),
        itemTotal: (item.price + (item.precioIngredientes ?? 0) +
          (item.addons ?? []).reduce((sum, addon) => sum + addon.price * addon.quantity, 0)) * item.quantity,
      };
    }),
    subtotal: order.subtotal,
    discount: order.discountAmount ?? (order.subtotal * (order.discountPercent ?? 0)) / 100,
    couponDiscountType: order.couponDiscountType,
    specialPriceAdjustmentAmount: order.specialPriceAdjustmentAmount ?? 0,
    specialPriceAdjustmentPercent: order.specialPriceAdjustmentPercent ?? 0,
    surcharge: order.surcharge ?? 0,
    total: order.total,
    couponCode: order.couponCode ?? null,
  };
}
