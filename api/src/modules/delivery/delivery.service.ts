import { calculateDistanceKm } from '../../utils/distance';
import { DeliveryConfigModel } from './delivery.model';

export const calculateDelivery = async (lat: number | string, lng: number | string) => {
  const numLat = Number(lat);
  const numLng = Number(lng);

  const config = await DeliveryConfigModel.getOrCreateConfig();
  if (config.freeDelivery) {
    return { distanceKm: null, deliveryCost: 0, details: { baseCost: 0, rainSurcharge: 0, isRaining: config.isRaining, freeDelivery: true } };
  }
  if (config.kmRanges.length === 0) {
    throw new Error('No hay tarifas de envío configuradas');
  }
  const distanceKm = await calculateDistanceKm(numLat, numLng);

  let baseCost = 0;

  const matched = config.kmRanges.find((r) => distanceKm <= r.maxKm);
  if (matched) {
    baseCost = matched.price;
  } else if (config.kmRanges.length > 0) {
    baseCost = config.kmRanges[config.kmRanges.length - 1].price;
  }

  const rainSurcharge = config.isRaining ? config.extraRain : 0;
  const finalCost = baseCost + rainSurcharge;

  return {
    distanceKm: Number(distanceKm.toFixed(2)),
    deliveryCost: finalCost,
    details: {
      baseCost,
      rainSurcharge,
      isRaining: config.isRaining,
    },
  };
};
