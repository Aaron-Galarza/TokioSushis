import { Request, Response } from 'express';
import { googleGeocode } from './geocoding.service';
import { sendSucces } from '../../utils/response';
import { asyncHandler } from '../../utils/asyncHandler';

export const google = asyncHandler(async (req: Request, res: Response) => {
  res.set('Cache-Control', 'private, no-store');
  const rawQuery = req.query.query;
  if (typeof rawQuery !== 'string') return sendSucces(res, []);
  const query = rawQuery.trim();

  // Google es la alternativa paga: solo se habilita para búsquedas completas con altura.
  if (query.length < 4 || query.length > 120 || !/[a-záéíóúüñ].*\s\d{1,6}[a-z]?(?:\s+bis)?$/i.test(query)) {
    return sendSucces(res, []);
  }

  const results = await googleGeocode(query);
  return sendSucces(res, results);
});
