import { useEffect, useRef } from "react";

/**
 * Visual-only effects for the dashboard. Works through DOM events and CSS
 * variables, so it never causes React re-renders:
 *  - cursor spotlight + 3D tilt on cards (--mx/--my/--rx/--ry)
 *  - cursor-following aurora (--gx/--gy on the root)
 *  - count-up for headline numbers
 *
 * Usage: const ref = useDashboardFx<HTMLElement>();  <section ref={ref} ...>
 */

const CARD_SELECTOR = ".dx-card, .dashboard-widget, .ov-invoices, .ov-revenue";

const COUNT_SELECTOR = [
  ".ov-revenue-value",
  ".ov-revenue-mid strong",
  ".ov-trend-value",
  ".ov-summary-total strong",
  ".ov-stat-count",
  ".dx-customer-count",
].join(", ");

function pointerFx(root: HTMLElement): () => void {
  let raf = 0;
  let last: PointerEvent | null = null;
  let active: HTMLElement | null = null;

  const reset = (el: HTMLElement) => {
    el.style.removeProperty("--rx");
    el.style.removeProperty("--ry");
  };

  const frame = () => {
    raf = 0;
    if (!last) return;
    const rootRect = root.getBoundingClientRect();
    root.style.setProperty("--gx", `${last.clientX - rootRect.left}px`);
    root.style.setProperty("--gy", `${last.clientY - rootRect.top}px`);

    const target = last.target as Element | null;
    const card = target?.closest<HTMLElement>(CARD_SELECTOR) ?? null;
    if (active && active !== card) reset(active);
    active = card;
    if (!card) return;

    const rect = card.getBoundingClientRect();
    const x = last.clientX - rect.left;
    const y = last.clientY - rect.top;
    card.style.setProperty("--mx", `${x}px`);
    card.style.setProperty("--my", `${y}px`);

    if (card.matches(".dx-invoices")) return;
    const max = card.matches(".ov-revenue") ? 5 : 2;
    card.style.setProperty("--rx", `${(x / rect.width - 0.5) * max}deg`);
    card.style.setProperty("--ry", `${-(y / rect.height - 0.5) * max}deg`);
  };

  const onMove = (event: PointerEvent) => {
    last = event;
    if (!raf) raf = requestAnimationFrame(frame);
  };
  const onLeave = () => {
    if (active) reset(active);
    active = null;
  };

  root.addEventListener("pointermove", onMove, { passive: true });
  root.addEventListener("pointerleave", onLeave);
  return () => {
    root.removeEventListener("pointermove", onMove);
    root.removeEventListener("pointerleave", onLeave);
    if (raf) cancelAnimationFrame(raf);
    if (active) reset(active);
  };
}

function findNumberNode(el: Element): Text | null {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    if (/\d/.test(node.nodeValue ?? "")) return node as Text;
    node = walker.nextNode();
  }
  return null;
}

function countUp(root: HTMLElement): () => void {
  const originals: Array<{ node: Text; text: string }> = [];
  const frames: number[] = [];
  const duration = 1300;

  const start = window.setTimeout(() => {
    root.querySelectorAll(COUNT_SELECTOR).forEach((el, index) => {
      const node = findNumberNode(el);
      if (!node) return;
      const text = node.nodeValue ?? "";
      const match = text.match(/\d[\d,]*\.?\d*/);
      if (!match) return;
      const raw = match[0];
      const target = Number(raw.replace(/,/g, ""));
      if (!Number.isFinite(target) || target === 0) return;
      const decimals = raw.includes(".")
        ? raw.length - raw.indexOf(".") - 1
        : 0;
      const grouped = raw.includes(",");
      const before = text.slice(0, match.index);
      const after = text.slice((match.index ?? 0) + raw.length);
      originals.push({ node, text });

      const format = (value: number) =>
        grouped
          ? value.toLocaleString("en-IN", {
              minimumFractionDigits: decimals,
              maximumFractionDigits: decimals,
            })
          : value.toFixed(decimals);

      const begin = performance.now() + index * 60;
      const tick = (now: number) => {
        const progress = Math.min(1, Math.max(0, (now - begin) / duration));
        const eased = 1 - Math.pow(1 - progress, 4);
        node.nodeValue =
          progress >= 1 ? text : `${before}${format(target * eased)}${after}`;
        if (progress < 1) frames.push(requestAnimationFrame(tick));
      };
      frames.push(requestAnimationFrame(tick));
    });
  }, 650);

  return () => {
    window.clearTimeout(start);
    frames.forEach(cancelAnimationFrame);
    originals.forEach(({ node, text }) => {
      node.nodeValue = text;
    });
  };
}

export function useDashboardFx<T extends HTMLElement>() {
  const ref = useRef<T>(null);

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    if (typeof window.matchMedia !== "function") return;
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const finePointer = window.matchMedia(
      "(hover: hover) and (pointer: fine)",
    ).matches;
    if (reduce) return;

    const cleanups = [countUp(root)];
    if (finePointer) cleanups.push(pointerFx(root));
    return () => cleanups.forEach((cleanup) => cleanup());
  }, []);

  return ref;
}
