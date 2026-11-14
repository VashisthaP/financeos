import "dotenv/config";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
async function main() {
  const output = path.join(process.cwd(), "demo", "invoices");
  await mkdir(output, { recursive: true });
  const invoices = await db.invoice.findMany({
    where: {
      invoiceNumber: {
        in: Array.from(
          { length: 15 },
          (_, i) => `INV-${String(i + 1).padStart(3, "0")}`,
        ),
      },
    },
    orderBy: { invoiceNumber: "asc" },
  });
  if (invoices.length !== 15)
    throw new Error("Seed the database before generating the 15 sample PDFs.");
  const examples = [
    ...invoices,
    {
      invoiceNumber: "DEMO-UPLOAD-001",
      vendorName: "Global Print Co",
      poNumber: "PO-2024-002",
      amount: 3850,
    },
  ];
  for (const invoice of examples) {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595, 842]);
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    page.drawText("INVOICE", {
      x: 50,
      y: 750,
      size: 32,
      font: bold,
      color: rgb(0.09, 0.24, 0.2),
    });
    [
      `Invoice Number: ${invoice.invoiceNumber}`,
      `Vendor: ${invoice.vendorName}`,
      `PO Reference: ${invoice.poNumber ?? "Not supplied"}`,
      `Total Due: AUD ${invoice.amount.toFixed(2)}`,
    ].forEach((line, i) =>
      page.drawText(line, { x: 50, y: 660 - i * 45, size: 14, font }),
    );
    page.drawText("Synthetic FinanceOS assessment data. Not payable.", {
      x: 50,
      y: 100,
      size: 10,
      font,
    });
    await writeFile(
      path.join(output, `${invoice.invoiceNumber}.pdf`),
      await pdf.save(),
    );
  }
  console.log(
    "Generated 15 Appendix PDFs and DEMO-UPLOAD-001.pdf for the live upload demonstration.",
  );
}
main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
