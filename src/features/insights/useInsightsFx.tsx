/**
 * Insights FX layer.
 *
 * Purely visual and additive: it never changes data, copy or layout. It adds
 *  - a scroll-progress bar and a cursor-following glow
 *  - blur/slide/scale scroll reveals, staggered per grid
 *  - spotlight + 3D tilt on panels, magnetic buttons, click ripples
 *  - count-up on every headline number (DOM text-node only, React-safe)
 *  - a refresh "flash" when the period changes
 * Everything is skipped when the user prefers reduced motion.
 */
import { useEffect, useLayoutEffect, useRef } from "react";
import { prefersReducedInsightsMotion } from "./useInsightsMotion";

const REVEAL = ".ins-section-head, .ins-panel, .ins-finding, .ins-ticker";
const COUNT = [
  ".ins-ledger-values > strong",
  ".ins-tax-total strong",
  ".ins-derived > strong",
  ".ins-aging-amount",
  ".ins-gauge-facts dd.ins-num",
  ".ins-legend strong",
  ".ins-customers td.ins-num",
  ".ins-evidence-values",
].join(", ");
const HOT = ".ins-panel, .ins-readout:not(.ins-readout--loading), .ins-filters";
const MAGNETIC = ".ins-button, .ins-reset";
const RIPPLE = ".ins-button, .ins-reset, .ins-presets button";
const NUMBER = /\d[\d,]*(?:\.\d+)?/;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/* ---------------------------- count-up ---------------------------- */

function firstNumericTextNode(element: Element): Text | null {
  for (const child of Array.from(element.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE && NUMBER.test(child.nodeValue ?? ""))
      return child as Text;
  }
  return null;
}

/**
 * Animates the first number inside an element's own text node while keeping
 * its prefix/suffix ("₹", "L", "Cr", "%"). If anything else changes the text
 * (e.g. React on a data refresh) the animation stops instead of fighting it.
 */
function countText(
  element: Element,
  delay: number,
  duration = 1200,
): (() => void) | undefined {
  const node = firstNumericTextNode(element);
  if (!node) return undefined;
  const original = node.nodeValue ?? "";
  const match = original.match(NUMBER);
  if (!match || match.index === undefined) return undefined;
  const raw = match[0];
  const target = Number.parseFloat(raw.replace(/,/g, ""));
  if (!Number.isFinite(target) || target === 0) return undefined;

  const decimals = raw.includes(".") ? (raw.split(".")[1]?.length ?? 0) : 0;
  const grouped = raw.includes(",");
  const prefix = original.slice(0, match.index);
  const suffix = original.slice(match.index + raw.length);
  const format = (value: number) =>
    grouped
      ? value.toLocaleString("en-IN", {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })
      : value.toFixed(decimals);

  let last = `${prefix}${format(0)}${suffix}`;
  node.nodeValue = last;
  let frame = 0;
  let start: number | undefined;

  const tick = (time: number) => {
    if (node.nodeValue !== last) return; // changed by someone else: stand down
    start ??= time;
    const progress = clamp((time - start - delay) / duration, 0, 1);
    const eased = progress >= 1 ? 1 : 1 - 2 ** (-10 * progress);
    last =
      progress >= 1 ? original : `${prefix}${format(target * eased)}${suffix}`;
    node.nodeValue = last;
    if (progress < 1) frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(frame);
    if (node.nodeValue === last) node.nodeValue = original;
  };
}

function countWithin(
  element: Element,
  delay: number,
  stops: Array<() => void>,
): void {
  const targets = [
    ...(element.matches(COUNT) ? [element] : []),
    ...Array.from(element.querySelectorAll(COUNT)),
  ];
  targets.forEach((target, index) => {
    const stop = countText(target, delay + Math.min(index, 10) * 60);
    if (stop) stops.push(stop);
  });
}

/* ------------------------------ helpers --------------------------- */

function revealDirection(element: HTMLElement): string {
  if (element.matches(".ins-finding, .ins-section-head")) return "left";
  if (element.matches(".ins-span-7, .ins-span-8")) return "left";
  if (element.matches(".ins-span-4, .ins-span-5")) return "right";
  if (element.matches(".ins-ticker")) return "zoom";
  return "up";
}

