"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { ChevronDown, MapPin, Search, ShieldCheck, Timer, Trophy } from "lucide-react";
import { api, newKey, toApiError } from "@/lib/api";
import { useAsync, useDebounced } from "@/lib/hooks";
import { OfferResult, OfferRow, Paged, ProductRow, SupplierProfile, SupplierRow } from "@/lib/types";
import { fromCents, money, toCents } from "@/lib/format";
import { Alert, Badge, Button, Card, EmptyState, ErrorState, Input, Modal, PageHeader, Pager, Skeleton, Table, TableSkeleton, cx } from "@/components/ui";

const FACTORS = [["price", "Price", "bg-lime"], ["availability", "Stock cover", "bg-emerald"], ["delivery", "Delivery time", "bg-amber"], ["reliability", "Reliability", "bg-sky-400"], ["distance", "Distance", "bg-fuchsia-400"]] as const;
const DEFAULT_W: Record<string, number> = { price: 35, availability: 15, delivery: 25, reliability: 20, distance: 5 };
const relText = (r: number | null) => (r == null ? "Not enough history yet" : `${Math.round(r * 100)}% fulfilled`);

function ScoreBar({ contributions }: { contributions: Record<string, number> }) {
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/5" role="img" aria-label={FACTORS.map(([k, l]) => `${l} ${(contributions[k] * 100).toFixed(0)} points`).join(", ")}>
      {FACTORS.map(([k, , c]) => <div key={k} className={c} style={{ width: `${Math.max(0, (contributions[k] ?? 0) * 100)}%` }} />)}</div>
  );
}

function ProfileModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data: s, error, loading, reload } = useAsync(() => (id ? api<SupplierProfile>(`/suppliers/${id}`) : Promise.resolve(null)), [id]);
  return (
    <Modal open={!!id} onClose={onClose} title={s?.name ?? "Supplier"} wide>
      {loading ? <TableSkeleton rows={4} /> : error ? <ErrorState error={error} retry={reload} /> : s && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-sm"><Badge tone="green"><ShieldCheck className="mr-1 h-3 w-3" aria-hidden />Verified by an administrator</Badge><span className="text-muted">{s.address ?? "Address not provided"}</span></div>
          <p className="text-sm"><span className="text-muted">Reliability: </span><b>{relText(s.reliability)}</b><span className="ml-2 text-xs text-muted">(orders delivered ÷ delivered + rejected, shown once there are at least 5)</span></p>
          {!s.products.length ? <EmptyState title="No products in stock right now" /> : (
            <Table><thead><tr className="border-b border-line"><th className="th">Product</th><th className="th text-right">Price</th><th className="th text-right">In stock</th><th className="th text-right">Lead time</th><th className="th text-right">Min order</th></tr></thead>
              <tbody>{s.products.map((p) => <tr key={p.id} className="border-b border-line/60"><td className="td">{p.product.name}<p className="font-mono text-xs text-muted">{p.product.sku}</p></td><td className="td text-right">{money(p.unitPrice)}</td>
                <td className="td text-right">{p.quantity}</td><td className="td text-right text-muted">{p.leadTimeDays} d</td><td className="td text-right text-muted">{p.minOrderQty}</td></tr>)}</tbody></Table>)}
        </div>)}
    </Modal>
  );
}

function OrderModal({ offer, productName, wanted, onClose }: { offer: OfferRow | null; productName: string; wanted: string; onClose: () => void }) {
  const [qty, setQty] = useState(wanted); const [err, setErr] = useState<string | null>(null); const [done, setDone] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const key = useRef(newKey()); const [seen, setSeen] = useState<string | null>(null);
  if (offer && seen !== offer.offerId) { setSeen(offer.offerId); setQty(wanted); setErr(null); setDone(null); key.current = newKey(); }
  const n = Number(qty), price = offer ? toCents(offer.unitPrice) : null;
  const problem = !offer ? null : !/^[1-9]\d{0,6}$/.test(qty) ? "Enter a whole number of 1 or more" : n < offer.minOrderQty ? `Minimum order is ${offer.minOrderQty}` : n > offer.availableQuantity ? `Only ${offer.availableQuantity} available` : null;
  const submit = async () => {
    if (!offer) return; setBusy(true); setErr(null);
    try { const o = await api<{ number: string }>("/purchase-orders", { method: "POST", headers: { "Idempotency-Key": key.current }, body: { supplierId: offer.supplierId, submit: false, items: [{ supplierProductId: offer.offerId, quantity: n }] } }); setDone(o.number); }
    catch (e) { setErr(toApiError(e).message); } finally { setBusy(false); }
  };
  return (
    <Modal open={!!offer} onClose={onClose} title={`Order from ${offer?.supplierName ?? ""}`}>
      {offer && (done ? (
        <div className="space-y-4"><Alert tone="green">Draft order {done} created. It is not sent to the supplier until you submit it.</Alert>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Close</Button><Link href="/shop/purchase-orders" className="inline-flex items-center rounded-lg bg-lime px-4 py-2 text-sm font-semibold text-bg">Open purchase orders</Link></div></div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted">{productName} at <b className="text-ink">{money(offer.unitPrice)}</b> each · {offer.leadTimeDays}-day lead time · {offer.availableQuantity} available.</p>
          {err && <Alert>{err}</Alert>}
          <Input label="Quantity" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} error={problem ?? undefined} />
          <div className="flex items-center justify-between border-t border-line pt-3"><span className="text-sm text-muted">Estimated total</span><span className="text-xl font-semibold text-lime">{!problem && price != null ? money(fromCents(price * n)) : "—"}</span></div>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!!problem} onClick={submit}>Create draft order</Button></div>
        </div>))}
    </Modal>
  );
}

