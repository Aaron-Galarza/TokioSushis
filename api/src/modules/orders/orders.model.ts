import mongoose, { Schema, Document } from 'mongoose';

export type OrderStatus = 'pending' | 'in-preparation' | 'ready' | 'delivered' | 'cancelled';
export const validOrderStatus: OrderStatus[] = ['pending', 'in-preparation', 'ready', 'delivered', 'cancelled'];

export interface iCartAddon {
  addonId: string;
  title: string;
  name?: string;
  price: number;
  quantity: number;
}

export interface iCartItem {
  productId: string;
  title: string;
  price: number;
  quantity: number;
  addons?: iCartAddon[];
  ingredientes?: Array<{
    grupoId: string; grupoNombre: string; ingredienteId: string;
    ingredienteNombre: string; precio: number; cantidad: number;
  }>;
  stockDebited?: number;
  precioIngredientes?: number;
}

const CartIngredientSchema = new Schema({
  grupoId: { type: String, required: true }, grupoNombre: { type: String, required: true },
  ingredienteId: { type: String, required: true }, ingredienteNombre: { type: String, required: true },
  precio: { type: Number, required: true, min: 0 }, cantidad: { type: Number, required: true, min: 1 },
}, { _id: false });

type PaymentMethod = 'cash' | 'debito' | 'credito' | 'transferencia';
const validPaymentMethods: PaymentMethod[] = ['cash', 'debito', 'credito', 'transferencia'];

export interface iOrder extends Document {
  __v?: number;
  customer: {
    name: string;
    phone: string;
    address?: string;
  };
  items: iCartItem[];
  notes?: string;
  cancellationReason?: string;
  couponCode?: string;
  couponProductIds?: string[];
  couponProductId?: string;
  couponDiscountType?: 'general' | 'second-unit';
  specialPrice?: number;
  specialPriceAdjustmentAmount?: number;
  specialPriceAdjustmentPercent?: number;
  discountPercent: number;
  discountAmount?: number;
  subtotal: number;
  deliveryType: 'pickup' | 'delivery';
  paymentMethod: PaymentMethod;
  deliveryPending?: boolean;
  deliveryCost: number;
  deliveryCostAssignment?: {
    amount: number;
    assignedAt: Date;
    assignedBy: string;
  };
  surcharge: number; // NUEVO: Monto exacto del recargo por tarjeta de crédito
  delivery?: {
    address?: string;
    coordinates?: {
      lat: number;
      lng: number;
    };
    distanceKm?: number;
  };
  total: number;
  status: OrderStatus;
  requestDigest?: string;
  stockRestored: boolean;
  deleted: boolean;
  createdAt: Date;
}

const CartAddonSchema = new Schema<iCartAddon>({
  addonId: { type: String, required: true },
  title: { type: String, required: true },
  name: { type: String },
  price: { type: Number, required: true, min: 0 },
  quantity: { type: Number, required: true, min: 1, max: 10 },
}, { _id: false });

const CartItemSchema = new Schema<iCartItem>({
  productId: { type: String, required: true },
  title: { type: String, required: true },
  price: { type: Number, required: true, min: 0 },
  quantity: { type: Number, required: true, min: 1 },
  addons: { type: [CartAddonSchema], default: [] },
  ingredientes: { type: [CartIngredientSchema], default: [] },
  stockDebited: { type: Number, min: 0 },
  precioIngredientes: { type: Number, default: 0, min: 0 },
}, { _id: false });

const OrderSchema = new Schema<iOrder>({
  customer: {
    name: { type: String, required: [true, 'El nombre del cliente es obligatorio'] },
    phone: { type: String, required: [true, 'El telefono del cliente es obligatorio'] },
    address: { type: String },
  },
  items: { type: [CartItemSchema], required: true },
  cancellationReason: { type: String, maxlength: 240 },
  notes: { 
    type: String, 
    trim: true,
    maxlength: 320,
    default: ''
  },
  couponCode: { type: String },
  couponProductIds: { type: [String], default: undefined },
  couponProductId: { type: String },
  couponDiscountType: { type: String, enum: ['general', 'second-unit'] },
  specialPrice: { type: Number, min: 0, max: 100_000_000 },
  specialPriceAdjustmentAmount: { type: Number },
  specialPriceAdjustmentPercent: { type: Number },
  discountPercent: { type: Number, default: 0, min: 0 },
  discountAmount: { type: Number, min: 0 },
  subtotal: { type: Number, required: true, min: 0 },
  deliveryType: { type: String, enum: ['pickup', 'delivery'], required: true },
  paymentMethod: { type: String, enum: validPaymentMethods, required: true },
  deliveryPending: { type: Boolean },
  deliveryCost: { type: Number, default: 0, min: 0 },
  deliveryCostAssignment: {
    amount: { type: Number, min: 0 },
    assignedAt: { type: Date },
    assignedBy: { type: String },
  },
  surcharge: { type: Number, default: 0, min: 0 }, // NUEVO: Guardamos el recargo en la BD
  delivery: {
    address: { type: String },
    coordinates: {
      lat: { type: Number },
      lng: { type: Number },
    },
    distanceKm: { type: Number },
  },
  total: { type: Number, required: true, min: 0 },
  status: { type: String, enum: validOrderStatus, default: 'pending' },
  requestDigest: { type: String, select: false },
  stockRestored: { type: Boolean, default: false },
  deleted: { type: Boolean, default: false },
}, { timestamps: true });

OrderSchema.index({ createdAt: -1 });
OrderSchema.index({ status: 1 });

export const OrderModel = mongoose.model<iOrder>('Order', OrderSchema);
