import { useState } from "react";
import { DashboardStateControl } from "../shell/DashboardPage";
import { TechnicalDetails } from "../system/SystemScreens";
import "./design.css";

const neutralTokens = [
  ["Neutral 0", "#FFFFFF"],
  ["Neutral 25", "#FAFBFC"],
  ["Neutral 50", "#F5F7FA"],
  ["Neutral 100", "#EEF1F5"],
  ["Neutral 200", "#E2E7EE"],
  ["Neutral 300", "#CBD3DE"],
  ["Neutral 400", "#9AA5B5"],
  ["Neutral 500", "#6B7789"],
  ["Neutral 600", "#4B5666"],
  ["Neutral 700", "#343D4B"],
  ["Neutral 800", "#1F2733"],
  ["Neutral 900", "#121821"],
];

const accentTokens = [
  ["Accent 50", "#EEF2FF"],
  ["Accent 100", "#E0E7FF"],
  ["Accent 500", "#4F63E0"],
  ["Accent 600", "#3B4FD6"],
  ["Accent 700", "#2F3FB3"],
];

export function DesignPage() {
  const [density, setDensity] = useState<"comfortable" | "compact">(
    "comfortable",
  );
  const [state, setState] = useState<"ready" | "loading" | "empty" | "error">(
    "ready",
  );

  return (
    <div className="page-content design-gallery">
      <section className="panel" aria-labelledby="tokens-heading">
        <h2 id="tokens-heading">Color tokens</h2>
        <p className="muted">
          Light and dark surfaces use the same semantic roles. Contrast is
          checked in both themes during production builds.
        </p>
        <h3>Neutral scale</h3>
        <div className="token-grid">
          {neutralTokens.map(([label, value]) => (
            <div className="token-swatch" key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
              <span
                aria-hidden="true"
                className="token-color"
                style={{ backgroundColor: value }}
              />
            </div>
          ))}
        </div>
        <h3>Accent scale</h3>
        <div className="token-grid">
          {accentTokens.map(([label, value]) => (
            <div className="token-swatch" key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
              <span
                aria-hidden="true"
                className="token-color"
                style={{ backgroundColor: value }}
              />
            </div>
          ))}
        </div>
      </section>

      <section className="panel" aria-labelledby="semantic-tokens-heading">
        <h2 id="semantic-tokens-heading">Semantic tokens by theme</h2>
        <div className="design-theme-grid">
          <section
            className="design-theme-sample light"
            aria-label="Light theme sample"
          >
            <h3>Light theme</h3>
            <p>Canvas, surface, text, muted text, and border roles.</p>
            <button type="button" className="primary-button">
              Primary action
            </button>
            <span className="status-chip info">● Issued</span>
          </section>
          <section
            className="design-theme-sample dark"
            aria-label="Dark theme sample"
          >
            <h3>Dark theme</h3>
            <p>Canvas, surface, text, muted text, and border roles.</p>
            <button type="button" className="primary-button">
              Primary action
            </button>
            <span className="status-chip info">● Issued</span>
          </section>
        </div>
      </section>

      <section className="panel" aria-labelledby="components-heading">
        <h2 id="components-heading">Core components and states</h2>
        <div className="design-actions">
          <button type="button" className="primary-button">
            Primary action
          </button>
          <button type="button" className="secondary-button">
            Secondary
          </button>
          <button type="button" className="ghost-button">
            Ghost
          </button>
          <button type="button" className="danger-button">
            Destructive
          </button>
          <button type="button" className="primary-button" disabled>
            Disabled
          </button>
        </div>

        <div className="design-component-grid">
          <div className="input-demo">
            <label>
              <span>GSTIN</span>
              <input value="27SAMPLE0000A1Z5" readOnly />
            </label>
          </div>
          <div>
            <p className="section-label">Document statuses</p>
            <div className="design-actions">
              <span className="status-chip">Draft</span>
              <span className="status-chip info">
                <span aria-hidden="true">●</span> Issued
              </span>
              <span className="status-chip">Cancelled</span>
            </div>
          </div>
          <div className="design-notices">
            <div className="notice-box" role="status">
              Prototype: sample data only. Nothing is submitted.
            </div>
            <div className="error-box" role="alert">
              Example error state with a clear recovery action.
              <button type="button" className="secondary-button">
                Retry
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="density-heading">
        <h2 id="density-heading">Density modes</h2>
        <div className="design-actions" role="group" aria-label="Density mode">
          {(["comfortable", "compact"] as const).map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={density === value}
              className={
                density === value ? "primary-button" : "secondary-button"
              }
              onClick={() => setDensity(value)}
            >
              {value === "comfortable" ? "Comfortable" : "Compact"}
            </button>
          ))}
        </div>
        <div className={`design-density-sample ${density}`}>
          <div className="design-density-row">
            <span>Sample customer A</span>
            <strong>Invoice SAMPLE-2048</strong>
            <span className="status-chip info">Issued</span>
          </div>
          <div className="design-density-row">
            <span>Sample customer B</span>
            <strong>Invoice SAMPLE-2049</strong>
            <span className="status-chip">Draft</span>
          </div>
        </div>
      </section>

      <section className="panel" aria-labelledby="states-heading">
        <h2 id="states-heading">
          Loading, empty, error, and technical detail states
        </h2>
        <DashboardStateControl
          state={state}
          onChange={setState}
          label="Design gallery state"
        />
        <div className="design-state-preview">
          {state === "loading" ? (
            <div className="widget-skeleton" role="status" aria-busy="true">
              <span className="loading-skeleton" />
              <span className="loading-skeleton" />
            </div>
          ) : state === "empty" ? (
            <p className="widget-empty" role="status">
              No sample data is available.
            </p>
          ) : state === "error" ? (
            <div className="widget-error">
              <p role="alert">This example could not be loaded.</p>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setState("ready")}
              >
                Retry
              </button>
            </div>
          ) : (
            <p className="notice-box" role="status">
              Sample content is ready.
            </p>
          )}
        </div>
        <TechnicalDetails requestId="SAMPLE-REQUEST-DESIGN" />
      </section>

      <section className="panel" aria-labelledby="accessibility-heading">
        <h2 id="accessibility-heading">Accessibility and responsive rules</h2>
        <ul className="design-rule-list">
          <li>
            Visible 2px focus ring with offset on keyboard-operable controls.
          </li>
          <li>Semantic status text and icons; color is not the only signal.</li>
          <li>Reduced-motion preferences are respected.</li>
          <li>Tables scroll within their own container on narrow screens.</li>
          <li>
            System theme contrast pairs are build-checked against WCAG AA text
            contrast.
          </li>
          <li>Focus indication uses a 2px accent ring with a 2px offset.</li>
          <li>Interactive controls remain usable at 360px and at 1024px.</li>
        </ul>
      </section>

      <section className="panel" aria-labelledby="contrast-results-heading">
        <h2 id="contrast-results-heading">Contrast-check results</h2>
        <p>
          The latest production build passed all 20 declared text/background
          pairs in light and dark themes. The lowest measured contrast was
          5.98:1. The build gate runs <code>scripts/check-contrast.mjs</code>.
        </p>
      </section>
    </div>
  );
}
