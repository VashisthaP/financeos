import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { Sidebar } from "@/components/sidebar";
import { ToastProvider } from "@/components/toast";
export const dynamic = "force-dynamic";
export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  return (
    <ToastProvider>
      <Sidebar email={session.user.email ?? ""} />
      <div className="lg:ml-60">
        <header className="flex items-center justify-between border-b border-[#dce2d8] bg-white/60 px-8 py-5">
          <span className="text-xs text-[#66776e]">
            Finance operations / Accounts payable
          </span>
          <span className="rounded-full bg-[#e6eddf] px-3 py-1 text-[10px] font-semibold uppercase tracking-wider">
            Local workspace
          </span>
        </header>
        <main className="page-enter mx-auto max-w-[1500px] p-6 lg:p-10">
          {children}
        </main>
      </div>
    </ToastProvider>
  );
}
