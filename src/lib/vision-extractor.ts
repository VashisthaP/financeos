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

function renderPages(bytes: Buffer) {
  return new Promise<string[]>((resolve, reject) => {
    const worker = new Worker(
      path.join(process.cwd(), "scripts", "render-pdf.mjs"),
      { workerData: bytes, resourceLimits: { maxOldGenerationSizeMb: 512 } },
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

const PROMPT = `You extract fields from an invoice image. Return one JSON object with exactly these keys:
invoiceNumber (string), vendorName (the company issuing the invoice), invoiceDate (YYYY-MM-DD), poNumber (purchase order reference), amount (the total payable including tax, number), taxAmount (GST/VAT/sales tax, number).
Copy values exactly as printed. Use null for anything not visible; never guess. Reply with JSON only.`;

const modelOutput = z.object({
  invoiceNumber: z.string().nullish(),
  vendorName: z.string().nullish(),
  invoiceDate: z.string().nullish(),
  poNumber: z.string().nullish(),
  amount: z.coerce.number().nullish(),
  taxAmount: z.coerce.number().nullish(),
});

export function cleanModelFields(
  raw: z.infer<typeof modelOutput>,
): Partial<InvoiceFields> {
  const text = (v?: string | null) => v?.trim().slice(0, 200) || undefined;
  const money = (v?: number | null) =>
    v === null || v === undefined || !Number.isFinite(v)
      ? undefined
      : Math.round(v * 100) / 100;
  const invoiceNumber = text(raw.invoiceNumber)?.replace(/\s+/g, "");
  const vendorName = text(raw.vendorName);
  // Vision output can insert stray spaces inside identifiers.
  const poNumber = text(raw.poNumber)?.replace(/\s+/g, "").toUpperCase();
  const amount = money(raw.amount);
  const taxAmount = money(raw.taxAmount);
  const date = text(raw.invoiceDate);
  const invoiceDate = date ? normalizeDate(date) : undefined;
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
): Promise<Partial<InvoiceFields>> {
  const images = await renderPages(bytes);
  const { endpoint } = getLLMConfig();
  const response = await fetch(`${endpoint}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: visionModel(),
      temperature: 0,
      max_tokens: 4000,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: PROMPT },
            ...images.map((image) => ({
              type: "image_url",
              image_url: { url: `data:image/png;base64,${image}` },
            })),
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Vision model returned ${response.status}`);
  const content = (await response.json())?.choices?.[0]?.message?.content;
  if (typeof content !== "string") throw new Error("Vision model gave no answer");
  const json = content.slice(content.indexOf("{"), content.lastIndexOf("}") + 1);
  return cleanModelFields(modelOutput.parse(JSON.parse(json)));
}