function OfferCard({ o, wanted, effective, onProfile, onOrder }: { o: OfferRow; wanted: number; effective?: Record<string, number>; onProfile: () => void; onOrder: () => void }) {
  const [open, setOpen] = useState(false); const short = o.availableQuantity < wanted;
  return (
    <Card className={cx(o.rank === 1 && "border-lime/50 shadow-glow")}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">{o.rank != null && <span className={cx("grid h-8 w-8 place-items-center rounded-full text-sm font-semibold", o.rank === 1 ? "bg-lime text-bg" : "bg-white/10")}>{o.rank === 1 ? <Trophy className="h-4 w-4" aria-label="Best match" /> : o.rank}</span>}
          <div><h3 className="font-semibold">{o.supplierName}</h3><p className="flex items-center gap-1 text-xs text-emerald"><ShieldCheck className="h-3 w-3" aria-hidden />Verified supplier</p></div></div>
        <div className="text-right"><p className="text-2xl font-semibold text-lime">{money(o.unitPrice)}</p><p className="text-xs text-muted">per unit</p></div>
      </div>
      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-4">
        <div><dt className="text-xs text-muted">Available</dt><dd className={cx("font-medium", short && "text-amber")}>{o.availableQuantity}{short && ` (you want ${wanted})`}</dd></div>
        <div><dt className="flex items-center gap-1 text-xs text-muted"><Timer className="h-3 w-3" aria-hidden />Lead time</dt><dd className="font-medium">{o.leadTimeDays} {o.leadTimeDays === 1 ? "day" : "days"}</dd></div>
        <div><dt className="text-xs text-muted">Reliability</dt><dd className="font-medium">{relText(o.reliability)}</dd></div>
        <div><dt className="flex items-center gap-1 text-xs text-muted"><MapPin className="h-3 w-3" aria-hidden />Distance</dt><dd className="font-medium">{o.distanceKm == null ? "Unknown" : `${o.distanceKm} km`}</dd></div>
      </dl>
      {o.contributions && o.score != null && <div className="mt-4"><div className="mb-1 flex justify-between text-xs text-muted"><span>Match score</span><b className="text-ink">{Math.round(o.score * 100)} / 100</b></div><ScoreBar contributions={o.contributions} />
        <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted">{FACTORS.filter(([k]) => (o.contributions![k] ?? 0) > 0).map(([k, l, c]) => <span key={k}><span className={cx("mr-1 inline-block h-2 w-2 rounded-full align-middle", c)} />{l}</span>)}</p></div>}
      {o.contributions && <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="mt-3 inline-flex items-center gap-1 text-sm text-lime hover:underline"><ChevronDown className={cx("h-4 w-4 transition", open && "rotate-180")} />Why this rank?</button>}
      {open && o.contributions && o.factorScores && (
        <div className="mt-3 rounded-lg border border-line bg-bg2 p-4 text-sm"><p className="mb-2 text-muted">Each factor is scaled 0 to 1 against the other offers, then multiplied by its weight.</p>
          <table className="w-full text-xs"><thead><tr className="text-muted"><th className="py-1 text-left">Factor</th><th className="text-right">Scaled</th><th className="text-right">Weight</th><th className="text-right">Points</th></tr></thead>
            <tbody>{FACTORS.map(([k, l, c]) => <tr key={k}><td className="py-0.5"><span className={cx("mr-2 inline-block h-2 w-2 rounded-full", c)} />{l}</td><td className="text-right">{(o.factorScores![k] ?? 0).toFixed(2)}</td>
              <td className="text-right">{effective ? `${Math.round((effective[k] ?? 0) * 100)}%` : "—"}</td><td className="text-right font-medium">{((o.contributions![k] ?? 0) * 100).toFixed(1)}</td></tr>)}</tbody></table>
          {o.explanation && <p className="mt-2 text-muted">{o.explanation}</p>}</div>)}
      <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-line pt-4"><Button variant="outline" size="sm" onClick={onProfile}>Supplier profile</Button><Button size="sm" onClick={onOrder}>Order from this supplier</Button></div>
    </Card>
  );
}

function Compare() {
  const prods = useAsync(() => api<Paged<ProductRow>>("/products", { query: { pageSize: 100 } }), []);
  const [productId, setProductId] = useState(""); const [quantity, setQuantity] = useState("20"); const [maxPrice, setMaxPrice] = useState(""); const [maxLead, setMaxLead] = useState(""); const [name, setName] = useState("");
  const [maxDistance, setMaxDistance] = useState("");
  const [w, setW] = useState<Record<string, number>>(DEFAULT_W);
  const [applied, setApplied] = useState<null | { productId: string; quantity: string; maxPrice: string; maxLead: string; maxDistance: string; name: string; w: Record<string, number> }>(null);
  const [profile, setProfile] = useState<string | null>(null); const [ordering, setOrdering] = useState<OfferRow | null>(null);
  const res = useAsync(() => (applied ? api<OfferResult>("/suppliers/offers", { query: { productId: applied.productId, quantity: applied.quantity, maxPrice: applied.maxPrice, maxLeadDays: applied.maxLead, maxDistanceKm: applied.maxDistance, q: applied.name,
    wPrice: applied.w.price, wAvailability: applied.w.availability, wDelivery: applied.w.delivery, wReliability: applied.w.reliability, wDistance: applied.w.distance } }) : Promise.resolve(null)), [applied]);
  const allZero = Object.values(w).every((v) => v === 0); const qtyOk = /^[1-9]\d{0,6}$/.test(quantity); const chosen = prods.data?.items.find((p) => p.productId === productId);
  const canRun = !!productId && qtyOk && !allZero;
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card className="h-fit space-y-4 xl:col-span-1">
        <h2 className="font-medium">What do you need?</h2>
        <div><label htmlFor="cmp-product" className="mb-1 block text-xs font-medium text-muted">Product</label>
          <select id="cmp-product" className="field" value={productId} onChange={(e) => setProductId(e.target.value)}><option value="">Choose a product…</option>{prods.data?.items.map((p) => <option key={p.inventoryId} value={p.productId}>{p.name}</option>)}</select>
          {prods.error && <p className="mt-1 text-xs text-danger">{prods.error.message}</p>}</div>
        <Input label="Quantity needed" inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} error={quantity && !qtyOk ? "Whole number of 1 or more" : undefined} />
        <div className="grid grid-cols-2 gap-3"><Input label="Max price (optional)" inputMode="decimal" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} /><Input label="Max lead days" inputMode="numeric" value={maxLead} onChange={(e) => setMaxLead(e.target.value)} /></div>
        <Input label="Supplier name contains" value={name} onChange={(e) => setName(e.target.value)} />
        <div>
          <label htmlFor="max-distance" className="mb-1 block text-xs font-medium text-muted">Maximum supplier distance</label>
          <select id="max-distance" className="field" value={maxDistance} onChange={(e) => setMaxDistance(e.target.value)}>
            <option value="">Any distance</option>
            {[5, 10, 25, 50, 100, 250, 500].map((km) => <option key={km} value={String(km)}>Within {km} km</option>)}
          </select>
          <p className="mt-1 text-xs text-muted">Suppliers without saved coordinates are excluded when a distance limit is selected.</p>
        </div>
        <fieldset className="space-y-3 border-t border-line pt-4"><legend className="text-sm font-medium">What matters most?</legend>
          <p className="text-xs text-muted">Move a slider to change how much a factor counts. Factors with missing data (such as reliability for new suppliers) are left out automatically.</p>
          {FACTORS.map(([k, l]) => <div key={k}><div className="flex justify-between text-xs"><label htmlFor={`w-${k}`}>{l}</label><span className="text-muted">{w[k]}</span></div>
            <input id={`w-${k}`} type="range" min={0} max={100} step={5} value={w[k]} onChange={(e) => setW((x) => ({ ...x, [k]: Number(e.target.value) }))} className="w-full accent-lime" /></div>)}
             <button type="button" className="text-xs text-lime hover:underline" onClick={() => setW(DEFAULT_W)}>Reset to defaults</button>
          {allZero && <p className="text-xs text-danger">At least one factor must count.</p>}</fieldset>
        <Button className="w-full" disabled={!canRun} onClick={() => setApplied({ productId, quantity, maxPrice, maxLead, maxDistance, name, w })}>Compare offers</Button>
      </Card>
      <div className="space-y-4 xl:col-span-2">
        {!applied ? <Card><EmptyState title="Choose a product to compare suppliers" hint="You will see each supplier's real price, stock and lead time, ranked by the factors you choose." /></Card>
          : res.loading ? <><Skeleton className="h-52" /><Skeleton className="h-52" /></> : res.error ? <Card><ErrorState error={res.error} retry={res.reload} /></Card> : res.data && (
          <>
            {res.data.ranking.available === false ? <Alert tone="amber">{res.data.ranking.reason}. Showing the cheapest first.</Alert> : (
              <div className="rounded-lg border border-line bg-card p-3 text-xs text-muted"><span className="mr-2">Weights used:</span>{FACTORS.filter(([k]) => (res.data!.ranking as { effectiveWeights: Record<string, number> }).effectiveWeights[k] > 0).map(([k, l]) =>
                <Badge key={k} tone="gray">{l} {Math.round((res.data!.ranking as { effectiveWeights: Record<string, number> }).effectiveWeights[k] * 100)}%</Badge>)}
                {res.data.ranking.notes.map((n) => <p key={n} className="mt-1">{n}</p>)}</div>)}
            {!res.data.offers.length ? <Card><EmptyState title="No offers match" hint="No verified supplier currently has this product in stock within your filters. Try relaxing the price, lead-time or distance limits." /></Card> :
              res.data.offers.map((o) => <OfferCard key={o.offerId} o={o} wanted={Number(applied.quantity)} effective={res.data!.ranking.available ? res.data!.ranking.effectiveWeights : undefined} onProfile={() => setProfile(o.supplierId)} onOrder={() => setOrdering(o)} />)}
          </>)}
      </div>
      <ProfileModal id={profile} onClose={() => setProfile(null)} /><OrderModal offer={ordering} productName={chosen?.name ?? "Product"} wanted={applied?.quantity ?? "1"} onClose={() => setOrdering(null)} />
    </div>
  );
}

