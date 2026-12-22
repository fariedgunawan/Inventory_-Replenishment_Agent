import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { motion } from "motion/react";
import { Button, Card } from "@heroui/react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Boxes,
  DollarSign,
  Loader2,
  Package,
  Play,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  TrendingUp,
  Truck,
  Warehouse,
  X,
} from "lucide-react";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useApiReady } from "@/hooks/useApiReady";
import {
  overviewService,
  type OverviewResponse,
} from "@/services/overviewService";
import { storesService, type StoreSummary } from "@/services/storesService";
import {
  whatIfService,
  type OptimizeOrderItem,
  type OptimizeResponse,
  type ScenarioResponse,
  type WhatIfPrefill,
} from "@/services/whatIfService";

type WhatIfMode = "scenario" | "optimize";

const RISK_LINE = 0.2;
const STORE_STORAGE_KEY = "restock.store";

const intFmt = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});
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
  if (!iso) return "Scenario planner";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return `Week of ${iso}`;
  return `Week of ${d.toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })}`;
}

function getDecisionStyle(item: OptimizeOrderItem) {
  const lower = item.decision.toLowerCase();
  if (lower.includes("none") || lower.includes("drop") || item.order_qty <= 0) {
    return {
      label: "Dropped",
      bg: "var(--bjork-tone-3-soft)",
      color: "var(--bjork-tone-3)",
    };
  }
  if (lower.includes("minimal") || item.cut) {
    return {
      label: "Minimal",
      bg: "var(--bjork-tone-2-soft)",
      color: "var(--bjork-tone-2)",
    };
  }
  return {
    label: "Full order",
    bg: "var(--bjork-tone-4-soft)",
    color: "var(--bjork-tone-4)",
  };
}

function parseErrorState(err: unknown): {
  message: string;
  suggestions?: string[];
} {
  if (err instanceof ApiError) {
    const message =
      err.status === 429
        ? "Too many requests, try again in a minute."
        : err.message;
    const suggestions = Array.isArray(err.suggestions)
      ? err.suggestions.filter((s): s is string => typeof s === "string")
      : undefined;
    return { message, suggestions };
  }
  return {
    message:
      err instanceof Error ? err.message : "Can't reach the data server",
  };
}

