import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { invoiceData, inspectInvoice } from "@/lib/invoices";
import { invoiceView } from "@/lib/invoice-view";
import { InvoiceTable } from "@/components/invoice-table";
export default async function Invoices() {
  if (!(await getServerSession(authOptions))) redirect("/login");
  const { invoices, orders } = await invoiceData();
  return (
    <InvoiceTable
      initial={invoices.map((i) =>
        invoiceView(i, inspectInvoice(i, invoices, orders)),
      )}
    />
  );
}
