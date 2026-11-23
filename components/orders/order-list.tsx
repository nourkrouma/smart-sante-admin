"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ListSearch } from "@/components/list-search";
import type { Order, OrderSortFilter, OrderStatus } from "@/types/order";
import {
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
  orderStatusLabel,
} from "@/types/order";
import { formatPrice } from "@/lib/products";
import {
  formatDateTime,
  formatOptionalText,
  itemCount,
  orderSubmittedAt,
} from "@/lib/orders";
import { OrderDetailPanel } from "@/components/orders/order-detail-panel";
import { OrderStatusSelect } from "@/components/orders/order-status-select";

type OrderListProps = {
  orders: Order[];
  pageIndex: number;
  hasMore: boolean;
  loading?: boolean;
  orderFilter?: OrderSortFilter;
  onOrderFilterChange?: (filter: OrderSortFilter) => void;
  statusFilter?: string;
  onStatusFilterChange?: (status: string) => void;
  onPrev: () => void;
  onNext: () => void;
  onOrderUpdated?: (orderId: string, status: OrderStatus) => void;
};

function getOrderTime(order: Order): number {
  const iso = orderSubmittedAt(order);
  if (!iso) return 0;
  const time = new Date(iso).getTime();
  return Number.isFinite(time) ? time : 0;
}

