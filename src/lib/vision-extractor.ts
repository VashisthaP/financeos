import { Worker } from "node:worker_threads";
import path from "node:path";
import { z } from "zod";
import { getLLMConfig } from "./llm-config";
import { normalizeDate, type InvoiceFields } from "./invoice-fields";

const TIMEOUT_MS = 45000;

// Enabled only when a vision model is named; otherwise extraction stays local.
export const visionModel = () => process.env.VISION_MODEL?.trim() || "";
export const visionExtractionEnabled = () =>
  !!visionModel() && !!process.env.OPENAI_API_KEY;

const renderResult = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), images: z.array(z.string()).min(1) }),
  z.object({ ok: z.literal(false) }),
]);

function renderPages(bytes: Buffer, kind: "pdf" | "image") {
  return new Promise<string[]>((resolve, reject) => {
    const worker = new Worker(
      path.join(process.cwd(), "scripts", "render-pdf.mjs"),
      { workerData: { kind, bytes }, resourceLimits: { maxOldGenerationSizeMb: 512 } },
    );
    const timer = setTimeout(() => {
      reject(new Error("Page rendering timed out"));
      void worker.terminate();
    }, 15000);
    worker.once("message", (message: unknown) => {
      clearTimeout(timer);
      const parsed = renderResult.safeParse(message);
      if (parsed.success && parsed.data.ok) resolve(parsed.data.images);
      else reject(new Error("Page rendering failed"));
      void worker.terminate();
    });
    worker.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

const PROMPT = `You extract fields from an invoice (a scan, photo or screenshot, possibly rotated or skewed). Return one JSON object with exactly these keys:
invoiceNumber: the invoice identifier, without a leading "#".
vendorName: the company issuing the invoice (the seller or "From" party, not the customer).
invoiceDateText: the invoice date copied exactly as printed (for example "01 Aug, 2025"). Do not convert it.
poNumber: the purchase order reference, if one is printed.
amount: the total payable that is printed on the invoice, as a number.
taxAmount: only an amount explicitly labelled tax, GST, VAT or sales tax, as a number. Never use a rate, a discount or an overbilling figure.
Copy values exactly as printed. Use null for anything not printed. Never calculate, sum or guess: if no total is printed, amount is null. Reply with JSON only.`;

const num = z.union([z.number(), z.string()]).nullish();
const modelOutput = z.object({
  invoiceNumber: z.string().nullish(),
  vendorName: z.string().nullish(),
  invoiceDateText: z.string().nullish(),
  invoiceDate: z.string().nullish(),
  poNumber: z.string().nullish(),
  amount: num,
  taxAmount: num,
});

export function cleanModelFields(
  raw: z.infer<typeof modelOutput>,
): Partial<InvoiceFields> {
  const text = (v?: string | null) => v?.trim().slice(0, 200) || undefined;
  const money = (v?: number | string | null) => {
    // Models often return "AUD 15,400.00"; keep digits, one decimal point and sign.
    const n =
      typeof v === "string"
        ? /\d/.test(v)
          ? Number(v.replace(/[^0-9.-]/g, ""))
          : undefined
        : v;
    return n === null || n === undefined || !Number.isFinite(n)
      ? undefined
      : Math.round(n * 100) / 100;
  };
  const invoiceNumber = text(raw.invoiceNumber)
    ?.replace(/^#+/, "")
    .replace(/\s+/g, "");
  const vendorName = text(raw.vendorName);
  // Vision output can insert stray spaces inside identifiers.
  const poNumber = text(raw.poNumber)?.replace(/\s+/g, "").toUpperCase();
  const amount = money(raw.amount);
  const taxAmount = money(raw.taxAmount);
  // Parse the printed date ourselves; models mis-convert day and month.
  const printed = text(raw.invoiceDateText);
  const modelDate = text(raw.invoiceDate);
  const invoiceDate =
    (printed && normalizeDate(printed)) ||
    (modelDate && normalizeDate(modelDate)) ||
    undefined;
  return {
    ...(invoiceNumber && { invoiceNumber }),
    ...(vendorName && { vendorName }),
    ...(poNumber && { poNumber }),
    ...(amount !== undefined && amount > 0 && amount <= 1e9 && { amount }),
    ...(taxAmount !== undefined &&
      taxAmount >= 0 &&
      taxAmount <= 1e9 && { taxAmount }),
    ...(invoiceDate && { invoiceDate }),
  };
}
export async function extractWithVisionModel(
  bytes: Buffer,
  kind: "pdf" | "image" = "pdf",
): Promise<Partial<InvoiceFields>> {
  const images = await renderPages(bytes, kind);
  const mime = kind === "image" ? "image/jpeg" : "image/png";
  const { endpoint } = getLLMConfig();
  const request = (extra: Record<string, unknown>) =>
    fetch(`${endpoint}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: visionModel(),
        temperature: 0,
        max_tokens: 1500,
        response_format: { type: "json_object" },
        ...extra,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: PROMPT },
              ...images.map((image) => ({
                type: "image_url",
                image_url: { url: `data:${mime};base64,${image}` },
              })),
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  // Reasoning models answer in seconds instead of a minute with thinking off.
  let response = await request({
    chat_template_kwargs: { enable_thinking: false },
  });
  if (response.status === 400) response = await request({});
  if (!response.ok) throw new Error(`Vision model returned ${response.status}`);
  const content = (await response.json())?.choices?.[0]?.message?.content;
  if (typeof content !== "string") throw new Error("Vision model gave no answer");
  const json = content.slice(content.indexOf("{"), content.lastIndexOf("}") + 1);
  return cleanModelFields(modelOutput.parse(JSON.parse(json)));
}