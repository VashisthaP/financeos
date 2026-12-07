import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { PDFDocument, StandardFonts } from "pdf-lib";
const db = new PrismaClient({ datasourceUrl: "file:./integration.db" });
test.afterAll(async () => {
  await db.$disconnect();
});
test("PDF upload, authenticated original, audited correction and re-triage", async ({
  page,
  request,
}) => {
  await page.goto("/login");
  await page.getByLabel("Password", { exact: true }).fill("demo1234");
  await page.getByRole("button", { name: "Open FinanceOS" }).click();
  await expect(
    page.getByRole("heading", { name: "A clearer view of payables." }),
  ).toBeVisible();
  const number = `PDF-${Date.now()}`;
  const pdf = await PDFDocument.create();
  const pdfPage = pdf.addPage();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  [
    `Invoice Number: ${number}`,
    "Vendor: Global Print Co",
    "PO Reference: PO-2024-002",
    "Total Due: AUD 3850.00",
  ].forEach((line, i) =>
    pdfPage.drawText(line, { x: 50, y: 700 - i * 40, font, size: 12 }),
  );
  const buffer = Buffer.from(await pdf.save());
  const file = { name: "invoice.pdf", mimeType: "application/pdf", buffer };
  const origin = { Origin: "http://127.0.0.1:3100" };
  expect(
    (
      await request.post("/api/invoices/extract", {
        headers: origin,
        multipart: { file },
      })
    ).status(),
  ).toBe(401);
  expect(
    (
      await page.request.post("/api/invoices/extract", {
        headers: origin,
        multipart: { file: { ...file, buffer: Buffer.from("not a PDF") } },
      })
    ).status(),
  ).toBe(415);
  expect(
    (
      await page.request.post("/api/invoices/extract", {
        headers: origin,
        multipart: {
          file: { ...file, buffer: Buffer.alloc(5 * 1024 * 1024 + 1) },
        },
      })
    ).status(),
  ).toBe(413);
  await page.goto("/invoices");
  await page.getByRole("button", { name: "+ New invoice" }).click();
  await page.getByLabel("Upload invoice PDF or image (optional)").setInputFiles(file);
  await expect(page.getByLabel("Invoice number", { exact: true })).toHaveValue(
    number,
  );
  await expect(page.getByLabel("Vendor name", { exact: true })).toHaveValue(
    "Global Print Co",
  );
  await expect(page.getByLabel("Amount (AUD)", { exact: true })).toHaveValue(
    "3850",
  );
  await expect(
    page.getByRole("button", { name: "Create invoice", exact: true }),
  ).toBeDisabled();
  await page
    .getByLabel("I checked these fields against the original document.")
    .check();
  await page
    .getByRole("button", { name: "Create invoice", exact: true })
    .click();
  await page.getByRole("link", { name: number, exact: true }).click();
  const saved = await db.invoice.findUniqueOrThrow({
    where: { invoiceNumber: number },
    include: { document: true },
  });
  expect(Buffer.from(saved.document!.data)).toEqual(buffer);
  const url = `/api/invoices/${saved.id}/document`;
  expect((await request.get(url)).status()).toBe(401);
  const download = await page.request.get(url);
  expect(download.headers()["content-type"]).toBe("application/pdf");
  expect(await download.body()).toEqual(buffer);
  await page
    .getByRole("button", { name: "Run AI triage", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "escalate", exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("Override / manual decision reason")
    .fill("Verified by Finance lead.");
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(
    page.getByText("Approved", { exact: true }).first(),
  ).toBeVisible();
  const before = await db.invoice.findUniqueOrThrow({
    where: { id: saved.id },
  });
  await page.getByRole("button", { name: "Edit invoice fields" }).click();
  await page.getByLabel("Amount (AUD)", { exact: true }).fill("1200");
  await page
    .getByLabel("Vendor name", { exact: true })
    .fill("OfficeHub Supplies");
  await page.getByLabel("PO reference (optional)").fill("PO-2024-006");
  await page
    .getByLabel("Reason for correction")
    .fill("Corrected the vendor and PO against supporting evidence.");
  await page.getByRole("button", { name: "Save corrections" }).click();
  await expect(
    page.getByRole("heading", { name: "OfficeHub Supplies", exact: true }),
  ).toBeVisible();
  const after = await db.invoice.findUniqueOrThrow({
    where: { id: saved.id },
    include: { po: true },
  });
  expect(after.status).toBe("Pending");
  expect(after.aiRecommendation).toBeNull();
  expect(after.humanOverride).toBeNull();
  expect(after.resolvedAt).toBeNull();
  expect(after.po?.poNumber).toBe("PO-2024-006");
  const audit = await db.auditLog.findFirstOrThrow({
    where: { entityId: saved.id, action: "UPDATE_FIELDS" },
  });
  expect(JSON.parse(audit.oldValue!).aiRecommendation).toBe("escalate");
  expect(JSON.parse(audit.oldValue!).status).toBe("Approved");
  expect(JSON.parse(audit.newValue!).amount).toBe(1200);
  expect(
    (
      await page.request.patch(`/api/invoices/${saved.id}`, {
        headers: origin,
        data: {
          invoiceNumber: number,
          vendorName: "OfficeHub Supplies",
          amount: 1300,
          poNumber: "PO-2024-006",
          editReason: "Stale correction",
          updatedAt: before.updatedAt.toISOString(),
        },
      })
    ).status(),
  ).toBe(409);
  await page
    .getByRole("button", { name: "Run AI triage", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "escalate", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/pdf-workflow.png",
    fullPage: true,
  });
  const scan = await PDFDocument.create();
  scan.addPage();
  const scanFile = { ...file, buffer: Buffer.from(await scan.save()) };
  const preview = await page.request.post("/api/invoices/extract", {
    headers: origin,
    multipart: { file: scanFile },
  });
  expect(preview.status()).toBe(200);
  expect((await preview.json()).message).toContain("no readable text");
  const manual = await page.request.post("/api/invoices", {
    headers: origin,
    multipart: {
      file: scanFile,
      confirmed: "true",
      invoiceNumber: `${number}-SCAN`,
      vendorName: "OfficeHub Supplies",
      amount: "1200",
      poNumber: "PO-2024-006",
    },
  });
  expect(manual.status()).toBe(201);
  const missingConfirmation = await page.request.post("/api/invoices", {
    headers: origin,
    multipart: {
      file,
      invoiceNumber: `${number}-UNCONFIRMED`,
      vendorName: "Vendor",
      amount: "1",
    },
  });
  expect(missingConfirmation.status()).toBe(400);
});
test("authenticated triage, persistence, human override, filters and failure recovery", async ({
  page,
  request,
}) => {
  expect((await request.get("/api/invoices")).status()).toBe(401);
  expect((await request.get("/api/dashboard")).status()).toBe(401);
  await page.goto("/invoices");
  await expect(page).toHaveURL(/login/);
  await page.getByLabel("Password", { exact: true }).fill("wrong");
  await page.getByRole("button", { name: "Open FinanceOS" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "incorrect" }),
  ).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill("demo1234");
  await page.getByRole("button", { name: "Open FinanceOS" }).click();
  await expect(
    page.getByRole("heading", { name: "A clearer view of payables." }),
  ).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: "test-results/dashboard.png", fullPage: true });
  const auth = page.request;
  const origin = { Origin: "http://127.0.0.1:3100" };
  expect(
    (
      await auth.post("/api/invoices", {
        headers: { Origin: "http://invalid.example" },
        data: {},
      })
    ).status(),
  ).toBe(403);
  expect(
    (
      await auth.post("/api/invoices", {
        headers: origin,
        data: { invoiceNumber: "INVALID", vendorName: "Vendor", amount: -1 },
      })
    ).status(),
  ).toBe(400);
  const number = `TEST-${Date.now()}`;
  const create = await auth.post("/api/invoices", {
    headers: origin,
    data: {
      invoiceNumber: number,
      vendorName: "Global Print Co",
      poNumber: "PO-2024-002",
      amount: 3850,
    },
  });
  expect(create.status()).toBe(201);
  const invoice = await create.json();
  expect(invoice.po.poNumber).toBe("PO-2024-002");
  expect(
    (
      await auth.post("/api/invoices", {
        headers: origin,
        data: {
          invoiceNumber: number,
          vendorName: "Global Print Co",
          amount: 3850,
        },
      })
    ).status(),
  ).toBe(409);
  await page.goto(`/invoices/${invoice.id}`);
  await page
    .getByRole("button", { name: "Run AI triage", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "escalate", exact: true }),
  ).toBeVisible();
  const saved = await db.invoice.findUniqueOrThrow({
    where: { id: invoice.id },
  });
  expect(saved.status).toBe("Pending");
  expect(saved.aiRecommendation).toBe("escalate");
  expect(
    await db.auditLog.count({
      where: { entityId: invoice.id, action: "AI_TRIAGE" },
    }),
  ).toBe(1);
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Provide a reason" }),
  ).toBeVisible();
  await page
    .getByLabel("Override / manual decision reason")
    .fill("Finance lead verified the amended purchase order.");
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(
    page.getByText("Approved", { exact: true }).first(),
  ).toBeVisible();
  const reviewed = await db.invoice.findUniqueOrThrow({
    where: { id: invoice.id },
  });
  expect(reviewed.humanOverride).toBe("approve");
  expect(reviewed.resolvedAt).not.toBeNull();
  const audit = await db.auditLog.findFirstOrThrow({
    where: { entityId: invoice.id, action: "HUMAN_OVERRIDE" },
  });
  expect(JSON.parse(audit.oldValue!).status).toBe("Pending");
  expect(JSON.parse(audit.newValue!).status).toBe("Approved");
  const aiAudit = await db.auditLog.findFirstOrThrow({
    where: { entityId: invoice.id, action: "AI_TRIAGE" },
  });
  expect(JSON.parse(aiAudit.newValue!).model).toBe("nvidia/nemotron-3.5-bolt-e4b");
  expect(JSON.parse(aiAudit.newValue!).endpoint).toBe(
    "http://127.0.0.1:3101/v1",
  );
  expect(JSON.parse(aiAudit.newValue!).responseId).toBe("local-mock");
  expect(
    (
      await auth.patch(`/api/invoices/${invoice.id}`, {
        headers: origin,
        data: {
          decision: "reject",
          overrideReason: "Stale update",
          updatedAt: invoice.updatedAt,
        },
      })
    ).status(),
  ).toBe(409);
  expect(
    (
      await auth.post("/api/invoices/triage", {
        headers: origin,
        data: { invoiceId: invoice.id },
      })
    ).status(),
  ).toBe(409);
  await page.screenshot({
    path: "test-results/invoice-detail.png",
    fullPage: true,
  });
  await page.goto("/invoices");
  await page.getByLabel("Search invoices").fill(number);
  await page.getByLabel("Status", { exact: true }).selectOption("Approved");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(
    page.getByRole("link", { name: number, exact: true }),
  ).toBeVisible();
  const failed = await auth.post("/api/invoices", {
    headers: origin,
    data: {
      invoiceNumber: `TEST-FAIL-${Date.now()}`,
      vendorName: "Global Print Co",
      amount: 3850,
      poNumber: "PO-2024-002",
    },
  });
  const failedInvoice = await failed.json();
  await page.goto(`/invoices/${failedInvoice.id}`);
  await page
    .getByRole("button", { name: "Run AI triage", exact: true })
    .click();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "AI unavailable, manual triage required." })
      .first(),
  ).toBeVisible();
  const unavailable = await db.invoice.findUniqueOrThrow({
    where: { id: failedInvoice.id },
  });
  expect(unavailable.aiRecommendation).toBeNull();
  expect(unavailable.status).toBe("Pending");
  await page
    .getByLabel("Override / manual decision reason")
    .fill("Manual verification is required after the service failure.");
  await page.getByRole("button", { name: "Escalate", exact: true }).click();
  await expect(
    page.getByText("Escalated", { exact: true }).first(),
  ).toBeVisible();
  const stats = await (await auth.get("/api/dashboard")).json();
  expect(stats.overrideRate).toBeGreaterThan(0);
  const slowResponse = await auth.post("/api/invoices", {
    headers: origin,
    data: {
      invoiceNumber: `TEST-SLOW-${Date.now()}`,
      vendorName: "Global Print Co",
      amount: 3850,
      poNumber: "PO-2024-002",
    },
  });
  const slow = await slowResponse.json();
  const triageRequest = auth.post("/api/invoices/triage", {
    headers: origin,
    data: { invoiceId: slow.id },
  });
  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(
    (
      await auth.patch(`/api/invoices/${slow.id}`, {
        headers: origin,
        data: {
          decision: "escalate",
          overrideReason: "Manual decision during AI processing.",
          updatedAt: slow.updatedAt,
        },
      })
    ).status(),
  ).toBe(200);
  expect((await triageRequest).status()).toBe(409);
  const manual = await db.invoice.findUniqueOrThrow({ where: { id: slow.id } });
  expect(manual.status).toBe("Escalated");
  expect(manual.aiRecommendation).toBeNull();
  expect(
    await db.auditLog.count({
      where: { entityId: slow.id, action: "AI_TRIAGE" },
    }),
  ).toBe(0);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/login/);
});
