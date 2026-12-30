import { lineAmount, savedLines } from './orderAmounts'
import { iOrder, iCartItem, iCartAddon, OrderModel, OrderStatus } from './orders.model'
import { couponAmount } from '../coupons/couponAmount'
import * as CouponService from '../coupons/coupons.services'
import * as ProductService from '../productos/products.service'
import * as AdicionalService from '../adicionales/adicionales.service'
import { updateAnalyticsOnDelivery, revertAnalyticsOnDelivery } from '../analytics/analytics.service'
import { checkStoreStatus } from '../Schedules/Schedule.service'
import { calculateDelivery } from '../delivery/delivery.service'
import { DeliveryConfigModel } from '../delivery/delivery.model'
import { AppError } from '../../utils/AppError'
import { argToUTC } from '../../utils/Timezone'
import { Range, getRangeStartDate } from '../../utils/dateRange'
import { createHash } from 'node:crypto'
import mongoose, { type ClientSession } from 'mongoose'
import { CategoriaModel } from '../categorias/categorias.model'
import { ProductModel } from '../productos/products.model'
import { resolveProductConfiguration } from '../productos/productConfig.resolver'
import { validateProductConfiguration } from '../productos/productOptions.service'
import { calculateSpecialPriceAdjustment } from './specialPrice'
import { canTransitionOrderStatus } from './orderStatusTransitions'
import type { CreateOrderInput, EditOrderInput, ManualOrderInput } from './orders.schema'

type OrderInput = (CreateOrderInput | ManualOrderInput | EditOrderInput) & { requestId?: string; deliveryCost?: number }
type ItemInput = EditOrderInput['items'][number]

export function canEditOrder(status: OrderStatus) {
  return status === 'pending' || status === 'in-preparation'
}

// Recargo del 15% por pago con tarjeta de crédito, sobre la base neta (subtotal - descuentos + envío)
const applyCreditSurcharge = (baseTotal: number, paymentMethod: string): { total: number; surcharge: number } => {
  const surcharge = paymentMethod === 'credito' ? Math.round(baseTotal * 0.15) : 0
  return { total: baseTotal + surcharge, surcharge }
}

const restoreStock = async (order: iOrder, choice: boolean | undefined, session: ClientSession) => {
  const items = order.items.filter(item => (item.stockDebited ?? 0) > 0)
  if (order.stockRestored || !items.length) return false
  if (choice === undefined) throw new AppError(409, 'Indicá si querés reponer el stock del pedido')
  if (!choice) return false
  for (const item of items) {
    const result = await ProductModel.updateOne(
      { _id: item.productId },
      { $inc: { stock: item.stockDebited! } },
      { session }
    )
    if (!result.matchedCount) throw new AppError(409, 'No se pudo reponer un producto eliminado')
  }
  return true
}

export const createOrder = async (orderData: OrderInput) => {
  const id = orderData.requestId && createHash('sha256').update(orderData.requestId).digest('hex').slice(0, 24)
  const digest = id && createHash('sha256').update(JSON.stringify(orderData)).digest('hex')
  async function previous() {
    const order = await OrderModel.findById(id).select('+requestDigest')
    if (order && order.requestDigest !== digest) throw new AppError(409, 'La confirmación corresponde a otro pedido')
    return order
  }
  if (id) {
    const order = await previous()
    if (order) return { order, created: false }
  }
  try {
    const order = await saveOrder(orderData, id ? { _id: id, requestDigest: digest } : {})
    return { order, created: true }
  } catch (error) {
    if (id) {
      const order = await previous()
      if (order) return { order, created: false }
    }
    throw error
  }
}

function ingredientKey(entries: ItemInput['ingredientes']) {
  return JSON.stringify((entries ?? []).map(i => [i.grupoId, i.ingredienteId, i.cantidad ?? 1]).sort())
}

