
"use client";

import { useState } from "react";
import { api, toApiError } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import {
    Alert,
    Badge,
    Button,
    Card,
    EmptyState,
    ErrorState,
    PageHeader,
    Table,
    TableSkeleton
} from "@/components/ui";

type ExpiryStatus = "EXPIRED" | "EXPIRING_SOON" | "OK";

interface ExpiryBatch {
    batchId: string;
    inventoryId: string;
    productName: string;
    sku: string;
    lotCode: string | null;
    quantity: number;
    expiryDate: string;
    daysLeft: number;
    status: ExpiryStatus;
}

interface ExpiryResponse {
    summary: {
        totalBatches: number;
        expiredBatches: number;
        expiringSoon: number;
        safeBatches: number;
        expiredUnits: number;
    };
    items: ExpiryBatch[];
}

export default function ExpiryPage() {
    const { data, loading, error, reload } = useAsync(
        () => api<ExpiryResponse>("/inventory/expiry"),
        []
    );

    const [filter, setFilter] = useState("ALL");
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");
    const [actionError, setActionError] = useState("");

    const items = (data?.items ?? []).filter(
        (item) => filter === "ALL" || item.status === filter
    );

    async function scanAlerts() {
        setBusy(true);
        setMessage("");
        setActionError("");

        try {
            const result = await api<{
                notificationsCreated: number;
            }>("/inventory/expiry/scan", {
                method: "POST"
            });

            setMessage(
                `${result.notificationsCreated} new expiry notifications generated.`
            );

            reload();
        } catch (e) {
            setActionError(toApiError(e).message);
        } finally {
            setBusy(false);
        }
    }

    async function writeOff(batch: ExpiryBatch) {
        const reason = window.prompt(
            `Write off ${batch.quantity} expired units of ${batch.productName}.\nEnter a reason:`
        );

        if (!reason || reason.trim().length < 3) return;

        if (!window.confirm("Confirm permanent stock write-off?")) {
            return;
        }

        setBusy(true);
        setMessage("");
        setActionError("");

        try {
            const result = await api<{
                unitsWrittenOff: number;
            }>("/inventory/expiry/write-off", {
                method: "POST",
                body: {
                    batchIds: [batch.batchId],
                    reason: reason.trim()
                }
            });

            setMessage(
                `${result.unitsWrittenOff} expired units written off successfully.`
            );

            reload();
        } catch (e) {
            setActionError(toApiError(e).message);
        } finally {
            setBusy(false);
        }
    }

    const stats = [
        {
            label: "Total batches",
            value: data?.summary.totalBatches ?? 0,
            color: "text-ink"
        },
        {
            label: "Expired batches",
            value: data?.summary.expiredBatches ?? 0,
            color: "text-red-500"
        },
        {
            label: "Expiring soon",
            value: data?.summary.expiringSoon ?? 0,
            color: "text-amber-500"
        },
        {
            label: "Safe batches",
            value: data?.summary.safeBatches ?? 0,
            color: "text-emerald-500"
        },
        {
            label: "Expired units",
            value: data?.summary.expiredUnits ?? 0,
            color: "text-red-500"
        }
    ];

    return (
        <div className="space-y-6">
            <PageHeader
                title="Expiry Management"
                sub="Monitor product expiry, reduce waste and manage expired stock."
            />

            <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
                {stats.map((stat) => (
                    <Card key={stat.label}>
                        <p className="text-sm text-muted">
                            {stat.label}
                        </p>

                        <p className={`mt-2 text-3xl font-bold ${stat.color}`}>
                            {loading || error ? "—" : stat.value}
                        </p>
                    </Card>
                ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                    {[
                        ["ALL", "All batches"],
                        ["EXPIRED", "Expired"],
                        ["EXPIRING_SOON", "Expiring soon"],
                        ["OK", "Safe"]
                    ].map(([value, label]) => (
                        <Button
                            key={value}
                            variant={filter === value ? "primary" : "ghost"}
                            onClick={() => setFilter(value)}
                        >
                            {label}
                        </Button>
                    ))}
                </div>

                <div className="flex gap-2">
                    <Button
                        variant="ghost"
                        onClick={reload}
                        disabled={busy}
                    >
                        Refresh
                    </Button>

                    <Button
                        onClick={scanAlerts}
                        disabled={busy}
                    >
                        Generate expiry alerts
                    </Button>
                </div>
            </div>

            {message && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-500">
                    {message}
                </div>
            )}

            {actionError && <Alert>{actionError}</Alert>}

            <Card>
                {loading ? (
                    <TableSkeleton />
                ) : error ? (
                    <ErrorState error={error} retry={reload} />
                ) : !items.length ? (
                    <EmptyState
                        title="No batches found"
                        hint="Perishable product batches appear here after stock receipt."
                    />
                ) : (
                    <Table>
                        <thead>
                            <tr className="border-b border-line">
                                <th className="th">Product</th>
                                <th className="th">Batch</th>
                                <th className="th">Quantity</th>
                                <th className="th">Expiry date</th>
                                <th className="th">Days remaining</th>
                                <th className="th">Status</th>
                                <th className="th">Action</th>
                            </tr>
                        </thead>

                        <tbody>
                            {items.map((item) => (
                                <tr
                                    key={item.batchId}
                                    className="border-b border-line/60"
                                >
                                    <td className="td">
                                        <p className="font-medium">
                                            {item.productName}
                                        </p>
                                        <p className="text-xs text-muted">
                                            {item.sku}
                                        </p>
                                    </td>

                                    <td className="td">
                                        {item.lotCode ?? "N/A"}
                                    </td>

                                    <td className="td">
                                        {item.quantity}
                                    </td>

                                    <td className="td">
                                        {item.expiryDate.slice(0, 10)}
                                    </td>

                                    <td className="td">
                                        {item.daysLeft < 0
                                            ? `${Math.abs(item.daysLeft)} days overdue`
                                            : `${item.daysLeft} days`}
                                    </td>

                                    <td className="td">
                                        <Badge
                                            tone={
                                                item.status === "EXPIRED"
                                                    ? "red"
                                                    : item.status === "EXPIRING_SOON"
                                                        ? "amber"
                                                        : "green"
                                            }
                                        >
                                            {item.status.replaceAll("_", " ")}
                                        </Badge>
                                    </td>

                                    <td className="td">
                                        {item.status === "EXPIRED" ? (
                                            <Button
                                                size="sm"
                                                variant="ghost"
                                                disabled={busy}
                                                onClick={() => writeOff(item)}
                                            >
                                                Write off
                                            </Button>
                                        ) : (
                                            <span className="text-muted">—</span>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </Table>
                )}
            </Card>
        </div>
    );
}
