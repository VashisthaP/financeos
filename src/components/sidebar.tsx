"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
export function Sidebar({ email }: { email: string }) {
  const path = usePathname();
  return (
    <aside className="flex flex-col bg-[#183d32] p-6 text-white lg:fixed lg:inset-y-0 lg:w-60">
      <Link href="/" className="mb-10 text-2xl font-semibold tracking-tight">
        Finance<span className="text-[#d6bd78]">OS</span>
      </Link>
      <p className="mb-3 text-[10px] uppercase tracking-[.2em] text-[#a9c0ae]">
        Workspace
      </p>
      <nav className="flex gap-2 lg:flex-col">
        {[
          ["/", "Overview"],
          ["/invoices", "Invoice desk"],
        ].map(([href, label]) => (
          <Link
            key={href}
            href={href}
            aria-current={
              (href === "/" ? path === href : path.startsWith(href))
                ? "page"
                : undefined
            }
            className={`rounded-lg px-4 py-3 text-sm ${(href === "/" ? path === href : path.startsWith(href)) ? "bg-[#315345] text-white" : "text-[#c5d4c7] hover:bg-[#284b3d]"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <div className="mt-auto pt-10">
        <p className="mb-5 border-t border-[#416151] pt-5 text-xs leading-relaxed text-[#bbcfba]">
          AI recommends.
          <br />
          People decide.
        </p>
        <p className="break-all text-xs">{email}</p>
        <button
          className="mt-3 text-xs text-[#d6bd78] hover:underline"
          onClick={() => signOut({ callbackUrl: "/login" })}
        >
          Sign out
        </button>
      </div>
    </aside>
  );
}
