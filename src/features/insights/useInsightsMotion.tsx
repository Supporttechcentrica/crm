/* eslint-disable react-refresh/only-export-components -- Hooks and their provider share one motion context. */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

type RevealHandler = () => void;
type RegisterReveal = (
  element: Element | null,
  onReveal?: RevealHandler,
) => void;

type InsightsMotionContextValue = {
  registerReveal: RegisterReveal;
  heroNumbersReady: boolean;
};

const InsightsMotionContext = createContext<InsightsMotionContextValue | null>(
  null,
);

export function prefersReducedInsightsMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function readMotionValue(element: Element, token: string): string {
  const page = element.closest(".ins-page") ?? element;
  return getComputedStyle(page).getPropertyValue(token).trim();
}

function readMotionDuration(element: Element, token: string): number {
  const value = Number.parseFloat(readMotionValue(element, token));
  return Number.isFinite(value) ? value : 0;
}

function play(
  element: Element | null,
  keyframes: Keyframe[],
  duration: number,
  delay: number,
  easing: string,
): Animation | undefined {
  if (!element || typeof element.animate !== "function") return undefined;
  const animation = element.animate(keyframes, {
    duration,
    delay,
    easing,
    fill: "both",
  });
  animation.onfinish = () => animation.cancel();
  return animation;
}

// The readout sequence directs attention from the mode to evidence and movement.
function playHeroEntrance(root: HTMLElement): {
  animations: Animation[];
  numbersDelay: number;
} {
  const fast = readMotionDuration(root, "--ins-dur-fast");
  const base = readMotionDuration(root, "--ins-dur-base");
  const stagger = readMotionDuration(root, "--ins-stagger-hero");
  const easing = readMotionValue(root, "--ins-ease-out");
  const spring = readMotionValue(root, "--ins-ease-spring");
  const animations: Animation[] = [];
  const add = (animation?: Animation) => {
    if (animation) animations.push(animation);
  };
  const readout = root.querySelector(".ins-readout");

  add(
    play(
      readout?.querySelector(".ins-mode") ?? null,
      [
        { opacity: 0, transform: "translateY(5px)" },
        { opacity: 1, transform: "translateY(0)" },
      ],
      fast,
      0,
      easing,
    ),
  );

  const headlineLines = Array.from(
    readout?.querySelectorAll("[data-ins-hero-line]") ?? [],
  );
  headlineLines.forEach((line, index) => {
    add(
      play(
        line,
        [
          { opacity: 0, transform: "translateY(105%)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        base,
        fast + index * stagger,
        easing,
      ),
    );
  });

  const evidenceRows = Array.from(
    readout?.querySelectorAll("[data-ins-hero-evidence]") ?? [],
  );
  const evidenceDelay = fast + headlineLines.length * stagger + base;
  evidenceRows.forEach((row, index) => {
    add(
      play(
        row,
        [
          { opacity: 0, transform: "translateY(6px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        fast,
        evidenceDelay + index * stagger,
        easing,
      ),
    );
  });

  const numbersDelay =
    evidenceRows.length > 0
      ? evidenceDelay + (evidenceRows.length - 1) * stagger + fast
      : evidenceDelay;
  const bars = Array.from(readout?.querySelectorAll(".ins-diverge-bar") ?? []);
  bars.forEach((bar) => {
    const finalTransform = getComputedStyle(bar).transform;
    add(
      play(
        bar,
        [{ transform: "scaleX(0)" }, { transform: finalTransform }],
        base,
        numbersDelay,
        spring,
      ),
    );
  });

  return { animations, numbersDelay };
}

export function InsightsMotionProvider({
  rootRef,
  children,
}: {
  rootRef: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const [heroNumbersReady, setHeroNumbersReady] = useState(
    prefersReducedInsightsMotion,
  );
  const pending = useRef(new Map<Element, RevealHandler>());
  const observer = useRef<IntersectionObserver | null>(null);

  const registerReveal = useCallback<RegisterReveal>((element, onReveal) => {
    if (!element) return;
    if (!onReveal) {
      pending.current.delete(element);
      observer.current?.unobserve(element);
      return;
    }
    pending.current.set(element, onReveal);
    observer.current?.observe(element);
  }, []);
  const contextValue = useMemo(
    () => ({ registerReveal, heroNumbersReady }),
    [registerReveal, heroNumbersReady],
  );

  useEffect(() => {
    const root = rootRef.current;
    if (!root || prefersReducedInsightsMotion()) return undefined;

    const { animations, numbersDelay } = playHeroEntrance(root);
    const heroTimer = window.setTimeout(
      () => setHeroNumbersReady(true),
      numbersDelay,
    );

    const timers: number[] = [];
    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting || entry.intersectionRatio < 0.25) return;
            const element = entry.target;
            element.setAttribute("data-ins-visible", "true");
            pending.current.get(element)?.();
            intersectionObserver?.unobserve(element);
            timers.push(
              window.setTimeout(
                () => {
                  element.removeAttribute("data-ins-visible");
                },
                readMotionDuration(root, "--ins-dur-slow") +
                  readMotionDuration(root, "--ins-dur-fast") +
                  readMotionDuration(root, "--ins-dur-base"),
              ),
            );
          });
        },
        { threshold: 0.25 },
      );
    }
    const activeObserver = intersectionObserver;
    observer.current = activeObserver;

    if (activeObserver) {
      pending.current.forEach((_, element) => activeObserver.observe(element));
      root.querySelectorAll(".ins-finding").forEach((element) => {
        pending.current.set(element, () => undefined);
        activeObserver.observe(element);
      });

      const mutationObserver =
        typeof MutationObserver === "undefined"
          ? null
          : new MutationObserver((records) => {
              records.forEach((record) => {
                record.addedNodes.forEach((node) => {
                  if (!(node instanceof Element)) return;
                  const findings = [
                    ...(node.matches(".ins-finding") ? [node] : []),
                    ...node.querySelectorAll(".ins-finding"),
                  ];
                  findings.forEach((finding) => {
                    pending.current.set(finding, () => undefined);
                    activeObserver.observe(finding);
                  });
                });
              });
            });
      mutationObserver?.observe(root, { childList: true, subtree: true });

      const onVisibilityChange = () => {
        root.setAttribute("data-ins-document-hidden", String(document.hidden));
      };
      onVisibilityChange();
      document.addEventListener("visibilitychange", onVisibilityChange);

      return () => {
        window.clearTimeout(heroTimer);
        timers.forEach(window.clearTimeout);
        animations.forEach((animation) => animation.cancel());
        mutationObserver?.disconnect();
        document.removeEventListener("visibilitychange", onVisibilityChange);
        activeObserver.disconnect();
        observer.current = null;
      };
    }

    return () => {
      window.clearTimeout(heroTimer);
      animations.forEach((animation) => animation.cancel());
    };
  }, [rootRef]);

  return (
    <InsightsMotionContext.Provider value={contextValue}>
      {children}
    </InsightsMotionContext.Provider>
  );
}

