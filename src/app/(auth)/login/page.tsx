"use client";
import { signIn } from "next-auth/react";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
export default function Login() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <section className="flex flex-col justify-between bg-[#183d32] p-10 text-[#faf9f2] lg:p-16">
        <div className="text-2xl font-semibold tracking-tight">
          Finance<span className="text-[#d6bd78]">OS</span>
        </div>
        <div className="my-16 max-w-lg">
          <p className="mb-6 text-xs uppercase tracking-[.2em] text-[#bbcfba]">
            Accounts payable / Exception desk
          </p>
          <h1 className="text-5xl leading-tight lg:text-6xl">
            Less chasing.
            <br />
            More control.
          </h1>
          <p className="mt-6 text-lg leading-relaxed text-[#cbd8cd]">
            AI helps explain the exception.
            <br />
            You make the decision.
          </p>
        </div>
        <p className="text-xs text-[#bbcfba]">
          LOCAL DEMO · HUMAN-LED FINANCE OPERATIONS
        </p>
      </section>
      <section className="flex items-center justify-center p-8">
        <form
          className="w-full max-w-sm"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError("");
            const form = new FormData(event.currentTarget);
            try {
              const result = await signIn("credentials", {
                email: form.get("email"),
                password: form.get("password"),
                redirect: false,
              });
              if (!result?.ok) setError("Email or password is incorrect.");
              else {
                router.push("/");
                router.refresh();
              }
            } catch {
              setError("Unable to sign in. Please try again.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <p className="eyebrow mb-3">Welcome back</p>
          <h2 className="mb-2 text-3xl font-semibold">Sign in to your desk</h2>
          <p className="mb-8 text-sm text-[#66776e]">
            Review invoices with a clear audit trail.
          </p>
          <label htmlFor="email">Work email</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            defaultValue="finance@demo.com"
            required
          />
          <label className="mt-5" htmlFor="password">
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
          {error && (
            <p role="alert" className="mt-4 text-sm text-red-700">
              {error}
            </p>
          )}
          <Button className="mt-6 w-full" disabled={busy}>
            {busy ? "Signing in…" : "Open FinanceOS"}
          </Button>
          <p className="mt-6 rounded-lg border border-[#dce2d8] p-4 text-xs leading-relaxed text-[#66776e]">
            Demo account: finance@demo.com
            <br />
            Password: demo1234
          </p>
        </form>
      </section>
    </main>
  );
}