function scrollerOf(element: HTMLElement): HTMLElement | null {
  let node = element.parentElement;
  while (node && node !== document.body) {
    const overflowY = getComputedStyle(node).overflowY;
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      node.scrollHeight > node.clientHeight
    )
      return node;
    node = node.parentElement;
  }
  return null;
}

/* ------------------------------ component ------------------------- */

export function InsightsFxLayer({ signature }: { signature: string }) {
  const anchor = useRef<HTMLDivElement | null>(null);
  const bar = useRef<HTMLSpanElement | null>(null);
  const glow = useRef<HTMLDivElement | null>(null);
  const seen = useRef(false);

  // Reveals, count-ups and the refresh flash. Re-runs when the period/data changes.
  useLayoutEffect(() => {
    const root = anchor.current?.closest<HTMLElement>(".ins-body");
    if (!root || prefersReducedInsightsMotion()) return undefined;
    const page = root.closest<HTMLElement>(".ins-page");
    page?.setAttribute("data-fx", "on");

    const refresh = seen.current;
    seen.current = true;
    const timers: number[] = [];
    const stops: Array<() => void> = [];
    const delayOf = (el: HTMLElement) =>
      Number.parseFloat(el.style.getPropertyValue("--fx-delay")) || 0;

    const reveal = (el: HTMLElement) => {
      const delay = delayOf(el);
      el.setAttribute("data-fx-reveal", "in");
      countWithin(el, delay + 240, stops);
      timers.push(
        window.setTimeout(
          () => el.setAttribute("data-fx-reveal", "done"),
          delay + 1500,
        ),
      );
    };

    const io =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (entries) => {
              entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                io?.unobserve(entry.target);
                reveal(entry.target as HTMLElement);
              });
            },
            { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
          );

    const items = Array.from(root.querySelectorAll<HTMLElement>(REVEAL));
    items.forEach((el) => {
      const state = el.getAttribute("data-fx-reveal");
      if (state === "pending") {
        io?.observe(el);
        return;
      }
      if (state) {
        // Already shown: this is a data refresh. Flash and recount.
        el.setAttribute("data-fx-reveal", "done");
        if (refresh) {
          const delay = delayOf(el);
          el.classList.remove("fx-refresh");
          void el.offsetWidth;
          el.classList.add("fx-refresh");
          timers.push(
            window.setTimeout(
              () => el.classList.remove("fx-refresh"),
              delay + 1100,
            ),
          );
          countWithin(el, delay + 120, stops);
        }
        return;
      }
      const parent = el.parentElement;
      const staggered =
        parent?.classList.contains("ins-grid") ||
        parent?.classList.contains("ins-findings");
      const index = staggered
        ? items.filter((other) => other.parentElement === parent).indexOf(el)
        : 0;
      el.style.setProperty("--fx-delay", `${Math.min(index, 5) * 95}ms`);
      el.setAttribute("data-fx-from", revealDirection(el));
      el.setAttribute("data-fx-reveal", "pending");
      io?.observe(el);
    });
    void root.offsetHeight; // commit the hidden state so the reveal can transition

    const readout = root.querySelector(
      ".ins-readout:not(.ins-readout--loading)",
    );
    if (readout) countWithin(readout, refresh ? 150 : 1000, stops);

    return () => {
      io?.disconnect();
      timers.forEach((timer) => window.clearTimeout(timer));
      stops.forEach((stop) => stop());
    };
  }, [signature]);

  // Pointer, scroll and visibility effects: attached once.
  useEffect(() => {
    const root = anchor.current?.closest<HTMLElement>(".ins-body");
    const page = root?.closest<HTMLElement>(".ins-page");
    if (!root || !page || prefersReducedInsightsMotion()) return undefined;

    const fine =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(hover: hover) and (pointer: fine)").matches;

    let moveFrame = 0;
    let scrollFrame = 0;
    let lastMove: PointerEvent | null = null;
    let hot: HTMLElement | null = null;
    let magnet: HTMLElement | null = null;

    const cool = () => {
      if (!hot) return;
      hot.classList.remove("fx-hot");
      hot.style.removeProperty("--fx-rx");
      hot.style.removeProperty("--fx-ry");
      hot = null;
    };
    const unmagnet = () => {
      if (!magnet) return;
      magnet.style.removeProperty("translate");
      magnet = null;
    };

    const flushMove = () => {
      moveFrame = 0;
      const event = lastMove;
      if (!event) return;
      const target = event.target as Element | null;
      if (glow.current) {
        glow.current.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`;
        page.setAttribute("data-fx-pointer", "on");
      }
      const panel = target?.closest<HTMLElement>(HOT) ?? null;
      if (hot !== panel) cool();
      if (panel) {
        const rect = panel.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        panel.style.setProperty("--mx", `${x}px`);
        panel.style.setProperty("--my", `${y}px`);
        panel.classList.add("fx-hot");
        hot = panel;
        if (panel.classList.contains("ins-panel")) {
          const max = rect.width > 700 ? 1.2 : rect.width > 420 ? 2.6 : 4;
          panel.style.setProperty(
            "--fx-ry",
            `${(x / rect.width - 0.5) * 2 * max}deg`,
          );
          panel.style.setProperty(
            "--fx-rx",
            `${-(y / rect.height - 0.5) * 2 * max}deg`,
          );
        }
      }
      const button = target?.closest<HTMLElement>(MAGNETIC) ?? null;
      if (magnet !== button) unmagnet();
      if (button && !(button as HTMLButtonElement).disabled) {
        const rect = button.getBoundingClientRect();
        const dx = clamp(
          (event.clientX - (rect.left + rect.width / 2)) * 0.28,
          -9,
          9,
        );
        const dy = clamp(
          (event.clientY - (rect.top + rect.height / 2)) * 0.28,
          -6,
          6,
        );
        button.style.setProperty("translate", `${dx}px ${dy}px`);
        magnet = button;
      }
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      lastMove = event;
      if (!moveFrame) moveFrame = requestAnimationFrame(flushMove);
    };
    const onLeave = () => {
      cool();
      unmagnet();
      page.removeAttribute("data-fx-pointer");
    };

    const onDown = (event: PointerEvent) => {
      const button = (event.target as Element | null)?.closest<HTMLElement>(
        RIPPLE,
      );
      if (!button || (button as HTMLButtonElement).disabled) return;
      const rect = button.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 2;
      const ripple = document.createElement("span");
      ripple.className = "ins-fx-ripple";
      ripple.setAttribute("aria-hidden", "true");
      ripple.style.width = ripple.style.height = `${size}px`;
      ripple.style.left = `${event.clientX - rect.left - size / 2}px`;
      ripple.style.top = `${event.clientY - rect.top - size / 2}px`;
      button.appendChild(ripple);
      window.setTimeout(() => ripple.remove(), 750);
    };

    const updateProgress = () => {
      scrollFrame = 0;
      const scroller = scrollerOf(root);
      let progress: number;
      if (scroller) {
        const max = scroller.scrollHeight - scroller.clientHeight;
        progress = max > 0 ? scroller.scrollTop / max : 0;
      } else {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        progress = max > 0 ? window.scrollY / max : 0;
      }
      progress = clamp(progress, 0, 1);
      if (bar.current) bar.current.style.transform = `scaleX(${progress})`;
      page.style.setProperty("--fx-progress", progress.toFixed(3));
    };
    const onScroll = () => {
      if (!scrollFrame) scrollFrame = requestAnimationFrame(updateProgress);
    };
    const onVisibility = () =>
      page.setAttribute("data-fx-hidden", String(document.hidden));

    if (fine) {
      page.addEventListener("pointermove", onMove, { passive: true });
      page.addEventListener("pointerleave", onLeave);
    }
    page.addEventListener("pointerdown", onDown, { passive: true });
    document.addEventListener("scroll", onScroll, {
      capture: true,
      passive: true,
    });
    document.addEventListener("visibilitychange", onVisibility);
    onVisibility();
    updateProgress();

    return () => {
      cancelAnimationFrame(moveFrame);
      cancelAnimationFrame(scrollFrame);
      cool();
      unmagnet();
      page.removeEventListener("pointermove", onMove);
      page.removeEventListener("pointerleave", onLeave);
      page.removeEventListener("pointerdown", onDown);
      document.removeEventListener("scroll", onScroll, { capture: true });
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <>
      <div className="ins-fx-progress" aria-hidden="true" ref={anchor}>
        <span ref={bar} />
      </div>
      <div className="ins-fx-glow" aria-hidden="true" ref={glow} />
    </>
  );
}
