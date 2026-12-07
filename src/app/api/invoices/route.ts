import { NextResponse } from "next/server";
import { z } from "zod";
import { api, ApiError, authenticated, body } from "@/lib/api";
import { invoiceFields } from "@/lib/invoice-fields";
import { boundedFormData, inspectDocument } from "@/lib/pdf";
import { invoiceData, inspectInvoice, statuses } from "@/lib/invoices";
import { prisma } from "@/lib/prisma";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return api(async () => {
    await authenticated(request);
    const params = new URL(request.url).searchParams;
    const status = z
      .enum(statuses)
      .optional()
      .parse(params.get("status") || undefined);
    const q = (params.get("q") ?? "").toLowerCase();
    const { invoices, orders } = await invoiceData();
    return NextResponse.json(
      invoices
        .map((i) => ({ ...i, ...inspectInvoice(i, invoices, orders) }))
        .filter(
          (i) =>
            (!status || i.status === status) &&
            `${i.invoiceNumber} ${i.vendorName} ${i.poNumber ?? ""}`
              .toLowerCase()
              .includes(q) &&
            (params.get("exceptions") !== "true" || i.flags.length > 0),
        ),
    );
  });
}
export async function POST(request: Request) {
  return api(async () => {
    const userId = await authenticated(request);
    let document;
    let input: unknown;
    if (
      request.headers.get("content-type")?.startsWith("multipart/form-data")
    ) {
      const form = await boundedFormData(request);
      const file = form.get("file");
      if (!(file instanceof File))
        throw new ApiError(400, "Select a PDF or image file.");
      if (form.get("confirmed") !== "true")
        throw new ApiError(400, "Confirm the invoice fields against the original document.");
      input = {
        invoiceNumber: form.get("invoiceNumber"),
        vendorName: form.get("vendorName"),
        poNumber: form.get("poNumber") || null,
        amount: Number(form.get("amount")),
        taxAmount: form.get("taxAmount") ? Number(form.get("taxAmount")) : null,
        invoiceDate: form.get("invoiceDate") || null,
      };
      document = await inspectDocument(file);
    } else input = await body(request);
    const data = invoiceFields.parse(input);
    const poNumber = data.poNumber || null;
    const po = poNumber
      ? await prisma.purchaseOrder.findUnique({ where: { poNumber } })
      : null;
    const invoice = await prisma.invoice.create({
      data: {
        ...data,
        poNumber,
        poId: po?.id ?? null,
        ...(document && {
          document: {
            create: {
              fileName: document.fileName,
              mimeType: document.mimeType,
              data: document.bytes,
            },
          },
        }),
        auditLogs: {
          create: {
            userId,
            entityType: "Invoice",
            action: "CREATE",
            newValue: JSON.stringify({
              ...data,
              ...(document && {
                document: document.fileName,
                reviewedByHuman: true,
              }),
            }),
          },
        },
      },
      include: { po: true },
    });
    return NextResponse.json(invoice, { status: 201 });
  });
}
