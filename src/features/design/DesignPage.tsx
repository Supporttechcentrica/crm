export function DesignPage() {
  return (
    <section className="panel">
      <h2>Design tokens and core components</h2>
      <div className="token-grid">
        <div className="token-swatch primary-swatch">
          <span>Primary</span>
          <strong>#0f766e</strong>
        </div>
        <div className="token-swatch neutral-swatch">
          <span>Neutral</span>
          <strong>#0f172a</strong>
        </div>
        <div className="token-swatch accent-swatch">
          <span>Accent</span>
          <strong>#14b8a6</strong>
        </div>
      </div>

      <div className="design-actions">
        <button type="button" className="primary-button">
          Primary button
        </button>
        <button type="button" className="ghost-button">
          Secondary button
        </button>
      </div>

      <div className="input-demo">
        <label>
          <span>Input label</span>
          <input value="Sample data" readOnly />
        </label>
      </div>
    </section>
  );
}
