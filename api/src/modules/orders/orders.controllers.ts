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
    const { order, created } = await OrderService.createOrder(req.body)
    const { requestDigest, ...publicOrder } = order.toObject()
    if (created) void notifyAdmins('new-order', publicOrder)
    return sendSucces(res, publicOrder, created ? 201 : 200)
  } catch (error: unknown) {
    if (error instanceof AppError) {
      return sendError(res, friendlyAppErrorMessage(error), error.statusCode)
    }
    console.error('[ERROR] createOrder', error)
    return sendError(res, 'Error al procesar el pedido', 500)
  }
}

export const getAllOrders = asyncHandler(async (req: Request, res: Response) => {
  const orders = await OrderService.getAllOrders()
  return sendSucces(res, orders, 200)
})

export const getOrdersRange = asyncHandler(async (req: Request, res: Response) => {
  const rango = (req.query.range as string) || 'hoy';
  if (!VALID_RANGES.includes(rango as Range)) return sendError(res, 'Rango inválido', 400)
  const orders = await OrderService.getOrdersRange(rango as Range)
  return sendSucces(res, orders, 200)
})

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

  const order = await OrderService.update(id, status, deliveryCost, restock)
  if (!order) return sendError(res, 'Pedido no encontrado', 404)

  if (status) void notifyAdmins('order-updated', { id, status })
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
