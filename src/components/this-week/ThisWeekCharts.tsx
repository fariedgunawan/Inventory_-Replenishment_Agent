import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Card } from "@heroui/react";
import { cn } from "@/lib/utils";
import type { SkuItem } from "@/services/skusService";
import type { StoreSummary } from "@/services/storesService";

const numberFmt = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
});
const compactCurrencyFmt = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});
const currencyFmt = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});
const compactNumberFmt = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

export function SkuMixDonutChart({
  totalSkus,
  ordersThisWeek,
  heldBack,
  atRisk,
  loading,
}: {
  totalSkus: number;
  ordersThisWeek: number;
  heldBack: number;
  atRisk: number;
  loading: boolean;
}) {
  const [activeSegment, setActiveSegment] = useState<number | null>(null);
  const sufficient = Math.max(0, totalSkus - ordersThisWeek - heldBack);
  const total = Math.max(1, totalSkus);

  const segments = [
    {
      label: "Order now",
      value: ordersThisWeek,
      color: "var(--bjork-tone-1)",
    },
    {
      label: "Held back",
      value: heldBack,
      color: "var(--bjork-tone-2)",
    },
    {
      label: "Enough stock",
      value: sufficient,
      color: "var(--bjork-tone-4)",
    },
  ];

  const r = 56;
  const c = 2 * Math.PI * r;
  let offsetAcc = 0;

  const focused = activeSegment !== null ? segments[activeSegment] : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
      className="h-full"
    >
      <Card className="flex h-full flex-col justify-between gap-4 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 shadow-[var(--bjork-shadow-surface)]">
        <div>
          <h2 className="text-base font-semibold text-[color:var(--bjork-text)]">
            Weekly SKU decision mix
          </h2>
          <p className="mt-0.5 text-xs text-[color:var(--bjork-text-muted)]">
            Hover a segment to inspect its share of all{" "}
            {numberFmt.format(totalSkus)} SKUs.
          </p>
        </div>

        {loading && totalSkus === 0 ? (
          <div className="flex h-48 items-center justify-center text-sm text-[color:var(--bjork-text-muted)]">
            Loading breakdown...
          </div>
        ) : (
          <div className="flex flex-col items-center gap-5 sm:flex-row">
            <div className="relative flex size-40 shrink-0 items-center justify-center">
              <svg viewBox="0 0 144 144" className="size-full -rotate-90">
                {segments.map((seg, idx) => {
                  const len = (seg.value / total) * c;
                  const dashArray = `${len} ${c - len}`;
                  const dashOffset = -offsetAcc;
                  offsetAcc += len;
                  const isFocused = activeSegment === idx;
                  return (
                    <motion.circle
                      key={seg.label}
                      cx="72"
                      cy="72"
                      r={r}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={isFocused ? 21 : 18}
                      strokeDasharray={dashArray}
                      initial={{ strokeDashoffset: c, opacity: 0.4 }}
                      animate={{
                        strokeDashoffset: dashOffset,
                        opacity:
                          activeSegment !== null && !isFocused ? 0.45 : 1,
                      }}
                      transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                      onMouseEnter={() => setActiveSegment(idx)}
                      onMouseLeave={() => setActiveSegment(null)}
                      className="cursor-pointer"
                    />
                  );
                })}
              </svg>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-xl font-bold tracking-tight tabular-nums text-[color:var(--bjork-text)]">
                  {focused
                    ? numberFmt.format(focused.value)
                    : numberFmt.format(totalSkus)}
                </span>
                <span className="text-[11px] text-[color:var(--bjork-text-muted)]">
                  {focused ? focused.label : "Total SKUs"}
                </span>
              </div>
            </div>

            <div className="flex w-full flex-1 flex-col gap-2">
              {segments.map((seg, idx) => {
                const pct = Math.round((seg.value / total) * 100);
                return (
                  <div
                    key={seg.label}
                    onMouseEnter={() => setActiveSegment(idx)}
                    onMouseLeave={() => setActiveSegment(null)}
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1 text-sm transition-colors",
                      activeSegment === idx && "bg-[var(--bjork-surface-hover)]",
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="size-2.5 shrink-0 rounded-full border border-[color:var(--bjork-border-strong)]"
                        style={{ background: seg.color }}
                      />
                      <span className="text-[color:var(--bjork-text-medium)]">
                        {seg.label}
                      </span>
                    </div>
                    <span className="font-semibold tracking-tight tabular-nums text-[color:var(--bjork-text)]">
                      {numberFmt.format(seg.value)}{" "}
                      <span className="font-normal text-[color:var(--bjork-text-soft)]">
                        ({pct}%)
                      </span>
                    </span>
                  </div>
                );
              })}

              <div className="mt-1 rounded-xl border border-[color:var(--bjork-border-muted)] bg-[var(--bjork-panel)] px-3 py-2 text-xs text-[color:var(--bjork-text-muted)]">
                <span
                  className="font-semibold tabular-nums"
                  style={{ color: "var(--bjork-tone-3)" }}
                >
                  {numberFmt.format(atRisk)} items
                </span>{" "}
                have &gt;20% chance to run out before next delivery.
              </div>
            </div>
          </div>
        )}
      </Card>
    </motion.div>
  );
}