export function useInsightsReveal<T extends Element>() {
  const motion = useContext(InsightsMotionContext);
  const [visible, setVisible] = useState(false);
  const element = useRef<T | null>(null);
  const reveal = useCallback(() => setVisible(true), []);
  const ref = useCallback(
    (node: T | null) => {
      if (element.current && motion) {
        motion.registerReveal(element.current, undefined);
      }
      element.current = node;
      if (node && motion) motion.registerReveal(node, reveal);
    },
    [motion, reveal],
  );

  return { ref, visible };
}

export function useHeroNumbersReady(): boolean {
  return useContext(InsightsMotionContext)?.heroNumbersReady ?? false;
}

export function useDrawSvgPath(
  pathRef: RefObject<SVGPathElement | null>,
  visible: boolean,
): void {
  const hasDrawn = useRef(false);
  // Drawing the sales path makes the chart's primary trend legible first.
  useEffect(() => {
    const path = pathRef.current;
    if (!visible || !path || hasDrawn.current || prefersReducedInsightsMotion())
      return;
    hasDrawn.current = true;
    const length = path.getTotalLength();
    if (!Number.isFinite(length) || length <= 0) return;
    const duration = readMotionDuration(path, "--ins-dur-slow");
    const easing = readMotionValue(path, "--ins-ease-out");
    const animation = play(
      path,
      [
        {
          strokeDasharray: String(length),
          strokeDashoffset: String(length),
        },
        { strokeDasharray: String(length), strokeDashoffset: "0" },
      ],
      duration,
      0,
      easing,
    );
    animation?.addEventListener("finish", () => animation.cancel(), {
      once: true,
    });
  }, [pathRef, visible]);
}

export function useCountUp<T extends Element>(
  valueRef: RefObject<T | null>,
  target: number,
  active: boolean,
  format: (value: number) => string,
  initialDelay = 0,
): void {
  const lastValue = useRef(target);
  const hasAnimated = useRef(false);

  // Count-up motion connects a refreshed value to its previous reading.
  useEffect(() => {
    const element = valueRef.current;
    if (!element) return undefined;
    if (!active) {
      lastValue.current = target;
      element.textContent = format(target);
      return undefined;
    }
    if (prefersReducedInsightsMotion()) {
      lastValue.current = target;
      hasAnimated.current = true;
      element.textContent = format(target);
      return undefined;
    }

    const from = hasAnimated.current ? lastValue.current : 0;
    const page = element.closest(".ins-page") ?? element;
    const duration = readMotionDuration(page, "--ins-dur-base");
    let currentValue = from;
    let startTime: number | undefined;
    let requestId = 0;
    hasAnimated.current = true;

    if (from === target) {
      element.textContent = format(target);
      lastValue.current = target;
      return undefined;
    }

    element.textContent = format(from);
    const tick = (time: number) => {
      if (startTime === undefined) startTime = time;
      const elapsed = time - startTime;
      if (elapsed < initialDelay) {
        requestId = requestAnimationFrame(tick);
        return;
      }
      const progress = Math.min(1, (elapsed - initialDelay) / duration);
      const eased = 1 - (1 - progress) ** 3;
      currentValue = from + (target - from) * eased;
      element.textContent = format(currentValue);
      lastValue.current = currentValue;
      if (progress < 1) requestId = requestAnimationFrame(tick);
    };
    requestId = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(requestId);
  }, [active, format, initialDelay, target, valueRef]);
}

export function CountUp({
  value,
  prefix = "",
  suffix = "",
  digits = 1,
  active,
  initialDelay = 0,
}: {
  value: number;
  prefix?: string;
  suffix?: string;
  digits?: number;
  active: boolean;
  initialDelay?: number;
}) {
  const visual = useRef<HTMLSpanElement | null>(null);
  const format = useCallback(
    (current: number) =>
      `${prefix}${Math.abs(current).toFixed(digits)}${suffix}`,
    [digits, prefix, suffix],
  );
  useCountUp(visual, value, active, format, initialDelay);
  const finalText = format(value);

  return (
    <>
      <span className="ins-count-up" aria-hidden="true" ref={visual}>
        {finalText}
      </span>
      <span className="sr-only">{finalText}</span>
    </>
  );
}
