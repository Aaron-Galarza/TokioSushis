import { iOrder, iCartItem, iCartAddon, OrderModel, OrderStatus } from './orders.model'
import * as CouponService from '../coupons/coupons.services'
import * as ProductService from '../productos/products.service'
import * as AdicionalService from '../adicionales/adicionales.service'
import { updateAnalyticsOnDelivery, revertAnalyticsOnDelivery } from '../analytics/analytics.service'
import { checkStoreStatus } from '../Schedules/Schedule.service'
import { calculateDelivery } from '../delivery/delivery.service'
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

export const createOrder = async (orderData: any) => {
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

const saveOrder = async (orderData: any, identity: { _id?: string; requestDigest?: string }): Promise<iOrder> => {
  const stockRequirements = new Map<string, { title: string; quantity: number }>()
 
  const storeStatus = await checkStoreStatus()
  if (!storeStatus.isOpen) {
    // 423 (Locked) y no 403: el 403 está reservado por el middleware de auth para token inválido/expirado,
    // y el interceptor del front desloguea ante cualquier 403. "Local cerrado" es una regla de negocio, no un tema de sesión.
    throw new AppError(423, storeStatus.message || 'El negocio está cerrado en este momento')
  }
 
  const items: iCartItem[] = await Promise.all(
    orderData.items.map(async (item: any) => {
 
      const product = await ProductService.viewById(item.productId)
      if (!product) throw new AppError(404, `Producto ${item.productId} no encontrado`)
      if (!product.active) throw new AppError(400, `El producto "${product.title}" no está disponible`)

      if (mongoose.isObjectIdOrHexString(product.category) && !await CategoriaModel.exists({ _id: product.category, active: true })) throw new AppError(400, 'La categoría no está disponible')

      const detailed = product.tipoProducto === 'configurable'
        ? await ProductService.viewDetailed(item.productId) : null
      const configuration = detailed?.configuracion ?? resolveProductConfiguration(product)
      const { ingredientes, precioIngredientes } = validateProductConfiguration(configuration, item.ingredientes ?? [], product.gruposOpciones?.length ?? 0)
 
      if (product.controlStock) {
        if (product.stock <= 0) {
          throw new AppError(400, `El producto "${product.title}" se encuentra agotado`)
        }
        if (item.quantity > product.stock) {
          throw new AppError(400, `Stock insuficiente para "${product.title}". Disponibles: ${product.stock}, solicitados: ${item.quantity}`)
        }
        
        const previous = stockRequirements.get(item.productId)
        stockRequirements.set(item.productId, {
          title: product.title,
          quantity: (previous?.quantity ?? 0) + item.quantity,
        })
      }

      let addons: iCartAddon[] = []
      if (item.addons && item.addons.length > 0) {
        if (new Set(item.addons.map((addon: { addonId: string }) => addon.addonId)).size !== item.addons.length) {
          throw new AppError(400, 'Un adicional está repetido en el producto')
        }
        addons = await Promise.all(
          item.addons.map(async (a: any) => {
            const adicional = await AdicionalService.viewById(a.addonId)
            if (!adicional) throw new AppError(404, `Adicional ${a.addonId} no encontrado`)
            if (!adicional.active || (adicional.categories?.length && !adicional.categories.some(category => String(category) === String(product.category)))) {
              throw new AppError(400, `El adicional "${adicional.title}" no está disponible para este producto`)
            }
            const addonName = adicional.title ?? 'Adicional'
            return {
              addonId:  a.addonId,
              title:    addonName,
              name:     addonName,
              price:    adicional.price,
              quantity: a.quantity
            }
          })
        )
      }
 
      return {
        stockDebited: product.controlStock ? item.quantity : 0,
        productId: item.productId,
        title:     product.title,
        price:     product.price,
        quantity:  item.quantity,
        addons,
        ingredientes,
        precioIngredientes,
      }
    })
  )

  const subTotal = items.reduce((acc, item) => {
    const itemTotal   = (item.price + (item.precioIngredientes ?? 0)) * item.quantity
    const addonsTotal = (item.addons || []).reduce((a, addon) => a + addon.price * addon.quantity, 0)
    return acc + itemTotal + addonsTotal * item.quantity
  }, 0)
 
  let total = subTotal
  let discountPercent = 0
  let discountAmount = 0
  let specialPriceAdjustmentAmount: number | undefined
  let specialPriceAdjustmentPercent: number | undefined
  let couponProductId: string | undefined
  let couponDiscountType: 'general' | 'second-unit' | undefined
  if (orderData.couponCode) {
    const coupon = await CouponService.search(orderData.couponCode)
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
    if (coupon.productId) {
      couponProductId = String(coupon.productId)
    }
    discountAmount = CouponService.calculateCouponDiscount(
      coupon,
      items.map(item => ({
        productId: item.productId,
        quantity: item.quantity,
        unitAmount: item.price + (item.precioIngredientes ?? 0) + (item.addons || []).reduce((sum, addon) => sum + addon.price * addon.quantity, 0),
      })),
      subTotal,
    )
    total = subTotal - discountAmount
  }

  let deliveryPending = false
  let deliveryCost = 0
  let delivery = orderData.delivery

  if (orderData.deliveryType === 'delivery') {
    const address = orderData.delivery?.address ?? orderData.customer?.address
    const coordinates = orderData.delivery?.coordinates

    delivery = {
      address,
      ...(coordinates ? { coordinates } : {}),
    }

    const hasCoordinates = typeof coordinates?.lat === 'number' && typeof coordinates?.lng === 'number'

    deliveryPending = true
    if (hasCoordinates) {
      try {
        const deliveryCalculation = await calculateDelivery(coordinates.lat, coordinates.lng)
        deliveryCost = deliveryCalculation.deliveryCost
        delivery.distanceKm = deliveryCalculation.distanceKm
        total += deliveryCost
        deliveryPending = false
      } catch (error) {
        // 📦 Mapbox no pudo calcular la ruta: el pedido se crea igual y el costo se coordina por WhatsApp
        console.error('[DELIVERY_CALC_ERROR]', error)
      }
    }
  }

  // 🔥 RECARGO POR TARJETA DE CRÉDITO (15%)
  const surchargeResult = applyCreditSurcharge(total, orderData.paymentMethod)
  total = surchargeResult.total
  const surcharge = surchargeResult.surcharge

  if (orderData.specialPrice !== undefined) {
    if (orderData.couponCode) throw new AppError(400, 'No se puede combinar un precio especial con un cupón')
    const priceAdjustment = calculateSpecialPriceAdjustment(total, orderData.specialPrice)
    discountPercent = priceAdjustment.discountPercent
    discountAmount = priceAdjustment.discountAmount
    specialPriceAdjustmentAmount = priceAdjustment.adjustmentAmount
    specialPriceAdjustmentPercent = priceAdjustment.adjustmentPercent
    total = priceAdjustment.total
  }

  const orderPayload = {
    ...identity,
    customer:      orderData.customer,
    items,
    deliveryType:  orderData.deliveryType,
    paymentMethod: orderData.paymentMethod,
    couponCode:    orderData.couponCode,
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

  const saved = await mongoose.connection.transaction(async session => {
    for (const [productId, requirement] of stockRequirements) {
      const reserved = await ProductModel.findOneAndUpdate(
        { _id: productId, controlStock: true, stock: { $gte: requirement.quantity } },
        { $inc: { stock: -requirement.quantity } },
        { session, returnDocument: 'after' }
      )
      if (!reserved) {
        throw new AppError(400, `Stock insuficiente para "${requirement.title}"`)
      }
    }
    return await new OrderModel(orderPayload).save({ session })
  })
  console.log(`[PEDIDO] Nuevo pedido ${saved._id} - ${saved.customer.name} - $${saved.total}`)
  return saved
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
  return { data: rows.slice(0, 25), hasMore: rows.length > 25, counts: Object.fromEntries(groups.map(g => [g._id, g.count])) }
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
    const next: Partial<Record<OrderStatus, OrderStatus>> = {
      pending: 'in-preparation', 'in-preparation': 'ready', ready: 'delivered',
    }
    if (newStatus && newStatus !== oldStatus && next[oldStatus] !== newStatus &&
        !(newStatus === 'cancelled' && next[oldStatus])) {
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
      if (oldOrder.deliveryType !== 'delivery') throw new AppError(400, 'El retiro no admite costo de envío')
      updateData.deliveryPending = false
      updateData.deliveryCost = newDeliveryCost;
      const discount = oldOrder.specialPrice === undefined
        ? oldOrder.discountAmount ?? (oldOrder.subtotal * oldOrder.discountPercent) / 100
        : 0;
      const baseTotal = oldOrder.subtotal - discount + newDeliveryCost;
      const recalculated = applyCreditSurcharge(baseTotal, oldOrder.paymentMethod);
      updateData.surcharge = recalculated.surcharge;
      if (oldOrder.specialPrice !== undefined) {
        const priceAdjustment = calculateSpecialPriceAdjustment(recalculated.total, oldOrder.specialPrice)
        updateData.specialPriceAdjustmentAmount = priceAdjustment.adjustmentAmount
        updateData.specialPriceAdjustmentPercent = priceAdjustment.adjustmentPercent
        updateData.discountAmount = priceAdjustment.discountAmount
        updateData.discountPercent = priceAdjustment.discountPercent
        updateData.total = priceAdjustment.total
      } else {
        updateData.total = Math.max(0, recalculated.total);
      }
    }

    const updatedOrder = await OrderModel.findByIdAndUpdate(id, updateData, {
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