async function resolveOrderItem(item: ItemInput, original?: iCartItem, allocated = 0): Promise<iCartItem> {
  const configurationChanged = !original || ingredientKey(item.ingredientes) !== ingredientKey(original.ingredientes)
  const previousAddons = new Map((original?.addons ?? []).map(addon => [addon.addonId, addon]))
  // Las partes de una misma linea comparten las unidades y el stock ya descontado.
  const remaining = Math.max(0, (original?.quantity ?? 0) - allocated)
  const needsProduct = configurationChanged || item.quantity > remaining ||
    (item.addons ?? []).some(addon => !previousAddons.has(addon.addonId))
  const product = needsProduct ? await ProductService.viewById(item.productId) : null
  if (needsProduct) {
    if (!product) throw new AppError(404, 'El producto del pedido ya no existe')
    if (!product.active) throw new AppError(400, `El producto "${product.title}" no está disponible`)
    if (mongoose.isObjectIdOrHexString(product.category) && !await CategoriaModel.exists({ _id: product.category, active: true })) {
      throw new AppError(400, 'La categoría no está disponible')
    }
  }

  let ingredientes = original?.ingredientes ?? []
  let precioIngredientes = original?.precioIngredientes ?? 0
  if (configurationChanged && product) {
    const detailed = product.tipoProducto === 'configurable' ? await ProductService.viewDetailed(item.productId) : null
    const configuration = detailed?.configuracion ?? resolveProductConfiguration(product)
    const selection = validateProductConfiguration(configuration, item.ingredientes ?? [], product.gruposOpciones?.length ?? 0)
    ingredientes = selection.ingredientes
    precioIngredientes = selection.precioIngredientes
  }

  if (new Set(item.addons?.map(addon => addon.addonId)).size !== (item.addons?.length ?? 0)) {
    throw new AppError(400, 'Un adicional está repetido en el producto')
  }
  const addons = await Promise.all((item.addons ?? []).map(async (addon): Promise<iCartAddon> => {
    const previous = previousAddons.get(addon.addonId)
    if (previous) return { addonId: previous.addonId, title: previous.title ?? previous.name ?? 'Adicional', name: previous.name, price: previous.price, quantity: addon.quantity }
    const extra = await AdicionalService.viewById(addon.addonId)
    if (!extra) throw new AppError(404, 'El adicional del pedido ya no existe')
    if (!extra.active || (extra.categories?.length && !extra.categories.some(category => String(category) === String(product?.category)))) {
      throw new AppError(400, `El adicional "${extra.title}" no está disponible para este producto`)
    }
    return { ...addon, title: extra.title, name: extra.title, price: extra.price }
  }))

  const retainedDebit = Math.min(item.quantity, remaining, Math.max(0, (original?.stockDebited ?? 0) - allocated))
  const extraDebit = product?.controlStock ? Math.max(0, item.quantity - remaining) : 0
  return {
    productId: item.productId,
    title: original?.title ?? product!.title,
    price: original?.price ?? product!.price,
    quantity: item.quantity,
    stockDebited: retainedDebit + extraDebit,
    addons,
    ingredientes,
    precioIngredientes,
  }
}

function savedDiscount(order: iOrder) {
  return order.discountAmount ?? couponAmount(
    order.items,
    order.couponProductIds ?? (order.couponProductId ? [order.couponProductId] : []),
    order.discountPercent ?? 0,
    order.couponDiscountType === 'second-unit',
  )
}

