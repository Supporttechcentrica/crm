import "../styles/financeTables.css";

type Props = {
  page: number;
  pageSize: number;
  pageSizes?: number[];
  itemCount: number;
  itemLabel: string;
  itemLabelSingular?: string;
  canPrevious: boolean;
  canNext: boolean;
  onPageSizeChange: (pageSize: number) => void;
  onPrevious: () => void;
  onNext: () => void;
};

const defaultPageSizes = [10, 25, 50];

export function FinancePagination({
  page,
  pageSize,
  pageSizes = defaultPageSizes,
  itemCount,
  itemLabel,
  itemLabelSingular,
  canPrevious,
  canNext,
  onPageSizeChange,
  onPrevious,
  onNext,
}: Props) {
  const label = itemCount === 1 ? (itemLabelSingular ?? itemLabel) : itemLabel;

  return (
    <nav className="finance-pagination" aria-label="Table pagination">
      <p className="finance-pagination-summary" aria-live="polite">
        Page {page} · {itemCount} {label}
      </p>
      <label className="finance-pagination-size">
        <span>Rows Per Page</span>
        <select
          className="finance-control"
          aria-label="Rows per page"
          value={pageSize}
          onChange={(event) => onPageSizeChange(Number(event.target.value))}
        >
          {pageSizes.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
      </label>
      <div className="finance-page-controls">
        <button
          type="button"
          className="secondary-button"
          disabled={!canPrevious}
          onClick={onPrevious}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M19 12H5m0 0 6 6m-6-6 6-6" />
          </svg>
          Previous
        </button>
        <button
          type="button"
          className="secondary-button"
          disabled={!canNext}
          onClick={onNext}
        >
          Next
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M5 12h14m0 0-6-6m6 6-6 6" />
          </svg>
        </button>
      </div>
    </nav>
  );
}
