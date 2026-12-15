import { Request, Response } from 'express';
import { googleGeocode } from './geocoding.service';
import { sendSucces } from '../../utils/response';
import { asyncHandler } from '../../utils/asyncHandler';

export const google = asyncHandler(async (req: Request, res: Response) => {
  res.set('Cache-Control', 'private, no-store');
  const rawQuery = req.query.query;
  if (typeof rawQuery !== 'string') return sendSucces(res, []);
  const query = rawQuery.trim();

  // Respaldo manual; también permite buscar una calle sin altura para ubicarla en el mapa.
  if (query.length < 4 || query.length > 120 || !/[a-záéíóúüñ]{3}/i.test(query)) {
    return sendSucces(res, []);
  }

  const results = await googleGeocode(query);
  return sendSucces(res, results);
});
