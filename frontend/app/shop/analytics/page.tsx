"use client";
import { ReactNode, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Download } from "lucide-react";
import { api } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import { ForecastActual, Granularity, InventoryValue, OrderTrend, Paged, ProductPerformance, ProductRow, SalesReport, StockoutReport, SupplierPerf } from "@/lib/types";
import { dateOnly, money, num } from "@/lib/format";
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, Skeleton, Table, TableSkeleton } from "@/components/ui";

const RANGES = [[7, "Last 7 days"], [30, "Last 30 days"], [90, "Last 90 days"], [180, "Last 6 months"], [365, "Last 12 months"]] as const;
const GRAN: [Granularity, string][] = [["day", "Daily"], ["week", "Weekly"], ["month", "Monthly"]];
const tip = { contentStyle: { background: "#171C18", border: "1px solid #262D27", borderRadius: 8 } };
const axis = { stroke: "#9AA39A", fontSize: 11, tickLine: false, minTickGap: 18 } as const;
const label = (p: string, g: Granularity) => (g === "month" ? p : p.slice(5));

function Section({ title, sub, children, action }: { title: string; sub?: string; children: ReactNode; action?: ReactNode }) {
  return <Card><div className="mb-4 flex flex-wrap items-start justify-between gap-2"><div><h2 className="font-medium">{title}</h2>{sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}</div>{action}</div>{children}</Card>;
}
function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <Card><p className="text-xs uppercase tracking-wide text-muted">{label}</p><p className="mt-2 break-words text-2xl font-semibold text-lime">{value}</p>{sub && <p className="mt-1 text-xs text-muted">{sub}</p>}</Card>;
}
const pct = (r: number | null) => (r == null ? "Not enough decided orders" : `${Math.round(r * 100)}%`);

function exportCsv(report: SalesReport, range: number) {
  const rows = [["period", "revenue", "units", "transactions"], ...report.series.map((s) => [s.period, s.revenue, String(s.units), String(s.transactions)])];
  const url = URL.createObjectURL(new Blob([rows.map((r) => r.join(",")).join("\n")], { type: "text/csv" }));
  const a = document.createElement("a"); a.href = url; a.download = `sales-${range}d-${report.granularity}.csv`; a.click(); URL.revokeObjectURL(url);
}

function ForecastSection({ products }: { products: ProductRow[] }) {
  const [productId, setProductId] = useState(""); const [days, setDays] = useState(21);
  const r = useAsync(() => (productId ? api<ForecastActual>("/analytics/forecast-vs-actual", { query: { productId, days } }) : Promise.resolve(null)), [productId, days]);
  const d = r.data;
  const data = d ? Array.from(new Set([...d.actual.map((a) => a.date), ...(d.forecast?.values.map((v) => v.date) ?? [])])).sort().map((date) => ({
    date: date.slice(5), actual: d.actual.find((a) => a.date === date)?.units, forecast: d.forecast?.values.find((v) => v.date === date)?.units })) : [];
  return (
    <Section title="Forecast versus actual demand" sub="What the system predicted against what really sold. Actual and forecast are drawn differently so they cannot be confused.">
      <div className="mb-4 flex flex-wrap gap-3">
        <select aria-label="Product for forecast" className="field w-auto min-w-[220px]" value={productId} onChange={(e) => setProductId(e.target.value)}><option value="">Choose a product…</option>{products.map((p) => <option key={p.inventoryId} value={p.productId}>{p.name}</option>)}</select>
        <select aria-label="Days of history" className="field w-auto" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[14, 21, 30, 60].map((n) => <option key={n} value={n}>Past {n} days</option>)}</select></div>
      {!productId ? <EmptyState title="Choose a product" hint="You will see recorded sales and the latest forecast for it." /> : r.loading ? <Skeleton className="h-72" /> : r.error ? <ErrorState error={r.error} retry={r.reload} /> : d && (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <div className="h-72" role="img" aria-label="Line chart of actual daily sales and forecast daily demand"><ResponsiveContainer width="100%" height="100%"><LineChart data={data} margin={{ left: -15, right: 8, top: 8 }}>
              <CartesianGrid stroke="#262D27" vertical={false} /><XAxis dataKey="date" {...axis} /><YAxis {...axis} axisLine={false} allowDecimals={false} /><Tooltip {...tip} /><Legend />
              <Line type="linear" dataKey="actual" name="Actual sales" stroke="#B7F34A" strokeWidth={2} dot={false} connectNulls /><Line type="linear" dataKey="forecast" name="Forecast" stroke="#F5B83D" strokeWidth={2} strokeDasharray="6 4" dot={false} connectNulls /></LineChart></ResponsiveContainer></div>
            <p className="mt-2 text-xs text-muted">{d.forecast ? <>Solid line: recorded sales (completed days only). Dashed line: the forecast generated on {dateOnly(d.forecast.generatedAt)} using <b>{d.forecast.method.replace(/_/g, " ")}</b>; it extends into the future.</> : "No forecast exists for this product yet. Generate recommendations to create one."}</p></div>
          <div className="space-y-3 text-sm"><h3 className="font-medium">How accurate was it?</h3>
            {!d.evaluation ? <p className="rounded-lg border border-line bg-bg2 p-3 text-muted">{d.forecast ? "Nothing to score yet. A forecast can only be checked against days that have fully passed, so check back tomorrow." : "No past forecasts to score yet."}</p> : (
              <><dl className="grid grid-cols-2 gap-3"><div className="rounded-lg border border-line bg-bg2 p-3"><dt className="text-xs text-muted">Average error (MAE)</dt><dd className="text-xl font-semibold text-lime">{d.evaluation.mae} <span className="text-xs font-normal text-muted">units/day</span></dd></div>
                <div className="rounded-lg border border-line bg-bg2 p-3"><dt className="text-xs text-muted">RMSE</dt><dd className="text-xl font-semibold text-lime">{d.evaluation.rmse}</dd></div></dl>
                <p className="text-xs text-muted">Scored on {d.evaluation.daysEvaluated} days across {d.evaluation.forecastsEvaluated} past forecasts. Lower is better; RMSE punishes big misses more.</p>
                <table className="w-full text-xs"><thead><tr className="text-muted"><th className="py-1 text-left">Method</th><th className="text-right">Days</th><th className="text-right">MAE</th><th className="text-right">RMSE</th></tr></thead>
                  <tbody>{d.evaluation.byMethod.map((m) => <tr key={m.method}><td className="py-0.5">{m.method.replace(/_/g, " ")}</td><td className="text-right">{m.days}</td><td className="text-right">{m.mae}</td><td className="text-right">{m.rmse}</td></tr>)}</tbody></table></>)}
            <p className="text-xs text-muted">These are statistical baselines, not guarantees.</p></div>
        </div>)}
    </Section>
  );
}

