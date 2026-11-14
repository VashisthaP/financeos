import { NextResponse } from "next/server";
import { z } from "zod";
import { api, ApiError, authenticated, body } from "@/lib/api";
import { invoiceData, inspectInvoice } from "@/lib/invoices";
import { loadPrompt } from "@/lib/prompt-loader";
import { requestTriage, unavailable, type TriageResult } from "@/lib/openai";
import { prisma } from "@/lib/prisma";
export async function POST(request: Request) {
  return api(async () => {
    const userId = await authenticated(request);
    const { invoiceId } = z
      .object({ invoiceId: z.string().min(1) })
      .strict()
      .parse(await body(request));
    const { invoices, orders } = await invoiceData();
    const invoice = invoices.find((i) => i.id === invoiceId);
    if (!invoice) throw new ApiError(404, "Invoice not found.");
    if (invoice.status !== "Pending")
      throw new ApiError(409, "This invoice already has a human decision.");
    const evidence = inspectInvoice(invoice, invoices, orders);
    let result: TriageResult;
    try {
      const [system, user] = await Promise.all([
        loadPrompt("invoice-triage-system"),
        loadPrompt("invoice-triage-user", {
          invoiceNumber: JSON.stringify(invoice.invoiceNumber),
          vendorName: JSON.stringify(invoice.vendorName),
          vendorKnown: String(evidence.vendorKnown),
          amount: invoice.amount,
          poNumber: JSON.stringify(invoice.poNumber),
          poMatchStatus: JSON.stringify(invoice.po),
          discrepancies: JSON.stringify(evidence.flags),
          duplicateCheck: JSON.stringify(evidence.duplicates),
        }),
      ]);
      result = await requestTriage(system, user);
    } catch (error) {
      console.error("Prompt loading failed:", error);
      result = unavailable();
    }
    if (!result.ok) {
      await prisma.auditLog.create({
        data: {
          userId,
          entityType: "Invoice",
          entityId: invoiceId,
          action: "AI_TRIAGE_FAILED",
          newValue: JSON.stringify(result),
        },
      });
      return NextResponse.json(result, { status: 503 });
    }
    const data = result.data;
    const metadata = result.metadata;
    const updated = await prisma.$transaction(async (tx) => {
      const saved = await tx.invoice.updateMany({
        where: {
          id: invoiceId,
          updatedAt: invoice.updatedAt,
          status: "Pending",
        },
        data: {
          aiRecommendation: data.recommendation,
          aiRationale: data.rationale,
          aiConfidence: data.confidence,
          aiFlags: JSON.stringify(data.flags),
        },
      });
      if (!saved.count)
        throw new ApiError(
          409,
          "Invoice changed during triage. Refresh before retrying.",
        );
      const audit = await tx.auditLog.create({
        data: {
          userId,
          entityType: "Invoice",
          entityId: invoiceId,
          action: "AI_TRIAGE",
          oldValue: JSON.stringify({
            recommendation: invoice.aiRecommendation,
            rationale: invoice.aiRationale,
          }),
          newValue: JSON.stringify({
            ...data,
            promptVersion: "v2",
            ...metadata,
          }),
        },
      });
      const savedInvoice = await tx.invoice.findUniqueOrThrow({
        where: { id: invoiceId },
      });
      return { invoice: savedInvoice, auditId: audit.id };
    });
    return NextResponse.json({ ok: true, data, metadata, ...updated });
  });
}
