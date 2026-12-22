import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { AnimatePresence, motion } from "motion/react";
import { Button, Card } from "@heroui/react";
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Loader2,
  Package,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Store,
  Table2,
} from "lucide-react";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useDebounce } from "@/hooks/useDebounce";
import { useApiReady } from "@/hooks/useApiReady";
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

const LIMIT_OPTIONS = [10, 20, 50, 100] as const;
const RISK_LINE = 0.2; // >20% stockout probability threshold from WORKFLOW.md
const STORE_STORAGE_KEY = "restock.store";

function getPageNumbers(
  current: number,
  total: number,
): (number | "ellipsis-start" | "ellipsis-end")[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: (number | "ellipsis-start" | "ellipsis-end")[] = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) pages.push("ellipsis-start");
  for (let p = start; p <= end; p += 1) {
    pages.push(p);
  }
  if (end < total - 1) pages.push("ellipsis-end");
  pages.push(total);
  return pages;
}

type StatusFilterId =
  | "all"
  | "order_now"
  | "at_risk"
  | "held_back"
  | "sufficient";

const STATUS_TABS: { id: StatusFilterId; label: string }[] = [
  { id: "all", label: "All" },
  { id: "order_now", label: "Order now" },
  { id: "at_risk", label: "May run out" },
  { id: "held_back", label: "Held back" },
  { id: "sufficient", label: "Enough stock" },
];

