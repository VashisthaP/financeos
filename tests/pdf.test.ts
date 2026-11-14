import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Worker } from "node:worker_threads";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { suggestInvoiceFields } from "../src/lib/invoice-fields";

async function extract(
  data: Uint8Array,
): Promise<{ ok: boolean; code?: string; text?: string }> {
  const worker = new Worker(
    path.join(process.cwd(), "scripts", "extract-pdf.mjs"),
    { workerData: data },
  );
  try {
    return await new Promise((resolve, reject) => {
      worker.once("message", resolve);
      worker.once("error", reject);
    });
  } finally {
    await worker.terminate();
  }
}
test("real sample PDF extraction recovers label-based suggestions", async () => {
  const result = await extract(
    await readFile("demo/invoices/DEMO-UPLOAD-001.pdf"),
  );
  assert.equal(result.ok, true);
  assert.deepEqual(suggestInvoiceFields(result.text!), {
    invoiceNumber: "DEMO-UPLOAD-001",
    vendorName: "Global Print Co",
    poNumber: "PO-2024-002",
    amount: 3850,
  });
});
test("ambiguous totals and absent fields are not guessed", () => {
  assert.equal(
    suggestInvoiceFields("Total Due: 100.00\nGrand Total: 120.00\n").amount,
    undefined,
  );
  assert.deepEqual(suggestInvoiceFields("Scanned receipt"), {});
  assert.equal(suggestInvoiceFields("Total Due: $3,850.00\n").amount, 3850);
});
test("blank scans allow manual entry, malformed and excessive-page PDFs are rejected", async () => {
  const blank = await PDFDocument.create();
  blank.addPage();
  const result = await extract(await blank.save());
  assert.equal(result.ok, true);
  assert.equal(result.text?.trim(), "");
  assert.equal((await extract(Buffer.from("%PDF- invalid data"))).ok, false);
  const many = await PDFDocument.create();
  for (let i = 0; i < 21; i++) many.addPage();
  assert.deepEqual(await extract(await many.save()), {
    ok: false,
    code: "PAGE_LIMIT",
  });
});
