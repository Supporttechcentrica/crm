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
  return (
    <div className="page-content">
      <header className="page-header">
        <div>
          <h1>Design system</h1>
          <p>
            Compact finance-workspace foundations. Theme follows the operating
            system preference.
          </p>
        </div>
      </header>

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
              <span className="status-chip info">● Issued</span>
              <span className="status-chip">Cancelled</span>
            </div>
          </div>
          <div className="notice-box" role="status">
            Prototype: sample data only. Nothing here is saved, posted or sent.
          </div>
        </div>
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
        </ul>
      </section>
    </div>
  );
}
