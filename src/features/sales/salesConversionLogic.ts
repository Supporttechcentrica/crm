import type { SalesDocument } from "./salesDataSource";
import { allowedConversionTargets } from "./salesLogic";

export function validSalesConversionTargets(
  document: Pick<SalesDocument, "document_type" | "status">,
  canManage: boolean,
): string[] {
  if (!canManage || document.status !== "issued") return [];
  return allowedConversionTargets(document.document_type).filter(
    (target) => target !== "sales_return",
  );
}

function quantityUnits(value: string): bigint | null {
  if (!/^\d+(?:\.\d{1,3})?$/.test(value)) return null;
  const [whole = "0", fraction = ""] = value.split(".");
  return BigInt(whole) * 1000n + BigInt(fraction.padEnd(3, "0"));
}

export function validConversionQuantity(
  value: string,
  maximum: string,
): boolean {
  const amount = quantityUnits(value);
  const limit = quantityUnits(maximum);
  return amount !== null && limit !== null && amount > 0n && amount <= limit;
}

export function conversionSourceQuantity(
  line: NonNullable<SalesDocument["lines"]>[number],
): string {
  return (
    line.remaining_quantity ?? line.returnable_quantity ?? line.quantity ?? "0"
  );
}

export function buildConversionPayload({
  target,
  documentDate,
  dueDate,
  reference,
  notes,
  source,
  selectedQuantities,
  chooseLines,
}: {
  target: string;
  documentDate: string;
  dueDate: string;
  reference: string;
  notes: string;
  source: SalesDocument;
  selectedQuantities: Record<string, string>;
  chooseLines: boolean;
}): Record<string, unknown> {
  const partial = target === "sales_return" || target === "sales_credit_note";
  const lines = (source.lines ?? [])
    .map((line, index) => {
      const key = line.id ?? String(index);
      const quantity = selectedQuantities[key] ?? "0";
      if (partial) {
        return {
          key,
          maximum: conversionSourceQuantity(line),
          payload: { variant_id: line.variant_id, quantity },
        };
      }
      if (!line.variant_id) {
        return {
          key,
          maximum: line.quantity ?? "0",
          payload: {
            item_name:
              line.item_name ?? line.variant?.name ?? line.description ?? "",
            hsn_sac_code: line.hsn_sac_code ?? undefined,
            quantity,
            unit_price: line.unit_price,
            tax_inclusive: line.tax_inclusive,
            description: line.item_name
              ? (line.description ?? undefined)
              : undefined,
            discount_percent: line.discount_percent,
            tax_rate_id: line.tax_rate_id,
            cess_rate_id: line.cess_rate_id,
          },
        };
      }
      return {
        key,
        maximum: line.quantity ?? "0",
        payload: {
          variant_id: line.variant_id,
          quantity,
          unit_price: line.unit_price,
          description: line.description ?? undefined,
          discount_percent: line.discount_percent,
          tax_rate_id: line.tax_rate_id,
          cess_rate_id: line.cess_rate_id,
        },
      };
    })
    .filter(
      (line) =>
        !chooseLines ||
        validConversionQuantity(
          selectedQuantities[line.key] ?? "0",
          line.maximum,
        ),
    )
    .map((line) => line.payload);

  const payload: Record<string, unknown> = {
    document_type: target,
    document_date: documentDate,
  };
  if (!partial && dueDate) payload.due_date = dueDate;
  if (!partial && reference) payload.reference = reference;
  if (!partial && notes) payload.notes = notes;
  if (partial || chooseLines) payload.lines = lines;
  return payload;
}