export function ActionWatchlistCard({
  atRiskItems,
  biggestOrders,
  loading,
}: {
  atRiskItems: SkuItem[];
  biggestOrders: SkuItem[];
  loading: boolean;
}) {
  const [view, setView] = useState<"risk" | "orders">("risk");
  const rows = (view === "risk" ? atRiskItems : biggestOrders).slice(0, 3);
  const maxOrderVal = Math.max(1, ...biggestOrders.map((o) => o.order_value));

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
      className="h-full"
    >
      <Card className="flex h-full flex-col justify-between gap-4 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 shadow-[var(--bjork-shadow-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[color:var(--bjork-text)]">
              {view === "risk" ? "May run out watchlist" : "Top order values"}
            </h2>
            <p className="mt-0.5 text-xs text-[color:var(--bjork-text-muted)]">
              {view === "risk"
                ? "Highest stockout chance before next delivery."
                : "Largest recommended purchase orders."}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Watchlist views"
            className="inline-flex rounded-[10px] border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] p-0.5"
          >
            {(
              [
                { id: "risk", label: "May run out" },
                { id: "orders", label: "Biggest orders" },
              ] as const
            ).map((t) => {
              const active = view === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setView(t.id)}
                  className={cn(
                    "relative cursor-pointer rounded-[8px] px-2.5 py-1 text-xs font-medium transition-colors",
                    active
                      ? "text-[color:var(--bjork-text)]"
                      : "text-[color:var(--bjork-text-muted)] hover:text-[color:var(--bjork-text)]",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="watchlist-tab-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-[8px] bg-[var(--bjork-surface)] shadow-[var(--bjork-shadow-soft)]"
                    />
                  )}
                  <span className="relative z-10">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {loading && rows.length === 0 ? (
          <div className="flex h-48 items-center justify-center text-sm text-[color:var(--bjork-text-muted)]">
            Loading items...
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div
              key={view}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="flex flex-1 flex-col justify-between divide-y divide-[color:var(--bjork-border-muted)]"
            >
              {rows.map((item) => {
                const riskPct = Math.round(
                  item.max_stockout_probability_before_next_delivery * 100,
                );
                const meterPct =
                  view === "risk"
                    ? riskPct
                    : Math.round((item.order_value / maxOrderVal) * 100);

                return (
                  <div
                    key={item.sid}
                    className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold tracking-tight tabular-nums text-[color:var(--bjork-text)]">
                        {item.sid}
                      </p>
                      <p className="text-xs text-[color:var(--bjork-text-muted)]">
                        {item.family} · Store {item.store_nbr}
                      </p>
                      <div className="mt-1.5 h-1.5 w-full max-w-[160px] overflow-hidden rounded-full bg-[var(--bjork-surface-active)]">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.max(4, meterPct)}%` }}
                          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                          className="h-full rounded-full bg-[var(--bjork-accent)]"
                        />
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      {view === "risk" ? (
                        <>
                          <p className="text-sm font-semibold tracking-tight tabular-nums text-[color:var(--bjork-accent)]">
                            {riskPct}% risk
                          </p>
                          <p className="text-xs tabular-nums text-[color:var(--bjork-text-soft)]">
                            On hand {numberFmt.format(item.on_hand)}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="text-sm font-semibold tracking-tight tabular-nums text-[color:var(--bjork-text)]">
                            {currencyFmt.format(item.order_value)}
                          </p>
                          <p className="text-xs tabular-nums text-[color:var(--bjork-text-soft)]">
                            {numberFmt.format(item.recommended_order)} units
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </motion.div>
          </AnimatePresence>
        )}
      </Card>
    </motion.div>
  );
}

export function StoreReplenishmentCard({
  stores,
  loading,
}: {
  stores: StoreSummary[];
  loading: boolean;
}) {
  const [metric, setMetric] = useState<"budget" | "storage">("budget");

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
      className="h-full"
    >
      <Card className="flex h-full flex-col justify-between gap-4 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 shadow-[var(--bjork-shadow-surface)]">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[color:var(--bjork-text)]">
              Store replenishment
            </h2>
            <p className="mt-0.5 text-xs text-[color:var(--bjork-text-muted)]">
              {metric === "budget"
                ? "Order value vs weekly budget."
                : "Order units vs storage capacity."}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Store replenishment metric"
            className="inline-flex rounded-[10px] border border-[color:var(--bjork-border)] bg-[var(--bjork-field-inset)] p-0.5"
          >
            {(["budget", "storage"] as const).map((m) => {
              const active = metric === m;
              return (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMetric(m)}
                  className={cn(
                    "relative cursor-pointer rounded-[8px] px-2.5 py-1 text-xs font-medium capitalize transition-colors",
                    active
                      ? "text-[color:var(--bjork-text)]"
                      : "text-[color:var(--bjork-text-muted)] hover:text-[color:var(--bjork-text)]",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="store-rep-tab-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-[8px] bg-[var(--bjork-surface)] shadow-[var(--bjork-shadow-soft)]"
                    />
                  )}
                  <span className="relative z-10">{m}</span>
                </button>
              );
            })}
          </div>
        </div>

        {loading && stores.length === 0 ? (
          <div className="flex h-48 items-center justify-center text-sm text-[color:var(--bjork-text-muted)]">
            Loading store load...
          </div>
        ) : (
          <div className="flex flex-1 flex-col justify-between gap-3">
            {stores.map((store, idx) => {
              const used =
                metric === "budget" ? store.order_value : store.order_units;
              const limit =
                metric === "budget" ? store.budget : store.storage_room_units;
              const pct = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;

              return (
                <div key={store.store_nbr} className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-semibold text-[color:var(--bjork-text)]">
                      Store {store.store_nbr}
                      <span className="ml-1.5 font-normal text-[color:var(--bjork-text-soft)]">
                        · {store.orders} orders
                      </span>
                    </span>
                    <span className="font-semibold tabular-nums text-[color:var(--bjork-text)]">
                      {metric === "budget"
                        ? compactCurrencyFmt.format(used)
                        : `${compactNumberFmt.format(used)} u`}{" "}
                      <span className="font-normal text-[color:var(--bjork-text-muted)]">
                        ({Math.round(pct)}%)
                      </span>
                    </span>
                  </div>

                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bjork-surface-active)]">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.max(4, pct)}%` }}
                      transition={{
                        duration: 0.5,
                        delay: idx * 0.05,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      className="h-full rounded-full"
                      style={{
                        backgroundColor:
                          pct > 85
                            ? "var(--bjork-tone-2)"
                            : metric === "budget"
                              ? "var(--bjork-tone-1)"
                              : "var(--bjork-tone-4)",
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </motion.div>
  );
}
