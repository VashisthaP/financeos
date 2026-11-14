import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
export function Card({
  className = "",
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`rounded-xl border border-[#dce2d8] bg-white shadow-sm ${className}`}
      {...props}
    />
  );
}
export function Button({
  className = "",
  variant = "primary",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "outline" | "danger";
}) {
  return (
    <button
      className={`inline-flex items-center justify-center rounded-lg px-4 py-2.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${variant === "primary" ? "bg-[#234c3f] text-white hover:bg-[#18382e]" : variant === "danger" ? "bg-[#a53d32] text-white hover:bg-[#873127]" : "border border-[#cbd3cc] bg-white text-[#234c3f] hover:bg-[#eef2e9]"} ${className}`}
      {...props}
    />
  );
}
export function Badge({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "good" | "warning" | "bad";
}) {
  const colors = {
    neutral: "bg-[#edf0eb] text-[#526052]",
    good: "bg-[#e5f2e8] text-[#25603c]",
    warning: "bg-[#fff0d6] text-[#8b580e]",
    bad: "bg-[#fce8e5] text-[#9a332b]",
  };
  return (
    <span
      className={`inline-flex rounded-md px-2.5 py-1 text-xs font-medium ${colors[tone]}`}
    >
      {children}
    </span>
  );
}
export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge
      tone={
        status === "Approved"
          ? "good"
          : status === "Rejected"
            ? "bad"
            : status === "Escalated"
              ? "warning"
              : "neutral"
      }
    >
      {status}
    </Badge>
  );
}
export function Table({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">{children}</table>
    </div>
  );
}
export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea rows={4} {...props} />;
}
export const money = (amount: number) =>
  new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(
    amount,
  );
