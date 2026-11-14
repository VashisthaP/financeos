"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, StatusBadge, Table, money } from "./ui";
import { useToast } from "./toast";
import { fetchJson } from "@/lib/client";
import type { InvoiceView } from "@/lib/invoice-view";
import { InvoiceForm } from "./invoice-form";
export function InvoiceTable({ initial }: { initial: InvoiceView[] }) {
  const [rows, setRows] = useState(initial);
  const [status, setStatus] = useState("");
  const [query, setQuery] = useState("");
  const [exceptions, setExceptions] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const toast = useToast();
  const router = useRouter();
  async function reload() {
    setRows(
      await fetchJson<InvoiceView[]>(
        `/api/invoices?${new URLSearchParams({ status, q: query, exceptions: String(exceptions) })}`,
      ),
    );
    router.refresh();
  }
  return (
    <>
      <div className="mb-8 flex items-end justify-between">
        <div>
          <p className="eyebrow mb-2">Accounts payable</p>
          <h1 className="text-4xl font-semibold">Invoice desk</h1>
          <p className="mt-3 text-sm text-[#66776e]">
            Find the exception. Understand the reason. Decide what happens next.
          </p>
        </div>
        <Button onClick={() => setShowNew(!showNew)}>
          {showNew ? "Close form" : "+ New invoice"}
        </Button>
      </div>
      {showNew && (
        <Card className="mb-6 p-6">
          <h2 className="mb-5 text-xl font-semibold">Enter invoice details</h2>
          <InvoiceForm
            onSaved={async () => {
              setShowNew(false);
              await reload();
            }}
          />
        </Card>
      )}
      <Card>
        <form
          className="flex flex-wrap items-end gap-4 border-b border-[#dce2d8] p-5"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy("filter");
            try {
              await reload();
            } catch (error) {
              toast(
                error instanceof Error
                  ? error.message
                  : "Could not load invoices.",
                true,
              );
            } finally {
              setBusy(null);
            }
          }}
        >
          <div className="min-w-52 flex-1">
            <label htmlFor="search">Search invoices</label>
            <input
              id="search"
              placeholder="Invoice, vendor or PO…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="status">Status</label>
            <select
              id="status"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="">All statuses</option>
              {["Pending", "Approved", "Escalated", "Rejected"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
          <label className="flex h-11 items-center gap-2">
            <input
              className="w-auto"
              type="checkbox"
              checked={exceptions}
              onChange={(event) => setExceptions(event.target.checked)}
            />
            Exceptions only
          </label>
          <Button variant="outline" disabled={busy !== null}>
            {busy === "filter" ? "Loading…" : "Apply filters"}
          </Button>
        </form>
        <Table>
          <thead>
            <tr>
              <th>Invoice / Vendor</th>
              <th>PO reference</th>
              <th>Amount</th>
              <th>Checks</th>
              <th>Status</th>
              <th>AI triage</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((invoice) => (
              <tr key={invoice.id} className="hover:bg-[#fafbf7]">
                <td>
                  <Link
                    className="font-semibold text-[#234c3f] hover:underline"
                    href={`/invoices/${invoice.id}`}
                  >
                    {invoice.invoiceNumber}
                  </Link>
                  <p className="mt-1 text-xs text-[#66776e]">
                    {invoice.vendorName}
                  </p>
                </td>
                <td className="mono text-xs">
                  {invoice.poNumber ?? "Not supplied"}
                </td>
                <td className="mono whitespace-nowrap">
                  {money(invoice.amount)}
                </td>
                <td>
                  <Badge tone={invoice.flags.length ? "warning" : "good"}>
                    {invoice.flags.length
                      ? `${invoice.flags.length} exception${invoice.flags.length > 1 ? "s" : ""}`
                      : "Matched"}
                  </Badge>
                </td>
                <td>
                  <StatusBadge status={invoice.status} />
                </td>
                <td>
                  <Button
                    variant="outline"
                    disabled={busy !== null || invoice.status !== "Pending"}
                    onClick={async () => {
                      setBusy(invoice.id);
                      try {
                        await fetchJson("/api/invoices/triage", {
                          method: "POST",
                          body: JSON.stringify({ invoiceId: invoice.id }),
                        });
                        await reload();
                        toast(
                          "AI recommendation saved. Human review is required.",
                        );
                      } catch (error) {
                        toast(
                          error instanceof Error
                            ? error.message
                            : "Triage failed.",
                          true,
                        );
                      } finally {
                        setBusy(null);
                      }
                    }}
                  >
                    {busy === invoice.id
                      ? "Analyzing…"
                      : invoice.aiRecommendation
                        ? "Re-triage"
                        : "Triage"}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
        {!rows.length && (
          <div className="p-12 text-center text-sm text-[#66776e]">
            No invoices match these filters. Adjust your search or add an
            invoice.
          </div>
        )}
        <div className="border-t border-[#dce2d8] px-5 py-4 text-xs text-[#66776e]">
          {rows.length} invoices · AI recommendations never change invoice
          status automatically.
        </div>
      </Card>
    </>
  );
}
