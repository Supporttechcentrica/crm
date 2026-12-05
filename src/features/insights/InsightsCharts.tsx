import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import {
  formatIndianCompact,
  formatIndianRupees,
} from "../../shared/lib/money";
import {
  formatPercent,
  type AgingView,
  type TaxView,
  type TrendView,
} from "./insightsModel";
import {
  useCountUp,
  useDrawSvgPath,
  useInsightsReveal,
  prefersReducedInsightsMotion,
} from "./useInsightsMotion";

/* ------------------------------------------------------------------ */
/* Trend chart: billed sales (solid, filled) vs collections (dashed)   */
/* ------------------------------------------------------------------ */

function niceMax(value: number): number {
  if (value <= 0) return 1;
  const exponent = 10 ** Math.floor(Math.log10(value));
  const fraction = value / exponent;
  const step =
    fraction <= 1
      ? 1
      : fraction <= 2
        ? 2
        : fraction <= 2.5
          ? 2.5
          : fraction <= 5
            ? 5
            : 10;
  return step * exponent;
}

// A brief opacity dip connects hover or scrub input to the updated values.
function fadeReadout(element: HTMLDivElement | null): void {
  if (
    !element ||
    typeof element.animate !== "function" ||
    prefersReducedInsightsMotion()
  )
    return;
  element.getAnimations().forEach((animation) => animation.cancel());
  const page = element.closest(".ins-page");
  const duration = page
    ? Number.parseFloat(
        getComputedStyle(page).getPropertyValue("--ins-dur-fast"),
      )
    : 140;
  const easing = page
    ? getComputedStyle(page).getPropertyValue("--ins-ease-out").trim()
    : "ease-out";
  element.animate([{ opacity: 0.45 }, { opacity: 1 }], { duration, easing });
}

