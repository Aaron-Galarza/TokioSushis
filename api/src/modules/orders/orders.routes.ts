import { Router } from 'express';
import * as OrderController from './orders.controllers';
import { isAdmin } from '../../middlewares/auth.middleware';
import { ordersLimiter, orderTrackingLimiter } from '../../middlewares/rateLimiter.middleware';
import { validate } from '../../middlewares/validate.middleware';
import { createOrderSchema, manualOrderSchema, editOrderSchema } from './orders.schema';

const router = Router();

router.post('/', ordersLimiter, (req, res, next) => {
  if (req.body?.specialPrice !== undefined) {
    if (!req.get('authorization')) {
      return res.status(403).json({ success: false, error: 'El precio especial solo está disponible para pedidos manuales' });
    }
    return isAdmin(req, res, next);
  }
  if (req.body?.customer?.phoneConfirmation !== undefined) return next();
  if (req.get('authorization')) return isAdmin(req, res, next);
  return res.status(400).json({ success: false, error: 'Confirmá el teléfono del pedido' });
}, validate(createOrderSchema), OrderController.createOrder);
router.get('/tracking', orderTrackingLimiter, OrderController.trackOrder);
router.post('/admin', isAdmin, ordersLimiter, validate(manualOrderSchema), OrderController.createOrder);
router.put('/admin/:id/details', isAdmin, validate(editOrderSchema), OrderController.editOrderDetails);
router.put('/admin/:id/delivery-cost', isAdmin, OrderController.assignPendingDeliveryCost);
router.put('/admin/:id', isAdmin, OrderController.updateStatusOrder)
router.get('/admin', isAdmin, OrderController.getAllOrders);
router.get('/admin/range', isAdmin, OrderController.getOrdersRange);
router.delete('/admin/:id', isAdmin, OrderController.deleteOrder);

export default router;
