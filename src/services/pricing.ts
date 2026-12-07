export type PricingSnapshot = {
  pricePerKwh: string;
  peakPricePerKwh?: string | null;
  peakStart?: string | null;
  peakEnd?: string | null;
  sessionFee: string;
  timezone: string;
};
const cents = (v: number) => Math.round(v * 100);
export function calculateCharge(
  energyKwh: number,
  pricePerKwh: number,
  sessionFee = 0,
  discountPercent = 0,
) {
  if (
    !Number.isFinite(energyKwh) ||
    energyKwh < 0 ||
    !Number.isFinite(pricePerKwh) ||
    pricePerKwh < 0
  )
    throw new Error("Invalid pricing input");
  const gross = cents(energyKwh * pricePerKwh) + cents(sessionFee);
  return (Math.round((gross * (100 - discountPercent)) / 100) / 100).toFixed(2);
}
export function calculateMeterDelta(previousWh: number, currentWh: number) {
  if (currentWh < previousWh) throw new Error("Meter register decreased");
  return currentWh - previousWh;
}