function Browse() {
  const [q, setQ] = useState(""); const dq = useDebounced(q); const [page, setPage] = useState(1); const [sel, setSel] = useState<string | null>(null);
  const { data, error, loading, reload } = useAsync(() => api<Paged<SupplierRow>>("/suppliers", { query: { q: dq, page, pageSize: 15 } }), [dq, page]);
  return (
    <Card>
      <div className="relative mb-4 max-w-lg"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted" aria-hidden /><input aria-label="Search suppliers" className="field pl-9" placeholder="Search by supplier name or city" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
      {loading ? <TableSkeleton /> : error ? <ErrorState error={error} retry={reload} /> : !data?.items.length ? <EmptyState title="No suppliers found" hint="Only verified and active suppliers are listed. Try searching by name or address." /> : (
        <><Table><thead><tr className="border-b border-line"><th className="th">Supplier</th><th className="th">Address</th><th className="th">Reliability</th><th className="th">Available Products</th><th className="th">Availability</th><th className="th">Status</th><th className="th"><span className="sr-only">Open</span></th></tr></thead>
          <tbody>{data.items.map((s) => <tr key={s.id} className="border-b border-line/60 last:border-0 hover:bg-white/[.02]"><td className="td font-medium">{s.name}</td><td className="td text-muted">{s.address ?? "—"}</td><td className="td text-muted">{relText(s.reliability)}</td>
            <td className="td font-medium">{s.availableProducts}</td>
            <td className="td"><Badge tone={s.hasStock ? "green" : "amber"}>{s.hasStock ? "In Stock" : "Out of Stock"}</Badge></td>
            <td className="td"><Badge tone="green">Verified</Badge></td><td className="td text-right"><Button variant="outline" size="sm" onClick={() => setSel(s.id)}>Profile</Button></td></tr>)}</tbody></Table>
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} /></>)}
      <ProfileModal id={sel} onClose={() => setSel(null)} />
    </Card>
  );
}

export default function SuppliersPage() {
  const [tab, setTab] = useState<"compare" | "browse">("compare");
  return (
    <>
      <PageHeader title="Suppliers" sub="Compare real offers from verified suppliers, ranked by what matters to you. The ranking only advises: you decide what to order." />
      <div className="mb-4 flex gap-1" role="tablist">{([["compare", "Compare offers"], ["browse", "All suppliers"]] as const).map(([t, l]) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cx("rounded-lg px-3 py-1.5 text-sm", tab === t ? "bg-lime/15 text-lime" : "text-muted hover:text-ink")}>{l}</button>)}</div>
      {tab === "compare" ? <Compare /> : <Browse />}
    </>
  );
}