export async function buildOrder(orderData: OrderInput, previous?: iOrder) {
  const referenced = new Map<number, number>()
  const items = await Promise.all(orderData.items.map((item: ItemInput) => {
    const index = item.originalIndex
    if (index === undefined) return resolveOrderItem(item)
    const original = previous?.items[index]
    const allocated = referenced.get(index) ?? 0
    if (!original || String(original.productId) !== item.productId || allocated + item.quantity > 999) {
      throw new AppError(400, 'Un producto de la edición no coincide con el pedido original')
    }
    referenced.set(index, allocated + item.quantity)
    return resolveOrderItem(item, original, allocated)
  }))
  const sameBasket = !!previous && items.length === previous.items.length && referenced.size === items.length &&
    orderData.items.every((item: ItemInput, index) => {
      const original = previous.items[item.originalIndex!]
      return original.quantity === items[index].quantity && lineAmount(original) === lineAmount(items[index])
    })

  const subTotal = items.reduce((sum, item) => sum + lineAmount(item), 0)

  let total = subTotal
  let discountPercent = 0
  let discountAmount = 0
  let specialPriceAdjustmentAmount: number | undefined
  let specialPriceAdjustmentPercent: number | undefined
  let couponProductIds: string[] | undefined
  let couponProductId: string | undefined
  let couponDiscountType: 'general' | 'second-unit' | undefined
  const couponCode = orderData.couponCode?.trim() || undefined
  if (couponCode && orderData.specialPrice !== undefined) {
    throw new AppError(400, 'No se puede combinar un precio especial con un cupón')
  }
  if (couponCode && previous && couponCode === previous.couponCode && sameBasket &&
      orderData.paymentMethod === previous.paymentMethod && orderData.deliveryType === previous.deliveryType) {
    discountPercent = previous.discountPercent ?? 0
    couponProductIds = previous.couponProductIds
    couponProductId = previous.couponProductId
    couponDiscountType = previous.couponDiscountType
    discountAmount = savedDiscount(previous)
    total -= discountAmount
  } else if (couponCode) {
    const coupon = await CouponService.search(couponCode)
    if (!coupon) throw new AppError(404, 'El cupón ingresado no es válido o ya no existe')
    
    const couponError = CouponService.validateCoupon(
      coupon,
      orderData.paymentMethod,
      orderData.deliveryType,
      items.map(item => item.productId),
      items.map(item => ({ productId: item.productId, quantity: item.quantity })),
    );
    if (couponError) {
      throw new AppError(400, couponError);
    }
    
    discountPercent = coupon.discountPercent
    couponDiscountType = coupon.discountType ?? 'general'
    couponProductIds = CouponService.linkedIds(coupon)
    if (coupon.productId) {
      couponProductId = String(coupon.productId)
    }
    discountAmount = CouponService.calculateCouponDiscount(coupon, items)
    total = subTotal - discountAmount
  }

  let deliveryPending = false
  let deliveryCost = 0
  let delivery: iOrder['delivery']
  if (orderData.deliveryType === 'delivery') {
    const address = orderData.delivery?.address ?? orderData.customer.address
    const coordinates = orderData.delivery?.coordinates
    const oldCoordinates = previous?.delivery?.coordinates
    const sameDestination = previous?.deliveryType === 'delivery' &&
      address === (previous.delivery?.address ?? previous.customer.address) &&
      coordinates?.lat === oldCoordinates?.lat && coordinates?.lng === oldCoordinates?.lng

    delivery = { address, coordinates, ...(sameDestination ? { distanceKm: previous?.delivery?.distanceKm } : {}) }
    deliveryPending = true
    const freeDelivery = !previous && (await DeliveryConfigModel.getOrCreateConfig()).freeDelivery === true
    if (freeDelivery) {
      deliveryCost = 0
      deliveryPending = false
    } else if (orderData.deliveryCost !== undefined) {
      deliveryCost = orderData.deliveryCost
      deliveryPending = false
    } else if (sameDestination) {
      deliveryCost = previous?.deliveryCost ?? 0
      deliveryPending = previous?.deliveryPending ?? false
    } else if (coordinates) {
      try {
        const calculation = await calculateDelivery(coordinates.lat, coordinates.lng)
        deliveryCost = calculation.deliveryCost
        if (calculation.distanceKm !== null) delivery.distanceKm = calculation.distanceKm
        deliveryPending = false
      } catch (error) {
        console.error('[DELIVERY_CALC_ERROR]', error)
      }
    }
    total += deliveryCost
  } else if (orderData.deliveryCost !== undefined) {
    throw new AppError(400, 'El retiro no admite costo de envío')
  }

  // 🔥 RECARGO POR TARJETA DE CRÉDITO (15%)
  const surchargeResult = applyCreditSurcharge(total, orderData.paymentMethod)
  total = surchargeResult.total
  const surcharge = surchargeResult.surcharge

  if (orderData.specialPrice !== undefined) {
    const priceAdjustment = calculateSpecialPriceAdjustment(total, orderData.specialPrice, deliveryCost)
    discountPercent = priceAdjustment.discountPercent
    discountAmount = priceAdjustment.discountAmount
    specialPriceAdjustmentAmount = priceAdjustment.adjustmentAmount
    specialPriceAdjustmentPercent = priceAdjustment.adjustmentPercent
    total = priceAdjustment.total
  }

  return {
    customer:      orderData.customer,
    items,
    deliveryType:  orderData.deliveryType,
    paymentMethod: orderData.paymentMethod,
    couponCode,
    couponProductIds,
    couponProductId,
    couponDiscountType,
    specialPrice: orderData.specialPrice,
    specialPriceAdjustmentAmount,
    specialPriceAdjustmentPercent,
    discountPercent,
    discountAmount,
    subtotal:      subTotal,
    deliveryCost,
    deliveryPending,
    surcharge, // NUEVO: Guardamos el recargo aplicado
    delivery,
    total:         Math.max(0, total),
    notes:         orderData.notes
  }

}

async function applyStockChanges(items: iCartItem[], previous: iCartItem[], session: ClientSession) {
  const changes = new Map<string, { title: string; units: number }>()
  for (const item of previous) {
    changes.set(item.productId, { title: item.title, units: (changes.get(item.productId)?.units ?? 0) - (item.stockDebited ?? 0) })
  }
  for (const item of items) {
    changes.set(item.productId, { title: item.title, units: (changes.get(item.productId)?.units ?? 0) + (item.stockDebited ?? 0) })
  }
  for (const [id, { title, units }] of changes) {
    if (!units) continue
    const result = await ProductModel.updateOne(
      units > 0 ? { _id: id, active: true, controlStock: true, stock: { $gte: units } } : { _id: id },
      { $inc: { stock: -units } },
      { session },
    )
    if (units > 0 && !result.matchedCount) throw new AppError(400, `Stock insuficiente o no disponible para "${title}"`)
  }
}

