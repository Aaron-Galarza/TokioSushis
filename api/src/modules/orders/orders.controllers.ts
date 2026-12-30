import { savedLines } from './orderAmounts'
import { findTrackedOrder, trackingSigner } from './orders.tracking'
import { Request, Response } from 'express'
import * as OrderService from './orders.service'
import { sendError, sendSucces } from '../../utils/response'
import { validOrderStatus, OrderStatus } from './orders.model'
import { notifyAdmins } from '../../socket/socket'
import { AppError, friendlyAppErrorMessage } from '../../utils/AppError'
import { VALID_RANGES, Range } from '../../utils/dateRange'
import { asyncHandler } from '../../utils/asyncHandler'

export const createOrder = async (req: Request, res: Response) => {
  try {
    const sign = req.body.requestId ? trackingSigner() : undefined
    const { order, created } = await OrderService.createOrder(req.body)
    const { requestDigest, ...publicOrder } = order.toObject()
    if (created) void notifyAdmins('new-order', publicOrder)
    res.set('Cache-Control', 'no-store')
    const id = String(order._id)
    return sendSucces(res, sign ? { ...publicOrder, trackingToken: `${id}.${sign(id)}` } : publicOrder, created ? 201 : 200)
  } catch (error: unknown) {
    if (error instanceof AppError) {
      return sendError(res, friendlyAppErrorMessage(error), error.statusCode)
    }
    console.error('[ERROR] createOrder', error)
    return sendError(res, 'Error al procesar el pedido', 500)
  }
}

export const editOrderDetails = asyncHandler(async (req: Request, res: Response) => {
  const id = req.params.id as string
  const order = await OrderService.editOrder(id, req.body)
  if (!order) return sendError(res, 'Pedido no encontrado', 404)
  void notifyAdmins('order-updated', { id, status: order.status })
  return sendSucces(res, order, 200)
})

export const trackOrder = asyncHandler(async (req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store')
  const order = await findTrackedOrder(req.get('authorization'))
  if (!order) return sendError(res, 'El seguimiento del pedido no está disponible', 404)
  return sendSucces(res, order)
})

const list = (byRange: boolean) => asyncHandler(async (req: Request, res: Response) => {
  const { page = '1', status } = req.query
  if (typeof page !== 'string' || !/^[1-9]\d{0,5}$/.test(page)) return sendError(res, 'Página inválida', 400)
  if (status !== undefined && !validOrderStatus.includes(status as OrderStatus)) return sendError(res, 'Estado inválido', 400)
  const range = byRange ? (req.query.range ?? 'hoy') as Range : undefined
  if (byRange && !VALID_RANGES.includes(range as Range)) return sendError(res, 'Rango inválido', 400)
  const result = await OrderService.listOrders(Number(page), status as OrderStatus | undefined, range)
  return res.json({ success: true, ...result })
})

export const getAllOrders = list(false)
export const getOrdersRange = list(true)

export const updateStatusOrder = asyncHandler(async (req: Request, res: Response) => {
  const id = req.params.id as string
  const { status, deliveryCost, restock } = req.body ?? {}
  if (restock !== undefined && (typeof restock !== 'boolean' || status !== 'cancelled')) return sendError(res, 'Decisión de stock inválida', 400)

  // Validar status si viene
  if (status !== undefined && !validOrderStatus.includes(status as OrderStatus)) {
    return sendError(res, 'Estado no valido para la orden')
  }

  // Validar deliveryCost si viene
  if (deliveryCost !== undefined && (typeof deliveryCost !== 'number' || !Number.isFinite(deliveryCost) || deliveryCost < 0)) {
    return sendError(res, 'Costo de envío inválido', 400)
  }

  const order = await OrderService.update(id, status, deliveryCost, restock, req.body?.cancellationReason)
  if (!order) return sendError(res, 'Pedido no encontrado', 404)

  if (status) void notifyAdmins('order-updated', { id, status })
  const result = order.toObject()
  return sendSucces(res, { ...result, items: savedLines(result) }, 200)
})

export const assignPendingDeliveryCost = asyncHandler(async (req: Request, res: Response) => {
  const id = req.params.id as string
  const { deliveryCost, revision } = req.body ?? {}
  if (typeof deliveryCost !== 'number' || !Number.isFinite(deliveryCost) || deliveryCost < 0) {
    return sendError(res, 'Costo de envío inválido', 400)
  }
  if (!Number.isInteger(revision) || revision < 0) return sendError(res, 'Revisión de pedido inválida', 400)
  const adminId = typeof req.user === 'object' && req.user && typeof req.user.id === 'string' ? req.user.id : ''
  if (!adminId) return sendError(res, 'No se pudo identificar al administrador', 401)
  const order = await OrderService.assignPendingDeliveryCost(id, deliveryCost, revision, adminId)
  if (!order) return sendError(res, 'Pedido no encontrado', 404)
  void notifyAdmins('order-updated', { id, status: order.status })
  return sendSucces(res, order, 200)
})

export const deleteOrder = asyncHandler(async (req: Request, res: Response) => {
  const id = req.params.id as string

  const restock = req.body?.restock
  if (restock !== undefined && typeof restock !== 'boolean') return sendError(res, 'Decisión de stock inválida', 400)
  const order = await OrderService.softDelete(id, restock)
  if (!order) return sendError(res, 'Pedido no encontrado', 404)

  void notifyAdmins('order-deleted', { id: order._id })
  return sendSucces(res, order, 200)
})
