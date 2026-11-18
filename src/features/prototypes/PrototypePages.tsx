import { useState } from "react";
import {
  addMoney,
  formatIndianRupees,
  roundMoney,
} from "../../shared/lib/money";
import {
  getReceiptAllocationSummary,
  validateInvoiceAmount,
} from "./prototypeValidation";

export function InvoicePrototypePage() {
  const [amount, setAmount] = useState("");
  const [error, setError] = useState("");
  const [lineAmounts, setLineAmounts] = useState<string[]>([]);

  const addLine = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationError = validateInvoiceAmount(amount);
    if (validationError) {
      setError(validationError);
      return;
    }
    setLineAmounts((items) => [...items, roundMoney(amount)]);
    setAmount("");
    setError("");
  };

  return (
    <section className="panel">
      <h2>Invoice prototype</h2>
      <form className="prototype-form" onSubmit={addLine}>
        <label htmlFor="invoice-line-amount">Line amount (₹)</label>
        <input
          id="invoice-line-amount"
          inputMode="decimal"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
        {error ? <p role="alert">{error}</p> : null}
        <button type="submit" className="primary-button">
          Add invoice line
        </button>
      </form>
      <p>
        Invoice total:{" "}
        <strong>{formatIndianRupees(addMoney(...lineAmounts))}</strong>
      </p>
      <table>
        <thead>
          <tr>
            <th>Invoice</th>
            <th>Customer</th>
            <th>Value</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>INV-2048</td>
            <td>Saarvika Traders</td>
            <td>₹ 1,12,500</td>
            <td>Awaiting approval</td>
          </tr>
          <tr>
            <td>INV-2052</td>
            <td>North Gate Retail</td>
            <td>₹ 96,600</td>
            <td>Approved</td>
          </tr>
          <tr>
            <td>INV-2059</td>
            <td>Mosaic Labs</td>
            <td>₹ 42,800</td>
            <td>Draft</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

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
      <h2>Receipt allocation</h2>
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
      <h2>Executive dashboard</h2>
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