async function saveOrder(orderData: OrderInput, identity: { _id?: string; requestDigest?: string }) {
  const storeStatus = await checkStoreStatus()
  if (!storeStatus.isOpen) throw new AppError(423, storeStatus.message || 'El negocio está cerrado en este momento')
  const payload = await buildOrder(orderData)
  return mongoose.connection.transaction(async session => {
    await applyStockChanges(payload.items, [], session)
    return new OrderModel({ ...payload, ...identity }).save({ session })
  })
}

function assertEditable(order: iOrder, revision: number) {
  if (!canEditOrder(order.status)) throw new AppError(409, 'Solo se pueden editar pedidos pendientes o en proceso')
  if ((order.__v ?? 0) !== revision) throw new AppError(409, 'El pedido cambió. Cerrá la edición y volvé a abrir el pedido para actualizar los datos.')
}

export async function editOrder(id: string, input: EditOrderInput) {
  if (!mongoose.isObjectIdOrHexString(id)) throw new AppError(400, 'Pedido inválido')
  const original = await OrderModel.findById(id).lean()
  if (!original || original.deleted) return null
  assertEditable(original, input.revision)
  original.items = savedLines(original)
  if (original.deliveryPending && input.deliveryCost !== undefined) {
    throw new AppError(409, 'El costo pendiente debe asignarse desde la acción de confirmación de envío')
  }
  const payload = await buildOrder(input, original)

  return mongoose.connection.transaction(async session => {
    const order = await OrderModel.findById(id).session(session)
    if (!order || order.deleted) return null
    assertEditable(order, input.revision)
    await applyStockChanges(payload.items, order.items, session)
    order.set(payload)
    order.increment()
    return order.save({ session })
  })
}

