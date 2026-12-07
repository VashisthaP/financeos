import { z } from "zod";

const money = (base: z.ZodNumber) =>
  base
    .max(1e9)
    .refine(
      (n) => Math.abs(n * 100 - Math.round(n * 100)) < 0.00001,
      "Use at most two decimal places",
    );

const isoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
  }, "Invalid date");

export const invoiceFields = z
  .object({
    invoiceNumber: z.string().trim().min(1).max(100),
    vendorName: z.string().trim().min(1).max(200),
    amount: money(z.number().positive()),
    poNumber: z.string().trim().max(100).nullable().optional(),
    taxAmount: money(z.number().min(0)).nullable().optional(),
    invoiceDate: isoDate.nullable().optional(),
  })
  .strict();

export type InvoiceFields = z.infer<typeof invoiceFields>;

const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];
const pad = (n: number) => String(n).padStart(2, "0");

// Accepts ISO, DD/MM/YYYY (AU/UK convention) and "12 Mar 2025" / "March 12, 2025".
export function normalizeDate(raw: string): string | undefined {
  const s = raw.trim();
  const month = (name: string) =>
    MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
  let y: number, m: number, d: number;
  let match = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (match) [y, m, d] = [+match[1], +match[2], +match[3]];
  else if ((match = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/)))
    [d, m, y] = [+match[1], +match[2], +match[3]];
  else if (
    (match = s.match(
      /^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9}),?\s+(\d{4})$/,
    ))
  )
    [d, m, y] = [+match[1], month(match[2]), +match[3]];
  else if (
    (match = s.match(
      /^([A-Za-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/,
    ))
  )
    [m, d, y] = [month(match[1]), +match[2], +match[3]];
  else return undefined;
  const iso = `${y}-${pad(m)}-${pad(d)}`;
  return isoDate.safeParse(iso).success ? iso : undefined;
}

const AMOUNT = String.raw`(?:[A-Z]{3}\s*)?[$€£]?\s*(\d+(?:,\d{3})*(?:\.\d{2})?)`;
const DATE_TEXT = String.raw`(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4}|\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]{3,9},?\s+\d{4}|[A-Za-z]{3,9}\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4})`;

export function suggestInvoiceFields(text: string): Partial<InvoiceFields> {
  const invoiceNumber = text.match(
    /(?:invoice\s*(?:number|no\.?|#))\s*[:#]?\s*([\w-]+)/i,
  )?.[1];
  const vendorName = text
    .match(
      /(?:^|\n)\s*(?:vendor|supplier|seller|sold\s+by|bill(?:ed)?\s+from|from)(?:\s*name)?\s*:\s*([^\n]+)/i,
    )?.[1]
    ?.trim();
  const poNumber = (
    text.match(/\bPO-\d{4}-\d{3,}\b/i)?.[0] ??
    text.match(
      /(?:purchase\s+order(?:\s*(?:number|no\.?|#))?|\bPO\s*(?:number|no\.?|#))\s*[:#]?\s*([A-Z0-9][\w-]{3,})/i,
    )?.[1]
  )?.toUpperCase();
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
  const taxes = Array.from(
    text.matchAll(
      new RegExp(
        String.raw`(?:^|\n)\s*(?:total\s+)?(?:gst|vat|sales\s+tax|tax)(?:\s*\([^)\n]*\))?\s*(?:amount)?\s*:?\s*${AMOUNT}\s*(?=\n|$)`,
        "gi",
      ),
    ),
  ).map((m) => Number(m[1].replaceAll(",", "")));
  const uniqueTaxes = Array.from(new Set(taxes));
  const taxAmount = uniqueTaxes.length === 1 ? uniqueTaxes[0] : undefined;
  const rawDate = text.match(
    new RegExp(
      String.raw`(?:invoice\s+date|date\s+of\s+issue|issue\s+date|date)\s*:?\s*${DATE_TEXT}`,
      "i",
    ),
  )?.[1];
  const invoiceDate = rawDate ? normalizeDate(rawDate) : undefined;
  return {
    ...(invoiceNumber && { invoiceNumber }),
    ...(vendorName && { vendorName }),
    ...(poNumber && { poNumber }),
    ...(amount !== undefined && { amount }),
    ...(taxAmount !== undefined && { taxAmount }),
    ...(invoiceDate && { invoiceDate }),
  };
}
