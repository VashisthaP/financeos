"use client";
import { useState } from "react";
import { Button } from "./ui";
import { useToast } from "./toast";
import { fetchJson } from "@/lib/client";
import type { InvoiceFields } from "@/lib/invoice-fields";

type Draft = {
  invoiceNumber: string;
  vendorName: string;
  amount: string;
  poNumber: string;
  taxAmount: string;
  invoiceDate: string;
};
type Validation = { missing: string[]; flags: string[] };
export function InvoiceForm({
  onSaved,
  editing,
}: {
  onSaved: () => void | Promise<void>;
  editing?: InvoiceFields & { id: string; updatedAt: string };
}) {
  const [draft, setDraft] = useState<Draft>({
    invoiceNumber: editing?.invoiceNumber ?? "",
    vendorName: editing?.vendorName ?? "",
    amount: editing ? String(editing.amount) : "",
    poNumber: editing?.poNumber ?? "",
    taxAmount:
      editing?.taxAmount === null || editing?.taxAmount === undefined
        ? ""
        : String(editing.taxAmount),
    invoiceDate: editing?.invoiceDate ?? "",
  });
  const [validation, setValidation] = useState<Validation | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [reason, setReason] = useState("");
  const toast = useToast();
  async function sendForm(url: string, form: FormData) {
    const response = await fetch(url, { method: "POST", body: form });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? "Upload failed.");
    return result;
  }
  return (
    <form
      className="grid gap-4 md:grid-cols-2"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        try {
          const fields = {
            ...draft,
            amount: Number(draft.amount),
            poNumber: draft.poNumber || null,
            taxAmount: draft.taxAmount === "" ? null : Number(draft.taxAmount),
            invoiceDate: draft.invoiceDate || null,
          };
          if (editing)
            await fetchJson(`/api/invoices/${editing.id}`, {
              method: "PATCH",
              body: JSON.stringify({
                ...fields,
                editReason: reason,
                updatedAt: editing.updatedAt,
              }),
            });
          else if (file) {
            const form = new FormData();
            form.set("file", file);
            form.set("confirmed", String(reviewed));
            for (const [key, value] of Object.entries(fields))
              form.set(key, String(value ?? ""));
            await sendForm("/api/invoices", form);
          } else
            await fetchJson("/api/invoices", {
              method: "POST",
              body: JSON.stringify(fields),
            });
          await onSaved();
          toast(
            editing
              ? "Fields updated and PO rematched. Previous advice is retained in history; a fresh review is required."
              : "Invoice saved and matched against the PO register.",
          );
        } catch (error) {
          toast(
            error instanceof Error
              ? error.message
              : "Invoice could not be saved.",
            true,
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      {!editing && (
        <div className="md:col-span-2 rounded-lg border border-dashed border-[#aebea6] bg-[#f7f9f3] p-4">
          <label htmlFor="pdf">Upload invoice PDF or image (optional)</label>
          <input
            id="pdf"
            type="file"
            accept=".pdf,.jpg,.jpeg,.jfif,.png,application/pdf,image/jpeg,image/png"
            disabled={busy}
            onChange={async (event) => {
              const selected = event.target.files?.[0];
              setFile(null);
              setNotice("");
              setReviewed(false);
              setValidation(null);
              setDraft({
                invoiceNumber: "",
                vendorName: "",
                amount: "",
                poNumber: "",
                taxAmount: "",
                invoiceDate: "",
              });
              if (!selected) return;
              setBusy(true);
              try {
                if (selected.size > 5 * 1024 * 1024)
                  throw new Error("Files must be 5 MB or smaller.");
                const form = new FormData();
                form.set("file", selected);
                const preview = await sendForm("/api/invoices/extract", form);
                const fields: Partial<InvoiceFields> = preview.fields;
                setDraft({
                  invoiceNumber: fields.invoiceNumber ?? "",
                  vendorName: fields.vendorName ?? "",
                  poNumber: fields.poNumber ?? "",
                  amount:
                    fields.amount === undefined ? "" : String(fields.amount),
                  taxAmount:
                    fields.taxAmount === undefined
                      ? ""
                      : String(fields.taxAmount),
                  invoiceDate: fields.invoiceDate ?? "",
                });
                setValidation(preview.validation);
                setFile(selected);
                setNotice(preview.message);
              } catch (error) {
                event.target.value = "";
                toast(
                  error instanceof Error
                    ? error.message
                    : "File could not be read.",
                  true,
                );
              } finally {
                setBusy(false);
              }
            }}
          />
          <p className="mt-2 text-xs text-[#66776e]">
            Up to 5 MB / 20 pages. PDF, JPG, JFIF or PNG. Text PDFs are read
            locally; scans and photos are read by a vision model when one is
            configured.
          </p>
          {notice && (
            <p role="status" className="mt-3 text-sm text-[#526052]">
              {notice}
            </p>
          )}
          {validation && (
            <div className="mt-3 rounded-lg bg-white p-3 text-sm" role="status">
              <p className="font-semibold">
                Validation preview (against PO and vendor records)
              </p>
              {validation.missing.length > 0 && (
                <p className="mt-1 text-amber-800">
                  Not found on the invoice: {validation.missing.join(", ")}
                </p>
              )}
              {validation.flags.length > 0 ? (
                <ul className="mt-1 list-disc pl-5 text-red-800">
                  {validation.flags.map((flag) => (
                    <li key={flag}>{flag}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-green-800">No exceptions detected.</p>
              )}
            </div>
          )}
        </div>
      )}
      {editing && (
        <p className="md:col-span-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Changing source fields reopens the invoice as Pending and clears
          active AI advice and decisions. Their audit history is preserved.
        </p>
      )}
      {(
        [
          ["invoiceNumber", "Invoice number"],
          ["vendorName", "Vendor name"],
          ["amount", "Amount (AUD)"],
          ["poNumber", "PO reference (optional)"],
          ["invoiceDate", "Invoice date (optional)"],
          ["taxAmount", "Tax amount (optional)"],
        ] as const
      ).map(([name, label]) => (
        <div key={name}>
          <label htmlFor={name}>{label}</label>
          <input
            id={name}
            name={name}
            value={draft[name]}
            disabled={busy}
            required={
              name !== "poNumber" &&
              name !== "invoiceDate" &&
              name !== "taxAmount"
            }
            type={
              name === "amount" || name === "taxAmount"
                ? "number"
                : name === "invoiceDate"
                  ? "date"
                  : "text"
            }
            step={name === "amount" || name === "taxAmount" ? ".01" : undefined}
            min={
              name === "amount" ? ".01" : name === "taxAmount" ? "0" : undefined
            }
            maxLength={name === "vendorName" ? 200 : 100}
            onChange={(event) => {
              setDraft({ ...draft, [name]: event.target.value });
              setReviewed(false);
            }}
          />
        </div>
      ))}
      {editing && (
        <div className="md:col-span-2">
          <label htmlFor="editReason">Reason for correction</label>
          <textarea
            id="editReason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            required
            maxLength={2000}
            disabled={busy}
          />
        </div>
      )}
      {file && (
        <label className="md:col-span-2 flex items-center gap-2">
          <input
            type="checkbox"
            className="w-auto"
            checked={reviewed}
            required
            onChange={(event) => setReviewed(event.target.checked)}
          />
          I checked these fields against the original document.
        </label>
      )}
      <Button
        type="submit"
        disabled={busy || (!!file && !reviewed)}
        className="md:col-span-2"
      >
        {busy ? "Processing…" : editing ? "Save corrections" : "Create invoice"}
      </Button>
    </form>
  );
}