export function TrendChart({ view }: { view: TrendView }) {
  const gradientId = useId();
  const [active, setActive] = useState<number | null>(null);
  const { ref: revealRef, visible } = useInsightsReveal<HTMLDivElement>();
  const cursorRef = useRef<SVGGElement | null>(null);
  const salesCursorRef = useRef<SVGCircleElement | null>(null);
  const collectionsCursorRef = useRef<SVGRectElement | null>(null);
  const periodReadoutRef = useRef<HTMLSpanElement | null>(null);
  const salesReadoutRef = useRef<HTMLElement | null>(null);
  const collectionsReadoutRef = useRef<HTMLElement | null>(null);
  const readoutRef = useRef<HTMLDivElement | null>(null);
  const hoveredIndex = useRef<number | null>(null);
  const salesPathRef = useRef<SVGPathElement | null>(null);
  const rows = view.rows;
  const count = rows.length;
  useDrawSvgPath(salesPathRef, visible);
  useEffect(() => {
    hoveredIndex.current = null;
  }, [rows]);
  useEffect(() => {
    if (active !== null) fadeReadout(readoutRef.current);
  }, [active]);

  if (count === 0) {
    return (
      <p className="ins-empty" role="status">
        No billed sales or collections were posted in this period.
      </p>
    );
  }

  const W = 960;
  const H = 300;
  const L = 64;
  const R = 16;
  const T = 14;
  const B = 34;
  const max = niceMax(
    Math.max(0, ...rows.flatMap((r) => [r.sales, r.collections ?? 0])),
  );
  const x = (i: number) =>
    count > 1 ? L + (i * (W - L - R)) / (count - 1) : L + (W - L - R) / 2;
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const index = active === null ? count - 1 : Math.min(active, count - 1);
  const point = rows[index];

  const salesLine = rows
    .map(
      (r, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(r.sales).toFixed(1)}`,
    )
    .join(" ");
  const salesArea = `${salesLine} L${x(count - 1).toFixed(1)},${y(0)} L${x(0).toFixed(1)},${y(0)} Z`;
  const collectionsLine = rows
    .map((r, i) => {
      if (r.collections === undefined) {
        return "";
      }
      const cmd = i > 0 && rows[i - 1].collections !== undefined ? "L" : "M";
      return `${cmd}${x(i).toFixed(1)},${y(r.collections).toFixed(1)}`;
    })
    .filter(Boolean)
    .join(" ");
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const every = Math.max(1, Math.ceil(count / 8));
  const showDots = count <= 24;

  function updatePoint(nextIndex: number, crossfade: boolean) {
    const nextPoint = rows[nextIndex];
    if (!nextPoint) return;
    if (cursorRef.current) {
      cursorRef.current.style.transform = `translate(${x(nextIndex)}px, 0px)`;
    }
    if (salesCursorRef.current) {
      salesCursorRef.current.setAttribute("cy", String(y(nextPoint.sales)));
    }
    if (collectionsCursorRef.current) {
      if (nextPoint.collections === undefined) {
        collectionsCursorRef.current.style.opacity = "0";
      } else {
        collectionsCursorRef.current.setAttribute(
          "y",
          String(y(nextPoint.collections) - 5),
        );
        collectionsCursorRef.current.style.opacity = "1";
      }
    }
    if (periodReadoutRef.current)
      periodReadoutRef.current.textContent = nextPoint.label;
    if (salesReadoutRef.current)
      salesReadoutRef.current.textContent = formatIndianRupees(nextPoint.sales);
    if (collectionsReadoutRef.current) {
      collectionsReadoutRef.current.textContent =
        nextPoint.collections === undefined
          ? "Unavailable"
          : formatIndianRupees(nextPoint.collections);
    }
    if (crossfade) fadeReadout(readoutRef.current);
  }

  function onMove(event: PointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || count < 2) return;
    const ratio = ((event.clientX - rect.left) / rect.width) * W;
    const next = Math.round(((ratio - L) / (W - L - R)) * (count - 1));
    const nextIndex = Math.max(0, Math.min(count - 1, next));
    if (hoveredIndex.current === nextIndex) return;
    hoveredIndex.current = nextIndex;
    updatePoint(nextIndex, true);
  }

  function onPointerLeave() {
    hoveredIndex.current = null;
    updatePoint(index, false);
  }

  return (
    <div className="ins-trend" ref={revealRef}>
      <div
        className="ins-trend-readout"
        aria-live="polite"
        key={point.start}
        ref={readoutRef}
      >
        <span className="ins-trend-period" ref={periodReadoutRef}>
          {point.label}
        </span>
        <span className="ins-trend-figure">
          <i className="ins-swatch ins-swatch--sales" aria-hidden="true" />
          Billed sales{" "}
          <strong ref={salesReadoutRef}>
            {formatIndianRupees(point.sales)}
          </strong>
        </span>
        <span className="ins-trend-figure">
          <i
            className="ins-swatch ins-swatch--collections"
            aria-hidden="true"
          />
          Collections{" "}
          <strong ref={collectionsReadoutRef}>
            {point.collections === undefined
              ? "Unavailable"
              : formatIndianRupees(point.collections)}
          </strong>
        </span>
      </div>

      <svg
        className="ins-trend-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Billed sales and collections across ${count} ${view.granularity} periods. Total billed ${formatIndianCompact(view.totalSales)}${view.totalCollections !== undefined ? `, total collected ${formatIndianCompact(view.totalCollections)}` : ""}. A data table follows.`}
        onPointerMove={onMove}
        onPointerLeave={onPointerLeave}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop
              offset="0%"
              style={{
                stopColor: "var(--color-accent-strong)",
                stopOpacity: 0.28,
              }}
            />
            <stop
              offset="100%"
              style={{
                stopColor: "var(--color-accent-strong)",
                stopOpacity: 0,
              }}
            />
          </linearGradient>
        </defs>
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              className="ins-grid-line"
              x1={L}
              x2={W - R}
              y1={y(tick)}
              y2={y(tick)}
            />
            <text
              className="ins-axis-text"
              x={L - 10}
              y={y(tick) + 4}
              textAnchor="end"
            >
              {tick === 0 ? "0" : formatIndianCompact(tick)}
            </text>
          </g>
        ))}
        {rows.map((r, i) =>
          i % every === 0 || i === count - 1 ? (
            <text
              key={r.start}
              className="ins-axis-text"
              x={x(i)}
              y={H - 10}
              textAnchor={
                i === 0 && count > 1
                  ? "start"
                  : i === count - 1 && count > 1
                    ? "end"
                    : "middle"
              }
            >
              {r.label}
            </text>
          ) : null,
        )}
        {count > 1 ? (
          <path
            className="ins-sales-area"
            d={salesArea}
            fill={`url(#${gradientId})`}
          />
        ) : null}
        <path
          ref={salesPathRef}
          className="ins-line ins-line--sales"
          d={salesLine}
          pathLength={1}
        />
        {collectionsLine ? (
          <path
            className="ins-line ins-line--collections"
            d={collectionsLine}
          />
        ) : null}
        {showDots
          ? rows.map((r, i) => (
              <g
                key={r.start}
                style={{ "--ins-dot-index": i % 8 } as CSSProperties}
              >
                <circle
                  className="ins-dot ins-dot--sales"
                  cx={x(i)}
                  cy={y(r.sales)}
                  r={3.5}
                />
                {r.collections !== undefined ? (
                  <rect
                    className="ins-dot ins-dot--collections"
                    x={x(i) - 3.5}
                    y={y(r.collections) - 3.5}
                    width={7}
                    height={7}
                  />
                ) : null}
              </g>
            ))
          : null}
        <g
          className="ins-cursor-group"
          ref={cursorRef}
          style={{ transform: `translate(${x(index)}px, 0px)` }}
        >
          <line className="ins-cursor" x1={0} x2={0} y1={T} y2={H - B} />
          <circle
            ref={salesCursorRef}
            className="ins-cursor-dot"
            cx={0}
            cy={y(point.sales)}
            r={6}
          />
          <rect
            ref={collectionsCursorRef}
            className="ins-cursor-dot ins-cursor-dot--square"
            x={-5}
            y={y(point.collections ?? 0) - 5}
            width={10}
            height={10}
            style={{ opacity: point.collections === undefined ? 0 : 1 }}
          />
        </g>
      </svg>

      {count > 1 ? (
        <label className="ins-scrub">
          <span>Inspect period</span>
          <input
            type="range"
            min={0}
            max={count - 1}
            value={index}
            onChange={(event) => {
              hoveredIndex.current = null;
              setActive(Number(event.target.value));
            }}
            aria-valuetext={point.label}
          />
        </label>
      ) : null}

      <details className="ins-data-table">
        <summary>View as table</summary>
        <div className="ins-table-scroll">
          <table>
            <caption className="sr-only">
              Billed sales and collections by period, in rupees.
            </caption>
            <thead>
              <tr>
                <th scope="col">Period</th>
                <th scope="col" className="ins-num">
                  Billed sales
                </th>
                <th scope="col" className="ins-num">
                  Collections
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.start}>
                  <th scope="row">{r.label}</th>
                  <td className="ins-num">{formatIndianRupees(r.sales)}</td>
                  <td className="ins-num">
                    {r.collections === undefined
                      ? "Unavailable"
                      : formatIndianRupees(r.collections)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Aging columns                                                       */
/* ------------------------------------------------------------------ */

export function AgingColumns({
  view,
  name,
}: {
  view: AgingView;
  name: string;
}) {
  const { ref } = useInsightsReveal<HTMLDivElement>();
  const max = Math.max(...view.buckets.map((b) => b.amount), 0);
  return (
    <>
      <div
        className="ins-aging"
        ref={ref}
        role="list"
        aria-label={`${name} aging by bucket`}
      >
        {view.buckets.map((bucket, index) => {
          const scale =
            max > 0
              ? Math.max(bucket.amount > 0 ? 0.04 : 0, bucket.amount / max)
              : 0;
          return (
            <div className="ins-aging-col" role="listitem" key={bucket.key}>
              <span
                className="ins-aging-amount"
                title={formatIndianRupees(bucket.exact)}
              >
                {formatIndianCompact(bucket.amount)}
              </span>
              <div className="ins-aging-track">
                <span
                  className={`ins-aging-bar ins-aging-bar--${bucket.key}`}
                  style={
                    {
                      "--ins-aging-scale": scale,
                      "--ins-aging-index": index,
                    } as CSSProperties
                  }
                />
              </div>
              <span className="ins-aging-label">{bucket.label}</span>
              <span className="ins-aging-meta">
                {bucket.share === undefined
                  ? "—"
                  : formatPercent(bucket.share * 100, 0)}{" "}
                · {bucket.count} inv.
              </span>
            </div>
          );
        })}
      </div>
      <details className="ins-data-table">
        <summary>View exact amounts</summary>
        <div className="ins-table-scroll">
          <table>
            <caption className="sr-only">
              {name} aging with exact amounts.
            </caption>
            <thead>
              <tr>
                <th scope="col">Bucket</th>
                <th scope="col" className="ins-num">
                  Invoices
                </th>
                <th scope="col" className="ins-num">
                  Amount
                </th>
                <th scope="col" className="ins-num">
                  Share
                </th>
              </tr>
            </thead>
            <tbody>
              {view.buckets.map((bucket) => (
                <tr key={bucket.key}>
                  <th scope="row">{bucket.label}</th>
                  <td className="ins-num">{bucket.count}</td>
                  <td className="ins-num">
                    {formatIndianRupees(bucket.exact)}
                  </td>
                  <td className="ins-num">
                    {bucket.share === undefined
                      ? "—"
                      : formatPercent(bucket.share * 100)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Donut gauge                                                         */
/* ------------------------------------------------------------------ */

export function DonutGauge({
  share,
  caption,
  tone,
}: {
  share: number;
  caption: string;
  tone: "good" | "warn" | "bad";
}) {
  const { ref, visible } = useInsightsReveal<HTMLElement>();
  const valueRef = useRef<SVGTextElement | null>(null);
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(1, share));
  const digits = clamped * 100 >= 10 ? 0 : 1;
  const formatValue = useCallback(
    (value: number) => `${Math.abs(value).toFixed(digits)}%`,
    [digits],
  );
  useCountUp(valueRef, clamped * 100, visible, formatValue);
  return (
    <figure className="ins-donut" ref={ref}>
      <svg
        viewBox="0 0 140 140"
        role="img"
        aria-label={`${formatPercent(clamped * 100)} ${caption}`}
      >
        <circle className="ins-donut-track" cx="70" cy="70" r={radius} />
        <circle
          className={`ins-donut-arc ins-donut-arc--${tone}`}
          cx="70"
          cy="70"
          r={radius}
          style={
            {
              "--ins-donut-dash": `${clamped * circumference} ${circumference}`,
              "--ins-donut-circumference": circumference,
            } as CSSProperties
          }
          transform="rotate(-90 70 70)"
        />
        <text
          className="ins-donut-value"
          x="70"
          y="72"
          textAnchor="middle"
          aria-hidden="true"
          ref={valueRef}
        >
          {formatPercent(clamped * 100, digits)}
        </text>
        <text className="ins-donut-sub" x="70" y="92" textAnchor="middle">
          overdue
        </text>
      </svg>
      <figcaption className="sr-only">{caption}</figcaption>
    </figure>
  );
}

/* ------------------------------------------------------------------ */
/* Tax composition                                                     */
/* ------------------------------------------------------------------ */

export function TaxBar({ view }: { view: TaxView }) {
  const { ref, visible } = useInsightsReveal<HTMLDivElement>();
  const stackRef = useRef<HTMLDivElement | null>(null);
  const previousShares = useRef<Map<string, number> | null>(null);
  // Keep stacked amounts visually continuous when a refreshed mix arrives.
  useEffect(() => {
    const total = view.parts.reduce((sum, part) => sum + part.amount, 0);
    const currentShares = new Map(
      view.parts.map((part) => [part.key, total > 0 ? part.amount / total : 0]),
    );
    const stack = stackRef.current;
    const previous = previousShares.current;
    if (
      visible &&
      previous &&
      stack &&
      !prefersReducedInsightsMotion() &&
      typeof Element.prototype.animate === "function"
    ) {
      const page = stack.closest(".ins-page");
      const duration = page
        ? Number.parseFloat(
            getComputedStyle(page).getPropertyValue("--ins-dur-base"),
          )
        : 280;
      const easing = page
        ? getComputedStyle(page).getPropertyValue("--ins-ease-out").trim()
        : "ease-out";
      const segments = stack.querySelectorAll<HTMLElement>(".ins-stack-seg");
      view.parts
        .filter((part) => part.amount > 0)
        .forEach((part, index) => {
          const current = currentShares.get(part.key) ?? 0;
          if (current <= 0) return;
          const from = (previous.get(part.key) ?? 0) / current;
          const segment = segments[index];
          if (!segment || Math.abs(from - 1) < 0.001) return;
          const animation = segment.animate(
            [{ transform: `scaleX(${from})` }, { transform: "scaleX(1)" }],
            { duration, easing, fill: "both" },
          );
          animation.onfinish = () => animation.cancel();
        });
    }
    previousShares.current = currentShares;
  }, [view.parts, visible]);
  return (
    <>
      <div
        className="ins-stack"
        ref={(node) => {
          stackRef.current = node;
          ref(node);
        }}
        role="img"
        aria-label={`Tax on sales: ${view.parts.map((p) => `${p.label} ${p.share === undefined ? "n/a" : formatPercent(p.share * 100)}`).join(", ")}`}
      >
        {view.parts
          .filter((part) => part.amount > 0)
          .map((part, index) => (
            <span
              key={part.key}
              className={`ins-stack-seg ins-stack-seg--${part.key}`}
              style={
                {
                  flexGrow: part.amount,
                  "--ins-tax-index": index,
                } as CSSProperties
              }
            />
          ))}
      </div>
      <ul className="ins-legend">
        {view.parts.map((part) => (
          <li key={part.key}>
            <i
              className={`ins-legend-swatch ins-stack-seg--${part.key}`}
              aria-hidden="true"
            />
            <span className="ins-legend-name">{part.label}</span>
            <strong className="ins-num" title={formatIndianRupees(part.exact)}>
              {formatIndianCompact(part.amount)}
            </strong>
            <span className="ins-legend-share">
              {part.share === undefined ? "—" : formatPercent(part.share * 100)}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
