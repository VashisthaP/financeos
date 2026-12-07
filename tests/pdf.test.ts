import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Worker } from "node:worker_threads";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { suggestInvoiceFields, normalizeDate } from "../src/lib/invoice-fields";
import { cleanModelFields } from "../src/lib/vision-extractor";
import { inspectDocument } from "../src/lib/pdf";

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
test("date, tax and unlabeled formats are normalised", () => {
  assert.deepEqual(
    suggestInvoiceFields(
      "Supplier: Acme Pty Ltd\nInvoice No: A-77\nInvoice Date: 05/03/2025\nPurchase Order: PO-2025-0042\nGST (10%): $350.00\nTotal Due: $3,850.00\n",
    ),
    {
      invoiceNumber: "A-77",
      vendorName: "Acme Pty Ltd",
      poNumber: "PO-2025-0042",
      amount: 3850,
      taxAmount: 350,
      invoiceDate: "2025-03-05",
    },
  );
  assert.equal(normalizeDate("March 5th, 2025"), "2025-03-05");
  assert.equal(normalizeDate("31/02/2025"), undefined);
});
test("vision model output is sanitised and never trusted blindly", () => {
  assert.deepEqual(
    cleanModelFields({
      invoiceNumber: " SV-5521 ",
      vendorName: "SecureVault Storage",
      invoiceDate: "April 2, 2025",
      poNumber: "po-2024-01 0",
      amount: 5500.004,
      taxAmount: 500,
    }),
    {
      invoiceNumber: "SV-5521",
      vendorName: "SecureVault Storage",
      poNumber: "PO-2024-010",
      amount: 5500,
      taxAmount: 500,
      invoiceDate: "2025-04-02",
    },
  );
  assert.deepEqual(
    cleanModelFields({ amount: -5, taxAmount: -1, invoiceDate: "31/02/2025", vendorName: " " }),
    {},
  );
});
test("vision output copes with formatted numbers, # prefixes and printed dates", () => {
  assert.deepEqual(
    cleanModelFields({
      invoiceNumber: "#INV-23012",
      invoiceDateText: "01 Aug, 2025",
      invoiceDate: "2025-01-01",
      amount: "AUD 15,400.00",
      taxAmount: "n/a",
    }),
    { invoiceNumber: "INV-23012", invoiceDate: "2025-08-01", amount: 15400 },
  );
});
test("images are accepted only when content matches a supported type", async () => {
  await assert.rejects(
    inspectDocument(new File(["not an image"], "invoice.jpg")),
    { status: 415 },
  );
  await assert.rejects(
    inspectDocument(new File([Buffer.from([0xff, 0xd8, 0xff, 0xe0])], "invoice.gif")),
    { status: 415 },
  );
});test("ambiguous totals and absent fields are not guessed", () => {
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
