import type { Invoice, PurchaseOrder } from "@prisma/client";
export type InvoiceView = Omit<
  Invoice,
  "createdAt" | "updatedAt" | "resolvedAt"
> & {
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  po: PurchaseOrder | null;
  flags: string[];
  duplicates: string[];
};
export function invoiceView(
  invoice: Invoice & { po: PurchaseOrder | null },
  evidence: { flags: string[]; duplicates: string[] },
): InvoiceView {
  return {
    ...invoice,
    ...evidence,
    createdAt: invoice.createdAt.toISOString(),
    updatedAt: invoice.updatedAt.toISOString(),
    resolvedAt: invoice.resolvedAt?.toISOString() ?? null,
  };
}
