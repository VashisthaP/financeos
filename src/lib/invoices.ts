import type { Invoice, PurchaseOrder } from "@prisma/client";
import { prisma } from "./prisma";
export const statuses = [
  "Pending",
  "Approved",
  "Escalated",
  "Rejected",
] as const;
export const decisionStatus = {
  approve: "Approved",
  escalate: "Escalated",
  reject: "Rejected",
} as const;
export type InvoiceWithPO = Invoice & { po: PurchaseOrder | null };
const normalized = (value: string) => value.trim().toLowerCase();
export function inspectInvoice(
  invoice: InvoiceWithPO,
  all: Invoice[],
  orders: PurchaseOrder[],
) {
  const flags: string[] = [];
  const vendorKnown = orders.some(
    (po) => normalized(po.vendorName) === normalized(invoice.vendorName),
  );
  if (!invoice.poNumber) flags.push("Missing PO reference");
  else if (!invoice.po) flags.push("PO does not exist");
  if (!vendorKnown) flags.push("Unrecognised vendor");
  if (invoice.po) {
    if (invoice.po.status === "Closed") flags.push("PO is Closed");
    if (normalized(invoice.po.vendorName) !== normalized(invoice.vendorName))
      flags.push("Vendor does not match PO");
    if (invoice.amount > invoice.po.approvedAmount)
      flags.push("Amount exceeds PO");
  }
  const duplicates = all
    .filter(
      (other) =>
        other.id !== invoice.id &&
        normalized(other.vendorName) === normalized(invoice.vendorName) &&
        other.amount === invoice.amount &&
        other.poNumber === invoice.poNumber &&
        (other.createdAt < invoice.createdAt ||
          (other.createdAt.getTime() === invoice.createdAt.getTime() &&
            other.invoiceNumber < invoice.invoiceNumber)),
    )
    .map((other) => other.invoiceNumber);
  if (duplicates.length) flags.push("Duplicate Invoice");
  return { flags, duplicates, vendorKnown };
}
export async function invoiceData() {
  const [invoices, orders] = await prisma.$transaction([
    prisma.invoice.findMany({
      include: { po: true },
      orderBy: [{ createdAt: "asc" }, { invoiceNumber: "asc" }],
    }),
    prisma.purchaseOrder.findMany(),
  ]);
  return { invoices, orders };
}
export async function dashboardStats() {
  const { invoices, orders } = await invoiceData();
  const totalExceptions = invoices.filter(
    (i) => inspectInvoice(i, invoices, orders).flags.length > 0,
  ).length;
  const reviewed = invoices.filter(
    (i) => i.status !== "Pending" && i.aiRecommendation !== null,
  );
  const overridden = reviewed.filter((i) => i.humanOverride !== null);
  const resolved = invoices.filter((i) => i.resolvedAt);
  return {
    totalInvoices: invoices.length,
    totalExceptions,
    pending: invoices.filter((i) => i.status === "Pending").length,
    overrideRate: reviewed.length
      ? (overridden.length / reviewed.length) * 100
      : 0,
    reviewedWithAI: reviewed.length,
    averageResolutionMinutes: resolved.length
      ? resolved.reduce(
          (sum, i) =>
            sum + (i.resolvedAt!.getTime() - i.createdAt.getTime()) / 60000,
          0,
        ) / resolved.length
      : null,
    statusBreakdown: Object.fromEntries(
      statuses.map((status) => [
        status,
        invoices.filter((i) => i.status === status).length,
      ]),
    ),
  };
}
