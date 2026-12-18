import { Router } from 'express';
import * as ctrl from './delivery.controller';
import { validate } from '../../middlewares/validate.middleware';
import { calculateDeliverySchema, updateConfigSchema, toggleRainSchema, rangeSchema } from './delivery.schema';
import { isAdmin } from '../../middlewares/auth.middleware';

import rateLimit from 'express-rate-limit';

const quoteLimiter = rateLimit({ windowMs: 60000, limit: 30, standardHeaders: true, legacyHeaders: false });
const router = Router();

router.post('/calculate', quoteLimiter, validate(calculateDeliverySchema), ctrl.calculate);
router.get('/pricing-status', quoteLimiter, ctrl.getPricingStatus);

router.get('/config',           isAdmin, ctrl.getConfig);
router.put('/config',           isAdmin, validate(updateConfigSchema), ctrl.updateConfig);
router.patch('/config/rain',    isAdmin, validate(toggleRainSchema), ctrl.toggleRain);
router.post('/config/ranges',   isAdmin, validate(rangeSchema), ctrl.addRange);
router.delete('/config/ranges/:id', isAdmin, ctrl.deleteRange);

export default router;
