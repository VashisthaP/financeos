import { z } from "zod";

export const invoiceFields = z
  .object({
    invoiceNumber: z.string().trim().min(1).max(100),
    vendorName: z.string().trim().min(1).max(200),
    amount: z
      .number()
      .positive()
      .max(1e9)
      .refine(
        (n) => Math.abs(n * 100 - Math.round(n * 100)) < 0.00001,
        "Use at most two decimal places",
      ),
    poNumber: z.string().trim().max(100).nullable().optional(),
  })
  .strict();

export type InvoiceFields = z.infer<typeof invoiceFields>;

export function suggestInvoiceFields(text: string): Partial<InvoiceFields> {
  const invoiceNumber = text.match(
    /(?:invoice\s*(?:number|no\.?|#))\s*[:#]?\s*([\w-]+)/i,
  )?.[1];
  const vendorName = text
    .match(/(?:^|\n)\s*(?:vendor|supplier)(?:\s*name)?\s*:\s*([^\n]+)/i)?.[1]
    ?.trim();
  const poNumber = text.match(/\bPO-\d{4}-\d{3,}\b/i)?.[0]?.toUpperCase();
  const amounts = Array.from(
    text.matchAll(
      /(?:^|\n)\s*(?:grand\s+total|total\s+due|amount\s+due|invoice\s+amount|total)(?:\s*\([A-Z]{3}\))?\s*:?\s*(?:[A-Z]{3}\s*)?\$?\s*(\d+(?:,\d{3})*(?:\.\d{2})?)\s*(?:[A-Z]{3})?\s*(?=\n|$)/gi,
    ),
  ).map((m) => Number(m[1].replaceAll(",", "")));
  const uniqueAmounts = Array.from(new Set(amounts));
  const amount =
    uniqueAmounts.length === 1 && uniqueAmounts[0] > 0
      ? uniqueAmounts[0]
      : undefined;
  return {
    ...(invoiceNumber && { invoiceNumber }),
    ...(vendorName && { vendorName }),
    ...(poNumber && { poNumber }),
    ...(amount !== undefined && { amount }),
  };
}
