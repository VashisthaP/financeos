import { NextResponse } from "next/server";
import { z } from "zod";
import { api, ApiError, authenticated, body } from "@/lib/api";
import { decisionStatus } from "@/lib/invoices";
import { prisma } from "@/lib/prisma";
import { invoiceFields } from "@/lib/invoice-fields";
const input = z
  .object({
    decision: z.enum(["approve", "escalate", "reject"]),
    overrideReason: z.string().trim().max(2000).default(""),
    updatedAt: z.string().datetime(),
  })
  .strict();
const editInput = invoiceFields
  .extend({
    updatedAt: z.string().datetime(),
    editReason: z
      .string()
      .trim()
      .min(1, "Explain why the invoice fields changed")
      .max(2000),
  })
  .strict();
const patchInput = z.union([input, editInput]);
export async function PATCH(
  request: Request,
  { params }: { params: { id: string } },
) {
  return api(async () => {
    const userId = await authenticated(request);
    const data = patchInput.parse(await body(request));
    const invoice = await prisma.$transaction(async (tx) => {
      const old = await tx.invoice.findUnique({ where: { id: params.id } });
      if (!old) throw new ApiError(404, "Invoice not found.");
      if (old.updatedAt.toISOString() !== data.updatedAt)
        throw new ApiError(409, "Invoice changed. Refresh before saving.");
      if (!("decision" in data)) {
        const fields = {
          invoiceNumber: data.invoiceNumber,
          vendorName: data.vendorName,
          poNumber: data.poNumber || null,
          amount: data.amount,
          taxAmount: data.taxAmount ?? null,
          invoiceDate: data.invoiceDate || null,
        };
        if (
          old.invoiceNumber === fields.invoiceNumber &&
          old.vendorName === fields.vendorName &&
          old.poNumber === fields.poNumber &&
          old.amount === fields.amount &&
          old.taxAmount === fields.taxAmount &&
          old.invoiceDate === fields.invoiceDate
        )
          throw new ApiError(400, "No invoice fields have changed.");
        const po = fields.poNumber
          ? await tx.purchaseOrder.findUnique({
              where: { poNumber: fields.poNumber },
            })
          : null;
        const next = {
          ...fields,
          poId: po?.id ?? null,
          status: "Pending",
          aiRecommendation: null,
          aiRationale: null,
          aiConfidence: null,
          aiFlags: null,
          humanOverride: null,
          overrideReason: null,
          resolvedAt: null,
        };
        const changed = await tx.invoice.updateMany({
          where: { id: old.id, updatedAt: old.updatedAt },
          data: next,
        });
        if (!changed.count)
          throw new ApiError(409, "Invoice changed. Refresh before saving.");
        await tx.auditLog.create({
          data: {
            userId,
            entityType: "Invoice",
            entityId: old.id,
            action: "UPDATE_FIELDS",
            oldValue: JSON.stringify(old),
            newValue: JSON.stringify({ ...next, editReason: data.editReason }),
          },
        });
        return tx.invoice.findUniqueOrThrow({ where: { id: old.id } });
      }
      const status = decisionStatus[data.decision];
      const override =
        old.aiRecommendation !== null && old.aiRecommendation !== data.decision;
      if (
        (override ||
          !old.aiRecommendation ||
          (old.status !== "Pending" && old.status !== status)) &&
        !data.overrideReason
      )
        throw new ApiError(
          400,
          "Provide a reason for an override or manual decision.",
        );
      const next = {
        status,
        humanOverride: override ? data.decision : null,
        overrideReason: data.overrideReason || null,
        resolvedAt:
          status === "Escalated" ? null : (old.resolvedAt ?? new Date()),
      };
      const changed = await tx.invoice.updateMany({
        where: { id: old.id, updatedAt: old.updatedAt },
        data: next,
      });
      if (!changed.count)
        throw new ApiError(409, "Invoice changed. Refresh before saving.");
      await tx.auditLog.create({
        data: {
          userId,
          entityType: "Invoice",
          entityId: old.id,
          action: override ? "HUMAN_OVERRIDE" : data.decision.toUpperCase(),
          oldValue: JSON.stringify({
            status: old.status,
            humanOverride: old.humanOverride,
            overrideReason: old.overrideReason,
            aiRecommendation: old.aiRecommendation,
          }),
          newValue: JSON.stringify({ ...next, decision: data.decision }),
        },
      });
      return tx.invoice.findUniqueOrThrow({ where: { id: old.id } });
    });
    return NextResponse.json(invoice);
  });
}
