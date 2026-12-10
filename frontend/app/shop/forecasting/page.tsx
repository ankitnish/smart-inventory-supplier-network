
"use client";

import { useState } from "react";

import {
  TrendingUp,
  Package,
  CalendarDays,
  Activity,
  Sparkles
} from "lucide-react";

import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from "recharts";

import {
  api,
  toApiError
} from "@/lib/api";

import { useAsync } from "@/lib/hooks";

import {
  Alert,
  Badge,
  Button,
  Card,
  PageHeader,
  Skeleton
} from "@/components/ui";

interface Product {
  inventoryId: string;
  productId: string;
  name: string;
  sku: string;
  quantity: number;
  reserved: number;
  perishable: boolean;
}

interface ForecastResult {
  product: {
    id: string;
    name: string;
    sku: string;
    perishable: boolean;
  };

  inventory: {
    currentStock: number;
    reservedStock: number;
    availableStock: number;
    estimatedStockoutDate: string | null;
  };

  forecast: {
    method: string;
    methodVersion: string;
    horizonDays: number;
    historyDays: number;
    totalDemand: number;
    averageDailyDemand: number;
    dailyStd: number;

    validation: {
      method: string;
      mae: number | null;
      rmse: number | null;
    }[];

    fallbackReason: string | null;
    generatedAt: string;

    points: {
      date: string;
      demand: number;
    }[];
  };

  hasSalesHistory: boolean;
  advisoryOnly: boolean;
}

