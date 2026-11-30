/** Pure date-bucketing and forecast-evaluation helpers (no database). Dates are UTC calendar days. */
export type Granularity = "day" | "week" | "month";
const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (isoDate: string, n: number) => iso(new Date(Date.parse(isoDate) + n * DAY));
const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** The label of the period a date falls in: the day, the Monday starting its week, or YYYY-MM. */
export function bucketKey(d: Date, g: Granularity): string {
  if (g === "day") return iso(d);
  if (g === "month") return iso(d).slice(0, 7);
  const back = (d.getUTCDay() + 6) % 7; // Monday = 0
  return iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back)));
}

/** Every period between two dates in order, so charts show zero for quiet periods instead of skipping them. */
export function periodKeys(from: Date, to: Date, g: Granularity): string[] {
  const keys: string[] = [];
  for (let t = Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()); t <= to.getTime(); t += DAY) {
    const k = bucketKey(new Date(t), g);
    if (!keys.includes(k)) keys.push(k);
  }
  return keys;
}

type Pair = { predicted: number; actual: number };
export const mae = (p: Pair[]) => (p.length ? round3(p.reduce((s, x) => s + Math.abs(x.actual - x.predicted), 0) / p.length) : null);
export const rmse = (p: Pair[]) => (p.length ? round3(Math.sqrt(p.reduce((s, x) => s + (x.actual - x.predicted) ** 2, 0) / p.length)) : null);

/**
 * Compare a stored forecast with what actually sold. predicted[0] is the forecast for `startDate`.
 * Only days that have fully passed (before `today`) are scored, so a forecast is never judged on the future or a partial day.
 */
export function evaluateForecast(predicted: number[], startDate: string, actualByDate: Record<string, number>, today: string) {
  const pairs: (Pair & { date: string })[] = [];
  for (let k = 0; k < predicted.length; k++) {
    const date = addDays(startDate, k);
    if (date >= today) break;
    pairs.push({ date, predicted: predicted[k], actual: actualByDate[date] ?? 0 });
  }
  return { days: pairs.length, pairs, mae: mae(pairs), rmse: rmse(pairs) };
}
