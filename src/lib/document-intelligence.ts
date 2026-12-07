import { z } from "zod";
import { normalizeDate, type InvoiceFields } from "./invoice-fields";

// Optional OCR-capable extractor. Enabled only when both variables are set;
// otherwise the app falls back to local text extraction.
const endpoint = () => process.env.AZURE_DI_ENDPOINT?.replace(/\/+$/, "");
const key = () => process.env.AZURE_DI_KEY;
const API_VERSION = "2024-11-30";
const TIMEOUT_MS = 30000;

export const documentIntelligenceEnabled = () => !!endpoint() && !!key();

const currency = z.object({ amount: z.number() }).partial();
const field = z
  .object({
    valueString: z.string(),
    valueDate: z.string(),
    valueCurrency: currency,
    content: z.string(),
  })
  .partial();
const result = z.object({
  status: z.string(),
  analyzeResult: z
    .object({
      documents: z
        .array(z.object({ fields: z.record(field).optional() }))
        .optional(),
    })
    .optional(),
});

export async function extractWithDocumentIntelligence(
  bytes: Buffer,
): Promise<Partial<InvoiceFields>> {
  const deadline = Date.now() + TIMEOUT_MS;
  const headers = { "Ocp-Apim-Subscription-Key": key()! };
  const start = await fetch(
    `${endpoint()}/documentintelligence/documentModels/prebuilt-invoice:analyze?api-version=${API_VERSION}`,
    {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ base64Source: bytes.toString("base64") }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    },
  );
  const location = start.headers.get("operation-location");
  if (!start.ok || !location)
    throw new Error(`Document Intelligence rejected the request (${start.status})`);
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1000));
    const poll = await fetch(location, {
      headers,
      signal: AbortSignal.timeout(Math.max(1000, deadline - Date.now())),
    });
    if (!poll.ok) throw new Error(`Document Intelligence poll failed (${poll.status})`);
    const parsed = result.parse(await poll.json());
    if (parsed.status === "failed") throw new Error("Document Intelligence failed");
    if (parsed.status !== "succeeded") continue;
    return mapFields(parsed.analyzeResult?.documents?.[0]?.fields ?? {});
  }
  throw new Error("Document Intelligence timed out");
}

export function mapFields(
  f: Record<string, z.infer<typeof field>>,
): Partial<InvoiceFields> {
  const text = (name: string) =>
    (f[name]?.valueString ?? f[name]?.content)?.trim() || undefined;
  const money = (name: string) => {
    const v = f[name]?.valueCurrency?.amount;
    return v === undefined ? undefined : Math.round(v * 100) / 100;
  };
  const invoiceNumber = text("InvoiceId");
  const vendorName = text("VendorName");
  const poNumber = text("PurchaseOrder")?.toUpperCase();
  const amount = money("InvoiceTotal");
  const taxAmount = money("TotalTax");
  const rawDate = f.InvoiceDate?.valueDate ?? f.InvoiceDate?.content;
  const invoiceDate = rawDate ? normalizeDate(rawDate) : undefined;
  return {
    ...(invoiceNumber && { invoiceNumber }),
    ...(vendorName && { vendorName }),
    ...(poNumber && { poNumber }),
    ...(amount !== undefined && amount > 0 && { amount }),
    ...(taxAmount !== undefined && taxAmount >= 0 && { taxAmount }),
    ...(invoiceDate && { invoiceDate }),
  };
}
