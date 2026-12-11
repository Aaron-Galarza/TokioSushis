import { z } from 'zod';
import { normalizePhone } from '../../utils/phone';

const phoneSchema = z.string().max(40).transform((value, ctx) => {
  const phone = normalizePhone(value);
  if (!phone) {
    ctx.addIssue({ code: 'custom', message: 'Ingresá un teléfono de entre 7 y 15 dígitos, sin letras' });
    return z.NEVER;
  }
  return phone;
});

const CartAddonSchema = z.object({
  addonId: z.string().regex(/^[a-f0-9]{24}$/i),
  quantity: z.number({ message: 'La cantidad del adicional debe ser un numero' })
    .int()
    .min(1, 'La cantidad del adicional debe ser al menos 1')
    .max(10, 'La cantidad del adicional no puede superar 10'),
});

const CartItemSchema = z.object({
  productId: z.string().regex(/^[a-f0-9]{24}$/i),
  quantity: z.number({ message: 'La cantidad debe ser un numero' })
    .int()
    .min(1, 'La cantidad debe ser al menos 1').max(999),
  addons: z.array(CartAddonSchema).max(50).optional(),
  ingredientes: z.array(z.object({
    grupoId: z.string().regex(/^[a-f\d]{24}$/i),
    ingredienteId: z.string().regex(/^[a-f\d]{24}$/i),
    cantidad: z.number().int().min(1).optional(),
  })).max(100).optional(),
});

const CoordinatesSchema = z.object({
  lat: z.number({ message: 'La latitud debe ser un número' }).min(-90).max(90),
  lng: z.number({ message: 'La longitud debe ser un número' }).min(-180).max(180),
});

const orderFields = {
  requestId: z.uuidv4().optional(),
  customer: z.object({
    name: z.string().trim().min(1, 'El nombre del cliente es obligatorio'),
    phone: phoneSchema,
    // Opcional para pedidos de caja; el checkout público siempre lo envía.
    phoneConfirmation: phoneSchema.optional(),
    address: z.string().optional(),
  }).superRefine((customer, ctx) => {
    if (customer.phoneConfirmation !== undefined && customer.phone !== customer.phoneConfirmation) {
      ctx.addIssue({ code: 'custom', message: 'Los teléfonos no coinciden', path: ['phoneConfirmation'] });
    }
  }).transform(({ phoneConfirmation: _confirmation, ...customer }) => customer),
  items: z.array(CartItemSchema).max(100).min(1, 'El carrito no puede estar vacio'),
  deliveryType: z.enum(['pickup', 'delivery'], {
    message: 'Tipo de entrega invalido. Opciones: pickup, delivery',
  }),
  // 💳 Métodos de pago unificados de verdad
  paymentMethod: z.enum(['cash', 'debito', 'credito', 'transferencia'], {
    message: 'Método de pago inválido. Opciones: cash, debito, credito, transferencia',
  }),
  // 📝 Notas sanitizadas: remueve HTML/caracteres raros y limita longitud
  notes: z.string()
    .max(60, 'Las notas no pueden superar los 60 caracteres')
    .optional()
    .transform(val => {
      if (!val) return '';
      return val
        .toLowerCase()                     // Todo a minúsculas
        .replace(/<\/?[^>]+(>|$)/g, "")     // Remueve tags HTML por si acaso
        .replace(/[^a-zñáéíóúü\s]/g, "")   // Filtro estricto: solo letras y espacios
        .trim();                           // Limpia espacios sobrantes en los extremos
  }),
  couponCode: z.string().optional(),
  // Solo se permite para pedidos manuales de administración (se verifica en la ruta).
  specialPrice: z.number().finite().min(0, 'El precio especial no puede ser negativo').max(100_000_000).optional(),
  delivery: z.object({
    address: z.string().optional(),
    coordinates: CoordinatesSchema.optional(),
  }).optional(),
};

function validateDelivery(data: { deliveryType: string; delivery?: { address?: string }; customer: { address?: string } }, ctx: z.RefinementCtx) {
  if (data.deliveryType === 'delivery') {
    const address = data.delivery?.address ?? data.customer?.address;
    if (!address || !address.trim()) {
      ctx.addIssue({
        code: "custom",
        message: 'La dirección es obligatoria para envíos a domicilio',
        path: ['delivery', 'address'],
      });
    }
  }
}

export const createOrderSchema = z.object(orderFields).superRefine(validateDelivery);

const manualOrderFields = {
  ...orderFields,
  notes: z.string().max(320).optional(),
  couponCode: z.string().trim().max(100).optional(),
  deliveryCost: z.number().finite().min(0).max(100_000_000).optional(),
};

export const manualOrderSchema = z.object(manualOrderFields).omit({ requestId: true }).superRefine(validateDelivery);
export const editOrderSchema = z.object({
  ...manualOrderFields,
  revision: z.number().int().nonnegative(),
  items: z.array(CartItemSchema.extend({ originalIndex: z.number().int().min(0).max(99).optional() })).min(1).max(100),
}).omit({ requestId: true }).superRefine(validateDelivery);

export type CreateOrderInput = z.output<typeof createOrderSchema>;
export type ManualOrderInput = z.output<typeof manualOrderSchema>;
export type EditOrderInput = z.output<typeof editOrderSchema>;
