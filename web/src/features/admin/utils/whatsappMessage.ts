import { TRANSFER_INFO } from '@/constants/admin';
import { formatOrderNumber } from '@/lib/format';

const cleanPhoneNumber = (phone: string): string => {
  const digits = phone.replace(/\D/g, '');
  return digits.length === 10 && !digits.startsWith('54') ? '54' + digits : digits;
};

function getFriendlyPaymentMethod(method: string, deliveryType: string): string {
  const payLabels: Record<string, string> = {
    cash: 'Efectivo',
    transferencia: 'Transferencia',
    debito: 'Débito (POSNET)',
    credito: deliveryType === 'delivery' ? 'Crédito (LINK DE PAGO)' : 'Crédito (POSNET)',
  };
  return payLabels[method] || method || 'A confirmar';
}

export function formatWhatsAppLink(phone: string, order: any): string {
  if (!phone) return '#';
  const cleanPhone = cleanPhoneNumber(phone);

  if (order.status === 'ready') return formatOrderReadyWhatsAppLink(phone, order);
  if (order.status === 'cancelled') return `https://wa.me/${cleanPhone}`;

  const customerName = order.customer?.name || 'Cliente';
  const orderId = formatOrderNumber(order);

  if (order.status === 'delivered') {
    const text = `¡Hola ${customerName}! Somos de Tokyo Sushis 🍣

Queríamos saber cómo estuvo tu pedido #${orderId}. ¿Estaba todo como lo pediste? ¿Te gustó todo?

Si faltó algo o hubo algún inconveniente, contanos por acá así podemos ayudarte.

¡Gracias por elegirnos!`;
    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
  }
  
  const itemsList = (order.items || [])
    .map((item: any) => {
      const title = item.title || 'Producto';
      const quantity = item.quantity || 1;
      const extras = (item.addons || [])
        .map((a: any) => `    + ${a.quantity}x ${a.title || a.name}`)
        .join('\n');
      const ingredientes = (item.ingredientes || [])
        .map((entry: any) => `    ↳ ${entry.cantidad}x ${entry.ingredienteNombre} (${entry.grupoNombre})`)
        .join('\n');
        
      return [`  - ${quantity}x ${title}`, ingredientes, extras].filter(Boolean).join('\n');
    })
    .join('\n');

  const isDelivery = order.deliveryType === 'delivery';
  const deliveryInfo = isDelivery
    ? `Modo: Delivery a domicilio\nDirección: ${order.delivery?.address || 'A confirmar'}`
    : `Modo: Retiro por el local`;

  const notesInfo = order.notes 
    ? `Nota: "${order.notes}"`
    : 'Sin notas ni aclaraciones adicionales.';

  const paymentLabel = getFriendlyPaymentMethod(order.paymentMethod, order.deliveryType);
  const transferInfo = order.paymentMethod === 'transferencia'
    ? `\nTransferencia a: ${TRANSFER_INFO.alias}\nTitular: ${TRANSFER_INFO.holder}`
    : '';

  const discountAmount = order.discountAmount ?? order.discount ?? (order.couponCode
    ? (order.subtotal * (order.discountPercent ?? 0)) / 100
    : 0);
  let financialBreakdown = `Total a abonar: $${order.total?.toLocaleString('es-AR')}`;
  if (order.surcharge > 0 || discountAmount > 0 || order.deliveryCost > 0) {
    financialBreakdown = `Detalle de cuentas:\n` +
      `  - Subtotal: $${order.subtotal?.toLocaleString('es-AR')}\n` +
      (discountAmount > 0 ? `  - Descuento: -$${discountAmount.toLocaleString('es-AR')}\n` : '') +
      (order.deliveryCost > 0 ? `  - Costo de envío: $${order.deliveryCost.toLocaleString('es-AR')}\n` : '') +
      (order.surcharge > 0 ? `  - Recargo Crédito (15%): +$${order.surcharge.toLocaleString('es-AR')}\n` : '') +
      `  Total Final: $${order.total?.toLocaleString('es-AR')}`;
  }

  const inPreparation = order.status === 'in-preparation';
  const greeting = inPreparation
    ? `¡Hola ${customerName}! Estamos preparando tu pedido #${orderId} de Tokyo Sushis 🍣`
    : `¡Hola ${customerName}! Recibimos tu pedido #${orderId} en Tokyo Sushis 🍣`;
  const introduction = inPreparation
    ? 'Tenemos anotado:'
    : 'Queremos confirmar que esté todo como lo querés:';
  const closing = inPreparation
    ? '¿Está todo bien así? Si querés sumar algo o necesitás modificar una opción, escribinos cuanto antes y te confirmamos si todavía podemos hacerlo.'
    : '¿Confirmamos así o querés agregar algo o modificar alguna opción? Contanos y lo revisamos antes de prepararlo.';

  const text = `${greeting}

${introduction}
${itemsList}

${deliveryInfo}
Forma de Pago: ${paymentLabel}${transferInfo}
${notesInfo}

${financialBreakdown}

${closing}`;

  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
}

export function formatOrderReadyWhatsAppLink(phone: string, order: any): string {
  if (!phone) return '#';
  const cleanPhone = cleanPhoneNumber(phone);

  const customerName = order.customer?.name || 'Cliente';
  const orderId = formatOrderNumber(order);
  const isDelivery = order.deliveryType === 'delivery';
  const paymentLabel = getFriendlyPaymentMethod(order.paymentMethod, order.deliveryType);

  let actionReminder = isDelivery
    ? 'El repartidor ya lo tiene y va en camino hacia tu domicilio. Avisanos cuando te llegue.'
    : 'Ya podés pasar por el local a retirarlo.';

  if (order.paymentMethod === 'credito' && isDelivery) {
    actionReminder += `\n\nRecordatorio: Te estaremos enviando el Link de Pago para que puedas procesar el abonado con tarjeta de crédito de forma segura.`;
  }

  const text = `¡Hola ${customerName}! Tu pedido #${orderId} de Tokyo Sushis ya está listo.

${actionReminder}

Forma de Pago: ${paymentLabel}
Monto a abonar: $${order.total?.toLocaleString('es-AR')}`;

  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
}
