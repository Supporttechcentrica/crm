# Finance prototype walkthrough and sign-off

Use the same company, accounting period, and sample dataset for the invoice
builder, receipt allocation, and dashboards. Record discrepancies before
sign-off; do not enter production customer or financial data in these
prototypes.

| Walkthrough        | Finance question to answer                                                                                                    | Evidence / issue | Decision / finance sign-off |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ---------------- | --------------------------- |
| Invoice identity   | Are customer, GSTIN, invoice date, due date, reference, and sample/server-assigned invoice numbering requirements complete?   |                  |                             |
| Required fields    | Are customer, invoice date, due date, item description, HSN/SAC, quantity, rate, discount, and tax-rate requirements correct? |                  |                             |
| Invoice values     | Do taxable value, discount, CGST/SGST or IGST, and grand total reconcile to the source invoice?                               |                  |                             |
| Tax labels         | Does the supplier GSTIN state prefix determine the supplier state, and are CGST + SGST versus IGST labels clear and correct?  |                  |                             |
| Invoice rounding   | Approve the line-tax half-up-to-paise rule and nearest-rupee invoice total; how should one-paise differences be handled?      |                  |                             |
| Due-date rules     | Is a due date on the invoice date allowed, and must a due date before the invoice date be blocked?                            |                  |                             |
| Invoice validation | Are blank, malformed, zero, and negative amounts blocked with a useful validation message?                                    |                  |                             |
| Invoice workflow   | Are Draft, Issued, and Cancelled the only document states, and is maker-checker approval explicitly unresolved?               |                  |                             |
| Issue numbering    | Is the invoice number assigned only by the server on issue, and what numbering/locking rules must apply?                      |                  |                             |
| Receipt matching   | Can the reviewer identify the bank receipt, payer, value date, and unapplied balance without ambiguity?                       |                  |                             |
| Receipt allocation | Does the allocation total reconcile exactly to the receipt, and is any over-allocation blocked?                               |                  |                             |
| Partial payment    | Can a receipt be split across invoices while each invoice retains the correct remaining balance?                              |                  |                             |
| Unapplied cash     | Is the remaining receipt balance visible and distinguishable from an allocation error?                                        |                  |                             |
| Dashboard period   | Do the selected period, company, timezone, and comparison period match the finance close convention?                          |                  |                             |
| Receivables        | Do ageing buckets reconcile to the invoice ledger, including credit notes and disputed balances?                              |                  |                             |
| Collections        | Does the collections percentage use the approved denominator and exclude reversals or duplicate receipts?                     |                  |                             |
| GST compliance     | Do return counts and due dates agree with the GST calendar and the selected registration?                                     |                  |                             |
| Dashboard states   | Are loading, no-activity, and service-error states distinguishable, and can a reviewer recover from an error?                 |                  |                             |
| Company isolation  | After switching companies, are every visible amount, invoice, receipt, and dashboard metric scoped to the selected company?   |                  |                             |
| Accessibility      | Can Finance complete the walkthrough using keyboard navigation, visible focus, and screen-reader labels?                      |                  |                             |

Prototype walkthrough sign-off:

- Finance reviewer: ______________________________
- Company and period: ____________________________
- Date: _________________________________________
- Open issues / release blockers: _________________