export default function ForecastingPage() {

  const {
    data: products,
    loading,
    error
  } = useAsync(
    () => api<Product[]>("/forecasting/products"),
    []
  );

  const [productId, setProductId] = useState("");

  const [horizonDays, setHorizonDays] =
    useState<7 | 14 | 30>(7);

  const [historyDays, setHistoryDays] =
    useState(90);

  const [busy, setBusy] = useState(false);

  const [forecastError, setForecastError] =
    useState<string | null>(null);

  const [result, setResult] =
    useState<ForecastResult | null>(null);

  async function generateForecast() {

    if (!productId) {
      setForecastError("Please select a product.");
      return;
    }

    setBusy(true);
    setForecastError(null);
    setResult(null);

    try {

      const response = await api<ForecastResult>(
        "/forecasting/generate",
        {
          method: "POST",
          body: {
            productId,
            horizonDays,
            historyDays
          }
        }
      );

      setResult(response);

    } catch (err) {

      setForecastError(
        toApiError(err).message
      );

    } finally {

      setBusy(false);

    }
  }

  return (
    <>

      <PageHeader
        title="Demand Forecasting"
        sub="Predict future demand using your historical sales and inventory data."
      />

      <Card>

        <div className="mb-5 flex items-center gap-2">

          <Sparkles className="h-5 w-5 text-lime" />

          <h2 className="text-lg font-semibold">
            Forecast Configuration
          </h2>

        </div>

        {loading ? (

          <Skeleton className="h-20" />

        ) : error ? (

          <Alert>
            {toApiError(error).message}
          </Alert>

        ) : (

          <div className="grid gap-4 md:grid-cols-3">

            <div>

              <label className="mb-2 block text-sm text-muted">
                Select Product
              </label>

              <select
                className="field w-full"
                value={productId}
                disabled={busy}
                onChange={(e) => {
                  setProductId(e.target.value);
                  setResult(null);
                }}
              >

                <option value="">
                  Choose a product
                </option>

                {(products ?? []).map((product) => (

                  <option
                    key={product.inventoryId}
                    value={product.productId}
                  >
                    {product.name} ({product.sku})
                  </option>

                ))}

              </select>

            </div>

            <div>

              <label className="mb-2 block text-sm text-muted">
                Forecast Period
              </label>

              <select
                className="field w-full"
                value={horizonDays}
                disabled={busy}
                onChange={(e) => {
                  setHorizonDays(
                    Number(e.target.value) as 7 | 14 | 30
                  );
                  setResult(null);
                }}
              >

                <option value={7}>Next 7 Days</option>

                <option value={14}>Next 14 Days</option>

                <option value={30}>Next 30 Days</option>

              </select>

            </div>

            <div>

              <label className="mb-2 block text-sm text-muted">
                Historical Sales Period
              </label>

              <select
                className="field w-full"
                value={historyDays}
                disabled={busy}
                onChange={(e) => {
                  setHistoryDays(Number(e.target.value));
                  setResult(null);
                }}
              >

                <option value={30}>Last 30 Days</option>

                <option value={60}>Last 60 Days</option>

                <option value={90}>Last 90 Days</option>

                <option value={180}>Last 180 Days</option>

                <option value={365}>Last 365 Days</option>

              </select>

            </div>

          </div>

        )}

        <div className="mt-5">

          <Button
            onClick={generateForecast}
            loading={busy}
            disabled={!productId || loading || busy}
          >

            <Sparkles className="h-4 w-4" />

            Generate Forecast

          </Button>

        </div>

      </Card>

      {forecastError && (

        <div className="mt-4">

          <Alert>{forecastError}</Alert>

        </div>

      )}

      {busy && (

        <div className="mt-5 space-y-4">

          <Skeleton className="h-28" />

          <Skeleton className="h-80" />

        </div>

      )}

      {result && (

        <div className="mt-6 space-y-5">

          <div className="flex flex-wrap items-center justify-between gap-3">

            <div>

              <h2 className="text-xl font-semibold">

                {result.product.name}

              </h2>

              <p className="text-sm text-muted">

                SKU: {result.product.sku}

              </p>

            </div>

            <Badge tone="green">

              {result.forecast.horizonDays}-Day Forecast

            </Badge>

          </div>

          {!result.hasSalesHistory && (

            <Alert tone="amber">

              No completed sales history is available.
              Zero-demand values are a fallback,
              not a reliable prediction.

            </Alert>

          )}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">

            <Card>

              <TrendingUp className="mb-3 h-5 w-5 text-lime" />

              <p className="text-sm text-muted">

                Total Predicted Demand

              </p>

              <p className="mt-2 text-3xl font-semibold text-lime">

                {result.forecast.totalDemand.toFixed(1)}

              </p>

              <p className="text-xs text-muted">Units</p>

            </Card>

            <Card>

              <Activity className="mb-3 h-5 w-5 text-lime" />

              <p className="text-sm text-muted">

                Average Daily Demand

              </p>

              <p className="mt-2 text-3xl font-semibold">

                {result.forecast.averageDailyDemand.toFixed(1)}

              </p>

              <p className="text-xs text-muted">Units per day</p>

            </Card>

            <Card>

              <Package className="mb-3 h-5 w-5 text-lime" />

              <p className="text-sm text-muted">

                Effective Available Stock

              </p>

              <p className="mt-2 text-3xl font-semibold">

                {result.inventory.availableStock.toFixed(0)}

              </p>

              <p className="text-xs text-muted">Units available</p>

            </Card>

            <Card>

              <CalendarDays className="mb-3 h-5 w-5 text-lime" />

              <p className="text-sm text-muted">

                Estimated Stockout

              </p>

              <p className="mt-2 text-xl font-semibold">

                {!result.hasSalesHistory
                  ? "Unknown"
                  : result.inventory.estimatedStockoutDate
                    ?? "Not within period"}

              </p>

              <p className="text-xs text-muted">

                Excludes future replenishment

              </p>

            </Card>

          </div>

          <Card>

            <h2 className="text-lg font-semibold">

              Daily Demand Prediction

            </h2>

            <p className="mt-1 text-sm text-muted">

              Predicted units for the next{" "}
              {result.forecast.horizonDays} days.

            </p>

            <div className="mt-6 h-80 w-full">

              <ResponsiveContainer
                width="100%"
                height="100%"
              >

                <AreaChart data={result.forecast.points}>

                  <defs>

                    <linearGradient
                      id="demandGradient"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >

                      <stop
                        offset="0%"
                        stopColor="#a3e635"
                        stopOpacity={0.35}
                      />

                      <stop
                        offset="100%"
                        stopColor="#a3e635"
                        stopOpacity={0.02}
                      />

                    </linearGradient>

                  </defs>

                  <CartesianGrid
                    strokeDasharray="3 3"
                    opacity={0.12}
                  />

                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11 }}
                    tickFormatter={(value) =>
                      String(value).slice(5)
                    }
                  />

                  <YAxis
                    tick={{ fontSize: 11 }}
                    domain={[0, "auto"]}
                  />

                  <Tooltip
                    contentStyle={{
                      background: "#181c18",
                      border: "1px solid #374151",
                      borderRadius: "10px",
                      color: "#ffffff"
                    }}
                  />

                  <Area
                    type="monotone"
                    dataKey="demand"
                    name="Predicted Demand"
                    stroke="#a3e635"
                    fill="url(#demandGradient)"
                    strokeWidth={3}
                  />

                </AreaChart>

              </ResponsiveContainer>

            </div>

          </Card>

          <Card>

            <h2 className="mb-4 text-lg font-semibold">

              Forecast Model Information

            </h2>

            <div className="grid gap-4 sm:grid-cols-3">

              <div>

                <p className="text-sm text-muted">

                  Selected Method

                </p>

                <p className="mt-1 font-medium capitalize">

                  {result.forecast.method.replace(/_/g, " ")}

                </p>

              </div>

              <div>

                <p className="text-sm text-muted">

                  Historical Days Used

                </p>

                <p className="mt-1 font-medium">

                  {result.forecast.historyDays} days

                </p>

              </div>

              <div>

                <p className="text-sm text-muted">

                  Model Version

                </p>

                <p className="mt-1 font-medium">

                  {result.forecast.methodVersion}

                </p>

              </div>

            </div>

            {result.forecast.fallbackReason && (

              <div className="mt-4">

                <Alert tone="amber">

                  {result.forecast.fallbackReason}

                </Alert>

              </div>

            )}

            {result.forecast.validation.length > 0 && (

              <div className="mt-6 overflow-x-auto">

                <h3 className="mb-3 font-medium">

                  Model Performance Comparison

                </h3>

                <table className="w-full text-sm">

                  <thead>

                    <tr className="border-b border-line text-muted">

                      <th className="py-3 text-left">Method</th>

                      <th className="py-3 text-right">MAE</th>

                      <th className="py-3 text-right">RMSE</th>

                      <th className="py-3 text-right">Status</th>

                    </tr>

                  </thead>

                  <tbody>

                    {result.forecast.validation.map((model) => (

                      <tr
                        key={model.method}
                        className="border-b border-line"
                      >

                        <td className="py-3 capitalize">

                          {model.method.replace(/_/g, " ")}

                        </td>

                        <td className="py-3 text-right">

                          {model.mae?.toFixed(2) ?? "N/A"}

                        </td>

                        <td className="py-3 text-right">

                          {model.rmse?.toFixed(2) ?? "N/A"}

                        </td>

                        <td className="py-3 text-right">

                          {model.method === result.forecast.method ? (

                            <Badge tone="green">Selected</Badge>

                          ) : (

                            <Badge tone="gray">Evaluated</Badge>

                          )}

                        </td>

                      </tr>

                    ))}

                  </tbody>

                </table>

                <p className="mt-3 text-xs text-muted">

                  Lower MAE and RMSE indicate lower historical
                  prediction errors.

                </p>

              </div>

            )}

          </Card>

          <Alert tone="amber">

            Forecasts are statistical estimates.
            Actual demand may vary. Review predictions
            before making purchasing decisions.

          </Alert>

        </div>

      )}

    </>
  );
}
