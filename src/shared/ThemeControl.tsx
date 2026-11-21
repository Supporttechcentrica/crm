import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTheme, type ThemeChoice } from "./theme";

const choices: Array<{
  value: ThemeChoice;
  label: string;
  icon: string;
}> = [
  { value: "light", label: "Light", icon: "☀" },
  { value: "dark", label: "Dark", icon: "☾" },
  { value: "system", label: "System", icon: "▣" },
];

export function ThemeControl({ compact = false }: { compact?: boolean }) {
  const { choice, setChoice } = useTheme();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const current = choices.find((item) => item.value === choice) ?? choices[2];

  const close = (restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) buttonRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const activeIndex = choices.findIndex((item) => item.value === choice);
    itemRefs.current[Math.max(0, activeIndex)]?.focus();
  }, [open, choice]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = itemRefs.current.findIndex(
      (item) => item === document.activeElement,
    );
    let nextIndex: number | undefined;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % choices.length;
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + choices.length) % choices.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = choices.length - 1;
    } else if (event.key === "Escape") {
      event.preventDefault();
      close(true);
      return;
    } else if (event.key === "Tab") {
      close();
      return;
    }
    if (nextIndex !== undefined) {
      event.preventDefault();
      itemRefs.current[nextIndex]?.focus();
    }
  };

  const toggleOpen = () => setOpen((value) => !value);

  return (
    <div className={`theme-control${compact ? " compact" : ""}`} ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="theme-button"
        aria-label={`Theme: ${current.label}`}
        title={`Theme: ${current.label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggleOpen}
        onKeyDown={(event) => {
          if (
            event.key === "ArrowDown" ||
            event.key === "Enter" ||
            event.key === " "
          ) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span aria-hidden="true" className="theme-icon">
          {current.icon}
        </span>
      </button>
      {open ? (
        <div
          className="theme-menu"
          role="menu"
          aria-label="Theme"
          onKeyDown={onMenuKeyDown}
        >
          {choices.map((item, index) => (
            <button
              key={item.value}
              ref={(element) => {
                itemRefs.current[index] = element;
              }}
              type="button"
              role="menuitemradio"
              aria-checked={choice === item.value}
              className="theme-menu-item"
              onClick={() => {
                setChoice(item.value);
                close(true);
              }}
            >
              <span aria-hidden="true" className="theme-menu-icon">
                {item.icon}
              </span>
              <span>{item.label}</span>
              {choice === item.value ? (
                <span aria-hidden="true" className="theme-check">
                  ✓
                </span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
