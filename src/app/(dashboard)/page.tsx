import Link from "next/link";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { dashboardStats, statuses } from "@/lib/invoices";
import { Card, StatusBadge } from "@/components/ui";
export default async function Dashboard() {
  if (!(await getServerSession(authOptions))) redirect("/login");
  const stats = await dashboardStats();
  const cards = [
    [
      "Exception volume",
      stats.totalExceptions,
      "Invoices with matching discrepancies",
    ],
    ["Awaiting review", stats.pending, "A human decision is still needed"],
    [
      "Human override rate",
      `${stats.overrideRate.toFixed(1)}%`,
      `${stats.reviewedWithAI} reviewed invoices with AI advice`,
    ],
    [
      "Avg. resolution time",
      stats.averageResolutionMinutes === null
        ? "—"
        : `${stats.averageResolutionMinutes.toFixed(1)} min`,
      "From receipt to approval or rejection",
    ],
  ];
  return (
    <>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-2">Your operations at a glance</p>
          <h1 className="text-4xl font-semibold">
            A clearer view of payables.
          </h1>
          <p className="mt-3 text-sm text-[#66776e]">
            {stats.totalInvoices} invoices in your workspace. Every decision
            accounted for.
          </p>
        </div>
        <Link
          href="/invoices"
          className="rounded-lg bg-[#234c3f] px-5 py-3 text-sm text-white"
        >
          Open invoice desk →
        </Link>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {cards.map(([label, value, detail]) => (
          <Card key={label} className="p-6">
            <p className="eyebrow">{label}</p>
            <p className="mono my-5 text-4xl tracking-tight">{value}</p>
            <p className="text-xs leading-relaxed text-[#66776e]">{detail}</p>
          </Card>
        ))}
      </div>
      <div className="mt-8 grid gap-6 xl:grid-cols-[1.7fr_1fr]">
        <Card className="p-7">
          <h2 className="text-xl font-semibold">Where invoices stand</h2>
          <p className="mb-7 mt-1 text-sm text-[#66776e]">
            Status changes only after a human review.
          </p>
          {statuses.map((status) => (
            <div key={status} className="mb-5">
              <div className="mb-2 flex justify-between">
                <StatusBadge status={status} />
                <span className="mono text-sm">
                  {stats.statusBreakdown[status]}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[#edf0e8]">
                <div
                  className={`h-full rounded-full ${status === "Rejected" ? "bg-[#b96758]" : status === "Escalated" ? "bg-[#c7a45d]" : "bg-[#527b58]"}`}
                  style={{
                    width: `${stats.totalInvoices ? (stats.statusBreakdown[status] / stats.totalInvoices) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </Card>
        <Card className="bg-[#edf1e5] p-7">
          <p className="eyebrow">Built for financial control</p>
          <h2 className="my-5 text-3xl leading-tight">
            A second pair of eyes.
            <br />
            Not the final word.
          </h2>
          <p className="text-sm leading-7 text-[#526052]">
            Match the invoice. Review the AI rationale. Approve, escalate, or
            reject with your own judgment. Overrides and AI recommendations stay
            in the audit history.
          </p>
          <p className="mt-6 border-t border-[#cdd8c3] pt-5 text-xs text-[#526052]">
            Exception volume includes historical exceptions. Escalated invoices
            remain unresolved.
          </p>
        </Card>
      </div>
    </>
  );
}