export function OrderList({
  orders,
  pageIndex,
  hasMore,
  loading = false,
  orderFilter,
  onOrderFilterChange,
  statusFilter,
  onStatusFilterChange,
  onPrev,
  onNext,
  onOrderUpdated,
}: OrderListProps) {
  const [selected, setSelected] = useState<Order | null>(null);
  const [query, setQuery] = useState("");
  const [internalOrderFilter, setInternalOrderFilter] =
    useState<OrderSortFilter>("latest");
  const [internalStatusFilter, setInternalStatusFilter] = useState("all");

  const currentOrderFilter = orderFilter ?? internalOrderFilter;
  const currentStatusFilter = statusFilter ?? internalStatusFilter;

  function handleOrderFilterChange(next: OrderSortFilter) {
    if (onOrderFilterChange) {
      onOrderFilterChange(next);
    } else {
      setInternalOrderFilter(next);
    }
  }

  function handleStatusFilterChange(next: string) {
    if (onStatusFilterChange) {
      onStatusFilterChange(next);
    } else {
      setInternalStatusFilter(next);
    }
  }

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    let result = orders;

    if (needle) {
      result = result.filter((order) => {
        const haystack = [
          order.id,
          order.fullName,
          order.phone,
          order.address,
          order.status,
          orderStatusLabel(order.status),
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(needle);
      });
    }

    if (currentStatusFilter && currentStatusFilter !== "all") {
      result = result.filter(
        (order) =>
          order.status.toLowerCase() === currentStatusFilter.toLowerCase(),
      );
    }

    return [...result].sort((a, b) => {
      switch (currentOrderFilter) {
        case "oldest": {
          const diff = getOrderTime(a) - getOrderTime(b);
          return diff !== 0 ? diff : a.id.localeCompare(b.id);
        }
        case "total-desc": {
          const diff = b.total - a.total;
          return diff !== 0 ? diff : getOrderTime(b) - getOrderTime(a);
        }
        case "total-asc": {
          const diff = a.total - b.total;
          return diff !== 0 ? diff : getOrderTime(b) - getOrderTime(a);
        }
        case "latest":
        default: {
          const diff = getOrderTime(b) - getOrderTime(a);
          return diff !== 0 ? diff : b.id.localeCompare(a.id);
        }
      }
    });
  }, [orders, query, currentStatusFilter, currentOrderFilter]);

  useEffect(() => {
    if (!selected) return;
    const fresh = orders.find(
      (order) => order.id === selected.id || order.docId === selected.docId,
    );
    setSelected(fresh ?? null);
  }, [orders, selected?.id, selected?.docId]);

  useEffect(() => {
    setQuery("");
  }, [pageIndex]);

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <ListSearch
          label="Filtrer les commandes de la page"
          value={query}
          onChange={setQuery}
          placeholder="Filtrer la page (n°, nom, téléphone)…"
          disabled={loading && orders.length === 0}
        />
        <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
          <label className="block w-full sm:w-52">
            <span className="sr-only">Trier les commandes</span>
            <select
              aria-label="Trier les commandes"
              value={currentOrderFilter}
              onChange={(event) =>
                handleOrderFilterChange(
                  event.target.value as OrderSortFilter,
                )
              }
              disabled={loading && orders.length === 0}
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 disabled:opacity-60"
            >
              <option value="latest">Plus récentes (par défaut)</option>
              <option value="oldest">Plus anciennes</option>
              <option value="total-desc">Montant : décroissant</option>
              <option value="total-asc">Montant : croissant</option>
            </select>
          </label>
          <label className="block w-full sm:w-44">
            <span className="sr-only">Filtrer par statut</span>
            <select
              aria-label="Filtrer par statut"
              value={currentStatusFilter}
              onChange={(event) =>
                handleStatusFilterChange(event.target.value)
              }
              disabled={loading && orders.length === 0}
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 disabled:opacity-60"
            >
              <option value="all">Tous les statuts</option>
              {ORDER_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {ORDER_STATUS_LABELS[status]}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="py-16 text-center text-sm text-muted">
          {orders.length === 0
            ? "Aucune commande pour le moment."
            : "Aucune commande ne correspond au filtre sur cette page."}
        </p>
      ) : (
        <div
          className={`overflow-x-auto rounded-lg border border-border bg-surface ${
            loading ? "opacity-60" : ""
          }`}
        >
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs font-medium uppercase tracking-wide text-muted">
                <th className="px-5 py-3.5 font-medium">Commande</th>
                <th className="px-5 py-3.5 font-medium">Client</th>
                <th className="px-5 py-3.5 font-medium">Date</th>
                <th className="px-5 py-3.5 font-medium">Articles</th>
                <th className="px-5 py-3.5 font-medium">Total</th>
                <th className="px-5 py-3.5 font-medium">Statut</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((order) => {
                const isSelected =
                  selected?.id === order.id || selected?.docId === order.docId;
                return (
                  <tr
                    key={order.docId}
                    tabIndex={0}
                    onClick={() => setSelected(order)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        setSelected(order);
                      }
                    }}
                    className={`cursor-pointer border-b border-border last:border-0 transition-colors ${
                      isSelected ? "bg-brand/5" : "hover:bg-background/80"
                    }`}
                  >
                    <td className="px-5 py-4">
                      <p className="font-mono text-sm font-medium text-foreground">
                        {order.id}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {formatOptionalText(order.phone)}
                      </p>
                    </td>
                    <td className="px-5 py-4">
                      <p className="font-medium text-foreground">
                        {formatOptionalText(order.fullName)}
                      </p>
                      <p className="mt-0.5 max-w-48 truncate text-xs text-muted">
                        {formatOptionalText(order.address)}
                      </p>
                    </td>
                    <td className="px-5 py-4 whitespace-nowrap text-muted">
                      {formatDateTime(orderSubmittedAt(order))}
                    </td>
                    <td className="px-5 py-4 tabular-nums text-muted">
                      {itemCount(order)}
                    </td>
                    <td className="px-5 py-4 font-medium tabular-nums text-foreground">
                      {formatPrice(order.total)}
                    </td>
                    <td className="px-5 py-4">
                      <OrderStatusSelect
                        order={order}
                        onUpdated={(status) =>
                          onOrderUpdated?.(order.docId, status)
                        }
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-4 flex flex-col items-center justify-between gap-3 sm:flex-row">
        <p className="text-sm text-muted">
          Page{" "}
          <span className="font-medium text-foreground">{pageIndex + 1}</span>
          {" · "}
          <span className="font-medium text-foreground">{filtered.length}</span>
          {filtered.length !== orders.length ? ` sur ${orders.length}` : ""}{" "}
          sur cette page
        </p>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onPrev}
            disabled={pageIndex <= 0 || loading}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-background disabled:cursor-not-allowed disabled:opacity-50"
          >
            <ChevronLeft size={16} strokeWidth={2} />
            Précédent
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={!hasMore || loading}
            className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-background disabled:cursor-not-allowed disabled:opacity-50"
          >
            Suivant
            <ChevronRight size={16} strokeWidth={2} />
          </button>
        </div>
      </div>

      <OrderDetailPanel
        order={selected}
        onClose={() => setSelected(null)}
        onStatusUpdated={(status) => {
          if (!selected) return;
          setSelected({ ...selected, status });
          onOrderUpdated?.(selected.docId, status);
        }}
      />
    </>
  );
}