export async function listOrders(page: number, status?: OrderStatus, range?: Range) {
  const dates = range && {
    $gte: argToUTC(getRangeStartDate(range)),
    ...(range === 'ayer' ? { $lt: argToUTC(getRangeStartDate('hoy')) } : {}),
  }
  const filter = { deleted: { $ne: true }, ...(dates ? { createdAt: dates } : {}) }
  const [rows, groups] = await Promise.all([
    OrderModel.find({ ...filter, ...(status ? { status } : {}) })
      .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * 25).limit(26).lean(),
    OrderModel.aggregate([{ $match: filter }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
  ])
  return { data: rows.slice(0, 25).map(row => ({ ...row, items: savedLines(row) })), hasMore: rows.length > 25, counts: Object.fromEntries(groups.map(g => [g._id, g.count])) }
}

// Reemplazar la función update en orders.service.ts

export const update = async (
  id: string,
  newStatus: OrderStatus,
  newDeliveryCost?: number,
  restock?: boolean,
  cancellationReason?: unknown
): Promise<iOrder | null> => {
  return mongoose.connection.transaction(async session => {
    const oldOrder = await OrderModel.findById(id).session(session);
    if (!oldOrder || oldOrder.deleted) return null;

    const oldStatus = oldOrder.status;
    if (newStatus && !canTransitionOrderStatus(oldStatus, newStatus)) {
      throw new AppError(409, 'Transición de pedido no permitida')
    }
    const updateData: Record<string, number | string | boolean> = {};
    if (newStatus === 'cancelled' && oldStatus !== 'cancelled') {
      const reason = typeof cancellationReason === 'string' ? cancellationReason.trim() : '';
      if (!reason || reason.length > 240) throw new AppError(400, 'Ingresá un motivo de cancelación de hasta 240 caracteres');
      updateData.cancellationReason = reason;
      updateData.notes = [oldOrder.notes, `(CANCELADO: ${reason})`].filter(Boolean).join(' ');
      updateData.stockRestored = await restoreStock(oldOrder, restock, session)
    }
    if (newStatus !== undefined) updateData.status = newStatus;

    if (newDeliveryCost !== undefined) {
      if (oldOrder.deliveryPending) {
        throw new AppError(409, 'El costo pendiente debe asignarse desde la acción de confirmación de envío')
      }
      if (!canEditOrder(oldStatus) || (newStatus && !canEditOrder(newStatus))) {
        throw new AppError(409, 'Solo se puede editar el envío de pedidos pendientes o en proceso')
      }
      if (oldOrder.deliveryType !== 'delivery') throw new AppError(400, 'El retiro no admite costo de envío')
      updateData.deliveryPending = false
      updateData.deliveryCost = newDeliveryCost;
      const discount = oldOrder.specialPrice === undefined
        ? savedDiscount(oldOrder)
        : 0;
      const baseTotal = oldOrder.subtotal - discount + newDeliveryCost;
      const recalculated = applyCreditSurcharge(baseTotal, oldOrder.paymentMethod);
      updateData.surcharge = recalculated.surcharge;
      if (oldOrder.specialPrice !== undefined) {
        const priceAdjustment = calculateSpecialPriceAdjustment(recalculated.total, oldOrder.specialPrice, newDeliveryCost)
        updateData.specialPriceAdjustmentAmount = priceAdjustment.adjustmentAmount
        updateData.specialPriceAdjustmentPercent = priceAdjustment.adjustmentPercent
        updateData.discountAmount = priceAdjustment.discountAmount
        updateData.discountPercent = priceAdjustment.discountPercent
        updateData.total = priceAdjustment.total
      } else {
        updateData.total = Math.max(0, recalculated.total);
      }
    }

    const updatedOrder = await OrderModel.findByIdAndUpdate(id, { $set: updateData, $inc: { __v: 1 } }, {
      returnDocument: 'after', session,
    });
    if (!updatedOrder) return null;

    const nextStatus = newStatus ?? oldStatus;
    const totalChanged = newDeliveryCost !== undefined && updatedOrder.total !== oldOrder.total;
    if (oldStatus === 'delivered' && (nextStatus !== 'delivered' || totalChanged)) {
      await revertAnalyticsOnDelivery(oldOrder, session);
    }
    if (nextStatus === 'delivered' && (oldStatus !== 'delivered' || totalChanged)) {
      await updateAnalyticsOnDelivery(updatedOrder, session);
    }


    return updatedOrder;
  });
};

export const assignPendingDeliveryCost = async (id: string, cost: number, revision: number, adminId: string): Promise<iOrder | null> => {
  return mongoose.connection.transaction(async session => {
    const order = await OrderModel.findById(id).session(session);
    if (!order || order.deleted) return null;
    if (order.deliveryType !== 'delivery' || !order.deliveryPending) {
      throw new AppError(409, 'El pedido ya no tiene un costo de envío pendiente')
    }
    if (!canEditOrder(order.status)) throw new AppError(409, 'Solo se pueden editar pedidos pendientes o en proceso')
    if ((order.__v ?? 0) !== revision) throw new AppError(409, 'El pedido cambió. Actualizá la lista antes de asignar el envío.')

    const discount = order.specialPrice === undefined ? savedDiscount(order) : 0;
    const baseTotal = order.subtotal - discount + cost;
    const recalculated = applyCreditSurcharge(baseTotal, order.paymentMethod);
    const changes: Record<string, unknown> = {
      deliveryPending: false,
      deliveryCost: cost,
      deliveryCostAssignment: { amount: cost, assignedAt: new Date(), assignedBy: adminId },
      surcharge: recalculated.surcharge,
    };
    if (order.specialPrice !== undefined) {
      const priceAdjustment = calculateSpecialPriceAdjustment(recalculated.total, order.specialPrice, cost);
      Object.assign(changes, {
        specialPriceAdjustmentAmount: priceAdjustment.adjustmentAmount,
        specialPriceAdjustmentPercent: priceAdjustment.adjustmentPercent,
        discountAmount: priceAdjustment.discountAmount,
        discountPercent: priceAdjustment.discountPercent,
        total: priceAdjustment.total,
      });
    } else {
      changes.total = Math.max(0, recalculated.total);
    }

    const updated = await OrderModel.findOneAndUpdate(
      { _id: id, __v: revision, deliveryPending: true, deliveryType: 'delivery', status: { $in: ['pending', 'in-preparation'] }, deleted: { $ne: true } },
      { $set: changes, $inc: { __v: 1 } },
      { returnDocument: 'after', session },
    );
    if (!updated) throw new AppError(409, 'El pedido cambió o el costo ya fue asignado. Actualizá la lista.')
    return updated;
  });
};

export const softDelete = async (id: string, restock?: boolean): Promise<iOrder | null> => {
  return mongoose.connection.transaction(async session => {
    const order = await OrderModel.findById(id).session(session);
    if (!order || order.deleted) return order;

    if (order.status === 'delivered') {
      await revertAnalyticsOnDelivery(order, session);
    }
    if (await restoreStock(order, restock, session)) order.stockRestored = true;

    order.deleted = true;
    return order.save({ session });
  });
};
