import mongoose, { Schema, Document } from 'mongoose';

export interface iCoupon extends Document {
  code: string;
  discountPercent: number;
  discountType?: 'general' | 'second-unit';
  productIds?: mongoose.Types.ObjectId[];
  productId?: mongoose.Types.ObjectId | null;
  active: boolean;
  validDays: string[];
  validPaymentMethods: string[];
}

const CouponSchema = new Schema<iCoupon>({
  code: {
    type: String,
    required: [true, 'El codigo del cupon es obligatorio'],
    unique: true,
    trim: true,
    uppercase: true,
  },
  discountPercent: {
    type: Number,
    required: [true, 'El porcentaje es obligatorio'],
    min: [1, 'El porcentaje debe ser mayor a 0'],
    max: [100, 'El porcentaje no puede superar 100'],
  },
  discountType: {
    type: String,
    enum: ['general', 'second-unit'],
    default: 'general',
  },
  productIds: { type: [{ type: Schema.Types.ObjectId, ref: 'Producto' }], default: undefined },
  productId: {
    type: Schema.Types.ObjectId,
    ref: 'Producto',
    default: null,
  },
  active: {
    type: Boolean,
    default: true,
    index: true,
  },
  validDays: {
    type: [String],
    default: [],
  },
  validPaymentMethods: {
    type: [String],
    enum: ['cash', 'debito', 'credito', 'transferencia'],
    default: [],
  },
}, { timestamps: true });

export const CouponModel = mongoose.model<iCoupon>('Coupon', CouponSchema);