const numberFmt = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 1,
});
const intFmt = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});
const currencyCentsFmt = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatWeekLabel(iso?: string) {
  if (!iso) return "Product catalog";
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

function getStatusStyles(status: SkuStatus) {
  if (status === "order now") {
    return {
      bg: "var(--bjork-tone-1-soft)",
      color: "var(--bjork-tone-1)",
    };
  }
  if (status === "below reorder point, order deferred (budget or storage)") {
    return {
      bg: "var(--bjork-tone-2-soft)",
      color: "var(--bjork-tone-2)",
    };
  }
  return {
    bg: "var(--bjork-tone-4-soft)",
    color: "var(--bjork-tone-4)",
  };
}

export function ProductsPage({
  onSelectSku,
}: {
  onSelectSku?: (sid: string) => void;
}) {
  const [overview, setOverview] = useState<OverviewResponse | null>(null);

  // Filters & query state
  const [statusTab, setStatusTab] = useState<StatusFilterId>("all");
  const [storeNbr, setStoreNbr] = useState<number | null>(() => {
    if (typeof window === "undefined") return null;
    const saved = window.localStorage.getItem(STORE_STORAGE_KEY);
    if (!saved || saved === "all") return null;
    const parsed = Number(saved);
    return Number.isFinite(parsed) ? parsed : null;
  });
  const [family, setFamily] = useState<string>("");
  const [supplier, setSupplier] = useState<string>("");
  const [sortBy, setSortBy] = useState<SkuSortBy>("risk");
  const [searchInput, setSearchInput] = useState("");
  const trimmedSearchInput = searchInput.trim().slice(0, 40);
  const debouncedSearch = useDebounce(trimmedSearchInput, 500);
  const isSearchDebouncing = trimmedSearchInput !== debouncedSearch;

  // Pagination & limit state
  const [limit, setLimit] = useState<number>(10);
  const [page, setPage] = useState<number>(1);
  const filterSignature = `${statusTab}|${storeNbr ?? "all"}|${family}|${supplier}|${sortBy}|${debouncedSearch}|${limit}`;
  const prevSignatureRef = useRef(filterSignature);
  const activePage = prevSignatureRef.current !== filterSignature ? 1 : page;

  // UI view state
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");
  const [filterOpen, setFilterOpen] = useState(false);
  const filterRef = useRef<HTMLDivElement>(null);

  // Data state
  const [skus, setSkus] = useState<SkuItem[]>([]);
  const [matches, setMatches] = useState(0);
  const [asOfWeek, setAsOfWeek] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{
    message: string;
    suggestions?: string[];
  } | null>(null);

  // Persist global store choice in localStorage ("restock.store") per WORKFLOW.md
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (storeNbr === null) {
      window.localStorage.setItem(STORE_STORAGE_KEY, "all");
    } else {
      window.localStorage.setItem(STORE_STORAGE_KEY, String(storeNbr));
    }
  }, [storeNbr]);

  // Load overview metadata (stores, families, suppliers, data_note)
  useEffect(() => {
    const controller = new AbortController();
    overviewService
      .getOverview(controller.signal)
      .then((res) => {
        setOverview(res);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useApiReady(() => {
    if (!overview) {
      overviewService
        .getOverview()
        .then((res) => setOverview(res))
        .catch(() => {});
    }
    if (error) {
      fetchPage();
    }
  }, Boolean(error || !overview));

  // Close filter popover on outside click / Escape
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

  useEffect(() => {
    if (prevSignatureRef.current !== filterSignature) {
      prevSignatureRef.current = filterSignature;
      if (page !== 1) {
        setPage(1);
      }
    }
  }, [filterSignature, page]);

  const buildQueryParams = useCallback(
    (pageNumber: number) => {
      let apiStatus: string | undefined;
      let atRiskOnly = false;

      if (statusTab === "order_now") {
        apiStatus = "order now";
      } else if (statusTab === "held_back") {
        apiStatus = "below reorder point, order deferred (budget or storage)";
      } else if (statusTab === "sufficient") {
        apiStatus = "stock sufficient";
      } else if (statusTab === "at_risk") {
        atRiskOnly = true;
      }

      return {
        store_nbr: storeNbr ?? undefined,
        family: family || undefined,
        supplier: supplier || undefined,
        status: apiStatus,
        at_risk_only: atRiskOnly,
        sort_by: sortBy,
        limit,
        offset: (pageNumber - 1) * limit,
        search: debouncedSearch || undefined,
      };
    },
    [statusTab, storeNbr, family, supplier, sortBy, debouncedSearch, limit],
  );

  const fetchPage = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      skusService
        .getSkus(buildQueryParams(activePage), signal)
        .then((res) => {
          setSkus(res.skus);
          setMatches(res.matches);
          setAsOfWeek(res.as_of_week);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (axios.isCancel(err)) return;
          if (err instanceof ApiError) {
            const message =
              err.status === 429
                ? "Too many requests, try again in a minute."
                : err.message;
            const suggestions = Array.isArray(err.suggestions)
              ? err.suggestions.filter(
                  (s): s is string => typeof s === "string",
                )
              : undefined;
            setError({ message, suggestions });
          } else {
            setError({
              message:
                err instanceof Error
                  ? err.message
                  : "Can't reach the data server",
            });
          }
          setLoading(false);
        });
    },
    [buildQueryParams, activePage],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchPage(controller.signal);
    return () => controller.abort();
  }, [fetchPage]);

  // Available suppliers filtered by chosen category if any
  const availableSuppliers = useMemo(() => {
    const list = overview?.suppliers ?? [];
    if (!family) return list;
    return list.filter((s) => s.family === family);
  }, [overview?.suppliers, family]);

  const popoverFilterCount =
    (family ? 1 : 0) + (supplier ? 1 : 0) + (sortBy !== "risk" ? 1 : 0);

  const hasAnyFilter =
    statusTab !== "all" ||
    storeNbr !== null ||
    family !== "" ||
    supplier !== "" ||
    sortBy !== "risk" ||
    searchInput.trim() !== "";

  const resetAllFilters = () => {
    setStatusTab("all");
    setStoreNbr(null);
    setFamily("");
    setSupplier("");
    setSortBy("risk");
    setSearchInput("");
    setPage(1);
    setFilterOpen(false);
  };

  const totalPages = Math.max(1, Math.ceil(matches / limit));
  const rangeStart = matches === 0 ? 0 : (activePage - 1) * limit + 1;
  const rangeEnd = Math.min(matches, (activePage - 1) * limit + skus.length);
  const pageItems = getPageNumbers(activePage, totalPages);

  return (
    <div className="flex flex-col gap-6">
      {/* Header section */}
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-col items-start gap-2.5">
            <p className="text-[15px] font-light text-[color:var(--bjork-text-muted)]">
              {formatWeekLabel(asOfWeek ?? overview?.as_of_week)}
            </p>
            <h1 className="text-[30px] font-bold leading-none tracking-[-0.025em] @3xl:text-[36px]">
              Products
            </h1>
          </div>
          <div className="mt-3 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <p className="max-w-3xl text-[15px] text-[color:var(--bjork-text-muted)]">
              Scan every recommendation, understand the stock risk, and turn a
              signal into the next purchase order.
            </p>
          </div>
        </div>
      </div>

      {/* Quick summary pills connected to status filter */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            id: "all" as const,
            label: "Catalog SKUs",
            value: overview ? intFmt.format(overview.skus) : "—",
            sub: "Across all active stores",
            tone: "var(--bjork-tone-1)",
            soft: "var(--bjork-tone-1-soft)",
          },
          {
            id: "order_now" as const,
            label: "Order now",
            value: overview ? intFmt.format(overview.orders_this_week) : "—",
            sub: "Recommended this week",
            tone: "var(--bjork-tone-2)",
            soft: "var(--bjork-tone-2-soft)",
          },
          {
            id: "at_risk" as const,
            label: "May run out",
            value: overview ? intFmt.format(overview.skus_at_risk) : "—",
            sub: "Chance to run out > 20%",
            tone: "var(--bjork-tone-3)",
            soft: "var(--bjork-tone-3-soft)",
          },
          {
            id: "held_back" as const,
            label: "Held back",
            value: overview ? intFmt.format(overview.skus_deferred) : "—",
            sub: "Budget or storage limit",
            tone: "var(--bjork-tone-4)",
            soft: "var(--bjork-tone-4-soft)",
          },
        ].map((stat) => {
          const selected = statusTab === stat.id;
          return (
            <button
              key={stat.id}
              type="button"
              onClick={() => setStatusTab(stat.id)}
              className={cn(
                "flex cursor-pointer flex-col items-start gap-1 rounded-2xl border p-4 text-left transition-all",
                selected
                  ? "border-[color:var(--bjork-border-strong)] bg-[var(--bjork-surface)] shadow-[var(--bjork-shadow-surface)]"
                  : "border-[color:var(--bjork-border)] bg-[var(--bjork-surface)]/80 hover:bg-[var(--bjork-surface)]",
              )}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-xs font-medium text-[color:var(--bjork-text-muted)]">
                  {stat.label}
                </span>
                <span
                  className="size-2.5 rounded-full"
                  style={{ backgroundColor: stat.tone }}
                />
              </div>
              <span className="text-2xl font-bold tracking-tight tabular-nums text-[color:var(--bjork-text)]">
                {stat.value}
              </span>
              <span className="text-xs text-[color:var(--bjork-text-soft)]">
                {stat.sub}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filter & Search Toolbar */}
      <Card className="flex flex-col gap-4 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-4 shadow-[var(--bjork-shadow-surface)]">
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          {/* Status filter chips from WORKFLOW.md */}
          <div
            role="tablist"
            aria-label="Filter products by status"
            className="hide-scrollbar flex items-center gap-1 overflow-x-auto rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] p-1"
          >
            {STATUS_TABS.map((tab) => {
              const active = statusTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusTab(tab.id)}
                  className={cn(
                    "relative shrink-0 cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                    active
                      ? "text-[color:var(--bjork-text)]"
                      : "text-[color:var(--bjork-text-muted)] hover:text-[color:var(--bjork-text)]",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="products-status-pill"
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 32,
                      }}
                      className="absolute inset-0 rounded-lg bg-[var(--bjork-surface)] shadow-[var(--bjork-shadow-soft)]"
                    />
                  )}
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Search, Store selector, Icon filter popover, Reset & View toggle */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Debounced SKU / Item search (500ms) */}
            <label className="relative flex min-w-[210px] flex-1 items-center sm:w-64 sm:flex-initial">
              <span className="sr-only">Search by item number or SKU</span>
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 size-4 text-[color:var(--bjork-text-soft)]"
              />
              <input
                type="search"
                maxLength={40}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search item or SKU (47_1463507)"
                className="h-9 w-full rounded-[10px] border border-[color:var(--bjork-border)] bg-[var(--bjork-field)] pl-9 pr-8 text-sm text-[color:var(--bjork-text)] outline-none placeholder:text-[color:var(--bjork-text-soft)] focus-visible:border-[color:var(--bjork-accent)] [&::-webkit-search-cancel-button]:hidden"
              />
              {(isSearchDebouncing || (loading && debouncedSearch !== "")) && (
                <Loader2
                  aria-hidden="true"
                  className="pointer-events-none absolute right-2.5 size-3.5 animate-spin text-[color:var(--bjork-accent)]"
                />
              )}
            </label>

            {/* Store selector (persisted in localStorage 'restock.store') */}
            <label className="relative inline-flex items-center">
              <Store
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 size-3.5 text-[color:var(--bjork-text-soft)]"
              />
              <select
                aria-label="Filter by store"
                value={storeNbr ?? "all"}
                onChange={(e) => {
                  const val = e.target.value;
                  setStoreNbr(val === "all" ? null : Number(val));
                }}
                className="h-9 cursor-pointer rounded-[10px] border border-[color:var(--bjork-border)] bg-[var(--bjork-field)] pl-8 pr-7 text-xs font-medium text-[color:var(--bjork-text)] outline-none focus-visible:border-[color:var(--bjork-accent)]"
              >
                <option value="all">All stores</option>
                {(overview?.stores ?? [13, 25, 44, 45, 47]).map((s) => (
                  <option key={s} value={s}>
                    Store {s}
                  </option>
                ))}
              </select>
            </label>

            {/* Consolidated Icon Filter & Sort Popover */}
            <div ref={filterRef} className="relative flex items-center gap-1.5">
              <button
                type="button"
                aria-expanded={filterOpen}
                aria-label="More filters and sorting"
                title="Category, supplier & sort"
                onClick={() => setFilterOpen((v) => !v)}
                className={cn(
                  "relative inline-flex size-9 cursor-pointer items-center justify-center rounded-[10px] border transition-colors",
                  filterOpen || popoverFilterCount > 0
                    ? "border-[color:var(--bjork-accent)] bg-[var(--bjork-accent-soft)] text-[color:var(--bjork-accent)]"
                    : "border-[color:var(--bjork-border)] bg-[var(--bjork-field)] text-[color:var(--bjork-text-medium)] hover:bg-[var(--bjork-surface-hover)] hover:text-[color:var(--bjork-text)]",
                )}
              >
                <SlidersHorizontal aria-hidden="true" className="size-4" />
                {popoverFilterCount > 0 && (
                  <span className="absolute -right-1 -top-1 inline-flex size-4 items-center justify-center rounded-full bg-[var(--bjork-accent)] text-[10px] font-semibold text-[color:var(--bjork-inverted-text)]">
                    {popoverFilterCount}
                  </span>
                )}
              </button>

              {hasAnyFilter && (
                <button
                  type="button"
                  aria-label="Reset all filters"
                  title="Reset all filters"
                  onClick={resetAllFilters}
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
                    aria-label="Filter and sort products"
                    className="absolute right-0 top-11 z-30 w-72 rounded-2xl border border-[color:var(--bjork-border)] bg-[var(--bjork-menu)] p-4 shadow-[var(--bjork-shadow-menu)]"
                  >
                    <div className="flex items-center justify-between border-b border-[color:var(--bjork-border)] pb-2.5">
                      <span className="text-xs font-semibold uppercase tracking-[0.06em] text-[color:var(--bjork-text-muted)]">
                        Filter & Sort
                      </span>
                      <button
                        type="button"
                        onClick={resetAllFilters}
                        disabled={!hasAnyFilter}
                        className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-[color:var(--bjork-accent)] disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <RotateCcw aria-hidden="true" className="size-3" />
                        Reset
                      </button>
                    </div>

                    <div className="mt-3 flex flex-col gap-3">
                      <div className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium text-[color:var(--bjork-text-muted)]">
                          Category
                        </span>
                        <select
                          aria-label="Filter by category"
                          value={family}
                          onChange={(e) => {
                            const nextFamily = e.target.value;
                            setFamily(nextFamily);
                            if (
                              nextFamily &&
                              supplier &&
                              !overview?.suppliers.some(
                                (s) =>
                                  s.family === nextFamily &&
                                  s.supplier === supplier,
                              )
                            ) {
                              setSupplier("");
                            }
                          }}
                          className="h-9 w-full cursor-pointer rounded-[10px] border border-[color:var(--bjork-border)] bg-[var(--bjork-field)] px-3 text-xs font-medium text-[color:var(--bjork-text)] outline-none focus-visible:border-[color:var(--bjork-accent)]"
                        >
                          <option value="">All categories</option>
                          {(
                            overview?.families ?? [
                              "BEVERAGES",
                              "CLEANING",
                              "DAIRY",
                              "GROCERY I",
                            ]
                          ).map((fam) => (
                            <option key={fam} value={fam}>
                              {fam}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium text-[color:var(--bjork-text-muted)]">
                          Supplier
                        </span>
                        <select
                          aria-label="Filter by supplier"
                          value={supplier}
                          onChange={(e) => setSupplier(e.target.value)}
                          className="h-9 w-full cursor-pointer rounded-[10px] border border-[color:var(--bjork-border)] bg-[var(--bjork-field)] px-3 text-xs font-medium text-[color:var(--bjork-text)] outline-none focus-visible:border-[color:var(--bjork-accent)]"
                        >
                          <option value="">All suppliers</option>
                          {availableSuppliers.map((sup) => (
                            <option key={sup.supplier} value={sup.supplier}>
                              {sup.supplier} ({sup.family} ·{" "}
                              {sup.lead_time_mean}w)
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium text-[color:var(--bjork-text-muted)]">
                          Sort by
                        </span>
                        <select
                          aria-label="Sort products by"
                          value={sortBy}
                          onChange={(e) =>
                            setSortBy(e.target.value as SkuSortBy)
                          }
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

            {/* Table vs Cards view toggle */}
            <div
              role="group"
              aria-label="Layout view"
              className="inline-flex rounded-[10px] border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] p-0.5"
            >
              <button
                type="button"
                aria-label="Table view"
                aria-pressed={viewMode === "table"}
                onClick={() => setViewMode("table")}
                className={cn(
                  "inline-flex size-8 cursor-pointer items-center justify-center rounded-[8px] transition-colors",
                  viewMode === "table"
                    ? "bg-[var(--bjork-surface)] text-[color:var(--bjork-text)] shadow-[var(--bjork-shadow-soft)]"
                    : "text-[color:var(--bjork-text-muted)] hover:text-[color:var(--bjork-text)]",
                )}
              >
                <Table2 className="size-4" />
              </button>
              <button
                type="button"
                aria-label="Card list view"
                aria-pressed={viewMode === "cards"}
                onClick={() => setViewMode("cards")}
                className={cn(
                  "inline-flex size-8 cursor-pointer items-center justify-center rounded-[8px] transition-colors",
                  viewMode === "cards"
                    ? "bg-[var(--bjork-surface)] text-[color:var(--bjork-text)] shadow-[var(--bjork-shadow-soft)]"
                    : "text-[color:var(--bjork-text-muted)] hover:text-[color:var(--bjork-text)]",
                )}
              >
                <LayoutGrid className="size-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Result count & active filter summary */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[color:var(--bjork-border-muted)] pt-3 text-xs text-[color:var(--bjork-text-muted)]">
          <span className="tabular-nums">
            {loading
              ? "Searching catalog..."
              : matches === 0
                ? "0 matching products"
                : `Showing ${intFmt.format(rangeStart)}–${intFmt.format(rangeEnd)} of ${intFmt.format(matches)} matching products`}
          </span>

          <div className="flex flex-wrap items-center gap-1.5">
            {storeNbr !== null && (
              <span className="rounded-md bg-[var(--bjork-panel)] px-2 py-0.5 font-medium text-[color:var(--bjork-text)]">
                Store {storeNbr}
              </span>
            )}
            {family && (
              <span className="rounded-md bg-[var(--bjork-panel)] px-2 py-0.5 font-medium text-[color:var(--bjork-text)]">
                {family}
              </span>
            )}
            {supplier && (
              <span className="rounded-md bg-[var(--bjork-panel)] px-2 py-0.5 font-medium text-[color:var(--bjork-text)]">
                {supplier}
              </span>
            )}
            <span className="text-[color:var(--bjork-text-soft)]">
              Sorted by{" "}
              {sortBy === "risk"
                ? "chance to run out"
                : sortBy === "order_value"
                  ? "order value"
                  : "stock on hand"}
            </span>
          </div>
        </div>
      </Card>

      {/* Error state (handles 404 suggestions, 429 rate limit, network retry) */}
      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-[color:var(--bjork-border-strong)] bg-[var(--bjork-surface)] p-4 text-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[color:var(--bjork-text)]">
              <AlertTriangle
                className="size-4 shrink-0"
                style={{ color: "var(--bjork-tone-3)" }}
              />
              <span>{error.message}</span>
            </div>
            <Button size="sm" variant="secondary" onPress={() => fetchPage()}>
              <RefreshCw className="size-3.5" />
              Retry
            </Button>
          </div>
          {error.suggestions && error.suggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-[color:var(--bjork-text-muted)]">
                Did you mean:
              </span>
              {error.suggestions.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => setSearchInput(sug)}
                  className="cursor-pointer rounded-full border border-[color:var(--bjork-border)] bg-[var(--bjork-panel)] px-2.5 py-1 text-xs font-medium text-[color:var(--bjork-text)] hover:bg-[var(--bjork-surface-hover)]"
                >
                  {sug}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Results Area */}
      {loading && skus.length === 0 ? (
        viewMode === "table" ? (
          <div className="overflow-hidden rounded-2xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] shadow-[var(--bjork-shadow-surface)]">
            <div className="h-10 border-b border-[color:var(--bjork-border)] bg-[var(--bjork-panel)]" />
            <div className="divide-y divide-[color:var(--bjork-border-muted)]">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-14 animate-pulse bg-[var(--bjork-surface)]/70 px-5"
                />
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="h-40 animate-pulse rounded-2xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)]/70 p-5"
              />
            ))}
          </div>
        )
      ) : skus.length === 0 ? (
        <Card className="flex flex-col items-center justify-center gap-3 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] py-14 text-center">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-[var(--bjork-panel)] text-[color:var(--bjork-text-muted)]">
            <Package className="size-6" />
          </div>
          <div>
            <p className="text-base font-semibold text-[color:var(--bjork-text)]">
              No products match these filters
            </p>
            <p className="mt-1 text-sm text-[color:var(--bjork-text-muted)]">
              Try another item number, store, or clear your active filters.
            </p>
          </div>
          {hasAnyFilter && (
            <Button size="sm" variant="secondary" onPress={resetAllFilters}>
              <RotateCcw className="size-3.5" />
              Clear filters
            </Button>
          )}
        </Card>
      ) : viewMode === "cards" ? (
        /* SkuItem Card List View */
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {skus.map((sku, idx) => {
            const riskProb = sku.max_stockout_probability_before_next_delivery;
            const riskPct = Math.round(riskProb * 100);
            const highRisk = riskProb > RISK_LINE;
            const statusStyle = getStatusStyles(sku.status);
            const totalPosition = sku.on_hand + sku.on_order;
            const safeRatio =
              sku.reorder_point > 0
                ? Math.min(100, (totalPosition / sku.reorder_point) * 100)
                : 100;

            return (
              <motion.div
                key={sku.sid}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.25,
                  delay: Math.min(idx % limit, 10) * 0.025,
                }}
              >
                <Card className="group flex h-full flex-col justify-between gap-4 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 shadow-[var(--bjork-shadow-surface)] transition-colors hover:border-[color:var(--bjork-border-strong)]">
                  {/* Top row: SKU ID + category + StatusChip */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectSku?.(sku.sid)}
                        className="inline-flex cursor-pointer items-center gap-1.5 text-left text-base font-bold tracking-tight tabular-nums text-[color:var(--bjork-text)] hover:underline"
                      >
                        <span>{sku.sid}</span>
                        <ArrowUpRight className="size-4 text-[color:var(--bjork-text-soft)] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                      </button>
                      <p className="mt-0.5 text-xs text-[color:var(--bjork-text-muted)]">
                        Store {sku.store_nbr} · Item {sku.item_nbr} ·{" "}
                        <span className="font-medium">{sku.family}</span> (
                        {sku.supplier})
                      </p>
                    </div>

                    <span
                      className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium"
                      style={{
                        backgroundColor: statusStyle.bg,
                        color: statusStyle.color,
                      }}
                    >
                      {formatStatusLabel(sku.status)}
                    </span>
                  </div>

                  {/* Middle row: Stock vs Safe level + RiskMeter */}
                  <div className="grid grid-cols-2 gap-4 rounded-xl border border-[color:var(--bjork-border-muted)] bg-[var(--bjork-panel)] p-3.5">
                    {/* Stock position */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-baseline justify-between gap-1 text-xs">
                        <span className="text-[color:var(--bjork-text-muted)]">
                          On hand + on order
                        </span>
                        <span className="font-semibold tabular-nums text-[color:var(--bjork-text)]">
                          {numberFmt.format(sku.on_hand)}
                          {sku.on_order > 0
                            ? ` + ${numberFmt.format(sku.on_order)}`
                            : ""}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bjork-surface-active)]">
                        <div
                          className="h-full rounded-full transition-[width] duration-300"
                          style={{
                            width: `${Math.max(4, safeRatio)}%`,
                            backgroundColor: "var(--bjork-tone-1)",
                          }}
                        />
                      </div>
                      <p className="text-[11px] tabular-nums text-[color:var(--bjork-text-soft)]">
                        Safe level: {numberFmt.format(sku.reorder_point)}
                      </p>
                    </div>

                    {/* Chance to run out (RiskMeter) */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-baseline justify-between gap-1 text-xs">
                        <span className="text-[color:var(--bjork-text-muted)]">
                          Chance to run out
                        </span>
                        <span
                          className="font-bold tabular-nums"
                          style={{
                            color: highRisk
                              ? "var(--bjork-tone-3)"
                              : "var(--bjork-text)",
                          }}
                        >
                          {riskPct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bjork-surface-active)]">
                        <div
                          className="h-full rounded-full transition-[width] duration-300"
                          style={{
                            width: `${Math.max(riskPct > 0 ? 4 : 0, riskPct)}%`,
                            backgroundColor: highRisk
                              ? "var(--bjork-tone-3)"
                              : "var(--bjork-tone-4)",
                          }}
                        />
                      </div>
                      <p className="text-[11px] text-[color:var(--bjork-text-soft)]">
                        {highRisk
                          ? "Above 20% risk threshold"
                          : "Within safe risk band"}
                      </p>
                    </div>
                  </div>

                  {/* Bottom row: OrderTag (Shelf tag) + Inspect button */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[color:var(--bjork-border-muted)] pt-3">
                    {sku.recommended_order > 0 ? (
                      <div className="flex items-baseline gap-2">
                        <span
                          className="rounded-lg px-2.5 py-1 text-xs font-bold tracking-tight tabular-nums"
                          style={{
                            backgroundColor: "var(--bjork-tone-2-soft)",
                            color: "var(--bjork-tone-2)",
                          }}
                        >
                          Order {numberFmt.format(sku.recommended_order)} u
                        </span>
                        <span className="text-sm font-semibold tracking-tight tabular-nums text-[color:var(--bjork-text)]">
                          {currencyCentsFmt.format(sku.order_value)}
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-[color:var(--bjork-text-soft)]">
                        {sku.status ===
                        "below reorder point, order deferred (budget or storage)"
                          ? "Order held back by store budget or storage"
                          : "No order needed this week"}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => onSelectSku?.(sku.sid)}
                      className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-[color:var(--bjork-accent)] hover:underline"
                    >
                      Inspect SKU
                      <ArrowUpRight className="size-3.5" />
                    </button>
                  </div>
                </Card>
              </motion.div>
            );
          })}
        </div>
      ) : (
        /* Dense Table View */
        <section
          aria-label="Products catalog table"
          className="overflow-hidden rounded-2xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] shadow-[var(--bjork-shadow-surface)]"
        >
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[color:var(--bjork-border)] bg-[var(--bjork-panel)] text-xs uppercase tracking-[0.05em] text-[color:var(--bjork-text)]">
                  <th
                    scope="col"
                    className="whitespace-nowrap px-5 py-3.5 font-bold"
                  >
                    Product
                  </th>
                  <th
                    scope="col"
                    className="whitespace-nowrap px-4 py-3.5 font-bold"
                  >
                    Category / Supplier
                  </th>
                  <th
                    scope="col"
                    className="whitespace-nowrap px-4 py-3.5 font-bold"
                  >
                    Status
                  </th>
                  <th
                    scope="col"
                    className="whitespace-nowrap px-4 py-3.5 text-right font-bold"
                  >
                    On hand
                  </th>
                  <th
                    scope="col"
                    className="whitespace-nowrap px-4 py-3.5 text-right font-bold"
                  >
                    On order
                  </th>
                  <th
                    scope="col"
                    className="whitespace-nowrap px-4 py-3.5 text-right font-bold"
                  >
                    Safe level
                  </th>
                  <th
                    scope="col"
                    className="whitespace-nowrap px-4 py-3.5 text-right font-bold"
                  >
                    Chance to run out
                  </th>
                  <th
                    scope="col"
                    className="whitespace-nowrap px-4 py-3.5 text-right font-bold"
                  >
                    Order qty
                  </th>
                  <th
                    scope="col"
                    className="whitespace-nowrap px-5 py-3.5 text-right font-bold"
                  >
                    Order value
                  </th>
                </tr>
              </thead>
              <tbody>
                {skus.map((sku) => {
                  const riskProb =
                    sku.max_stockout_probability_before_next_delivery;
                  const riskPct = Math.round(riskProb * 100);
                  const highRisk = riskProb > RISK_LINE;
                  const statusStyle = getStatusStyles(sku.status);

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
                        <p className="text-xs tabular-nums text-[color:var(--bjork-text-muted)]">
                          Store {sku.store_nbr} · Item {sku.item_nbr}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-sm text-[color:var(--bjork-text)]">
                          {sku.family}
                        </p>
                        <p className="text-xs text-[color:var(--bjork-text-soft)]">
                          {sku.supplier}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className="inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium"
                          style={{
                            backgroundColor: statusStyle.bg,
                            color: statusStyle.color,
                          }}
                        >
                          {formatStatusLabel(sku.status)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tracking-tight tabular-nums text-[color:var(--bjork-text)]">
                        {numberFmt.format(sku.on_hand)}
                      </td>
                      <td className="px-4 py-3 text-right tracking-tight tabular-nums text-[color:var(--bjork-text-muted)]">
                        {numberFmt.format(sku.on_order)}
                      </td>
                      <td className="px-4 py-3 text-right tracking-tight tabular-nums text-[color:var(--bjork-text-muted)]">
                        {numberFmt.format(sku.reorder_point)}
                      </td>
                      <td
                        className="px-4 py-3 text-right font-semibold tracking-tight tabular-nums"
                        style={{
                          color: highRisk
                            ? "var(--bjork-tone-3)"
                            : "var(--bjork-text)",
                        }}
                      >
                        {riskPct}%
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tracking-tight tabular-nums text-[color:var(--bjork-text)]">
                        {numberFmt.format(sku.recommended_order)}
                      </td>
                      <td className="px-5 py-3 text-right font-semibold tracking-tight tabular-nums text-[color:var(--bjork-text)]">
                        {currencyCentsFmt.format(sku.order_value)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Pagination bar with page limit selector */}
      {matches > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] px-5 py-3.5 text-xs shadow-[var(--bjork-shadow-surface)]">
          <div className="flex flex-wrap items-center gap-3 text-[color:var(--bjork-text-muted)]">
            <label className="inline-flex items-center gap-2">
              <span>Rows per page</span>
              <select
                aria-label="Rows per page"
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
                className="h-8 cursor-pointer rounded-[8px] border border-[color:var(--bjork-border)] bg-[var(--bjork-field)] px-2.5 text-xs font-semibold tabular-nums text-[color:var(--bjork-text)] outline-none focus-visible:border-[color:var(--bjork-accent)]"
              >
                {LIMIT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>

            <span className="tabular-nums">
              {intFmt.format(rangeStart)}–{intFmt.format(rangeEnd)} of{" "}
              {intFmt.format(matches)}
            </span>
          </div>

          <nav
            aria-label="Pagination"
            className="flex flex-wrap items-center gap-1.5"
          >
            <Button
              size="sm"
              variant="secondary"
              isDisabled={activePage <= 1 || loading}
              onPress={() => setPage(Math.max(1, activePage - 1))}
            >
              <ChevronLeft className="size-3.5" />
              Prev
            </Button>

            <div className="flex items-center gap-1">
              {pageItems.map((item) => {
                if (item === "ellipsis-start" || item === "ellipsis-end") {
                  return (
                    <span
                      key={item}
                      aria-hidden="true"
                      className="px-1.5 text-[color:var(--bjork-text-soft)]"
                    >
                      …
                    </span>
                  );
                }
                const isCurrent = item === activePage;
                return (
                  <button
                    key={item}
                    type="button"
                    aria-current={isCurrent ? "page" : undefined}
                    disabled={loading}
                    onClick={() => setPage(item)}
                    className={cn(
                      "inline-flex h-8 min-w-8 cursor-pointer items-center justify-center rounded-[8px] border px-2 text-xs font-semibold tabular-nums transition-colors disabled:opacity-50",
                      isCurrent
                        ? "border-[color:var(--bjork-accent)] bg-[var(--bjork-accent)] text-[color:var(--bjork-inverted-text)]"
                        : "border-[color:var(--bjork-border)] bg-[var(--bjork-field)] text-[color:var(--bjork-text-medium)] hover:bg-[var(--bjork-surface-hover)] hover:text-[color:var(--bjork-text)]",
                    )}
                  >
                    {item}
                  </button>
                );
              })}
            </div>

            <Button
              size="sm"
              variant="secondary"
              isDisabled={activePage >= totalPages || loading}
              onPress={() => setPage(Math.min(totalPages, activePage + 1))}
            >
              Next
              <ChevronRight className="size-3.5" />
            </Button>
          </nav>
        </div>
      )}

      {/* Mandatory DataNote footer per WORKFLOW.md */}
      <p className="text-xs text-[color:var(--bjork-text-soft)]">
        {overview?.data_note ??
          "Sales are real (Favorita, 2017). Suppliers, costs, lead times, budgets and storage are synthetic."}
      </p>
    </div>
  );
}

export default ProductsPage;
