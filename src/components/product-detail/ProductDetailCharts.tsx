import { useState } from "react";
import { motion } from "motion/react";
import { Card } from "@heroui/react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import type {
  SkuDriver,
  SkuForecastWeek,
  SkuWeekAhead,
} from "@/services/skuDetailService";

const numberFmt = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 1,
});

function shortDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatDriverName(driver: string) {
  const map: Record<string, string> = {
    "recent sales (lags)": "Recent weekly sales",
    "sales level and trend": "Sales level and trend",
    "same week last year": "Same week last year",
    promotion: "Promotion activity",
    "weeks ahead": "Forecast horizon distance",
  };
  return map[driver] ?? driver.charAt(0).toUpperCase() + driver.slice(1);
}

/* ----------------------------------------------------------------------------------------------------------
 * 1. ForecastChart: Likely sales (P50) + Up to this in a busy week (P90 band)
 * -------------------------------------------------------------------------------------------------------- */

export function ForecastChart({
  weeks,
  model,
  loading,
}: {
  weeks: SkuForecastWeek[];
  model?: string;
  loading: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const svgW = 600;
  const svgH = 230;
  const pad = { top: 20, right: 20, bottom: 32, left: 48 };
  const iw = svgW - pad.left - pad.right;
  const ih = svgH - pad.top - pad.bottom;

  const maxVal = Math.max(10, ...weeks.map((w) => Math.max(w.p90, w.p50))) * 1.1;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => maxVal * t);

  const xAt = (i: number) =>
    pad.left +
    (weeks.length <= 1 ? iw / 2 : (i / (weeks.length - 1)) * iw);
  const yAt = (v: number) => pad.top + ih - (v / maxVal) * ih;

  const p50Path =
    weeks.length > 0
      ? weeks
          .map((w, i) => `${i === 0 ? "M" : "L"} ${xAt(i).toFixed(1)} ${yAt(w.p50).toFixed(1)}`)
          .join(" ")
      : "";

  const p90LinePath =
    weeks.length > 0
      ? weeks
          .map((w, i) => `${i === 0 ? "M" : "L"} ${xAt(i).toFixed(1)} ${yAt(w.p90).toFixed(1)}`)
          .join(" ")
      : "";

  const p90BandPath =
    weeks.length > 0
      ? `${p90LinePath} L ${xAt(weeks.length - 1).toFixed(1)} ${(pad.top + ih).toFixed(1)} L ${xAt(0).toFixed(1)} ${(pad.top + ih).toFixed(1)} Z`
      : "";

  const active = hoverIdx !== null ? weeks[hoverIdx] : null;

  return (
    <Card className="flex h-full flex-col justify-between gap-4 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 shadow-[var(--bjork-shadow-surface)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[color:var(--bjork-text)]">
            8-week sales forecast
          </h2>
          <p className="mt-0.5 text-xs text-[color:var(--bjork-text-muted)]">
            Likely sales vs upper range in a busy week
            {model ? ` (${model} model)` : ""}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-[color:var(--bjork-text-muted)]">
          <span className="flex items-center gap-1.5">
            <span
              className="h-0.5 w-3.5 rounded-full"
              style={{ backgroundColor: "var(--bjork-tone-1)" }}
            />
            Likely sales
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className="size-2.5 rounded-sm"
              style={{ backgroundColor: "var(--bjork-tone-2-soft)" }}
            />
            Up to this in a busy week
          </span>
        </div>
      </div>

      {loading && weeks.length === 0 ? (
        <div className="flex h-[230px] items-center justify-center text-sm text-[color:var(--bjork-text-muted)]">
          Loading forecast...
        </div>
      ) : (
        <div>
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="h-[230px] w-full overflow-visible"
            role="img"
            aria-label="8-week sales forecast chart"
          >
            {ticks.map((t, idx) => {
              const y = yAt(t);
              return (
                <g key={idx}>
                  <line
                    x1={pad.left}
                    x2={svgW - pad.right}
                    y1={y}
                    y2={y}
                    stroke="var(--bjork-border)"
                    strokeDasharray={idx === 0 ? undefined : "3 4"}
                  />
                  <text
                    x={pad.left - 8}
                    y={y}
                    dy="0.32em"
                    textAnchor="end"
                    className="fill-[color:var(--bjork-text-soft)] text-[10.5px] tabular-nums"
                  >
                    {Math.round(t)}
                  </text>
                </g>
              );
            })}

            {p90BandPath && (
              <motion.path
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.45 }}
                d={p90BandPath}
                fill="var(--bjork-tone-2-soft)"
              />
            )}

            {p90LinePath && (
              <path
                d={p90LinePath}
                fill="none"
                stroke="var(--bjork-tone-2)"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
            )}

            {p50Path && (
              <motion.path
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                d={p50Path}
                fill="none"
                stroke="var(--bjork-tone-1)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {weeks.map((w, i) => {
              const cx = xAt(i);
              const slotW = iw / Math.max(1, weeks.length);
              return (
                <g
                  key={w.target_week}
                  onMouseEnter={() => setHoverIdx(i)}
                  onMouseLeave={() => setHoverIdx(null)}
                  className="cursor-pointer"
                >
                  <rect
                    x={cx - slotW / 2}
                    y={pad.top}
                    width={slotW}
                    height={ih}
                    fill="transparent"
                  />
                  {hoverIdx === i && (
                    <line
                      x1={cx}
                      x2={cx}
                      y1={pad.top}
                      y2={pad.top + ih}
                      stroke="var(--bjork-border-strong)"
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={yAt(w.p90)}
                    r={hoverIdx === i ? 4 : 2.5}
                    fill="var(--bjork-surface)"
                    stroke="var(--bjork-tone-2)"
                    strokeWidth="1.5"
                  />
                  <circle
                    cx={cx}
                    cy={yAt(w.p50)}
                    r={hoverIdx === i ? 5 : 3.5}
                    fill="var(--bjork-tone-1)"
                    stroke="var(--bjork-surface)"
                    strokeWidth="1.5"
                  />
                  <text
                    x={cx}
                    y={svgH - 8}
                    textAnchor="middle"
                    className="fill-[color:var(--bjork-text-soft)] text-[10.5px]"
                  >
                    {shortDate(w.target_week)}
                  </text>
                </g>
              );
            })}
          </svg>

          <div className="mt-2 flex min-h-[24px] flex-wrap items-center justify-between gap-2 border-t border-[color:var(--bjork-border-muted)] pt-2.5 text-xs text-[color:var(--bjork-text-muted)]">
            {active ? (
              <div className="flex flex-wrap items-center gap-3 tabular-nums">
                <span className="font-semibold text-[color:var(--bjork-text)]">
                  Week {active.h} ({shortDate(active.target_week)})
                </span>
                <span>
                  Likely sales:{" "}
                  <strong className="text-[color:var(--bjork-text)]">
                    {numberFmt.format(active.p50)} u
                  </strong>
                </span>
                <span>
                  Busy week up to:{" "}
                  <strong className="text-[color:var(--bjork-text)]">
                    {numberFmt.format(active.p90)} u
                  </strong>
                </span>
              </div>
            ) : (
              <span>Hover any week to inspect likely vs busy-week demand.</span>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

/* ----------------------------------------------------------------------------------------------------------
 * 2. StockChart: Projected stock per week (with delivery arrival & zero line)
 * -------------------------------------------------------------------------------------------------------- */

export function StockChart({
  weeksAhead,
  safeLevel,
  loading,
}: {
  weeksAhead: SkuWeekAhead[];
  safeLevel: number;
  loading: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const svgW = 600;
  const svgH = 230;
  const pad = { top: 20, right: 20, bottom: 32, left: 52 };
  const iw = svgW - pad.left - pad.right;
  const ih = svgH - pad.top - pad.bottom;

  const values = weeksAhead.map((w) => w.projected_stock_p50);
  const rawMin = Math.min(0, ...values);
  const rawMax = Math.max(10, safeLevel, ...values) * 1.08;
  const span = Math.max(1, rawMax - rawMin);

  const yAt = (v: number) => pad.top + ih - ((v - rawMin) / span) * ih;
  const zeroY = yAt(0);
  const safeY = yAt(safeLevel);

  const active = hoverIdx !== null ? weeksAhead[hoverIdx] : null;

  return (
    <Card className="flex h-full flex-col justify-between gap-4 border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] p-5 shadow-[var(--bjork-shadow-surface)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[color:var(--bjork-text)]">
            Projected stock by week
          </h2>
          <p className="mt-0.5 text-xs text-[color:var(--bjork-text-muted)]">
            Expected stock level after weekly sales and scheduled deliveries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-[color:var(--bjork-text-muted)]">
          <span className="flex items-center gap-1.5">
            <span
              className="size-2.5 rounded-sm"
              style={{ backgroundColor: "var(--bjork-tone-1)" }}
            />
            In stock
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className="size-2.5 rounded-sm"
              style={{ backgroundColor: "var(--bjork-tone-3)" }}
            />
            Shortfall
          </span>
        </div>
      </div>

      {loading && weeksAhead.length === 0 ? (
        <div className="flex h-[230px] items-center justify-center text-sm text-[color:var(--bjork-text-muted)]">
          Loading stock projection...
        </div>
      ) : (
        <div>
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="h-[230px] w-full overflow-visible"
            role="img"
            aria-label="Projected stock by week chart"
          >
            {/* Safe level reference line */}
            {safeLevel > 0 && (
              <g>
                <line
                  x1={pad.left}
                  x2={svgW - pad.right}
                  y1={safeY}
                  y2={safeY}
                  stroke="var(--bjork-tone-2)"
                  strokeDasharray="4 4"
                  strokeWidth="1.25"
                />
                <text
                  x={pad.left - 8}
                  y={safeY}
                  dy="0.32em"
                  textAnchor="end"
                  className="fill-[color:var(--bjork-text-soft)] text-[10px] tabular-nums"
                >
                  Safe
                </text>
              </g>
            )}

            {/* Zero stockout line */}
            <line
              x1={pad.left}
              x2={svgW - pad.right}
              y1={zeroY}
              y2={zeroY}
              stroke="var(--bjork-border-strong)"
              strokeWidth="1.25"
            />
            <text
              x={pad.left - 8}
              y={zeroY}
              dy="0.32em"
              textAnchor="end"
              className="fill-[color:var(--bjork-text-soft)] text-[10.5px] tabular-nums"
            >
              0
            </text>

            {weeksAhead.map((w, i) => {
              const slotW = iw / Math.max(1, weeksAhead.length);
              const cx = pad.left + slotW * i + slotW / 2;
              const barW = Math.min(34, slotW * 0.52);
              const val = w.projected_stock_p50;
              const positive = val >= 0;
              const topY = positive ? yAt(val) : zeroY;
              const barH = Math.max(3, Math.abs(yAt(val) - zeroY));

              return (
                <g
                  key={w.target_week}
                  onMouseEnter={() => setHoverIdx(i)}
                  onMouseLeave={() => setHoverIdx(null)}
                  className="cursor-pointer"
                >
                  {hoverIdx === i && (
                    <rect
                      x={pad.left + slotW * i + 3}
                      y={pad.top}
                      width={Math.max(0, slotW - 6)}
                      height={ih}
                      rx={8}
                      fill="var(--bjork-surface-hover)"
                    />
                  )}
                  <motion.rect
                    initial={{ height: 0, y: zeroY }}
                    animate={{ height: barH, y: topY }}
                    transition={{
                      duration: 0.45,
                      delay: i * 0.04,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    x={cx - barW / 2}
                    width={barW}
                    rx={5}
                    fill={
                      positive ? "var(--bjork-tone-1)" : "var(--bjork-tone-3)"
                    }
                    opacity={w.within_protection ? 1 : 0.65}
                  />
                  <text
                    x={cx}
                    y={svgH - 8}
                    textAnchor="middle"
                    className="fill-[color:var(--bjork-text-soft)] text-[10.5px]"
                  >
                    {shortDate(w.target_week)}
                  </text>
                </g>
              );
            })}
          </svg>

          <div className="mt-2 flex min-h-[24px] flex-wrap items-center justify-between gap-2 border-t border-[color:var(--bjork-border-muted)] pt-2.5 text-xs text-[color:var(--bjork-text-muted)]">
            {active ? (
              <div className="flex flex-wrap items-center gap-3 tabular-nums">
                <span className="font-semibold text-[color:var(--bjork-text)]">
                  {shortDate(active.target_week)}
                </span>
                <span>
                  Projected stock:{" "}
                  <strong className="text-[color:var(--bjork-text)]">
                    {numberFmt.format(active.projected_stock_p50)} u
                  </strong>
                </span>
                <span>
                  Chance to run out:{" "}
                  <strong
                    style={{
                      color:
                        active.stockout_probability > 0.2
                          ? "var(--bjork-tone-3)"
                          : "var(--bjork-text)",
                    }}
                  >
                    {Math.round(active.stockout_probability * 100)}%
                  </strong>
                </span>
                {!active.within_protection && (
                  <span className="text-[color:var(--bjork-text-soft)]">
                    (Covered by future weekly orders)
                  </span>
                )}
              </div>
            ) : (
              <span>
                Dashed line shows safe level ({numberFmt.format(safeLevel)} u). Hover a bar for weekly risk.
              </span>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

/* ----------------------------------------------------------------------------------------------------------
 * 3. DriversChart: What moves this forecast (SHAP drivers)
 * -------------------------------------------------------------------------------------------------------- */

export function DriversChart({
  drivers,
  loading,
}: {
  drivers: SkuDriver[];
  loading: boolean;
}) {
  const maxShare = Math.max(0.01, ...drivers.map((d) => d.share));

  return (
    <section
      aria-label="What moves this forecast"
      className="overflow-hidden rounded-2xl border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] shadow-[var(--bjork-shadow-surface)]"
    >
      <div className="border-b border-[color:var(--bjork-border)] px-5 py-4">
        <h2 className="text-base font-semibold text-[color:var(--bjork-text)]">
          What moves this forecast
        </h2>
        <p className="mt-0.5 text-xs text-[color:var(--bjork-text-muted)]">
          Main factors pushing expected sales higher or lower relative to the baseline.
        </p>
      </div>

      {loading && drivers.length === 0 ? (
        <div className="flex h-36 items-center justify-center text-sm text-[color:var(--bjork-text-muted)]">
          Loading forecast factors...
        </div>
      ) : drivers.length === 0 ? (
        <div className="flex h-28 items-center justify-center text-sm text-[color:var(--bjork-text-muted)]">
          No forecast driver breakdown available.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[color:var(--bjork-border)] bg-[var(--bjork-panel)] text-xs uppercase tracking-[0.05em] text-[color:var(--bjork-text)]">
                <th scope="col" className="whitespace-nowrap px-5 py-3 font-bold">
                  Factor
                </th>
                <th scope="col" className="whitespace-nowrap px-4 py-3 font-bold">
                  Effect
                </th>
                <th scope="col" className="whitespace-nowrap px-4 py-3 font-bold">
                  Relative weight
                </th>
                <th
                  scope="col"
                  className="whitespace-nowrap px-5 py-3 text-right font-bold"
                >
                  Share
                </th>
              </tr>
            </thead>
            <tbody>
              {drivers.map((d, idx) => {
                const sharePct = (d.share * 100).toFixed(1);
                const barPct = Math.max(6, (d.share / maxShare) * 100);
                const raises = d.direction === "raises";

                return (
                  <tr
                    key={d.driver}
                    className="border-b border-[color:var(--bjork-border-muted)] transition-colors last:border-b-0 hover:bg-[var(--bjork-surface-hover)]"
                  >
                    <td className="px-5 py-3.5 font-medium text-[color:var(--bjork-text)]">
                      {formatDriverName(d.driver)}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                        style={{
                          backgroundColor: raises
                            ? "var(--bjork-tone-1-soft)"
                            : "var(--bjork-tone-4-soft)",
                          color: raises
                            ? "var(--bjork-tone-1)"
                            : "var(--bjork-tone-4)",
                        }}
                      >
                        {raises ? (
                          <ArrowUpRight className="size-3.5" />
                        ) : (
                          <ArrowDownRight className="size-3.5" />
                        )}
                        {raises ? "Raises forecast" : "Lowers forecast"}
                      </span>
                    </td>
                    <td className="w-64 px-4 py-3.5">
                      <div className="h-2 w-full max-w-[220px] overflow-hidden rounded-full bg-[var(--bjork-surface-active)]">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${barPct}%` }}
                          transition={{
                            duration: 0.45,
                            delay: idx * 0.05,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          className="h-full rounded-full"
                          style={{
                            backgroundColor: raises
                              ? "var(--bjork-tone-1)"
                              : "var(--bjork-tone-4)",
                          }}
                        />
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right font-semibold tracking-tight tabular-nums text-[color:var(--bjork-text)]">
                      {sharePct}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
