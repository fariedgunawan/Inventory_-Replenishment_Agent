import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { AnimatePresence, motion } from "motion/react";
import { Button, Card, Modal } from "@heroui/react";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  RefreshCw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
} from "lucide-react";
import { ApiError } from "@/lib/api";
import { useApiReady } from "@/hooks/useApiReady";
import {
  DriversChart,
  ForecastChart,
  StockChart,
} from "@/components/product-detail/ProductDetailCharts";
import {
  skuDetailService,
  type SkuExplainResponse,
  type SkuForecastResponse,
  type SkuStatusResponse,
} from "@/services/skuDetailService";
import type { SkuStatus } from "@/services/skusService";
import type { WhatIfPrefill } from "@/services/whatIfService";
import type { AskProductContext } from "@/services/askService";

const RISK_LINE = 0.2;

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

export function ProductDetailPage({
  sku = "47_1463507",
  onBack,
  onSelectSku,
  onNavigate,
  onOpenWhatIf,
  onOpenAsk,
}: {
  sku?: string;
  onBack?: () => void;
  onSelectSku?: (nextSku: string) => void;
  onNavigate?: (pageId: string) => void;
  onOpenWhatIf?: (prefill: WhatIfPrefill) => void;
  onOpenAsk?: (context: AskProductContext) => void;
}) {
  const [statusData, setStatusData] = useState<SkuStatusResponse | null>(null);
  const [forecastData, setForecastData] =
    useState<SkuForecastResponse | null>(null);
  const [explainData, setExplainData] = useState<SkuExplainResponse | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{
    message: string;
    suggestions?: string[];
  } | null>(null);

  const [jumpInput, setJumpInput] = useState("");
  const [showNumbers, setShowNumbers] = useState(false);

  const fetchAll = useCallback((targetSku: string, signal?: AbortSignal) => {
    Promise.all([
      skuDetailService.getStatus(targetSku, signal),
      skuDetailService.getForecast(targetSku, signal),
      skuDetailService.getExplain(targetSku, signal),
    ])
      .then(([statusRes, forecastRes, explainRes]) => {
        setError(null);
        setStatusData(statusRes);
        setForecastData(forecastRes);
        setExplainData(explainRes);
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
            ? err.suggestions.filter((s): s is string => typeof s === "string")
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
  }, []);

  const loadAll = useCallback(
    (targetSku: string, signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      fetchAll(targetSku, signal);
    },
    [fetchAll],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchAll(sku, controller.signal);
    return () => controller.abort();
  }, [sku, fetchAll]);

  useApiReady(() => {
    if (error) {
      loadAll(sku);
    }
  }, Boolean(error));

  const info = statusData?.sku;
  const riskProb = info?.max_stockout_probability_before_next_delivery ?? 0;
  const riskPct = Math.round(riskProb * 100);
  const highRisk = riskProb > RISK_LINE;
  const statusStyle = info
    ? getStatusStyles(info.status)
    : { bg: "var(--bjork-surface-active)", color: "var(--bjork-text-muted)" };

  const casesCount =
    info && info.case_pack > 0
      ? Math.round(info.recommended_order / info.case_pack)
      : null;

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = jumpInput.trim();
    if (!cleaned) return;
    onSelectSku?.(cleaned);
    setJumpInput("");
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Top sub-page navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button size="sm" variant="secondary" onPress={() => onBack?.()}>
          <ArrowLeft className="size-4" />
          Back to products
        </Button>

        <form onSubmit={handleJumpSubmit} className="flex items-center gap-2">
          <label className="relative flex items-center">
            <span className="sr-only">Jump to another SKU</span>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 size-3.5 text-[color:var(--bjork-text-soft)]"
            />
            <input
              type="text"
              maxLength={40}
              value={jumpInput}
              onChange={(e) => setJumpInput(e.target.value)}
              placeholder="Jump to SKU (e.g. 45_1114566)"
              className="h-9 w-52 rounded-[10px] border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] pl-8 pr-3 text-xs text-[color:var(--bjork-text)] outline-none placeholder:text-[color:var(--bjork-text-soft)] focus-visible:border-[color:var(--bjork-accent)] sm:w-60"
            />
          </label>
          <Button
            size="sm"
            variant="secondary"
            type="submit"
            isDisabled={!jumpInput.trim()}
          >
            Go
          </Button>
        </form>
      </div>

      {/* Error state with clickable suggestions chips (404 / 429 / network) */}
      {error && (
        <Card className="flex flex-col gap-3 border border-[color:var(--bjork-border-strong)] bg-[var(--bjork-surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-[color:var(--bjork-text)]">
              <AlertTriangle
                className="size-4 shrink-0"
                style={{ color: "var(--bjork-tone-3)" }}
              />
              <span>{error.message}</span>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onPress={() => loadAll(sku)}
            >
              <RefreshCw className="size-3.5" />
              Retry
            </Button>
          </div>
          {error.suggestions && error.suggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs text-[color:var(--bjork-text-muted)]">
                Try one of these products:
              </span>
              {error.suggestions.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => onSelectSku?.(sug)}
                  className="cursor-pointer rounded-full border border-[color:var(--bjork-border)] bg-[var(--bjork-panel)] px-3 py-1 text-xs font-semibold tabular-nums text-[color:var(--bjork-text)] transition-colors hover:bg-[var(--bjork-surface-hover)]"
                >
                  {sug}
                </button>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Hero Header + Order Shelf Tag */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
      >
        <Card className="flex flex-col gap-5 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-6 shadow-[var(--bjork-shadow-surface)]">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-medium text-[color:var(--bjork-text-muted)]">
                  {info
                    ? `Store ${info.store_nbr} · Item ${info.item_nbr} · ${info.family}`
                    : `SKU ${sku}`}
                </span>
                {info && (
                  <span
                    className="rounded-full px-2.5 py-0.5 text-xs font-medium"
                    style={{
                      backgroundColor: statusStyle.bg,
                      color: statusStyle.color,
                    }}
                  >
                    {formatStatusLabel(info.status)}
                  </span>
                )}
              </div>

              <h1 className="mt-2 text-[28px] font-bold leading-tight tracking-[-0.025em] tabular-nums @3xl:text-[34px]">
                {info ? info.sid : sku}
              </h1>

              <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-[color:var(--bjork-text-medium)]">
                {loading && !info
                  ? "Loading replenishment explanation..."
                  : info
                    ? info.recommended_order > 0
                      ? `Stock on hand (${numberFmt.format(info.on_hand)} u) plus ${numberFmt.format(info.on_order)} u already on order sits below the safe level of ${numberFmt.format(info.reorder_point)} u needed to cover supplier ${info.supplier}'s ${info.lead_time_mean}-week delivery time.`
                      : info.status ===
                          "below reorder point, order deferred (budget or storage)"
                        ? `Stock is below the safe level (${numberFmt.format(info.reorder_point)} u), but this order is held back this week due to Store ${info.store_nbr}'s budget or storage room limit.`
                        : `Current stock and incoming deliveries (${numberFmt.format(info.inventory_position_before_order)} u) are above the safe level (${numberFmt.format(info.reorder_point)} u) until the next delivery.`
                    : "Select a valid product to view its replenishment breakdown."}
              </p>

              {/* Cross-page jump actions & Recommended Order Modal trigger */}
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                {info && (
                  <Modal>
                    <Button size="md">
                      <ShoppingBag className="size-4" />
                      Recommended order · {intFmt.format(info.recommended_order)}{" "}
                      u
                    </Button>
                    <Modal.Backdrop variant="blur">
                      <Modal.Container size="lg">
                        <Modal.Dialog className="border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] text-[color:var(--bjork-text)]">
                          <Modal.CloseTrigger />
                          <Modal.Header>
                            <Modal.Icon
                              className="rounded-xl"
                              style={{
                                backgroundColor: "var(--bjork-tone-2-soft)",
                                color: "var(--bjork-tone-2)",
                              }}
                            >
                              <ShoppingBag className="size-5" />
                            </Modal.Icon>
                            <Modal.Heading className="text-[color:var(--bjork-text)]">
                              Recommended order · {info.sid}
                            </Modal.Heading>
                          </Modal.Header>
                          <Modal.Body className="flex flex-col gap-4 text-[color:var(--bjork-text)]">
                            <div
                              className="flex flex-wrap items-baseline justify-between gap-4 rounded-2xl border p-4"
                              style={{
                                backgroundColor: "var(--bjork-tone-2-soft)",
                                borderColor: "var(--bjork-border-strong)",
                              }}
                            >
                              <div>
                                <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[color:var(--bjork-text-muted)]">
                                  Purchase order quantity
                                </p>
                                <div className="mt-1 flex items-baseline gap-2">
                                  <span className="text-3xl font-bold tracking-tight tabular-nums text-[color:var(--bjork-text)]">
                                    {intFmt.format(info.recommended_order)}
                                  </span>
                                  <span className="text-sm font-medium text-[color:var(--bjork-text-medium)]">
                                    units
                                    {casesCount !== null &&
                                    info.recommended_order > 0
                                      ? ` (${intFmt.format(casesCount)} cases)`
                                      : ""}
                                  </span>
                                </div>
                              </div>

                              <div className="text-left sm:text-right">
                                <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[color:var(--bjork-text-muted)]">
                                  Estimated order value
                                </p>
                                <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-[color:var(--bjork-text)]">
                                  {currencyCentsFmt.format(info.order_value)}
                                </p>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                              {[
                                {
                                  label: "Store & category",
                                  value: `Store ${info.store_nbr} · ${info.family}`,
                                },
                                {
                                  label: "Supplier & lead time",
                                  value: `${info.supplier} (${info.lead_time_mean} weeks)`,
                                },
                                {
                                  label: "Unit cost",
                                  value: `${currencyCentsFmt.format(info.unit_cost)} / unit`,
                                },
                                {
                                  label: "Case pack & MOQ",
                                  value: `${intFmt.format(info.case_pack)} / case · MOQ ${intFmt.format(info.moq)}`,
                                },
                                {
                                  label: "Stock + on order",
                                  value: `${numberFmt.format(info.inventory_position_before_order)} u`,
                                },
                                {
                                  label: "Safe level / ceiling",
                                  value: `${numberFmt.format(info.reorder_point)} / ${numberFmt.format(info.order_up_to)} u`,
                                },
                              ].map((row) => (
                                <div
                                  key={row.label}
                                  className="rounded-xl border border-[color:var(--bjork-border-muted)] bg-[var(--bjork-panel)] p-3"
                                >
                                  <p className="text-xs text-[color:var(--bjork-text-muted)]">
                                    {row.label}
                                  </p>
                                  <p className="mt-1 text-sm font-semibold tabular-nums text-[color:var(--bjork-text)]">
                                    {row.value}
                                  </p>
                                </div>
                              ))}
                            </div>

                            <p className="text-xs leading-relaxed text-[color:var(--bjork-text-muted)]">
                              {info.recommended_order > 0
                                ? `Ordering ${intFmt.format(info.recommended_order)} units lifts total inventory position toward the target ceiling (${numberFmt.format(info.order_up_to)} u) while respecting ${info.case_pack}-unit case packs and the ${info.moq}-unit minimum order.`
                                : info.status ===
                                    "below reorder point, order deferred (budget or storage)"
                                  ? `This SKU sits below its safe level (${numberFmt.format(info.reorder_point)} u), so an order would normally be placed, but Store ${info.store_nbr}'s weekly budget or storage room limit held it back.`
                                  : `No order is required this week because current stock plus incoming deliveries already cover the safe level until the next delivery.`}
                            </p>
                          </Modal.Body>
                          <Modal.Footer>
                            <Button slot="close" variant="secondary">
                              Close
                            </Button>
                            <Button
                              slot="close"
                              onPress={() => {
                                if (onOpenWhatIf) {
                                  const isDeferred =
                                    info.status ===
                                    "below reorder point, order deferred (budget or storage)";
                                  onOpenWhatIf({
                                    mode: isDeferred ? "optimize" : "scenario",
                                    sid: info.sid,
                                    store_nbr: info.store_nbr,
                                    family: info.family,
                                    supplier: info.supplier,
                                    lead_time_delta_weeks: 2,
                                    demand_shock_pct: 0,
                                  });
                                } else {
                                  onNavigate?.("what-if");
                                }
                              }}
                            >
                              Simulate in What if
                            </Button>
                          </Modal.Footer>
                        </Modal.Dialog>
                      </Modal.Container>
                    </Modal.Backdrop>
                  </Modal>
                )}

                <Button
                  size="md"
                  variant="secondary"
                  onPress={() => {
                    if (onOpenWhatIf) {
                      onOpenWhatIf({
                        mode: "scenario",
                        sid: info?.sid ?? sku,
                        store_nbr: info?.store_nbr,
                        family: info?.family,
                        supplier: info?.supplier,
                        lead_time_delta_weeks: 2,
                        demand_shock_pct: 0,
                      });
                    } else {
                      onNavigate?.("what-if");
                    }
                  }}
                >
                  <SlidersHorizontal className="size-3.5" />
                  What if supplier is late
                </Button>
                <Button
                  size="md"
                  variant="secondary"
                  onPress={() => {
                    if (onOpenAsk) {
                      onOpenAsk({
                        sid: info?.sid ?? sku,
                        store_nbr: info?.store_nbr,
                        family: info?.family,
                        supplier: info?.supplier,
                      });
                    } else {
                      onNavigate?.("ask");
                    }
                  }}
                >
                  <MessageSquare className="size-3.5" />
                  Ask about this product
                </Button>
              </div>
            </div>
          </div>
        </Card>
      </motion.div>

      {/* 4 Stock & Risk Summary Cards (including RiskMeter) */}
      {info && (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <Card className="flex flex-col justify-between gap-2 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-4 shadow-[var(--bjork-shadow-surface)]">
            <span className="text-xs font-medium text-[color:var(--bjork-text-muted)]">
              On hand right now
            </span>
            <span className="text-2xl font-bold tracking-tight tabular-nums text-[color:var(--bjork-text)]">
              {numberFmt.format(info.on_hand)} u
            </span>
            <span className="text-xs text-[color:var(--bjork-text-soft)]">
              +{numberFmt.format(info.on_order)} u already on order
            </span>
          </Card>

          <Card className="flex flex-col justify-between gap-2 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-4 shadow-[var(--bjork-shadow-surface)]">
            <span className="text-xs font-medium text-[color:var(--bjork-text-muted)]">
              Safe level until next delivery
            </span>
            <span className="text-2xl font-bold tracking-tight tabular-nums text-[color:var(--bjork-text)]">
              {numberFmt.format(info.reorder_point)} u
            </span>
            <span className="text-xs text-[color:var(--bjork-text-soft)]">
              Includes {numberFmt.format(info.safety_stock)} u safety buffer
            </span>
          </Card>

          <Card className="flex flex-col justify-between gap-2 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-4 shadow-[var(--bjork-shadow-surface)]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[color:var(--bjork-text-muted)]">
                Chance to run out
              </span>
              <span
                className="text-xs font-semibold"
                style={{
                  color: highRisk
                    ? "var(--bjork-tone-3)"
                    : "var(--bjork-tone-4)",
                }}
              >
                {highRisk ? "High risk" : "Safe"}
              </span>
            </div>
            <span
              className="text-2xl font-bold tracking-tight tabular-nums"
              style={{
                color: highRisk ? "var(--bjork-tone-3)" : "var(--bjork-text)",
              }}
            >
              {riskPct}%
            </span>
            {/* RiskMeter */}
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bjork-surface-active)]">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${Math.max(riskPct > 0 ? 4 : 0, riskPct)}%` }}
                transition={{ duration: 0.5 }}
                className="h-full rounded-full"
                style={{
                  backgroundColor: highRisk
                    ? "var(--bjork-tone-3)"
                    : "var(--bjork-tone-4)",
                }}
              />
            </div>
          </Card>

          <Card className="flex flex-col justify-between gap-2 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-4 shadow-[var(--bjork-shadow-surface)]">
            <span className="text-xs font-medium text-[color:var(--bjork-text-muted)]">
              Pack & minimum order
            </span>
            <span className="text-2xl font-bold tracking-tight tabular-nums text-[color:var(--bjork-text)]">
              {intFmt.format(info.case_pack)} / case
            </span>
            <span className="text-xs tabular-nums text-[color:var(--bjork-text-soft)]">
              MOQ {intFmt.format(info.moq)} u ·{" "}
              {currencyCentsFmt.format(info.unit_cost)}/unit
            </span>
          </Card>
        </div>
      )}

      {/* ForecastChart & StockChart side by side */}
      <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-2">
        <ForecastChart
          weeks={forecastData?.weeks ?? []}
          model={forecastData?.model}
          loading={loading}
        />
        <StockChart
          weeksAhead={statusData?.weeks_ahead ?? []}
          safeLevel={info?.reorder_point ?? 0}
          loading={loading}
        />
      </div>

      {/* What moves this forecast (SHAP drivers) */}
      <DriversChart
        drivers={explainData?.drivers_overall ?? []}
        loading={loading}
      />

      {/* Expandable "Numbers behind the plan" & 8-week table per WORKFLOW.md */}
      {info && statusData && (
        <section
          aria-label="Numbers behind the plan"
          className="overflow-hidden rounded-2xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] shadow-[var(--bjork-shadow-surface)]"
        >
          <button
            type="button"
            aria-expanded={showNumbers}
            onClick={() => setShowNumbers((v) => !v)}
            className="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-4 text-left transition-colors hover:bg-[var(--bjork-surface-hover)]"
          >
            <div>
              <h2 className="text-base font-semibold text-[color:var(--bjork-text)]">
                Numbers behind the plan
              </h2>
              <p className="mt-0.5 text-xs text-[color:var(--bjork-text-muted)]">
                Full inventory parameters and week-by-week demand & stock table.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[color:var(--bjork-accent)]">
              {showNumbers ? "Hide details" : "Show details"}
              {showNumbers ? (
                <ChevronUp className="size-4" />
              ) : (
                <ChevronDown className="size-4" />
              )}
            </span>
          </button>

          <AnimatePresence initial={false}>
            {showNumbers && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.24, ease: "easeInOut" }}
                className="overflow-hidden border-t border-[color:var(--bjork-border)]"
              >
                <div className="flex flex-col gap-5 p-5">
                  {/* Policy parameter grid */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                    {[
                      {
                        label: "Stock + on order",
                        val: `${numberFmt.format(info.inventory_position_before_order)} u`,
                      },
                      {
                        label: "Safe level",
                        val: `${numberFmt.format(info.reorder_point)} u`,
                      },
                      {
                        label: "Target stock ceiling",
                        val: `${numberFmt.format(info.order_up_to)} u`,
                      },
                      {
                        label: "Delivery window demand",
                        val: `${numberFmt.format(info.expected_protection_demand)} u`,
                      },
                      {
                        label: "Demand segment",
                        val: info.segment,
                      },
                    ].map((param) => (
                      <div
                        key={param.label}
                        className="rounded-xl border border-[color:var(--bjork-border-muted)] bg-[var(--bjork-panel)] p-3"
                      >
                        <p className="text-xs text-[color:var(--bjork-text-muted)]">
                          {param.label}
                        </p>
                        <p className="mt-1 text-sm font-semibold capitalize tabular-nums text-[color:var(--bjork-text)]">
                          {param.val}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Week-by-week stock & forecast table */}
                  <div className="overflow-x-auto rounded-xl border border-[color:var(--bjork-border)]">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-[color:var(--bjork-border)] bg-[var(--bjork-panel)] text-xs uppercase tracking-[0.05em] text-[color:var(--bjork-text)]">
                          <th
                            scope="col"
                            className="whitespace-nowrap px-4 py-3 font-bold"
                          >
                            Week
                          </th>
                          <th
                            scope="col"
                            className="whitespace-nowrap px-4 py-3 text-right font-bold"
                          >
                            Likely sales
                          </th>
                          <th
                            scope="col"
                            className="whitespace-nowrap px-4 py-3 text-right font-bold"
                          >
                            Busy week up to
                          </th>
                          <th
                            scope="col"
                            className="whitespace-nowrap px-4 py-3 text-right font-bold"
                          >
                            Projected stock
                          </th>
                          <th
                            scope="col"
                            className="whitespace-nowrap px-4 py-3 text-right font-bold"
                          >
                            Chance to run out
                          </th>
                          <th
                            scope="col"
                            className="whitespace-nowrap px-4 py-3 font-bold"
                          >
                            Delivery window
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {statusData.weeks_ahead.map((w) => {
                          const wRisk = Math.round(w.stockout_probability * 100);
                          return (
                            <tr
                              key={w.target_week}
                              className="border-b border-[color:var(--bjork-border-muted)] last:border-b-0"
                            >
                              <td className="whitespace-nowrap px-4 py-2.5 font-medium tabular-nums text-[color:var(--bjork-text)]">
                                W+{w.h} · {w.target_week}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums text-[color:var(--bjork-text)]">
                                {numberFmt.format(w.demand_p50)}
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums text-[color:var(--bjork-text-muted)]">
                                {numberFmt.format(w.demand_p90)}
                              </td>
                              <td
                                className="px-4 py-2.5 text-right font-semibold tabular-nums"
                                style={{
                                  color:
                                    w.projected_stock_p50 < 0
                                      ? "var(--bjork-tone-3)"
                                      : "var(--bjork-text)",
                                }}
                              >
                                {numberFmt.format(w.projected_stock_p50)}
                              </td>
                              <td
                                className="px-4 py-2.5 text-right font-semibold tabular-nums"
                                style={{
                                  color:
                                    w.stockout_probability > RISK_LINE
                                      ? "var(--bjork-tone-3)"
                                      : "var(--bjork-text)",
                                }}
                              >
                                {wRisk}%
                              </td>
                              <td className="px-4 py-2.5 text-xs text-[color:var(--bjork-text-muted)]">
                                {w.within_protection
                                  ? "Before next delivery"
                                  : "Future order cycle"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      )}

      {/* Mandatory DataNote footer per WORKFLOW.md */}
      <p className="text-xs text-[color:var(--bjork-text-soft)]">
        Sales are real (Favorita, 2017). Suppliers, costs, lead times, budgets
        and storage are synthetic.
      </p>
    </div>
  );
}

export default ProductDetailPage;
