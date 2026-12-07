import { Worker } from "node:worker_threads";
import path from "node:path";
import { z } from "zod";
import { ApiError } from "./api";
import { suggestInvoiceFields, type InvoiceFields } from "./invoice-fields";
import {
  extractWithVisionModel,
  visionExtractionEnabled,
  visionModel,
} from "./vision-extractor";

export const MAX_PDF_BYTES = 5 * 1024 * 1024;
const workerResult = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    text: z.string().max(50001),
    pages: z.number().int().min(1).max(20),
  }),
  z.object({
    ok: z.literal(false),
    code: z.enum(["PASSWORD", "PAGE_LIMIT", "TEXT_LIMIT", "INVALID_PDF"]),
  }),
]);

export async function boundedFormData(request: Request): Promise<FormData> {
  const max = MAX_PDF_BYTES + 64 * 1024;
  if (Number(request.headers.get("content-length")) > max)
    throw new ApiError(413, "Upload exceeds the 5 MB PDF limit.");
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, "Upload body is missing.");
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel();
        throw new ApiError(413, "Upload exceeds the 5 MB PDF limit.");
      }
      parts.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  try {
    return await new Response(Buffer.concat(parts), {
      headers: { "Content-Type": request.headers.get("content-type") ?? "" },
    }).formData();
  } catch {
    throw new ApiError(400, "Invalid multipart upload.");
  }
}

const IMAGE_TYPES = [
  { mime: "image/jpeg", ext: [".jpg", ".jpeg", ".jfif"], magic: [0xff, 0xd8, 0xff] },
  { mime: "image/png", ext: [".png"], magic: [0x89, 0x50, 0x4e, 0x47] },
] as const;
const MAX_IMAGE_PIXELS = 40_000_000;

function imagePixels(bytes: Buffer, mime: string): number {
  if (mime === "image/png") return bytes.readUInt32BE(16) * bytes.readUInt32BE(20);
  for (let i = 2; i + 9 < bytes.length; ) {
    if (bytes[i] !== 0xff) return Infinity;
    const marker = bytes[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
      return bytes.readUInt16BE(i + 5) * bytes.readUInt16BE(i + 7);
    i += 2 + bytes.readUInt16BE(i + 2);
  }
  return Infinity;
}

const safeName = (name: string) =>
  path
    .basename(name.replaceAll("\\", "/"))
    .replace(/[^a-zA-Z0-9._ -]/g, "_")
    .slice(0, 150);

export async function inspectDocument(file: File) {
  if (file.size === 0 || file.size > MAX_PDF_BYTES)
    throw new ApiError(413, "Choose a non-empty file up to 5 MB.");
  const bytes = Buffer.from(await file.arrayBuffer());
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".pdf") && bytes.subarray(0, 5).toString("ascii") === "%PDF-")
    return inspectPdf(file, bytes);
  const image = IMAGE_TYPES.find(
    (type) =>
      type.ext.some((ext) => lower.endsWith(ext)) &&
      type.magic.every((byte, i) => bytes[i] === byte),
  );
  if (!image)
    throw new ApiError(415, "Only valid PDF, JPG, JFIF or PNG files are accepted.");
  return inspectImage(file, bytes, image.mime);
}

async function inspectImage(file: File, bytes: Buffer<ArrayBuffer>, mime: string) {
  let pixels: number;
  try {
    pixels = imagePixels(bytes, mime);
  } catch {
    pixels = Infinity;
  }
  if (!(pixels > 0 && pixels <= MAX_IMAGE_PIXELS))
    throw new ApiError(422, "The image is damaged or larger than 40 megapixels.");
  let fields: Partial<InvoiceFields> = {};
  let engine: "local" | "vision-model" = "local";
  let message =
    "Images can only be read by a vision model. Set VISION_MODEL, or enter the invoice fields manually. The original image will still be attached.";
  if (visionExtractionEnabled()) {
    try {
      fields = await extractWithVisionModel(bytes, "image");
      engine = "vision-model";
      message = `Fields were read from the image by ${visionModel()}. Verify every field against the original before saving.`;
    } catch {
      message =
        "The vision model could not read this image. Enter the invoice fields manually; the original image will still be attached.";
    }
  }
  return {
    bytes,
    mimeType: mime,
    fileName: safeName(file.name),
    pages: 1,
    fields,
    engine,
    message,
  };
}

async function inspectPdf(file: File, bytes: Buffer<ArrayBuffer>) {
  const parsed = await new Promise<z.infer<typeof workerResult>>(
    (resolve, reject) => {
      const worker = new Worker(
        path.join(process.cwd(), "scripts", "extract-pdf.mjs"),
        { workerData: bytes, resourceLimits: { maxOldGenerationSizeMb: 128 } },
      );
      const timer = setTimeout(() => {
        reject(
          new ApiError(
            422,
            "PDF processing timed out. Use a smaller document.",
          ),
        );
        void worker.terminate();
      }, 10000);
      worker.once("message", (message: unknown) => {
        clearTimeout(timer);
        const result = workerResult.safeParse(message);
        if (result.success) resolve(result.data);
        else reject(new Error("Invalid PDF worker response"));
        void worker.terminate();
      });
      worker.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
      worker.once("exit", (code) => {
        clearTimeout(timer);
        if (code !== 0)
          reject(
            new ApiError(
              422,
              "PDF processing stopped. Use a smaller or simpler PDF.",
            ),
          );
      });
    },
  );
  if (!parsed.ok) {
    const messages = {
      PASSWORD:
        "Password-protected PDFs are not supported. Upload an unlocked copy.",
      PAGE_LIMIT: "PDFs must have no more than 20 pages.",
      TEXT_LIMIT: "PDF text exceeds the 50,000-character limit.",
      INVALID_PDF: "The PDF is damaged or unsupported. Upload a valid PDF.",
    };
    throw new ApiError(422, messages[parsed.code]);
  }
  const hasText = !!parsed.text.trim();
  let fields = suggestInvoiceFields(parsed.text);
  let engine: "local" | "vision-model" = "local";
  let message = hasText
    ? "Text extracted locally. Verify every field against the PDF before saving; suggestions may be incomplete."
    : "This PDF has no readable text (for example, a scan). Enter the invoice fields manually, or set VISION_MODEL to read scans with a vision model. The original PDF will still be attached.";
  const complete = ["invoiceNumber", "vendorName", "invoiceDate", "poNumber", "amount", "taxAmount"].every(
    (key) => key in fields,
  );
  // Only documents the local patterns could not fully read leave the machine.
  if (!complete && visionExtractionEnabled()) {
    try {
      // Local deterministic matches win; the vision model fills the gaps.
      fields = { ...(await extractWithVisionModel(bytes)), ...fields };
      engine = "vision-model";
      message = `Missing fields were read from the page image by ${visionModel()}. Verify every field against the PDF before saving.`;
    } catch {
      message += " The vision model was unavailable, so only local extraction was used.";
    }
  }
  return {
    bytes,
    mimeType: "application/pdf",
    fileName: safeName(file.name),
    pages: parsed.pages,
    fields,
    engine,
    message,
  };
}
