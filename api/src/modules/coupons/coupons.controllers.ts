import { Request, Response } from 'express'
import { sendError, sendSucces } from '../../utils/response'
import * as CouponsService from './coupons.services'
import { asyncHandler } from '../../utils/asyncHandler'
import { ProductModel } from '../productos/products.model'

const validateLinkedProduct = async (productId: unknown): Promise<boolean> => {
  if (productId === undefined || productId === null) return true;
  return Boolean(await ProductModel.exists({ _id: productId }));
}

export const getAllCoupons = asyncHandler(async (_req: Request, res: Response) => {
  const coupons = await CouponsService.viewAll()
  return sendSucces(res, coupons, 200)
})

export const createNewCoupon = asyncHandler(async (req: Request, res: Response) => {
  if (!await validateLinkedProduct(req.body.productId)) {
    return sendError(res, 'El producto asociado no existe', 400)
  }
  const newCoupon = await CouponsService.create(req.body)
  return sendSucces(res, newCoupon, 201)
})

export const validateCoupon = asyncHandler(async (req: Request, res: Response) => {
  const { code } = req.params
  const paymentMethod = req.body?.paymentMethod
  const result = await CouponsService.search(code as string)
  if (!result) return sendError(res, 'Cupon no valido, inexistente o expirado', 400)

  const cartItems: Array<{ productId: string; quantity: number }> = Array.isArray(req.body?.cartItems)
    ? req.body.cartItems.filter((item: unknown): item is { productId: string; quantity: number } =>
        !!item && typeof item === 'object' &&
        typeof (item as { productId?: unknown }).productId === 'string' &&
        Number.isInteger((item as { quantity?: unknown }).quantity) &&
        Number((item as { quantity: number }).quantity) > 0
      )
    : []
  const productIds = Array.isArray(req.body?.productIds)
    ? req.body.productIds.filter((id: unknown): id is string => typeof id === 'string')
    : cartItems.map(item => item.productId)
  const couponError = CouponsService.validateCoupon(result, paymentMethod ?? '', '', productIds, cartItems)
  if (couponError) return sendError(res, couponError, 400)

  let productTitle: string | null = null
  if (result.productId) {
    const product = await ProductModel.findById(result.productId).select('title active').lean()
    if (!product || !product.active) {
      return sendError(res, 'El producto de este cupón ya no está disponible', 400)
    }
    productTitle = product.title
  }

  return sendSucces(res, { ...result.toObject(), productTitle })
})

export const updateCoupon = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params
  if (!await validateLinkedProduct(req.body.productId)) {
    return sendError(res, 'El producto asociado no existe', 400)
  }
  const result = await CouponsService.modify(id as string, req.body)
  if (!result) return sendError(res, 'Cupon no encontrado', 404)
  return sendSucces(res, result, 200)
})

export const deleteCoupon = asyncHandler(async (req: Request, res: Response) => {
  const { id } = req.params
  const result = await CouponsService.deleteById(id as string)
  if (!result) return sendError(res, 'Cupon no encontrado', 404)
  return sendSucces(res, result, 200)
})
