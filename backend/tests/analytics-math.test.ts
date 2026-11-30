import { describe, it, expect } from "vitest";
import { addDays, bucketKey, evaluateForecast, mae, periodKeys, rmse } from "../src/modules/analytics/analytics-math";
import { inactiveMessage } from "../src/modules/auth/account-messages";

const d = (s: string) => new Date(s + "T12:00:00Z");

describe("period bucketing", () => {
  it("labels days, weeks (starting Monday) and months", () => {
    expect(bucketKey(d("2026-11-25"), "day")).toBe("2026-11-25");
    expect(bucketKey(d("2026-11-25"), "month")).toBe("2026-11");
    expect(bucketKey(d("2026-11-25"), "week")).toBe("2026-11-23"); // a Wednesday -> Monday 23 Nov
    expect(bucketKey(d("2026-11-23"), "week")).toBe("2026-11-23");
    expect(bucketKey(d("2026-11-29"), "week")).toBe("2026-11-23"); // Sunday belongs to the week before the next Monday
    expect(bucketKey(d("2026-11-30"), "week")).toBe("2026-11-30");
  });
  it("lists every period in order, including quiet ones", () => {
    expect(periodKeys(d("2026-11-27"), d("2026-11-30"), "day")).toEqual(["2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30"]);
    expect(periodKeys(d("2026-11-20"), d("2026-12-03"), "week")).toEqual(["2026-11-16", "2026-11-23", "2026-11-30"]);
    expect(periodKeys(d("2026-10-15"), d("2026-12-02"), "month")).toEqual(["2026-10", "2026-11", "2026-12"]);
  });
  it("handles a month boundary and year boundary", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(periodKeys(d("2026-12-30"), d("2027-01-02"), "month")).toEqual(["2026-12", "2027-01"]);
  });
});

describe("forecast error metrics", () => {
  it("computes MAE and RMSE", () => {
    const pairs = [{ predicted: 5, actual: 4 }, { predicted: 5, actual: 6 }, { predicted: 5, actual: 5 }];
    expect(mae(pairs)).toBeCloseTo(0.667, 3);
    expect(rmse(pairs)).toBeCloseTo(0.816, 3);
  });
  it("returns null instead of a made-up number when there is nothing to score", () => {
    expect(mae([])).toBeNull(); expect(rmse([])).toBeNull();
  });
});

describe("evaluating a stored forecast against what sold", () => {
  const forecast = [5, 5, 5, 5, 5];
  it("scores only fully elapsed days", () => {
    const r = evaluateForecast(forecast, "2026-11-20", { "2026-11-20": 4, "2026-11-21": 6, "2026-11-22": 5 }, "2026-11-23");
    expect(r.days).toBe(3); // 23 Nov is today: not scored yet
    expect(r.mae).toBeCloseTo(0.667, 3);
    expect(r.pairs.map((p) => p.date)).toEqual(["2026-11-20", "2026-11-21", "2026-11-22"]);
  });
  it("treats a day with no recorded sales as zero demand", () => {
    const r = evaluateForecast([3, 3], "2026-11-20", { "2026-11-20": 3 }, "2026-11-25");
    expect(r.pairs[1]).toMatchObject({ predicted: 3, actual: 0 }); expect(r.mae).toBe(1.5);
  });
  it("reports nothing to evaluate for a forecast that starts today or later", () => {
    const r = evaluateForecast(forecast, "2026-11-25", {}, "2026-11-25");
    expect(r.days).toBe(0); expect(r.mae).toBeNull(); expect(r.rmse).toBeNull();
  });
});

describe("login message for blocked accounts", () => {
  it("includes the administrator's reason when there is one", () => {
    expect(inactiveMessage("REJECTED", "Address could not be verified")).toBe("Your application was not approved. Reason: Address could not be verified");
    expect(inactiveMessage("SUSPENDED", "  Chargeback dispute ")).toBe("Your account has been suspended. Reason: Chargeback dispute");
  });
  it("still says something useful with no reason", () => {
    expect(inactiveMessage("SUSPENDED")).toBe("Your account has been suspended.");
    expect(inactiveMessage("REJECTED", "   ")).toBe("Your application was not approved.");
  });
});
