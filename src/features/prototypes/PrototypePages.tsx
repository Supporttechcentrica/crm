import { useState } from "react";
import { getReceiptAllocationSummary } from "./prototypeValidation";
import { formatIndianRupees } from "../../shared/lib/money";

export function ReceiptPrototypePage() {
  const receiptAmount = "84200.00";
  const [allocations, setAllocations] = useState([
    "42000.00",
    "29000.00",
    "13200.00",
  ]);
  const summary = getReceiptAllocationSummary(receiptAmount, allocations);

  return (
    <section className="panel">
      <h2>Sample receipt allocation</h2>
      <p>Receipt amount: {formatIndianRupees(receiptAmount)}</p>
      <div className="receipt-layout">
        {allocations.map((amount, index) => (
          <label key={index} htmlFor={`receipt-allocation-${index + 1}`}>
            Invoice {2048 + index} allocation (₹)
            <input
              id={`receipt-allocation-${index + 1}`}
              inputMode="decimal"
              value={amount}
              onChange={(event) =>
                setAllocations((current) =>
                  current.map((value, row) =>
                    row === index ? event.target.value : value,
                  ),
                )
              }
            />
          </label>
        ))}
      </div>
      <p>
        Allocation total: <strong>{formatIndianRupees(summary.total)}</strong>
      </p>
      {summary.error ? <p role="alert">{summary.error}</p> : null}
    </section>
  );
}

export function ExecutiveDashboardPage() {
  return (
    <section className="panel">
      <h2>Executive summary preview</h2>
      <div className="executive-grid">
        <div className="mini-card">
          <span>Gross revenue</span>
          <strong>₹ 48.8L</strong>
        </div>
        <div className="mini-card">
          <span>Collections</span>
          <strong>92.4%</strong>
        </div>
        <div className="mini-card">
          <span>GST compliance</span>
          <strong>98.2%</strong>
        </div>
      </div>
    </section>
  );
}
