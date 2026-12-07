import { Request, Response } from 'express';
import * as ConfigService from './Schedule.service';
import { ConfigModel } from './Schedule.module';
import { sendSucces, sendError } from '../../utils/response';
import { asyncHandler } from '../../utils/asyncHandler';

export const getStatus = asyncHandler(async (req: Request, res: Response) => {
    const status = await ConfigService.checkStoreStatus();
    return sendSucces(res, status);
});

export const getAdminConfig = asyncHandler(async (req: Request, res: Response) => {
    const config = await ConfigModel.getOrCreateConfig();
    return sendSucces(res, config);
});

export const closeStore = asyncHandler(async (req: Request, res: Response) => {
    const closed = req.body?.isEmergencyClosed;
    if (typeof closed !== 'boolean') return sendError(res, 'Indicá si el cierre debe estar activo', 400);
    const status = await ConfigService.closeStore(closed);
    return sendSucces(res, status);
});

export const updateSchedule = asyncHandler(async (req: Request, res: Response) => {
    const raw = req.body?.dailySchedule ?? req.body?.schedule ?? req.body;

    // Accept a single day object or an array of days
    const updates = Array.isArray(raw) ? raw : [raw];

    const days = new Set(['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo']);
    const time = /^([01]\d|2[0-3]):[0-5]\d$/;
    for (const day of updates) {
        const key = typeof day?.day === 'string' && day.day.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        if (!days.delete(key) || typeof day.isStoreOpen !== 'boolean' ||
            typeof day.openTime !== 'string' || typeof day.closeTime !== 'string' ||
            !time.test(day.openTime) || !time.test(day.closeTime) ||
            (day.isStoreOpen && day.openTime >= day.closeTime)) {
            return sendError(res, 'Revisá los días y horarios. Cada jornada abierta debe terminar después de la apertura.', 400);
        }
    }
    if (!updates.length) {
        return sendError(res, 'Debes enviar al menos un día con su configuración', 400);
    }

    const config = await ConfigService.updateSchedule(updates);
    return sendSucces(res, config);
});

export const updateBanner = asyncHandler(async (req: Request, res: Response) => {
    const { banner } = req.body;
    if (typeof banner !== 'string') {
        return sendError(res, 'El campo banner debe ser una URL en formato string', 400);
    }

    const config = await ConfigService.updateBanner(banner);
    return sendSucces(res, config);
});
