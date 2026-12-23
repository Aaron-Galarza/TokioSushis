import { z } from 'zod';

const couponBaseSchema = z.object({
  code: z.string().min(1, 'El codigo del cupon es obligatorio').optional(),
  Code: z.string().min(1, 'El codigo del cupon es obligatorio').optional(),
  discountPercent: z.number().min(1).max(100).optional(),
  Percent: z.number().min(1).max(100).optional(),
  discountType: z.enum(['general', 'second-unit']).optional(),
  productIds: z.array(z.string().regex(/^[a-f\d]{24}$/i, 'Producto inválido').toLowerCase()).max(1000).optional(),
  productId: z.string().regex(/^[a-f\d]{24}$/i, 'Producto inválido').nullable().optional(),
  active: z.boolean().optional(),
  validDays: z.array(z.string()).optional(),
  validPaymentMethods: z.array(z.enum(['cash', 'debito', 'credito', 'transferencia'])).optional(),
});

const scope = couponBaseSchema.refine(data => !(data.productId && data.productIds), {
  message: 'Indicá una sola lista de productos',
});

export const createCouponSchema = scope
  .refine((data) => data.code || data.Code, {
    message: 'El codigo del cupon es obligatorio',
    path: ['code'],
  })
  .refine((data) => data.discountPercent !== undefined || data.Percent !== undefined, {
    message: 'El porcentaje es obligatorio',
    path: ['discountPercent'],
  });

export const updateCouponSchema = scope;
