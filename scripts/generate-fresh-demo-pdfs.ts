import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

type Fresh = {
  file: string;
  vendorLabel: string;
  vendor: string;
  invoiceNumber: string;
  dateLabel: string;
  date: string;
  poLabel: string;
  po: string | null;
  subtotal: number;
  taxLabel: string;
  tax: number;
  totalLabel: string;
  scanned?: boolean;
};

// Invoice numbers are not in the seed data, so each one is a "new" invoice.
const fresh: Fresh[] = [
  {
    file: "FRESH-01-clean-match",
    vendorLabel: "Vendor",
    vendor: "Meridian Legal",
    invoiceNumber: "ML-2025-0412",
    dateLabel: "Invoice Date",
    date: "05/03/2025",
    poLabel: "PO Reference",
    po: "PO-2024-004",
    subtotal: 24000,
    taxLabel: "GST (10%)",
    tax: 2400,
    totalLabel: "Total Due",
  },
  {
    file: "FRESH-02-over-po-amount",
    vendorLabel: "Supplier",
    vendor: "FastCloud Infra",
    invoiceNumber: "FC-88231",
    dateLabel: "Invoice Date",
    date: "2025-03-11",
    poLabel: "PO Reference",
    po: "PO-2024-003",
    subtotal: 14000,
    taxLabel: "GST (10%)",
    tax: 1400,
    totalLabel: "Total Due",
  },
  {
    file: "FRESH-03-closed-po",
    vendorLabel: "Vendor",
    vendor: "Acme Consulting Ltd",
    invoiceNumber: "ACL-7710",
    dateLabel: "Invoice Date",
    date: "12 March 2025",
    poLabel: "PO Reference",
    po: "PO-2024-005",
    subtotal: 9000,
    taxLabel: "GST (10%)",
    tax: 900,
    totalLabel: "Total Due",
  },
  {
    file: "FRESH-04-unknown-vendor-no-po",
    vendorLabel: "Vendor",
    vendor: "Northwind Catering Pty Ltd",
    invoiceNumber: "NW-1045",
    dateLabel: "Invoice Date",
    date: "18/03/2025",
    poLabel: "PO Reference",
    po: null,
    subtotal: 2400,
    taxLabel: "GST (10%)",
    tax: 240,
    totalLabel: "Total Due",
  },
  {
    file: "FRESH-05-vendor-mismatch",
    vendorLabel: "Vendor",
    vendor: "Global Print Co",
    invoiceNumber: "GP-30918",
    dateLabel: "Invoice Date",
    date: "20/03/2025",
    poLabel: "PO Reference",
    po: "PO-2024-004",
    subtotal: 5000,
    taxLabel: "GST (10%)",
    tax: 500,
    totalLabel: "Total Due",
  },
  {
    file: "FRESH-06-invalid-po",
    vendorLabel: "Vendor",
    vendor: "BlueSky Travel",
    invoiceNumber: "BST-2209",
    dateLabel: "Invoice Date",
    date: "25/03/2025",
    poLabel: "PO Reference",
    po: "PO-2024-777",
    subtotal: 7000,
    taxLabel: "GST (10%)",
    tax: 700,
    totalLabel: "Total Due",
  },
  {
    file: "FRESH-07-duplicate-of-INV-001",
    vendorLabel: "Vendor",
    vendor: "Acme Consulting Ltd",
    invoiceNumber: "ACL-7799",
    dateLabel: "Invoice Date",
    date: "28/03/2025",
    poLabel: "PO Reference",
    po: "PO-2024-001",
    subtotal: 45000,
    taxLabel: "GST (10%)",
    tax: 0,
    totalLabel: "Total Due",
  },
  {
    file: "FRESH-08-different-layout",
    vendorLabel: "Seller",
    vendor: "SecureVault Storage",
    invoiceNumber: "SV-5521",
    dateLabel: "Date of Issue",
    date: "April 2, 2025",
    poLabel: "Purchase Order No",
    po: "PO-2024-010",
    subtotal: 5000,
    taxLabel: "VAT",
    tax: 500,
    totalLabel: "Amount Due",
  },
  {
    file: "FRESH-09-scanned-no-text",
    vendorLabel: "",
    vendor: "",
    invoiceNumber: "",
    dateLabel: "",
    date: "",
    poLabel: "",
    po: null,
    subtotal: 0,
    taxLabel: "",
    tax: 0,
    totalLabel: "",
    scanned: true,
  },
];

async function main() {
  const output = path.join(process.cwd(), "demo", "fresh");
  await mkdir(output, { recursive: true });
  for (const inv of fresh) {
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595, 842]);
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    if (inv.scanned) {
      // Vector shapes only: no text layer, like a scanned image.
      page.drawRectangle({ x: 50, y: 700, width: 495, height: 60, color: rgb(0.85, 0.85, 0.85) });
      for (let i = 0; i < 8; i++)
        page.drawRectangle({ x: 50, y: 640 - i * 40, width: 300 + (i % 3) * 60, height: 10, color: rgb(0.7, 0.7, 0.7) });
      await writeFile(path.join(output, `${inv.file}.pdf`), await pdf.save());
      continue;
    }
    const money = (n: number) => `AUD ${n.toFixed(2)}`;
    page.drawText("TAX INVOICE", { x: 50, y: 760, size: 30, font: bold, color: rgb(0.09, 0.24, 0.2) });
    const lines = [
      `Invoice Number: ${inv.invoiceNumber}`,
      `${inv.dateLabel}: ${inv.date}`,
      `${inv.vendorLabel}: ${inv.vendor}`,
      `${inv.poLabel}: ${inv.po ?? "Not supplied"}`,
      `Subtotal: ${money(inv.subtotal)}`,
      `${inv.taxLabel}: ${money(inv.tax)}`,
      `${inv.totalLabel}: ${money(inv.subtotal + inv.tax)}`,
    ];
    lines.forEach((line, i) =>
      page.drawText(line, { x: 50, y: 680 - i * 40, size: 14, font }),
    );
    page.drawText("Synthetic FinanceOS demo data. Not payable.", { x: 50, y: 100, size: 10, font });
    await writeFile(path.join(output, `${inv.file}.pdf`), await pdf.save());
  }
  console.log(`Generated ${fresh.length} fresh demo PDFs in demo/fresh.`);
  // A real scan: the page is an image with no text layer.
  const { renderPageAsImage, getDocumentProxy } = await import("unpdf");
  const source = await getDocumentProxy(
    new Uint8Array(await readFile(path.join(output, "FRESH-02-over-po-amount.pdf"))),
  );
  const png = await renderPageAsImage(source, 1, {
    canvasImport: () => import("@napi-rs/canvas"),
    scale: 2,
  });
  const scan = await PDFDocument.create();
  scan.addPage([595, 842]).drawImage(await scan.embedPng(png), {
    x: 0,
    y: 0,
    width: 595,
    height: 842,
  });
  await writeFile(path.join(output, "FRESH-10-scanned-image.pdf"), await scan.save());
}
void main();