export default function AnalyticsPage() {
  const [range, setRange] = useState(30); const [gran, setGran] = useState<Granularity>("day"); const [productId, setProductId] = useState("");
  const products = useAsync(() => api<Paged<ProductRow>>("/products", { query: { pageSize: 100 } }), []);
  const sales = useAsync(() => api<SalesReport>("/analytics/sales", { query: { range, granularity: gran, productId } }), [range, gran, productId]);
  const inv = useAsync(() => api<InventoryValue>("/analytics/inventory-value"), []);
  const perf = useAsync(() => api<ProductPerformance>("/analytics/product-performance", { query: { range } }), [range]);
  const out = useAsync(() => api<StockoutReport>("/analytics/stockouts", { query: { range } }), [range]);
  const sup = useAsync(() => api<SupplierPerf[]>("/analytics/supplier-performance", { query: { range } }), [range]);
  const trend = useAsync(() => api<OrderTrend>("/analytics/order-trend", { query: { range, granularity: gran } }), [range, gran]);
  const s = sales.data;
  return (
    <>
      <PageHeader title="Analytics" sub="Sales, stock, orders and forecast accuracy for your shop. Everything here is calculated from your recorded data." />
      <div className="mb-4 flex flex-wrap gap-3">
        <select aria-label="Date range" className="field w-auto" value={range} onChange={(e) => setRange(Number(e.target.value))}>{RANGES.map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select>
        <select aria-label="Group by" className="field w-auto" value={gran} onChange={(e) => setGran(e.target.value as Granularity)}>{GRAN.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select aria-label="Product filter for sales" className="field w-auto min-w-[200px]" value={productId} onChange={(e) => setProductId(e.target.value)}><option value="">All products</option>{products.data?.items.map((p) => <option key={p.inventoryId} value={p.productId}>{p.name}</option>)}</select></div>

      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <Kpi label="Revenue" value={s ? money(s.totals.revenue) : "…"} sub="selected period" /><Kpi label="Units sold" value={s ? num(s.totals.units) : "…"} /><Kpi label="Transactions" value={s ? num(s.totals.transactions) : "…"} />
        <Kpi label="Stock at cost" value={inv.data ? money(inv.data.costValue) : "…"} sub={inv.data ? `${num(inv.data.units)} units` : undefined} /><Kpi label="Stock at retail" value={inv.data ? money(inv.data.retailValue) : "…"} />
        <Kpi label="Potential margin" value={inv.data ? money(inv.data.potentialMargin) : "…"} sub="if all stock sells" /></div>

      <div className="space-y-4">
        <Section title="Sales over time" sub="Recorded sales, with quiet periods shown as zero." action={<Button variant="outline" size="sm" disabled={!s?.series.length} onClick={() => s && exportCsv(s, range)}><Download className="h-4 w-4" />Export CSV</Button>}>
          {sales.loading ? <Skeleton className="h-64" /> : sales.error ? <ErrorState error={sales.error} retry={sales.reload} /> : !s || s.totals.transactions === 0 ? <EmptyState title="No sales in this period" hint="Record a sale, or choose a longer range." /> : (
            <div className="h-64" role="img" aria-label="Bar chart of revenue over time"><ResponsiveContainer width="100%" height="100%"><BarChart data={s.series.map((x) => ({ ...x, period: label(x.period, s.granularity), revenue: Number(x.revenue) }))} margin={{ left: -10, right: 8, top: 8 }}>
              <CartesianGrid stroke="#262D27" vertical={false} /><XAxis dataKey="period" {...axis} interval="preserveStartEnd" /><YAxis {...axis} axisLine={false} /><Tooltip {...tip} formatter={(v) => [money(v as number), "Revenue"]} /><Bar dataKey="revenue" fill="#B7F34A" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>)}
        </Section>

        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Top sellers" sub="By units sold in the period.">{perf.loading ? <TableSkeleton rows={3} /> : perf.error ? <ErrorState error={perf.error} retry={perf.reload} /> : !perf.data?.top.length ? <p className="text-sm text-muted">No sales yet.</p> :
            <ul className="space-y-2 text-sm">{perf.data.top.map((t) => <li key={t.sku} className="flex items-center justify-between gap-2"><span>{t.name}</span><span className="text-muted">{t.units} units · {money(t.revenue)}</span></li>)}</ul>}</Section>
          <Section title="Slow-moving stock" sub="In stock but selling least.">{perf.loading ? <TableSkeleton rows={3} /> : perf.error ? <ErrorState error={perf.error} retry={perf.reload} /> : !perf.data?.slow.length ? <p className="text-sm text-muted">Nothing to show.</p> :
            <ul className="space-y-2 text-sm">{perf.data.slow.map((t) => <li key={t.sku} className="flex items-center justify-between gap-2"><span>{t.name}</span><span className="text-muted">{t.units} sold · {t.onHand} on hand</span></li>)}</ul>}</Section>
        </div>

        <Section title="Stockouts" sub="Times an item's stock dropped to exactly zero in the period.">
          {out.loading ? <TableSkeleton rows={3} /> : out.error ? <ErrorState error={out.error} retry={out.reload} /> : (
            <><p className="mb-3 text-sm"><Badge tone={out.data!.total ? "red" : "green"}>{out.data!.total} {out.data!.total === 1 ? "event" : "events"}</Badge><span className="ml-2 text-muted">{out.data!.currentlyOut} item(s) out of stock right now</span></p>
              {!out.data!.items.length ? <p className="text-sm text-muted">No stockouts in this period.</p> : <Table><thead><tr className="border-b border-line"><th className="th">Product</th><th className="th text-right">Times</th><th className="th">Last</th></tr></thead>
                <tbody>{out.data!.items.map((i) => <tr key={i.sku} className="border-b border-line/60"><td className="td">{i.name}<p className="font-mono text-xs text-muted">{i.sku}</p></td><td className="td text-right">{i.count}</td><td className="td text-muted">{dateOnly(i.lastAt)}</td></tr>)}</tbody></Table>}</>)}
        </Section>

        <div className="grid gap-4 xl:grid-cols-2">
          <Section title="Purchase orders over time" sub="Orders submitted and money committed (cancelled and rejected orders excluded).">
            {trend.loading ? <Skeleton className="h-56" /> : trend.error ? <ErrorState error={trend.error} retry={trend.reload} /> : !trend.data || !Object.keys(trend.data.byStatus).length ? <EmptyState title="No orders in this period" /> : (
              <><div className="h-56" role="img" aria-label="Bar chart of purchase orders over time"><ResponsiveContainer width="100%" height="100%"><BarChart data={trend.data.series.map((x) => ({ period: label(x.period, trend.data!.granularity), orders: x.orders }))} margin={{ left: -15, right: 8, top: 8 }}>
                <CartesianGrid stroke="#262D27" vertical={false} /><XAxis dataKey="period" {...axis} interval="preserveStartEnd" /><YAxis {...axis} axisLine={false} allowDecimals={false} /><Tooltip {...tip} /><Bar dataKey="orders" name="Orders" fill="#35C98A" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div>
                <p className="mt-2 flex flex-wrap gap-2 text-xs">{Object.entries(trend.data.byStatus).map(([k, v]) => <Badge key={k}>{v} {k.toLowerCase()}</Badge>)}</p></>)}
          </Section>
          <Section title="Supplier performance" sub="How each supplier handled your orders in the period.">
            {sup.loading ? <TableSkeleton rows={3} /> : sup.error ? <ErrorState error={sup.error} retry={sup.reload} /> : !sup.data?.length ? <EmptyState title="No supplier orders in this period" /> : (
              <Table><thead><tr className="border-b border-line"><th className="th">Supplier</th><th className="th text-right">Orders</th><th className="th text-right">Delivered</th><th className="th text-right">Rejected</th><th className="th text-right">Avg days to receive</th><th className="th text-right">Fulfilled</th></tr></thead>
                <tbody>{sup.data.map((x) => <tr key={x.supplier} className="border-b border-line/60"><td className="td font-medium">{x.supplier}</td><td className="td text-right">{x.orders}</td><td className="td text-right">{x.delivered}</td><td className="td text-right">{x.rejected}</td>
                  <td className="td text-right text-muted">{x.avgDaysToReceive ?? "—"}</td><td className="td text-right text-xs">{pct(x.fulfilmentRate)}</td></tr>)}</tbody></Table>)}
          </Section>
        </div>

        <ForecastSection products={products.data?.items ?? []} />
      </div>
    </>
  );
}
