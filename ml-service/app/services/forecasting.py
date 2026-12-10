
"""Baseline demand forecasting.

Statistical forecasting methods:
- Moving average
- Weighted moving average
- Day-of-week seasonal forecasting

Model selection uses rolling-origin backtesting
with MAE and RMSE.
"""

from __future__ import annotations

from datetime import datetime, timezone
import numpy as np
import pandas as pd


METHOD_VERSION = "baseline-1.2"
MIN_HISTORY_DAYS = 7
MIN_BACKTEST_POINTS = 5


# ==========================================
# 1. PREPARE DAILY SALES HISTORY
# ==========================================

def to_daily_series(history: list[tuple]) -> pd.Series:
    """Aggregate sales into a continuous daily series."""

    if not history:
        return pd.Series(dtype=float)

    df = pd.DataFrame(
        history,
        columns=["date", "qty"]
    )

    df["date"] = pd.to_datetime(df["date"])

    s = df.groupby("date")["qty"].sum().sort_index()

    full = pd.date_range(
        s.index.min(),
        s.index.max(),
        freq="D"
    )

    return s.reindex(
        full,
        fill_value=0.0
    ).astype(float)


# ==========================================
# 2. DAY-OF-WEEK SEASONAL INDEX
# ==========================================

def _dow_index(series: pd.Series) -> dict[int, float]:

    overall = series.mean()

    if overall <= 0:
        return {d: 1.0 for d in range(7)}

    by_dow = series.groupby(
        series.index.dayofweek
    ).mean()

    return {
        d: float(by_dow.get(d, overall) / overall)
        for d in range(7)
    }


# ==========================================
# 3. FORECASTING METHODS
# ==========================================

def _predict_day(
    method: str,
    series: pd.Series,
    target: pd.Timestamp,
    window: int
) -> float:

    vals = series.to_numpy()

    # Simple moving average

    if method == "moving_average":
        return float(vals[-window:].mean())

    # Weighted moving average

    if method == "weighted_moving_average":

        tail = vals[-window:]

        return float(
            np.average(
                tail,
                weights=np.arange(
                    1,
                    len(tail) + 1,
                    dtype=float
                )
            )
        )

    # Weekly seasonal forecasting

    if method == "dow_seasonal":

        return max(
            0.0,
            float(vals[-28:].mean())
            * _dow_index(series)[target.dayofweek]
        )

    raise ValueError(method)


# ==========================================
# 4. MODEL ACCURACY AND BACKTESTING
# ==========================================

def backtest(
    series: pd.Series,
    method: str,
    window: int
):

    n = len(series)

    errs = [
        series.iloc[i] - _predict_day(
            method,
            series.iloc[:i],
            series.index[i],
            window
        )
        for i in range(
            max(MIN_HISTORY_DAYS, n - 28),
            n
        )
    ]

    if len(errs) < MIN_BACKTEST_POINTS:
        return None, None

    e = np.array(errs)

    mae = float(np.abs(e).mean())

    rmse = float(
        np.sqrt((e ** 2).mean())
    )

    return mae, rmse


# ==========================================
# 5. SMART DEMAND FORECASTING
# ==========================================

def forecast(
    product_id: str,
    history: list[tuple],
    horizon_days: int
) -> dict:

    series = to_daily_series(history)

    n = len(series)
    now = datetime.now(timezone.utc)

    # Use today's UTC date as the forecast reference.

    forecast_start = pd.Timestamp(now.date())

    # Never forecast before the latest recorded sale.

    if n > 0:
        forecast_start = max(
            forecast_start,
            series.index[-1]
        )

    # Generate explicit dates for each forecast day.

    forecast_dates = [
        (
            forecast_start + pd.Timedelta(days=k)
        ).date().isoformat()
        for k in range(1, horizon_days + 1)
    ]

    base = dict(
        product_id=product_id,
        method_version=METHOD_VERSION,
        horizon_days=horizon_days,
        history_days=n,
        generated_at=now,
        forecast_dates=forecast_dates
    )

    # --------------------------------------
    # Handle products with no sales history
    # --------------------------------------

    if n == 0:

        return {
            **base,
            "method": "no_data",
            "daily_forecast": [0.0] * horizon_days,
            "total_forecast": 0.0,
            "daily_std": 0.0,
            "validation": [],
            "fallback_reason": (
                "No sales history; "
                "forecast defaults to zero demand."
            )
        }

    window = min(14, n)

    # --------------------------------------
    # Handle insufficient sales history
    # --------------------------------------

    if n < MIN_HISTORY_DAYS:

        level = float(series.mean())

        return {
            **base,
            "method": "mean_fallback",
            "daily_forecast": [
                round(level, 4)
            ] * horizon_days,
            "total_forecast": round(
                level * horizon_days,
                4
            ),
            "daily_std": float(
                series.std(ddof=0)
            ),
            "validation": [],
            "fallback_reason": (
                f"Only {n} days of history "
                f"(< {MIN_HISTORY_DAYS}); "
                "simple mean used, "
                "no validation possible."
            )
        }

    # --------------------------------------
    # Select available forecasting methods
    # --------------------------------------

    methods = [
        "moving_average",
        "weighted_moving_average"
    ]

    if n >= 28:
        methods.append("dow_seasonal")

    # --------------------------------------
    # Evaluate each forecasting method
    # --------------------------------------

    scores = []

    for method in methods:

        mae, rmse = backtest(
            series,
            method,
            window
        )

        scores.append({
            "method": method,
            "mae": mae,
            "rmse": rmse
        })

    scored = [
        s for s in scores
        if s["rmse"] is not None
    ]

    # --------------------------------------
    # Automatically select the best method
    # --------------------------------------

    if scored:

        best = min(
            scored,
            key=lambda s: (
                s["rmse"],
                s["mae"]
            )
        )["method"]

        reason = None

    else:

        best = "weighted_moving_average"

        reason = (
            "History too short to backtest; "
            "defaulted to weighted moving average."
        )

    # --------------------------------------
    # Generate future demand predictions
    # --------------------------------------

    preds = [
        round(
            max(
                0.0,
                _predict_day(
                    best,
                    series,
                    forecast_start
                    + pd.Timedelta(days=k),
                    window
                )
            ),
            4
        )
        for k in range(1, horizon_days + 1)
    ]

    # --------------------------------------
    # Return forecasting results
    # --------------------------------------

    return {
        **base,
        "method": best,
        "daily_forecast": preds,
        "total_forecast": round(sum(preds), 4),
        "daily_std": float(
            series.iloc[-28:].std(ddof=0)
        ),
        "validation": scores,
        "fallback_reason": reason
    }
