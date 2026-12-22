import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { AnimatePresence, motion } from "motion/react";
import { Button, Card } from "@heroui/react";
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  DollarSign,
  Download,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Target,
} from "lucide-react";
import {
  overviewService,
  type OverviewResponse,
} from "@/services/overviewService";
import {
  skusService,
  type SkuItem,
  type SkuSortBy,
  type SkuStatus,
} from "@/services/skusService";
import { storesService, type StoreSummary } from "@/services/storesService";
import {
  SkuMixDonutChart,
  StoreReplenishmentCard,
} from "@/components/this-week/ThisWeekCharts";
import { cn } from "@/lib/utils";
import { useDebounce } from "@/hooks/useDebounce";
import { useApiReady } from "@/hooks/useApiReady";

const PAGE_SIZE = 5;

const numberFmt = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 1,
});
const currencyFmt = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const currencyCentsFmt = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatWeekLabel(iso?: string) {
  if (!iso) return "This week";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return `Week of ${iso}`;
  return `Week of ${d.toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })}`;
}

function formatStatusLabel(status: SkuStatus) {
  if (status === "order now") return "Order now";
  if (status === "below reorder point, order deferred (budget or storage)") {
    return "Held back";
  }
  return "Enough stock";
}

export function ThisWeekPage({
  onNavigate,
  onSelectSku,
}: {
  onNavigate?: (pageId: string) => void;
  onSelectSku?: (sid: string) => void;
}) {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [stores, setStores] = useState<StoreSummary[]>([]);
  const [atRiskItems, setAtRiskItems] = useState<SkuItem[]>([]);

  const [skus, setSkus] = useState<SkuItem[]>([]);
  const [matches, setMatches] = useState(0);
  const [skusLoading, setSkusLoading] = useState(true);
  const [skusError, setSkusError] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SkuSortBy>("risk");
  const [atRiskOnly, setAtRiskOnly] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);
  const [searchInput, setSearchInput] = useState("");
  const trimmedSearchInput = searchInput.trim().slice(0, 40);
  const debouncedSearch = useDebounce(trimmedSearchInput, 500);
  const isSearchDebouncing = trimmedSearchInput !== debouncedSearch;
  const [offset, setOffset] = useState(0);
  const prevSearchRef = useRef(debouncedSearch);
  const activeOffset = prevSearchRef.current !== debouncedSearch ? 0 : offset;

  const loadOverview = useCallback((signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    overviewService
      .getOverview(signal)
      .then((res) => {
        setData(res);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (axios.isCancel(err)) return;
        const msg =
          err instanceof Error ? err.message : "Can't reach the data server";
        setError(msg);
        setLoading(false);
      });
  }, []);

  const loadSkus = useCallback(
    (signal?: AbortSignal) => {
      setSkusLoading(true);
      setSkusError(null);
      skusService
        .getSkus(
          {
            at_risk_only: atRiskOnly,
            sort_by: sortBy,
            limit: PAGE_SIZE,
            offset: activeOffset,
            search: debouncedSearch || undefined,
          },
          signal,
        )
        .then((res) => {
          setSkus(res.skus);
          setMatches(res.matches);
          setSkusLoading(false);
        })
        .catch((err: unknown) => {
          if (axios.isCancel(err)) return;
          const msg =
            err instanceof Error ? err.message : "Can't load product list";
          setSkusError(msg);
          setSkusLoading(false);
        });
    },
    [atRiskOnly, sortBy, activeOffset, debouncedSearch],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadOverview(controller.signal);

    storesService
      .getStores(controller.signal)
      .then((res) => {
        setStores(res.stores);
      })
      .catch(() => {});

    skusService
      .getSkus(
        { at_risk_only: true, sort_by: "risk", limit: 1, offset: 0 },
        controller.signal,
      )
      .then((riskRes) => {
        setAtRiskItems(riskRes.skus);
      })
      .catch(() => {});

    return () => controller.abort();
  }, [loadOverview]);

  useEffect(() => {
    const controller = new AbortController();
    loadSkus(controller.signal);
    return () => controller.abort();
  }, [loadSkus]);

  useApiReady(
    () => {
      if (error) loadOverview();
      if (skusError) loadSkus();
    },
    Boolean(error || skusError),
  );

  useEffect(() => {
    if (prevSearchRef.current !== debouncedSearch) {
      prevSearchRef.current = debouncedSearch;
      if (offset !== 0) {
        setOffset(0);
      }
    }
  }, [debouncedSearch, offset]);

  useEffect(() => {
    if (!filterOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!filterRef.current?.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFilterOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [filterOpen]);

  const activeFilterCount = (atRiskOnly ? 1 : 0) + (sortBy !== "risk" ? 1 : 0);
  const hasAnyFilter = activeFilterCount > 0 || searchInput.trim() !== "";

  const resetFilters = () => {
    setAtRiskOnly(false);
    setSortBy("risk");
    setSearchInput("");
    setOffset(0);
    setFilterOpen(false);
  };

  const cards = [
    {
      id: "orders",
      label: "Orders this week",
      value: data ? numberFmt.format(data.orders_this_week) : "—",
      badge: data ? `${data.stores.length} stores` : "Weekly plan",
      icon: ShoppingBag,
      toneColor: "var(--bjork-tone-1)",
      toneBg: "var(--bjork-tone-1-soft)",
    },
    {
      id: "value",
      label: "Order value",
      value: data ? currencyFmt.format(data.order_value_this_week) : "—",
      badge: data ? `${data.suppliers.length} suppliers` : "USD total",
      icon: DollarSign,
      toneColor: "var(--bjork-tone-2)",
      toneBg: "var(--bjork-tone-2-soft)",
    },
    {
      id: "risk",
      label: "May run out",
      value: data ? numberFmt.format(data.skus_at_risk) : "—",
      badge: "Stockout risk",
      icon: AlertTriangle,
      toneColor: "var(--bjork-tone-3)",
      toneBg: "var(--bjork-tone-3-soft)",
    },
    {
      id: "deferred",
      label: "Held back",
      value: data ? numberFmt.format(data.skus_deferred) : "—",
      badge: data ? `${data.families.length} categories` : "Constrained",
      icon: Clock,
      toneColor: "var(--bjork-tone-4)",
      toneBg: "var(--bjork-tone-4-soft)",
    },
  ];

  const constrainedStore = [...stores].sort(
    (a, b) => b.held_back - a.held_back,
  )[0];
  const highestRiskStore = [...stores].sort((a, b) => b.at_risk - a.at_risk)[0];
  const topRiskItem = atRiskItems[0];

  return (
    <div className="flex flex-col gap-6">
      {/* Header section */}
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-col items-start gap-2.5">
            <p className="text-[15px] font-light text-[color:var(--bjork-text-muted)]">
              {loading && !data
                ? "Loading weekly snapshot..."
                : formatWeekLabel(data?.as_of_week)}
            </p>
            <h1 className="text-[30px] font-bold leading-none tracking-[-0.025em] @3xl:text-[36px]">
              This week
            </h1>
          </div>
          <div className="header-export mt-3 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <p className="max-w-2xl text-[15px] text-[color:var(--bjork-text-muted)]">
              Your weekly view of stock pressure, purchase orders, and the items
              that need a decision today.
            </p>
          </div>
        </div>
      </div>
      {/* end of Header section */}

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] px-4 py-3 text-sm text-[color:var(--bjork-text-medium)]"
        >
          <span>{error}</span>
          <Button size="sm" variant="secondary" onPress={() => loadOverview()}>
            <RefreshCw className="size-3.5" />
            Retry
          </Button>
        </div>
      )}

      {/* main section */}
      <section
        aria-label="This week content"
        className="flex flex-1 flex-col gap-6"
      >
        {/* card section */}
        <div className="card-section grid w-full grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {cards.map((item, idx) => {
            const Icon = item.icon;
            return (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.3,
                  delay: idx * 0.05,
                  ease: [0.22, 1, 0.36, 1],
                }}
                whileHover={{ y: -2 }}
              >
                <Card className="flex h-full flex-col gap-4 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 shadow-[var(--bjork-shadow-surface)]">
                  <Card.Header className="flex flex-row items-center p-0">
                    <div
                      className="flex size-11 shrink-0 items-center justify-center rounded-xl"
                      style={{
                        backgroundColor: item.toneBg,
                        color: item.toneColor,
                      }}
                    >
                      <Icon aria-hidden="true" className="size-5" />
                    </div>
                  </Card.Header>

                  <Card.Content className="flex flex-col gap-1 p-0">
                    <h3 className="text-sm font-medium text-[color:var(--bjork-text-muted)]">
                      {item.label}
                    </h3>
                    <h1 className="text-3xl font-bold tracking-tight tabular-nums text-[color:var(--bjork-text)]">
                      {loading && !data ? "..." : item.value}
                    </h1>
                    <p className="text-xs text-[color:var(--bjork-text-muted)]">
                      {item.badge}
                    </p>
                  </Card.Content>
                </Card>
              </motion.div>
            );
          })}
        </div>
        {/* end of card section */}

        {/* charts & highlights section */}
        <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
          <SkuMixDonutChart
            totalSkus={data?.skus ?? 0}
            ordersThisWeek={data?.orders_this_week ?? 0}
            heldBack={data?.skus_deferred ?? 0}
            atRisk={data?.skus_at_risk ?? 0}
            loading={loading}
          />
          <StoreReplenishmentCard
            stores={stores}
            loading={stores.length === 0 && loading}
          />
        </div>
        {/* end of charts & highlights section */}

        {/* priority queue & weekly focus section */}
        <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-12">
          <section
            aria-label="Priority queue"
            className="flex flex-col overflow-hidden rounded-2xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] shadow-[var(--bjork-shadow-surface)] xl:col-span-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[color:var(--bjork-border)] px-5 py-4">
              <div className="flex items-baseline gap-2.5">
                <h2 className="text-base font-semibold text-[color:var(--bjork-text)]">
                  Priority queue
                </h2>
                <span className="text-xs font-medium tabular-nums text-[color:var(--bjork-text-soft)]">
                  Top {Math.min(PAGE_SIZE, skus.length)} of{" "}
                  {numberFmt.format(matches)}
                </span>
              </div>

              <div className="flex w-full items-center gap-2 sm:w-auto">
                <label className="relative flex flex-1 items-center sm:flex-initial">
                  <span className="sr-only">Search SKU or store</span>
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 size-4 text-[color:var(--bjork-text-soft)]"
                  />
                  <input
                    type="search"
                    maxLength={40}
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search SKU (e.g. 47_1463507)"
                    className="h-9 w-full rounded-[10px] border border-[color:var(--bjork-border)] bg-[var(--bjork-field)] pl-9 pr-8 text-sm text-[color:var(--bjork-text)] outline-none placeholder:text-[color:var(--bjork-text-soft)] focus-visible:border-[color:var(--bjork-accent)] sm:w-56 [&::-webkit-search-cancel-button]:hidden"
                  />
                  {(isSearchDebouncing ||
                    (skusLoading && debouncedSearch !== "")) && (
                    <Loader2
                      aria-hidden="true"
                      className="pointer-events-none absolute right-2.5 size-3.5 animate-spin text-[color:var(--bjork-accent)]"
                    />
                  )}
                </label>

                <div
                  ref={filterRef}
                  className="relative flex items-center gap-1.5"
                >
                  <button
                    type="button"
                    aria-expanded={filterOpen}
                    aria-label="Filter and sort products"
                    title="Filter & sort"
                    onClick={() => setFilterOpen((v) => !v)}
                    className={cn(
                      "relative inline-flex size-9 cursor-pointer items-center justify-center rounded-[10px] border transition-colors",
                      filterOpen || activeFilterCount > 0
                        ? "border-[color:var(--bjork-accent)] bg-[var(--bjork-accent-soft)] text-[color:var(--bjork-accent)]"
                        : "border-[color:var(--bjork-border)] bg-[var(--bjork-field)] text-[color:var(--bjork-text-medium)] hover:bg-[var(--bjork-surface-hover)] hover:text-[color:var(--bjork-text)]",
                    )}
                  >
                    <SlidersHorizontal aria-hidden="true" className="size-4" />
                    {activeFilterCount > 0 && (
                      <span className="absolute -right-1 -top-1 inline-flex size-4 items-center justify-center rounded-full bg-[var(--bjork-accent)] text-[10px] font-semibold text-[color:var(--bjork-inverted-text)]">
                        {activeFilterCount}
                      </span>
                    )}
                  </button>

                  {hasAnyFilter && (
                    <button
                      type="button"
                      aria-label="Reset filters"
                      title="Reset filters"
                      onClick={resetFilters}
                      className="inline-flex size-9 cursor-pointer items-center justify-center rounded-[10px] border border-[color:var(--bjork-border)] bg-[var(--bjork-field)] text-[color:var(--bjork-text-muted)] transition-colors hover:bg-[var(--bjork-surface-hover)] hover:text-[color:var(--bjork-text)]"
                    >
                      <RotateCcw aria-hidden="true" className="size-4" />
                    </button>
                  )}

                  <AnimatePresence>
                    {filterOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 6, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 4, scale: 0.97 }}
                        transition={{ duration: 0.16, ease: "easeOut" }}
                        role="dialog"
                        aria-label="Filter and sort options"
                        className="absolute right-0 top-11 z-30 w-64 rounded-2xl border border-[color:var(--bjork-border)] bg-[var(--bjork-menu)] p-4 shadow-[var(--bjork-shadow-menu)]"
                      >
                        <div className="flex items-center justify-between border-b border-[color:var(--bjork-border)] pb-2.5">
                          <span className="text-xs font-semibold uppercase tracking-[0.06em] text-[color:var(--bjork-text-muted)]">
                            Filter & Sort
                          </span>
                          <button
                            type="button"
                            onClick={resetFilters}
                            disabled={!hasAnyFilter}
                            className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-[color:var(--bjork-accent)] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <RotateCcw aria-hidden="true" className="size-3" />
                            Reset
                          </button>
                        </div>

                        <div className="mt-3 flex flex-col gap-3">
                          <label className="flex cursor-pointer items-center justify-between gap-2 text-sm text-[color:var(--bjork-text)]">
                            <span>May run out only</span>
                            <input
                              type="checkbox"
                              checked={atRiskOnly}
                              onChange={(e) => {
                                setOffset(0);
                                setAtRiskOnly(e.target.checked);
                              }}
                              className="size-4 accent-[var(--bjork-accent)]"
                            />
                          </label>

                          <div className="flex flex-col gap-1.5">
                            <span className="text-xs font-medium text-[color:var(--bjork-text-muted)]">
                              Sort by
                            </span>
                            <select
                              aria-label="Sort products by"
                              value={sortBy}
                              onChange={(e) => {
                                setOffset(0);
                                setSortBy(e.target.value as SkuSortBy);
                              }}
                              className="h-9 w-full cursor-pointer rounded-[10px] border border-[color:var(--bjork-border)] bg-[var(--bjork-field)] px-3 text-xs font-medium text-[color:var(--bjork-text)] outline-none focus-visible:border-[color:var(--bjork-accent)]"
                            >
                              <option value="risk">Chance to run out</option>
                              <option value="order_value">Order value</option>
                              <option value="stock">Stock on hand</option>
                            </select>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                <Button
                  size="sm"
                  variant="secondary"
                  onPress={() => onNavigate?.("products")}
                  className="shrink-0"
                >
                  View all
                  <ArrowRight className="size-3.5" />
                </Button>
              </div>
            </div>

            {skusError ? (
              <div className="flex items-center justify-between gap-3 px-5 py-6 text-sm text-[color:var(--bjork-text-muted)]">
                <span>{skusError}</span>
                <Button
                  size="sm"
                  variant="secondary"
                  onPress={() => loadSkus()}
                >
                  <RefreshCw className="size-3.5" />
                  Retry
                </Button>
              </div>
            ) : (
              <div className="flex-1 overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-[color:var(--bjork-border)] bg-[var(--bjork-panel)] text-xs uppercase tracking-[0.05em] text-[color:var(--bjork-text)]">
                      <th
                        scope="col"
                        className="whitespace-nowrap px-5 py-3 font-bold"
                      >
                        Product
                      </th>
                      <th
                        scope="col"
                        className="whitespace-nowrap px-4 py-3 font-bold"
                      >
                        Status
                      </th>
                      <th
                        scope="col"
                        className="whitespace-nowrap px-4 py-3 text-right font-bold"
                      >
                        On hand / Safe
                      </th>
                      <th
                        scope="col"
                        className="whitespace-nowrap px-4 py-3 text-right font-bold"
                      >
                        Risk
                      </th>
                      <th
                        scope="col"
                        className="whitespace-nowrap px-5 py-3 text-right font-bold"
                      >
                        Order value
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {skusLoading && skus.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-5 py-10 text-center text-sm text-[color:var(--bjork-text-muted)]"
                        >
                          Loading priority queue...
                        </td>
                      </tr>
                    ) : skus.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-5 py-10 text-center text-sm text-[color:var(--bjork-text-muted)]"
                        >
                          No products match the current filter.
                        </td>
                      </tr>
                    ) : (
                      skus.map((sku) => {
                        const riskPct = Math.round(
                          sku.max_stockout_probability_before_next_delivery *
                            100,
                        );
                        const isOrderNow = sku.status === "order now";
                        const isHeldBack =
                          sku.status ===
                          "below reorder point, order deferred (budget or storage)";
                        return (
                          <tr
                            key={sku.sid}
                            onClick={() => onSelectSku?.(sku.sid)}
                            className="cursor-pointer border-b border-[color:var(--bjork-border-muted)] transition-colors last:border-b-0 hover:bg-[var(--bjork-surface-hover)]"
                          >
                            <td className="px-5 py-3">
                              <p className="text-sm font-semibold tracking-tight tabular-nums text-[color:var(--bjork-text)]">
                                {sku.sid}
                              </p>
                              <p className="text-xs text-[color:var(--bjork-text-muted)]">
                                {sku.family} · Store {sku.store_nbr}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium"
                                style={{
                                  backgroundColor: isOrderNow
                                    ? "var(--bjork-tone-1-soft)"
                                    : isHeldBack
                                      ? "var(--bjork-tone-2-soft)"
                                      : "var(--bjork-tone-4-soft)",
                                  color: isOrderNow
                                    ? "var(--bjork-tone-1)"
                                    : isHeldBack
                                      ? "var(--bjork-tone-2)"
                                      : "var(--bjork-tone-4)",
                                }}
                              >
                                {formatStatusLabel(sku.status)}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right tracking-tight tabular-nums text-[color:var(--bjork-text)]">
                              <span className="font-semibold">
                                {numberFmt.format(sku.on_hand)}
                              </span>{" "}
                              <span className="text-[color:var(--bjork-text-soft)]">
                                / {numberFmt.format(sku.reorder_point)}
                              </span>
                            </td>
                            <td
                              className="px-4 py-3 text-right font-semibold tracking-tight tabular-nums"
                              style={{
                                color:
                                  riskPct > 20
                                    ? "var(--bjork-tone-3)"
                                    : "var(--bjork-text)",
                              }}
                            >
                              {riskPct}%
                            </td>
                            <td className="px-5 py-3 text-right font-semibold tracking-tight tabular-nums text-[color:var(--bjork-text)]">
                              {currencyCentsFmt.format(sku.order_value)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mt-auto flex items-center justify-between gap-3 border-t border-[color:var(--bjork-border)] px-5 py-3 text-xs text-[color:var(--bjork-text-muted)]">
              <span className="tabular-nums">
                Showing {skus.length} of {numberFmt.format(matches)} products
              </span>
              <button
                type="button"
                onClick={() => onNavigate?.("products")}
                className="inline-flex cursor-pointer items-center gap-1 font-medium text-[color:var(--bjork-accent)] hover:underline"
              >
                Open full catalog
                <ArrowRight className="size-3.5" />
              </button>
            </div>
          </section>

          <Card className="flex h-full flex-col justify-between gap-4 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 shadow-[var(--bjork-shadow-surface)] xl:col-span-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[color:var(--bjork-text)]">
                  Weekly focus
                </h2>
                <p className="mt-0.5 text-xs text-[color:var(--bjork-text-muted)]">
                  Key decisions highlighted from this week&apos;s plan.
                </p>
              </div>
              <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--bjork-accent-soft)] text-[color:var(--bjork-accent)]">
                <Target aria-hidden="true" className="size-4" />
              </div>
            </div>

            <div className="flex flex-1 flex-col justify-between gap-3">
              <div className="rounded-xl border border-[color:var(--bjork-border-muted)] bg-[var(--bjork-panel)] p-3.5">
                <p className="text-xs font-medium text-[color:var(--bjork-text-muted)]">
                  1. Urgent stockout risk
                </p>
                <p className="mt-1 text-sm font-semibold text-[color:var(--bjork-text)]">
                  {topRiskItem
                    ? `${topRiskItem.sid} (${Math.round(topRiskItem.max_stockout_probability_before_next_delivery * 100)}% chance)`
                    : "Loading top risk..."}
                </p>
                <p className="mt-0.5 text-xs text-[color:var(--bjork-text-soft)]">
                  {highestRiskStore
                    ? `Store ${highestRiskStore.store_nbr} carries ${highestRiskStore.at_risk} items at risk.`
                    : "Checking store exposure..."}
                </p>
              </div>

              <div className="rounded-xl border border-[color:var(--bjork-border-muted)] bg-[var(--bjork-panel)] p-3.5">
                <p className="text-xs font-medium text-[color:var(--bjork-text-muted)]">
                  2. Budget & storage pressure
                </p>
                <p className="mt-1 text-sm font-semibold text-[color:var(--bjork-text)]">
                  {constrainedStore
                    ? `Store ${constrainedStore.store_nbr} has ${constrainedStore.held_back} held back`
                    : "Checking store limits..."}
                </p>
                <p className="mt-0.5 text-xs text-[color:var(--bjork-text-soft)]">
                  Test higher budget or storage limits in What if.
                </p>
              </div>

              <div className="rounded-xl border border-[color:var(--bjork-border-muted)] bg-[var(--bjork-panel)] p-3.5">
                <p className="text-xs font-medium text-[color:var(--bjork-text-muted)]">
                  3. Active replenishment target
                </p>
                <p className="mt-1 text-sm font-semibold text-[color:var(--bjork-text)]">
                  {data
                    ? `Policy ${data.policy} · ${Math.round(data.service_level_target * 100)}% service target`
                    : "Loading policy..."}
                </p>
                <p className="mt-0.5 text-xs text-[color:var(--bjork-text-soft)]">
                  {data
                    ? `${data.horizon_weeks}-week forecast horizon across ${data.stores.length} stores.`
                    : "Preparing forecast horizon..."}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-[color:var(--bjork-border-muted)] pt-3">
              <Button
                size="sm"
                variant="secondary"
                onPress={() => onNavigate?.("what-if")}
                className="flex-1"
              >
                Simulate What if
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onPress={() => onNavigate?.("ask")}
                className="flex-1"
              >
                Ask agent
              </Button>
            </div>
          </Card>
        </div>
        {/* end of priority queue & weekly focus section */}

        {data?.data_note && (
          <p className="text-xs text-[color:var(--bjork-text-soft)]">
            {data.data_note}
          </p>
        )}
      </section>
      {/* end of main section */}
    </div>
  );
}

export default ThisWeekPage;
