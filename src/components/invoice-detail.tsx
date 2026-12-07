"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { InvoiceView } from "@/lib/invoice-view";
import { fetchJson } from "@/lib/client";
import { Badge, Button, Card, StatusBadge, Textarea, money } from "./ui";
import { useToast } from "./toast";
import { InvoiceForm } from "./invoice-form";
export function InvoiceDetail({
  invoice,
  audit,
  documentName,
}: {
  invoice: InvoiceView;
  documentName: string | null;
  audit: {
    id: string;
    action: string;
    timestamp: string;
    oldValue: string | null;
    newValue: string | null;
    email: string;
  }[];
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [editing, setEditing] = useState(false);
  const router = useRouter();
  const toast = useToast();
  async function decide(decision: string) {
    setBusy(true);
    try {
      await fetchJson(`/api/invoices/${invoice.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          decision,
          overrideReason: reason,
          updatedAt: invoice.updatedAt,
        }),
      });
      toast("Your decision and audit record have been saved.");
      setReason("");
      router.refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Decision failed.", true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Link className="text-sm text-[#66776e] hover:underline" href="/invoices">
        ← Back to invoice desk
      </Link>
      <div className="my-7 flex items-center gap-4">
        <h1 className="mono text-3xl font-semibold">{invoice.invoiceNumber}</h1>
        <StatusBadge status={invoice.status} />
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <div className="space-y-6">
          <Card className="p-7">
            <p className="eyebrow mb-5">Invoice details</p>
            <div className="mb-5 flex flex-wrap items-center gap-4">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setEditing(!editing)}
              >
                {editing ? "Cancel corrections" : "Edit invoice fields"}
              </Button>
              {documentName && (
                <a
                  className="text-sm underline"
                  href={`/api/invoices/${invoice.id}/document`}
                >
                  Download original document
                </a>
              )}
            </div>
            {editing && (
              <div className="mb-6">
                <InvoiceForm
                  key={invoice.updatedAt}
                  editing={invoice}
                  onSaved={() => {
                    setEditing(false);
                    setFailure("");
                    router.refresh();
                  }}
                />
              </div>
            )}
            <h2 className="text-2xl font-semibold">{invoice.vendorName}</h2>
            <p className="mono my-6 text-4xl">{money(invoice.amount)}</p>
            <dl className="grid grid-cols-2 gap-5 text-sm">
              <div>
                <dt className="text-[#66776e]">PO reference</dt>
                <dd className="mono mt-1">
                  {invoice.poNumber ?? "Not supplied"}
                </dd>
              </div>
              <div>
                <dt className="text-[#66776e]">Invoice date</dt>
                <dd className="mt-1">{invoice.invoiceDate ?? "Not supplied"}</dd>
              </div>
              <div>
                <dt className="text-[#66776e]">Tax amount</dt>
                <dd className="mono mt-1">
                  {invoice.taxAmount === null || invoice.taxAmount === undefined
                    ? "Not supplied"
                    : money(invoice.taxAmount)}
                </dd>
              </div>
              <div>
                <dt className="text-[#66776e]">Received</dt>
                <dd className="mt-1">
                  {new Date(invoice.createdAt).toLocaleDateString("en-GB")}
                </dd>
              </div>
              <div>
                <dt className="text-[#66776e]">Approved PO amount</dt>
                <dd className="mono mt-1">
                  {invoice.po
                    ? money(invoice.po.approvedAmount)
                    : "No matching PO"}
                </dd>
              </div>
              <div>
                <dt className="text-[#66776e]">Cost centre / PO status</dt>
                <dd className="mt-1">
                  {invoice.po
                    ? `${invoice.po.costCentre} / ${invoice.po.status}`
                    : "—"}
                </dd>
              </div>
            </dl>
          </Card>
          <Card className="p-7">
            <h2 className="mb-4 text-xl font-semibold">Matching checks</h2>
            <div className="flex flex-wrap gap-2">
              {invoice.flags.length ? (
                invoice.flags.map((flag) => (
                  <Badge key={flag} tone="warning">
                    {flag}
                  </Badge>
                ))
              ) : (
                <Badge tone="good">No discrepancies detected</Badge>
              )}
            </div>
            {invoice.duplicates.length > 0 && (
              <p className="mt-4 text-sm text-[#66776e]">
                Earlier match: {invoice.duplicates.join(", ")}
              </p>
            )}
          </Card>
        </div>
        <Card className="overflow-hidden">
          <div className="border-b border-[#dce2d8] bg-[#edf1e5] p-7">
            <div className="flex items-center justify-between">
              <p className="eyebrow">AI recommendation</p>
              <Badge>Advisory only</Badge>
            </div>
            <h2 className="mb-3 mt-5 text-3xl font-semibold capitalize">
              {invoice.aiRecommendation ?? "Ready for a second look"}
            </h2>
            <p className="text-sm leading-7">
              {invoice.aiRationale ??
                "Run AI triage to get a recommendation grounded in the PO register and matching checks."}
            </p>
            {invoice.aiConfidence !== null && (
              <p className="mt-4 text-xs text-[#66776e]">
                Model-reported confidence:{" "}
                {Math.round(invoice.aiConfidence * 100)}% · Not a guarantee
              </p>
            )}
            {failure && (
              <p
                role="alert"
                className="mt-4 rounded-lg bg-[#fff0d6] p-3 text-sm text-[#8b580e]"
              >
                {failure}
                {invoice.aiRecommendation &&
                  " The earlier recommendation remains visible; no new advice was generated."}
              </p>
            )}
            <Button
              className="mt-5"
              variant="outline"
              disabled={busy || editing || invoice.status !== "Pending"}
              onClick={async () => {
                setBusy(true);
                setFailure("");
                try {
                  await fetchJson("/api/invoices/triage", {
                    method: "POST",
                    body: JSON.stringify({ invoiceId: invoice.id }),
                  });
                  toast("AI recommendation saved. Review before deciding.");
                  router.refresh();
                } catch (error) {
                  const message =
                    error instanceof Error ? error.message : "Triage failed.";
                  setFailure(message);
                  toast(message, true);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy
                ? "Working…"
                : invoice.aiRecommendation
                  ? "Run triage again"
                  : "Run AI triage"}
            </Button>
          </div>
          <div className="p-7">
            <h3 className="text-xl font-semibold">Your decision</h3>
            <p className="my-3 text-sm leading-6 text-[#66776e]">
              AI never approves on your behalf. A reason is required when you
              override AI advice or decide without it.
            </p>
            <label htmlFor="overrideReason">
              Override / manual decision reason
            </label>
            <Textarea
              id="overrideReason"
              maxLength={2000}
              placeholder="Explain the evidence behind your decision…"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <div className="mt-4 flex flex-wrap gap-3">
              <Button
                disabled={busy || editing}
                onClick={() => decide("approve")}
              >
                Approve
              </Button>
              <Button
                variant="outline"
                disabled={busy || editing}
                onClick={() => decide("escalate")}
              >
                Escalate
              </Button>
              <Button
                variant="danger"
                disabled={busy || editing}
                onClick={() => decide("reject")}
              >
                Reject
              </Button>
            </div>
            {invoice.overrideReason && (
              <p className="mt-5 border-t pt-4 text-sm">
                <span className="font-medium">Last review note:</span>{" "}
                {invoice.overrideReason}
              </p>
            )}
          </div>
        </Card>
      </div>
      <Card className="mt-7 p-7">
        <h2 className="mb-5 text-xl font-semibold">Decision history</h2>
        {audit.length ? (
          audit.map((entry) => (
            <details key={entry.id} className="border-t border-[#e4e7df] py-4">
              <summary className="cursor-pointer text-sm">
                <span className="font-medium">
                  {entry.action.replaceAll("_", " ")}
                </span>
                <span className="ml-3 text-xs text-[#66776e]">
                  {new Date(entry.timestamp).toLocaleString("en-GB")} ·{" "}
                  {entry.email}
                </span>
              </summary>
              <div className="mt-4 grid gap-4 text-xs md:grid-cols-2">
                <div>
                  <p className="mb-2 font-medium">Before</p>
                  <pre className="whitespace-pre-wrap break-words rounded-lg bg-[#f5f4ef] p-3">
                    {entry.oldValue ?? "No earlier value"}
                  </pre>
                </div>
                <div>
                  <p className="mb-2 font-medium">After</p>
                  <pre className="whitespace-pre-wrap break-words rounded-lg bg-[#f5f4ef] p-3">
                    {entry.newValue}
                  </pre>
                </div>
              </div>
            </details>
          ))
        ) : (
          <p className="text-sm text-[#66776e]">
            No decisions yet. AI triage and human reviews will appear here.
          </p>
        )}
      </Card>
    </>
  );
}
