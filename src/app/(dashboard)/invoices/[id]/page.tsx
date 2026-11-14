import { getServerSession } from "next-auth";
import { redirect, notFound } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { invoiceData, inspectInvoice } from "@/lib/invoices";
import { invoiceView } from "@/lib/invoice-view";
import { InvoiceDetail } from "@/components/invoice-detail";
export default async function Detail({ params }: { params: { id: string } }) {
  if (!(await getServerSession(authOptions))) redirect("/login");
  const { invoices, orders } = await invoiceData();
  const invoice = invoices.find((i) => i.id === params.id);
  if (!invoice) notFound();
  const logs = await prisma.auditLog.findMany({
    where: { entityId: params.id },
    include: { user: { select: { email: true } } },
    orderBy: { timestamp: "desc" },
  });
  const document = await prisma.invoiceDocument.findUnique({
    where: { invoiceId: params.id },
    select: { fileName: true },
  });
  return (
    <InvoiceDetail
      documentName={document?.fileName ?? null}
      invoice={invoiceView(invoice, inspectInvoice(invoice, invoices, orders))}
      audit={logs.map(({ user, timestamp, ...entry }) => ({
        ...entry,
        email: user.email,
        timestamp: timestamp.toISOString(),
      }))}
    />
  );
}