export function WhatIfPage({
  onSelectSku,
  initialContext,
  onClearContext,
}: {
  onSelectSku?: (sid: string) => void;
  initialContext?: WhatIfPrefill | null;
  onClearContext?: () => void;
}) {
  const [mode, setMode] = useState<WhatIfMode>(
    initialContext?.mode ?? "scenario",
  );

  // Shared metadata from /overview and /stores
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [stores, setStores] = useState<StoreSummary[]>([]);
  const [metaError, setMetaError] = useState<string | null>(null);

  // Mode 1: Delivery & demand (/scenario)
  const [scStore, setScStore] = useState<number | null>(() => {
    if (typeof initialContext?.store_nbr === "number") {
      return initialContext.store_nbr;
    }
    try {
      const saved = window.localStorage.getItem(STORE_STORAGE_KEY);
      if (saved) {
        const parsed = Number(saved);
        if (Number.isInteger(parsed) && parsed > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return null;
  });
  const [scFamily, setScFamily] = useState<string>(
    initialContext?.family ?? "",
  );
  const [scSupplier, setScSupplier] = useState<string>(
    initialContext?.supplier ?? "",
  );
  const [leadTimeDelta, setLeadTimeDelta] = useState<number>(
    initialContext?.lead_time_delta_weeks ?? 1,
  );
  const [demandShockPct, setDemandShockPct] = useState<number>(
    initialContext?.demand_shock_pct ?? 20,
  );
  const [serviceLevelPct, setServiceLevelPct] = useState<number>(95);

  const [scenarioData, setScenarioData] = useState<ScenarioResponse | null>(
    null,
  );
  const [scenarioLoading, setScenarioLoading] = useState<boolean>(false);
  const [scenarioError, setScenarioError] = useState<{
    message: string;
    suggestions?: string[];
  } | null>(null);

  // Mode 2: Budget & space (/optimize)
  const [optStore, setOptStore] = useState<number>(() => {
    if (typeof initialContext?.store_nbr === "number") {
      return initialContext.store_nbr;
    }
    try {
      const saved = window.localStorage.getItem(STORE_STORAGE_KEY);
      if (saved) {
        const parsed = Number(saved);
        if (Number.isInteger(parsed) && parsed > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return 44;
  });
  const [budgetFactorPct, setBudgetFactorPct] = useState<number>(80);
  const [useCustomCapacity, setUseCustomCapacity] = useState<boolean>(false);
  const [capacityWeeks, setCapacityWeeks] = useState<number>(4);

  const [optimizeData, setOptimizeData] = useState<OptimizeResponse | null>(
    null,
  );
  const [optimizeLoading, setOptimizeLoading] = useState<boolean>(false);
  const [optimizeError, setOptimizeError] = useState<{
    message: string;
    suggestions?: string[];
  } | null>(null);

  const scenarioAbortRef = useRef<AbortController | null>(null);
  const optimizeAbortRef = useRef<AbortController | null>(null);
  const optimizeInitializedRef = useRef(false);

  const fetchMetadata = useCallback((signal?: AbortSignal) => {
    return Promise.all([
      overviewService.getOverview(signal),
      storesService.getStores(signal),
    ])
      .then(([ov, st]) => {
        setMetaError(null);
        setOverview(ov);
        setStores(st.stores);
        if (ov.stores.length > 0) {
          setOptStore((prev) =>
            ov.stores.includes(prev) ? prev : ov.stores[0],
          );
          setScStore((prev) =>
            prev !== null && !ov.stores.includes(prev) ? null : prev,
          );
        }
      })
      .catch((err: unknown) => {
        if (axios.isCancel(err)) return;
        setMetaError(
          err instanceof Error ? err.message : "Can't reach the data server",
        );
      });
  }, []);

  const loadMetadata = useCallback(() => {
    setMetaError(null);
    void fetchMetadata();
  }, [fetchMetadata]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchMetadata(controller.signal);
    return () => controller.abort();
  }, [fetchMetadata]);

  const executeScenario = useCallback(
    (overrides?: {
      store?: number | null;
      family?: string;
      supplier?: string;
      leadTime?: number;
      demandPct?: number;
      servicePct?: number;
    }) => {
      scenarioAbortRef.current?.abort();
      const controller = new AbortController();
      scenarioAbortRef.current = controller;

      const storeVal =
        overrides && "store" in overrides ? overrides.store : scStore;
      const familyVal = overrides?.family ?? scFamily;
      const supplierVal = overrides?.supplier ?? scSupplier;
      const leadVal = overrides?.leadTime ?? leadTimeDelta;
      const demandVal = overrides?.demandPct ?? demandShockPct;
      const serviceVal = overrides?.servicePct ?? serviceLevelPct;

      setScenarioLoading(true);
      setScenarioError(null);

      whatIfService
        .runScenario(
          {
            store_nbr: storeVal ?? null,
            family: familyVal || null,
            supplier: supplierVal || null,
            lead_time_delta_weeks: leadVal,
            demand_shock_pct: demandVal,
            service_level: serviceVal / 100,
            top: 20,
          },
          controller.signal,
        )
        .then((res) => {
          if (scenarioAbortRef.current !== controller) return;
          setScenarioData(res);
          setScenarioLoading(false);
        })
        .catch((err: unknown) => {
          if (scenarioAbortRef.current !== controller) return;
          if (axios.isCancel(err)) {
            setScenarioLoading(false);
            return;
          }
          setScenarioError(parseErrorState(err));
          setScenarioLoading(false);
        });
    },
    [
      scStore,
      scFamily,
      scSupplier,
      leadTimeDelta,
      demandShockPct,
      serviceLevelPct,
    ],
  );

  const executeOptimize = useCallback(
    (overrides?: {
      store?: number;
      budgetPct?: number;
      customCap?: boolean;
      capWeeks?: number;
    }) => {
      optimizeAbortRef.current?.abort();
      const controller = new AbortController();
      optimizeAbortRef.current = controller;

      const storeVal = overrides?.store ?? optStore;
      const budgetPctVal = overrides?.budgetPct ?? budgetFactorPct;
      const customCapVal = overrides?.customCap ?? useCustomCapacity;
      const capWeeksVal = overrides?.capWeeks ?? capacityWeeks;

      setOptimizeLoading(true);
      setOptimizeError(null);

      whatIfService
        .runOptimize(
          {
            store_nbr: storeVal,
            budget_factor: budgetPctVal / 100,
            capacity_weeks: customCapVal ? capWeeksVal : null,
            top: 30,
          },
          controller.signal,
        )
        .then((res) => {
          if (optimizeAbortRef.current !== controller) return;
          setOptimizeData(res);
          setOptimizeLoading(false);
        })
        .catch((err: unknown) => {
          if (optimizeAbortRef.current !== controller) return;
          if (axios.isCancel(err)) {
            setOptimizeLoading(false);
            return;
          }
          setOptimizeError(parseErrorState(err));
          setOptimizeLoading(false);
        });
    },
    [optStore, budgetFactorPct, useCustomCapacity, capacityWeeks],
  );

  // Auto-run initial scenario on mount (StrictMode-safe)
  useEffect(() => {
    const controller = new AbortController();
    scenarioAbortRef.current = controller;

    whatIfService
      .runScenario(
        {
          store_nbr: scStore ?? null,
          family: scFamily || null,
          supplier: scSupplier || null,
          lead_time_delta_weeks: leadTimeDelta,
          demand_shock_pct: demandShockPct,
          service_level: serviceLevelPct / 100,
          top: 20,
        },
        controller.signal,
      )
      .then((res) => {
        if (scenarioAbortRef.current !== controller) return;
        setScenarioData(res);
        setScenarioLoading(false);
      })
      .catch((err: unknown) => {
        if (scenarioAbortRef.current !== controller) return;
        if (axios.isCancel(err)) {
          setScenarioLoading(false);
          return;
        }
        setScenarioError(parseErrorState(err));
        setScenarioLoading(false);
      });

    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-run initial optimize once when switching to Budget & space
  useEffect(() => {
    if (mode !== "optimize" || optimizeInitializedRef.current) return;
    optimizeInitializedRef.current = true;
    const controller = new AbortController();
    optimizeAbortRef.current = controller;

    whatIfService
      .runOptimize(
        {
          store_nbr: optStore,
          budget_factor: budgetFactorPct / 100,
          capacity_weeks: useCustomCapacity ? capacityWeeks : null,
          top: 30,
        },
        controller.signal,
      )
      .then((res) => {
        if (optimizeAbortRef.current !== controller) return;
        setOptimizeData(res);
        setOptimizeLoading(false);
      })
      .catch((err: unknown) => {
        if (optimizeAbortRef.current !== controller) return;
        if (axios.isCancel(err)) {
          setOptimizeLoading(false);
          return;
        }
        setOptimizeError(parseErrorState(err));
        setOptimizeLoading(false);
      });

    return () => {
      controller.abort();
      optimizeInitializedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Abort any in-flight optimize request on unmount
  useEffect(() => {
    return () => {
      optimizeAbortRef.current?.abort();
    };
  }, []);

  useApiReady(() => {
    if (metaError || !overview) loadMetadata();
    if (scenarioError) executeScenario();
    if (mode === "optimize" && optimizeError) executeOptimize();
  }, Boolean(metaError || !overview || scenarioError || optimizeError));

  // Filter suppliers by selected category if any
  const availableSuppliers = useMemo(() => {
    if (!overview) return [];
    const list = scFamily
      ? overview.suppliers.filter((s) => s.family === scFamily)
      : overview.suppliers;
    const unique = Array.from(new Set(list.map((s) => s.supplier)));
    return unique.sort();
  }, [overview, scFamily]);

  const selectedStoreInfo = useMemo(
    () => stores.find((s) => s.store_nbr === optStore) ?? null,
    [stores, optStore],
  );

  const handleStoreChangeScenario = (val: string) => {
    const next = val ? Number(val) : null;
    setScStore(next);
    try {
      if (next !== null) {
        window.localStorage.setItem(STORE_STORAGE_KEY, String(next));
      } else {
        window.localStorage.removeItem(STORE_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  };

  const handleStoreChangeOptimize = (val: string) => {
    const next = Number(val);
    setOptStore(next);
    try {
      window.localStorage.setItem(STORE_STORAGE_KEY, String(next));
    } catch {
      // ignore
    }
  };

  const resetScenario = () => {
    setScFamily("");
    setScSupplier("");
    setLeadTimeDelta(1);
    setDemandShockPct(20);
    setServiceLevelPct(95);
    executeScenario({
      store: scStore,
      family: "",
      supplier: "",
      leadTime: 1,
      demandPct: 20,
      servicePct: 95,
    });
  };

  const resetOptimize = () => {
    setBudgetFactorPct(80);
    setUseCustomCapacity(false);
    setCapacityWeeks(4);
    executeOptimize({
      store: optStore,
      budgetPct: 80,
      customCap: false,
      capWeeks: 4,
    });
  };

  const applyScenarioPreset = (
    leadTime: number,
    demandPct: number,
    servicePct = 95,
  ) => {
    setLeadTimeDelta(leadTime);
    setDemandShockPct(demandPct);
    setServiceLevelPct(servicePct);
    executeScenario({
      leadTime,
      demandPct,
      servicePct,
    });
  };

  const applyOptimizePreset = (
    budgetPct: number,
    customCap: boolean,
    capWeeks = 4,
  ) => {
    setBudgetFactorPct(budgetPct);
    setUseCustomCapacity(customCap);
    setCapacityWeeks(capWeeks);
    executeOptimize({
      budgetPct,
      customCap,
      capWeeks,
    });
  };

  const activeWeekIso =
    scenarioData?.as_of_week ?? optimizeData?.as_of_week ?? overview?.as_of_week;

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="min-w-0">
          <p className="text-[15px] font-light text-[color:var(--bjork-text-muted)]">
            {formatWeekLabel(activeWeekIso)}
          </p>
          <h1 className="mt-2 text-[30px] font-bold leading-none tracking-[-0.025em] @3xl:text-[36px]">
            What if
          </h1>
          <p className="mt-3 max-w-2xl text-[15px] text-[color:var(--bjork-text-muted)]">
            Test what happens if a supplier delivers late, demand jumps, or your
            weekly budget and storage space get tighter.
          </p>
        </div>

        {/* Mode Switcher */}
        <div
          role="tablist"
          aria-label="What-if simulation mode"
          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-1 shadow-[var(--bjork-shadow-soft)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "scenario"}
            onClick={() => setMode("scenario")}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors",
              mode === "scenario"
                ? "bg-[var(--bjork-accent)] text-[color:var(--bjork-inverted-text)] shadow-sm"
                : "text-[color:var(--bjork-text-muted)] hover:bg-[var(--bjork-surface-hover)] hover:text-[color:var(--bjork-text)]",
            )}
          >
            <Truck className="size-4" />
            Delivery & demand
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "optimize"}
            onClick={() => setMode("optimize")}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors",
              mode === "optimize"
                ? "bg-[var(--bjork-accent)] text-[color:var(--bjork-inverted-text)] shadow-sm"
                : "text-[color:var(--bjork-text-muted)] hover:bg-[var(--bjork-surface-hover)] hover:text-[color:var(--bjork-text)]",
            )}
          >
            <Warehouse className="size-4" />
            Budget & space
          </button>
        </div>
      </div>

      {initialContext?.sid && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[color:var(--bjork-border-strong)]/50 bg-[var(--bjork-surface)] px-4 py-3 text-xs shadow-[var(--bjork-shadow-soft)]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[color:var(--bjork-text-muted)]">
              Connected from product:
            </span>
            <button
              type="button"
              onClick={() => onSelectSku?.(initialContext.sid!)}
              className="inline-flex items-center gap-1 rounded-md border border-[color:var(--bjork-border)] bg-[var(--bjork-bg)] px-2 py-0.5 font-mono font-semibold text-[color:var(--bjork-text)] hover:bg-[var(--bjork-surface-hover)]"
            >
              <span>{initialContext.sid}</span>
              <ArrowUpRight className="size-3" />
            </button>
            {initialContext.store_nbr && (
              <span className="text-[color:var(--bjork-text-muted)]">
                Store {initialContext.store_nbr}
                {initialContext.family ? ` · ${initialContext.family}` : ""}
                {initialContext.supplier ? ` · ${initialContext.supplier}` : ""}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {onSelectSku && (
              <Button
                size="sm"
                variant="secondary"
                onPress={() => onSelectSku(initialContext.sid!)}
              >
                Back to product
              </Button>
            )}
            {onClearContext && (
              <button
                type="button"
                aria-label="Clear product context"
                onClick={onClearContext}
                className="inline-flex size-7 items-center justify-center rounded-lg text-[color:var(--bjork-text-muted)] hover:bg-[var(--bjork-surface-hover)] hover:text-[color:var(--bjork-text)]"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {metaError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] px-4 py-3 text-sm text-[color:var(--bjork-text-medium)]"
        >
          <span>{metaError}</span>
          <Button size="sm" variant="secondary" onPress={() => loadMetadata()}>
            <RefreshCw className="size-3.5" />
            Retry
          </Button>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODE 1: DELIVERY & DEMAND (/scenario)                               */}
      {/* =================================================================== */}
      {mode === "scenario" && (
        <div className="flex flex-col gap-6">
          {/* Controls Card */}
          <Card className="border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 shadow-[var(--bjork-shadow-surface)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[color:var(--bjork-border-muted)] pb-4">
              <div className="flex items-center gap-2.5">
                <div
                  className="flex size-9 items-center justify-center rounded-lg"
                  style={{
                    backgroundColor: "var(--bjork-tone-1-soft)",
                    color: "var(--bjork-tone-1)",
                  }}
                >
                  <SlidersHorizontal className="size-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-[color:var(--bjork-text)]">
                    Delivery & demand scenario
                  </h2>
                  <p className="text-xs text-[color:var(--bjork-text-muted)]">
                    Adjust delivery timing, demand swings, and target stock
                    coverage.
                  </p>
                </div>
              </div>

              {/* Quick Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs text-[color:var(--bjork-text-soft)]">
                  Presets:
                </span>
                <button
                  type="button"
                  onClick={() => applyScenarioPreset(2, 0, 95)}
                  className="rounded-full border border-[color:var(--bjork-border)] bg-[var(--bjork-bg)] px-2.5 py-1 text-xs font-medium text-[color:var(--bjork-text-medium)] transition-colors hover:bg-[var(--bjork-surface-hover)]"
                >
                  Supplier +2w late
                </button>
                <button
                  type="button"
                  onClick={() => applyScenarioPreset(0, 30, 95)}
                  className="rounded-full border border-[color:var(--bjork-border)] bg-[var(--bjork-bg)] px-2.5 py-1 text-xs font-medium text-[color:var(--bjork-text-medium)] transition-colors hover:bg-[var(--bjork-surface-hover)]"
                >
                  Demand +30%
                </button>
                <button
                  type="button"
                  onClick={() => applyScenarioPreset(1, 50, 98)}
                  className="rounded-full border border-[color:var(--bjork-border)] bg-[var(--bjork-bg)] px-2.5 py-1 text-xs font-medium text-[color:var(--bjork-text-medium)] transition-colors hover:bg-[var(--bjork-surface-hover)]"
                >
                  Peak rush (+50%, +1w)
                </button>
              </div>
            </div>

            {/* Scope Filters */}
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className="flex flex-col gap-1.5 text-xs font-medium text-[color:var(--bjork-text-muted)]">
                Store
                <select
                  value={scStore ?? ""}
                  onChange={(e) => handleStoreChangeScenario(e.target.value)}
                  className="h-10 rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-field)] px-3 text-sm text-[color:var(--bjork-text)] outline-none focus:border-[color:var(--bjork-accent)]"
                >
                  <option value="">All stores</option>
                  {(overview?.stores ?? []).map((st) => (
                    <option key={st} value={st}>
                      Store {st}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5 text-xs font-medium text-[color:var(--bjork-text-muted)]">
                Category
                <select
                  value={scFamily}
                  onChange={(e) => {
                    setScFamily(e.target.value);
                    setScSupplier("");
                  }}
                  className="h-10 rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-field)] px-3 text-sm text-[color:var(--bjork-text)] outline-none focus:border-[color:var(--bjork-accent)]"
                >
                  <option value="">All categories</option>
                  {(overview?.families ?? []).map((fam) => (
                    <option key={fam} value={fam}>
                      {fam}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1.5 text-xs font-medium text-[color:var(--bjork-text-muted)]">
                Supplier
                <select
                  value={scSupplier}
                  onChange={(e) => setScSupplier(e.target.value)}
                  className="h-10 rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-field)] px-3 text-sm text-[color:var(--bjork-text)] outline-none focus:border-[color:var(--bjork-accent)]"
                >
                  <option value="">All suppliers</option>
                  {availableSuppliers.map((sup) => (
                    <option key={sup} value={sup}>
                      {sup}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Sliders */}
            <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-3">
              {/* Lead Time Delta */}
              <div className="rounded-xl border border-[color:var(--bjork-border-muted)] bg-[var(--bjork-bg)]/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="lead-time-slider"
                    className="text-xs font-medium text-[color:var(--bjork-text-medium)]"
                  >
                    Delivery delay
                  </label>
                  <span className="font-mono text-sm font-semibold tabular-nums text-[color:var(--bjork-text)]">
                    {leadTimeDelta > 0 ? `+${leadTimeDelta}` : leadTimeDelta}{" "}
                    {Math.abs(leadTimeDelta) === 1 ? "week" : "weeks"}
                  </span>
                </div>
                <input
                  id="lead-time-slider"
                  type="range"
                  min={-3}
                  max={4}
                  step={1}
                  value={leadTimeDelta}
                  onChange={(e) => setLeadTimeDelta(Number(e.target.value))}
                  className="mt-3 w-full accent-[var(--bjork-accent)]"
                />
                <div className="mt-1 flex justify-between text-[11px] tabular-nums text-[color:var(--bjork-text-soft)]">
                  <span>-3w faster</span>
                  <span>0</span>
                  <span>+4w late</span>
                </div>
              </div>

              {/* Demand Shock */}
              <div className="rounded-xl border border-[color:var(--bjork-border-muted)] bg-[var(--bjork-bg)]/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="demand-shock-slider"
                    className="text-xs font-medium text-[color:var(--bjork-text-medium)]"
                  >
                    Demand change
                  </label>
                  <span className="font-mono text-sm font-semibold tabular-nums text-[color:var(--bjork-text)]">
                    {demandShockPct > 0
                      ? `+${demandShockPct}%`
                      : `${demandShockPct}%`}
                  </span>
                </div>
                <input
                  id="demand-shock-slider"
                  type="range"
                  min={-90}
                  max={300}
                  step={5}
                  value={demandShockPct}
                  onChange={(e) => setDemandShockPct(Number(e.target.value))}
                  className="mt-3 w-full accent-[var(--bjork-accent)]"
                />
                <div className="mt-1 flex justify-between text-[11px] tabular-nums text-[color:var(--bjork-text-soft)]">
                  <span>-90%</span>
                  <span>0%</span>
                  <span>+300%</span>
                </div>
              </div>

              {/* Service Level */}
              <div className="rounded-xl border border-[color:var(--bjork-border-muted)] bg-[var(--bjork-bg)]/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="service-level-slider"
                    className="text-xs font-medium text-[color:var(--bjork-text-medium)]"
                  >
                    Target in-stock rate
                  </label>
                  <span className="font-mono text-sm font-semibold tabular-nums text-[color:var(--bjork-text)]">
                    {serviceLevelPct}%
                  </span>
                </div>
                <input
                  id="service-level-slider"
                  type="range"
                  min={50}
                  max={99}
                  step={1}
                  value={serviceLevelPct}
                  onChange={(e) => setServiceLevelPct(Number(e.target.value))}
                  className="mt-3 w-full accent-[var(--bjork-accent)]"
                />
                <div className="mt-1 flex justify-between text-[11px] tabular-nums text-[color:var(--bjork-text-soft)]">
                  <span>50%</span>
                  <span>95% default</span>
                  <span>99%</span>
                </div>
              </div>
            </div>

            {/* Action Bar */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-[color:var(--bjork-text-soft)]">
                Comparing your current replenishment plan against the simulated
                scenario.
              </p>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onPress={resetScenario}
                  isDisabled={scenarioLoading}
                >
                  <RotateCcw className="size-3.5" />
                  Reset
                </Button>
                <Button
                  size="sm"
                  onPress={() => executeScenario()}
                  isDisabled={scenarioLoading}
                >
                  {scenarioLoading ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Play className="size-3.5" />
                  )}
                  Run scenario
                </Button>
              </div>
            </div>
          </Card>

          {/* Error Banner */}
          {scenarioError && (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded-2xl border border-[color:var(--bjork-tone-3)]/30 bg-[var(--bjork-error-bg)] px-4 py-3 text-sm text-[color:var(--bjork-text)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-medium">{scenarioError.message}</span>
                <Button
                  size="sm"
                  variant="secondary"
                  onPress={() => executeScenario()}
                >
                  <RefreshCw className="size-3.5" />
                  Retry
                </Button>
              </div>
              {scenarioError.suggestions &&
                scenarioError.suggestions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-[color:var(--bjork-text-muted)]">
                      Suggestions:
                    </span>
                    {scenarioError.suggestions.map((sug) => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => {
                          setScSupplier(sug);
                          executeScenario({ supplier: sug });
                        }}
                        className="rounded-full border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] px-2.5 py-0.5 font-mono text-xs text-[color:var(--bjork-text)] hover:bg-[var(--bjork-surface-hover)]"
                      >
                        {sug}
                      </button>
                    ))}
                  </div>
                )}
            </div>
          )}

          {/* 3 Comparison Summary Boxes */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* Box 1: Products at risk */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
            >
              <Card className="flex h-full flex-col gap-3 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 shadow-[var(--bjork-shadow-surface)]">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-[color:var(--bjork-text-muted)]">
                    Products that may run out
                  </span>
                  <div
                    className="flex size-9 items-center justify-center rounded-lg"
                    style={{
                      backgroundColor: "var(--bjork-tone-3-soft)",
                      color: "var(--bjork-tone-3)",
                    }}
                  >
                    <AlertTriangle className="size-4" />
                  </div>
                </div>
                <div className="flex items-baseline gap-2.5">
                  <span className="text-2xl font-bold tabular-nums text-[color:var(--bjork-text-muted)]">
                    {scenarioData
                      ? intFmt.format(scenarioData.summary.at_risk_now)
                      : "—"}
                  </span>
                  <ArrowRight className="size-4 text-[color:var(--bjork-text-soft)]" />
                  <span
                    className="text-3xl font-bold tabular-nums"
                    style={{
                      color:
                        scenarioData &&
                        scenarioData.summary.at_risk_scenario >
                          scenarioData.summary.at_risk_now
                          ? "var(--bjork-tone-3)"
                          : "var(--bjork-text)",
                    }}
                  >
                    {scenarioData
                      ? intFmt.format(scenarioData.summary.at_risk_scenario)
                      : "—"}
                  </span>
                </div>
                <p className="text-xs text-[color:var(--bjork-text-muted)]">
                  {scenarioData
                    ? scenarioData.summary.newly_at_risk >= 0
                      ? `+${intFmt.format(scenarioData.summary.newly_at_risk)} newly at risk out of ${intFmt.format(scenarioData.summary.skus_in_scope)} products`
                      : `${intFmt.format(scenarioData.summary.newly_at_risk)} fewer at risk out of ${intFmt.format(scenarioData.summary.skus_in_scope)} products`
                    : "Chance to run out > 20% before next delivery"}
                </p>
              </Card>
            </motion.div>

            {/* Box 2: Expected lost sales */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: 0.05 }}
            >
              <Card className="flex h-full flex-col gap-3 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 shadow-[var(--bjork-shadow-surface)]">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-[color:var(--bjork-text-muted)]">
                    Expected lost sales
                  </span>
                  <div
                    className="flex size-9 items-center justify-center rounded-lg"
                    style={{
                      backgroundColor: "var(--bjork-tone-2-soft)",
                      color: "var(--bjork-tone-2)",
                    }}
                  >
                    <DollarSign className="size-4" />
                  </div>
                </div>
                <div className="flex items-baseline gap-2.5">
                  <span className="text-xl font-semibold tabular-nums text-[color:var(--bjork-text-muted)]">
                    {scenarioData
                      ? currencyFmt.format(
                          scenarioData.summary.lost_sales_cost_now,
                        )
                      : "—"}
                  </span>
                  <ArrowRight className="size-4 text-[color:var(--bjork-text-soft)]" />
                  <span className="text-3xl font-bold tabular-nums text-[color:var(--bjork-text)]">
                    {scenarioData
                      ? currencyFmt.format(
                          scenarioData.summary.lost_sales_cost_scenario,
                        )
                      : "—"}
                  </span>
                </div>
                <p className="text-xs text-[color:var(--bjork-text-muted)]">
                  {scenarioData
                    ? (() => {
                        const diff =
                          scenarioData.summary.lost_sales_cost_scenario -
                          scenarioData.summary.lost_sales_cost_now;
                        const prefix = diff >= 0 ? "+" : "-";
                        return `${prefix}${currencyFmt.format(Math.abs(diff))} vs current plan`;
                      })()
                    : "Estimated missed revenue"}
                </p>
              </Card>
            </motion.div>

            {/* Box 3: Extra units needed */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: 0.1 }}
            >
              <Card className="flex h-full flex-col gap-3 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 shadow-[var(--bjork-shadow-surface)]">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-[color:var(--bjork-text-muted)]">
                    Extra units needed
                  </span>
                  <div
                    className="flex size-9 items-center justify-center rounded-lg"
                    style={{
                      backgroundColor: "var(--bjork-tone-1-soft)",
                      color: "var(--bjork-tone-1)",
                    }}
                  >
                    <TrendingUp className="size-4" />
                  </div>
                </div>
                <div className="text-3xl font-bold tabular-nums text-[color:var(--bjork-text)]">
                  {scenarioData
                    ? `${intFmt.format(scenarioData.summary.extra_units_needed)} units`
                    : "—"}
                </div>
                <p className="text-xs text-[color:var(--bjork-text-muted)]">
                  Additional stock required to cover the new safe level
                </p>
              </Card>
            </motion.div>
          </div>

          {/* Affected Products Table */}
          <Card className="overflow-hidden border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-0 shadow-[var(--bjork-shadow-surface)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[color:var(--bjork-border-muted)] px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-[color:var(--bjork-text)]">
                  Hardest-hit products
                </h2>
                <p className="text-xs text-[color:var(--bjork-text-muted)]">
                  Sorted by chance to run out under the simulated scenario.
                  Click any product to inspect its forecast.
                </p>
              </div>
              {scenarioLoading && (
                <span className="inline-flex items-center gap-1.5 text-xs text-[color:var(--bjork-text-muted)]">
                  <Loader2 className="size-3.5 animate-spin" />
                  Simulating...
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[color:var(--bjork-border-muted)] bg-[var(--bjork-bg)]/50 text-xs font-medium text-[color:var(--bjork-text-muted)]">
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3">Category · Supplier</th>
                    <th className="px-4 py-3 text-right">
                      Chance to run out
                    </th>
                    <th className="px-4 py-3 text-right">
                      Safe level (now → new)
                    </th>
                    <th className="px-4 py-3 text-right">Shortfall</th>
                    <th className="px-4 py-3 text-right">Lost sales</th>
                    <th className="px-4 py-3 text-right">Extra needed</th>
                  </tr>
                </thead>
                <tbody>
                  {!scenarioData && scenarioLoading ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-4 py-10 text-center text-sm text-[color:var(--bjork-text-muted)]"
                      >
                        Running scenario simulation...
                      </td>
                    </tr>
                  ) : scenarioData && scenarioData.top_skus.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-4 py-10 text-center text-sm text-[color:var(--bjork-text-muted)]"
                      >
                        No products match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    (scenarioData?.top_skus ?? []).map((item) => {
                      const nowPct = Math.round(
                        item.stockout_probability_now * 100,
                      );
                      const scenPct = Math.round(
                        item.stockout_probability_scenario * 100,
                      );
                      const highRisk =
                        item.stockout_probability_scenario > RISK_LINE;
                      const isFocusedSku = initialContext?.sid === item.sid;

                      return (
                        <tr
                          key={item.sid}
                          onClick={() => onSelectSku?.(item.sid)}
                          className={cn(
                            "border-b border-[color:var(--bjork-border-muted)] last:border-b-0 transition-colors",
                            isFocusedSku && "bg-[var(--bjork-accent-soft)]/55",
                            onSelectSku &&
                              "cursor-pointer hover:bg-[var(--bjork-surface-hover)]/70",
                          )}
                        >
                          <td className="whitespace-nowrap px-4 py-3">
                            <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-[color:var(--bjork-text)]">
                              <span>{item.sid}</span>
                              {isFocusedSku && (
                                <span className="rounded bg-[var(--bjork-accent)] px-1.5 py-0.5 font-sans text-[10px] font-semibold text-[color:var(--bjork-inverted-text)]">
                                  Selected
                                </span>
                              )}
                              {onSelectSku && (
                                <ArrowUpRight className="size-3.5 text-[color:var(--bjork-text-soft)]" />
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-[color:var(--bjork-text-muted)]">
                            <span className="font-medium text-[color:var(--bjork-text-medium)]">
                              {item.family}
                            </span>{" "}
                            · {item.supplier}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                            <span className="text-xs text-[color:var(--bjork-text-muted)]">
                              {nowPct}%
                            </span>{" "}
                            <span className="text-[color:var(--bjork-text-soft)]">
                              →
                            </span>{" "}
                            <span
                              className="inline-flex rounded-full px-2 py-0.5 text-xs font-semibold"
                              style={{
                                backgroundColor: highRisk
                                  ? "var(--bjork-tone-3-soft)"
                                  : "var(--bjork-tone-4-soft)",
                                color: highRisk
                                  ? "var(--bjork-tone-3)"
                                  : "var(--bjork-tone-4)",
                              }}
                            >
                              {scenPct}%
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right text-xs tabular-nums text-[color:var(--bjork-text-muted)]">
                            {intFmt.format(item.reorder_point_now)} →{" "}
                            <span className="font-semibold text-[color:var(--bjork-text)]">
                              {intFmt.format(item.reorder_point_scenario)}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-[color:var(--bjork-text)]">
                            {numberFmt.format(item.units_short_scenario)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-[color:var(--bjork-text)]">
                            {currencyCentsFmt.format(
                              item.lost_sales_cost_scenario,
                            )}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-[color:var(--bjork-text)]">
                            {intFmt.format(item.extra_units_needed)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {scenarioData?.notes && scenarioData.notes.length > 0 && (
              <div className="border-t border-[color:var(--bjork-border-muted)] bg-[var(--bjork-bg)]/40 px-5 py-3 text-xs text-[color:var(--bjork-text-soft)]">
                {scenarioData.notes.join(" · ")}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODE 2: BUDGET & SPACE (/optimize)                                  */}
      {/* =================================================================== */}
      {mode === "optimize" && (
        <div className="flex flex-col gap-6">
          {/* Controls Card */}
          <Card className="border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 shadow-[var(--bjork-shadow-surface)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[color:var(--bjork-border-muted)] pb-4">
              <div className="flex items-center gap-2.5">
                <div
                  className="flex size-9 items-center justify-center rounded-lg"
                  style={{
                    backgroundColor: "var(--bjork-tone-2-soft)",
                    color: "var(--bjork-tone-2)",
                  }}
                >
                  <Boxes className="size-4" />
                </div>
                <div>
                  <h2 className="text-base font-semibold text-[color:var(--bjork-text)]">
                    Budget & storage limits
                  </h2>
                  <p className="text-xs text-[color:var(--bjork-text-muted)]">
                    See which orders get trimmed or dropped first when money or
                    backroom space is tight.
                  </p>
                </div>
              </div>

              {/* Quick Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs text-[color:var(--bjork-text-soft)]">
                  Presets:
                </span>
                <button
                  type="button"
                  onClick={() => applyOptimizePreset(80, false)}
                  className="rounded-full border border-[color:var(--bjork-border)] bg-[var(--bjork-bg)] px-2.5 py-1 text-xs font-medium text-[color:var(--bjork-text-medium)] transition-colors hover:bg-[var(--bjork-surface-hover)]"
                >
                  Budget -20%
                </button>
                <button
                  type="button"
                  onClick={() => applyOptimizePreset(50, false)}
                  className="rounded-full border border-[color:var(--bjork-border)] bg-[var(--bjork-bg)] px-2.5 py-1 text-xs font-medium text-[color:var(--bjork-text-medium)] transition-colors hover:bg-[var(--bjork-surface-hover)]"
                >
                  Budget -50%
                </button>
                <button
                  type="button"
                  onClick={() => applyOptimizePreset(100, true, 2)}
                  className="rounded-full border border-[color:var(--bjork-border)] bg-[var(--bjork-bg)] px-2.5 py-1 text-xs font-medium text-[color:var(--bjork-text-medium)] transition-colors hover:bg-[var(--bjork-surface-hover)]"
                >
                  Tight space (2w)
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-5 md:grid-cols-3">
              {/* Store Selector */}
              <div className="flex flex-col justify-between rounded-xl border border-[color:var(--bjork-border-muted)] bg-[var(--bjork-bg)]/60 p-3.5">
                <label className="flex flex-col gap-1.5 text-xs font-medium text-[color:var(--bjork-text-medium)]">
                  Store
                  <select
                    value={optStore}
                    onChange={(e) => handleStoreChangeOptimize(e.target.value)}
                    className="h-10 rounded-xl border border-[color:var(--bjork-border)] bg-[var(--bjork-field)] px-3 text-sm text-[color:var(--bjork-text)] outline-none focus:border-[color:var(--bjork-accent)]"
                  >
                    {(overview?.stores ?? [44, 45, 47]).map((st) => (
                      <option key={st} value={st}>
                        Store {st}
                      </option>
                    ))}
                  </select>
                </label>
                {selectedStoreInfo && (
                  <p className="mt-2 text-[11px] tabular-nums text-[color:var(--bjork-text-soft)]">
                    Normal budget: {currencyFmt.format(selectedStoreInfo.budget)}{" "}
                    · Space: {intFmt.format(selectedStoreInfo.storage_room_units)}{" "}
                    units
                  </p>
                )}
              </div>

              {/* Budget Factor Slider */}
              <div className="rounded-xl border border-[color:var(--bjork-border-muted)] bg-[var(--bjork-bg)]/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="budget-factor-slider"
                    className="text-xs font-medium text-[color:var(--bjork-text-medium)]"
                  >
                    Weekly budget
                  </label>
                  <span className="font-mono text-sm font-semibold tabular-nums text-[color:var(--bjork-text)]">
                    {budgetFactorPct}%
                    {selectedStoreInfo
                      ? ` (${currencyFmt.format((selectedStoreInfo.budget * budgetFactorPct) / 100)})`
                      : ""}
                  </span>
                </div>
                <input
                  id="budget-factor-slider"
                  type="range"
                  min={10}
                  max={200}
                  step={5}
                  value={budgetFactorPct}
                  onChange={(e) => setBudgetFactorPct(Number(e.target.value))}
                  className="mt-3 w-full accent-[var(--bjork-accent)]"
                />
                <div className="mt-1 flex justify-between text-[11px] tabular-nums text-[color:var(--bjork-text-soft)]">
                  <span>10%</span>
                  <span>100% normal</span>
                  <span>200%</span>
                </div>
              </div>

              {/* Storage Space Slider */}
              <div className="rounded-xl border border-[color:var(--bjork-border-muted)] bg-[var(--bjork-bg)]/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="capacity-weeks-slider"
                    className="text-xs font-medium text-[color:var(--bjork-text-medium)]"
                  >
                    Storage space (weeks)
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[color:var(--bjork-text-muted)]">
                    <input
                      type="checkbox"
                      checked={useCustomCapacity}
                      onChange={(e) => setUseCustomCapacity(e.target.checked)}
                      className="accent-[var(--bjork-accent)]"
                    />
                    Override
                  </label>
                </div>
                <div className="mt-1 flex items-center justify-between">
                  <span className="font-mono text-sm font-semibold tabular-nums text-[color:var(--bjork-text)]">
                    {useCustomCapacity
                      ? `${capacityWeeks} weeks`
                      : "Store default"}
                  </span>
                </div>
                <input
                  id="capacity-weeks-slider"
                  type="range"
                  min={0.5}
                  max={12}
                  step={0.5}
                  disabled={!useCustomCapacity}
                  value={capacityWeeks}
                  onChange={(e) => setCapacityWeeks(Number(e.target.value))}
                  className="mt-2 w-full accent-[var(--bjork-accent)] disabled:opacity-40"
                />
                <div className="mt-1 flex justify-between text-[11px] tabular-nums text-[color:var(--bjork-text-soft)]">
                  <span>0.5w</span>
                  <span>6w</span>
                  <span>12w</span>
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="text-xs text-[color:var(--bjork-text-soft)]">
                {optimizeData ? (
                  <span>
                    Status:{" "}
                    <span className="font-medium text-[color:var(--bjork-text-medium)]">
                      {optimizeData.status}
                    </span>
                  </span>
                ) : (
                  <span>
                    Optimizes order cost, expected lost sales, and holding cost.
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onPress={resetOptimize}
                  isDisabled={optimizeLoading}
                >
                  <RotateCcw className="size-3.5" />
                  Reset
                </Button>
                <Button
                  size="sm"
                  onPress={() => executeOptimize()}
                  isDisabled={optimizeLoading}
                >
                  {optimizeLoading ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Play className="size-3.5" />
                  )}
                  Run optimization
                </Button>
              </div>
            </div>
          </Card>

          {/* Error Banner */}
          {optimizeError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[color:var(--bjork-tone-3)]/30 bg-[var(--bjork-error-bg)] px-4 py-3 text-sm text-[color:var(--bjork-text)]"
            >
              <span className="font-medium">{optimizeError.message}</span>
              <Button
                size="sm"
                variant="secondary"
                onPress={() => executeOptimize()}
              >
                <RefreshCw className="size-3.5" />
                Retry
              </Button>
            </div>
          )}

          {/* 3 Comparison Summary Boxes */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* Box 1: Order decisions */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
            >
              <Card className="flex h-full flex-col gap-3 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 shadow-[var(--bjork-shadow-surface)]">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-[color:var(--bjork-text-muted)]">
                    Order decisions
                  </span>
                  <div
                    className="flex size-9 items-center justify-center rounded-lg"
                    style={{
                      backgroundColor: "var(--bjork-tone-1-soft)",
                      color: "var(--bjork-tone-1)",
                    }}
                  >
                    <Package className="size-4" />
                  </div>
                </div>
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="text-3xl font-bold tabular-nums text-[color:var(--bjork-text)]">
                    {optimizeData
                      ? intFmt.format(optimizeData.summary.orders_placed)
                      : "—"}
                  </span>
                  <span className="text-xs text-[color:var(--bjork-text-muted)]">
                    {optimizeData
                      ? `of ${intFmt.format(optimizeData.summary.skus_needing_order)} needed`
                      : "orders placed"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  <span
                    className="rounded-full px-2 py-0.5 font-medium tabular-nums"
                    style={{
                      backgroundColor: "var(--bjork-tone-4-soft)",
                      color: "var(--bjork-tone-4)",
                    }}
                  >
                    {optimizeData ? optimizeData.summary.orders_full : 0} full
                  </span>
                  <span
                    className="rounded-full px-2 py-0.5 font-medium tabular-nums"
                    style={{
                      backgroundColor: "var(--bjork-tone-2-soft)",
                      color: "var(--bjork-tone-2)",
                    }}
                  >
                    {optimizeData ? optimizeData.summary.orders_minimal : 0}{" "}
                    minimal
                  </span>
                  <span
                    className="rounded-full px-2 py-0.5 font-medium tabular-nums"
                    style={{
                      backgroundColor: "var(--bjork-tone-3-soft)",
                      color: "var(--bjork-tone-3)",
                    }}
                  >
                    {optimizeData ? optimizeData.summary.orders_dropped : 0}{" "}
                    dropped
                  </span>
                </div>
              </Card>
            </motion.div>

            {/* Box 2: Budget used */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: 0.05 }}
            >
              <Card className="flex h-full flex-col gap-3 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 shadow-[var(--bjork-shadow-surface)]">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-[color:var(--bjork-text-muted)]">
                    Budget used
                  </span>
                  <div
                    className="flex size-9 items-center justify-center rounded-lg"
                    style={{
                      backgroundColor: "var(--bjork-tone-2-soft)",
                      color: "var(--bjork-tone-2)",
                    }}
                  >
                    <DollarSign className="size-4" />
                  </div>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold tabular-nums text-[color:var(--bjork-text)]">
                    {optimizeData
                      ? currencyFmt.format(optimizeData.summary.budget_used)
                      : "—"}
                  </span>
                  <span className="text-xs tabular-nums text-[color:var(--bjork-text-muted)]">
                    {optimizeData
                      ? `/ ${currencyFmt.format(optimizeData.limits.budget)}`
                      : ""}
                  </span>
                </div>
                {optimizeData && (
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bjork-track)]">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          optimizeData.limits.budget > 0
                            ? (optimizeData.summary.budget_used /
                                optimizeData.limits.budget) *
                                100
                            : 0,
                        )}%`,
                        backgroundColor: "var(--bjork-tone-2)",
                      }}
                    />
                  </div>
                )}
              </Card>
            </motion.div>

            {/* Box 3: Storage used */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, delay: 0.1 }}
            >
              <Card className="flex h-full flex-col gap-3 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 shadow-[var(--bjork-shadow-surface)]">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-[color:var(--bjork-text-muted)]">
                    Storage used
                  </span>
                  <div
                    className="flex size-9 items-center justify-center rounded-lg"
                    style={{
                      backgroundColor: "var(--bjork-tone-4-soft)",
                      color: "var(--bjork-tone-4)",
                    }}
                  >
                    <Warehouse className="size-4" />
                  </div>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl font-bold tabular-nums text-[color:var(--bjork-text)]">
                    {optimizeData
                      ? intFmt.format(optimizeData.summary.storage_used_units)
                      : "—"}
                  </span>
                  <span className="text-xs tabular-nums text-[color:var(--bjork-text-muted)]">
                    {optimizeData
                      ? `/ ${intFmt.format(optimizeData.limits.storage_room_units)} units`
                      : "units"}
                  </span>
                </div>
                {optimizeData && (
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bjork-track)]">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          optimizeData.limits.storage_room_units > 0
                            ? (optimizeData.summary.storage_used_units /
                                optimizeData.limits.storage_room_units) *
                                100
                            : 0,
                        )}%`,
                        backgroundColor: "var(--bjork-tone-4)",
                      }}
                    />
                  </div>
                )}
              </Card>
            </motion.div>
          </div>

          {/* Affected Orders Table */}
          <Card className="overflow-hidden border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-0 shadow-[var(--bjork-shadow-surface)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[color:var(--bjork-border-muted)] px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-[color:var(--bjork-text)]">
                  Store {optStore} order plan
                </h2>
                <p className="text-xs text-[color:var(--bjork-text-muted)]">
                  Dropped and trimmed orders appear at the top. Click any
                  product to view details.
                </p>
              </div>
              {optimizeLoading && (
                <span className="inline-flex items-center gap-1.5 text-xs text-[color:var(--bjork-text-muted)]">
                  <Loader2 className="size-3.5 animate-spin" />
                  Optimizing...
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[color:var(--bjork-border-muted)] bg-[var(--bjork-bg)]/50 text-xs font-medium text-[color:var(--bjork-text-muted)]">
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3">Category · Supplier</th>
                    <th className="px-4 py-3">Decision</th>
                    <th className="px-4 py-3 text-right">
                      Order qty (vs wanted)
                    </th>
                    <th className="px-4 py-3 text-right">Order value</th>
                    <th className="px-4 py-3 text-right">
                      Chance to run out after
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {!optimizeData && optimizeLoading ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-10 text-center text-sm text-[color:var(--bjork-text-muted)]"
                      >
                        Optimizing store orders...
                      </td>
                    </tr>
                  ) : optimizeData && optimizeData.orders.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-10 text-center text-sm text-[color:var(--bjork-text-muted)]"
                      >
                        No orders needed for this store.
                      </td>
                    </tr>
                  ) : (
                    (optimizeData?.orders ?? []).map((item) => {
                      const dec = getDecisionStyle(item);
                      const afterPct = Math.round(
                        item.stockout_probability_after * 100,
                      );
                      const highRisk =
                        item.stockout_probability_after > RISK_LINE;
                      const isFocusedSku = initialContext?.sid === item.sid;

                      return (
                        <tr
                          key={item.sid}
                          onClick={() => onSelectSku?.(item.sid)}
                          className={cn(
                            "border-b border-[color:var(--bjork-border-muted)] last:border-b-0 transition-colors",
                            isFocusedSku && "bg-[var(--bjork-accent-soft)]/55",
                            onSelectSku &&
                              "cursor-pointer hover:bg-[var(--bjork-surface-hover)]/70",
                          )}
                        >
                          <td className="whitespace-nowrap px-4 py-3">
                            <div className="flex items-center gap-1.5 font-mono text-xs font-semibold text-[color:var(--bjork-text)]">
                              <span>{item.sid}</span>
                              {isFocusedSku && (
                                <span className="rounded bg-[var(--bjork-accent)] px-1.5 py-0.5 font-sans text-[10px] font-semibold text-[color:var(--bjork-inverted-text)]">
                                  Selected
                                </span>
                              )}
                              {onSelectSku && (
                                <ArrowUpRight className="size-3.5 text-[color:var(--bjork-text-soft)]" />
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-[color:var(--bjork-text-muted)]">
                            <span className="font-medium text-[color:var(--bjork-text-medium)]">
                              {item.family}
                            </span>{" "}
                            · {item.supplier}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <span
                              className="inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold"
                              style={{
                                backgroundColor: dec.bg,
                                color: dec.color,
                              }}
                            >
                              {dec.label}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                            <span className="font-semibold text-[color:var(--bjork-text)]">
                              {intFmt.format(item.order_qty)}
                            </span>{" "}
                            <span className="text-xs text-[color:var(--bjork-text-muted)]">
                              / {intFmt.format(item.wanted)}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-[color:var(--bjork-text)]">
                            {currencyCentsFmt.format(item.order_value)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                            <span
                              className="inline-flex rounded-full px-2 py-0.5 text-xs font-semibold"
                              style={{
                                backgroundColor: highRisk
                                  ? "var(--bjork-tone-3-soft)"
                                  : "var(--bjork-tone-4-soft)",
                                color: highRisk
                                  ? "var(--bjork-tone-3)"
                                  : "var(--bjork-tone-4)",
                              }}
                            >
                              {afterPct}%
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {optimizeData?.notes && optimizeData.notes.length > 0 && (
              <div className="border-t border-[color:var(--bjork-border-muted)] bg-[var(--bjork-bg)]/40 px-5 py-3 text-xs text-[color:var(--bjork-text-soft)]">
                {optimizeData.notes.join(" · ")}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Mandatory DataNote footer per WORKFLOW.md */}
      <p className="text-xs text-[color:var(--bjork-text-soft)]">
        Sales are real (Favorita, 2017). Suppliers, costs, lead times, budgets
        and storage are synthetic.
      </p>
    </div>
  );
}

export default WhatIfPage;
