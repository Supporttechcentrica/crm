# ADR 0005: Monetary arithmetic

- Status: Accepted for prototypes; accounting rule pending Finance approval
- Date: 2026-11-16

## Context

Invoice and receipt calculations must not accumulate binary floating-point
errors.

## Decision

Parse decimal strings to integer paise, perform addition with `bigint`, and
round half-up to two decimal places. Do not use JavaScript floating-point
addition for financial totals.

## Consequences

The implementation prevents floating-point drift, but the selected rounding
rule is not yet a signed-off accounting policy. See `[TBC: CA]` in
`docs/open-values.md`; do not enable production posting until Finance approves
line-level and document-level rounding.
