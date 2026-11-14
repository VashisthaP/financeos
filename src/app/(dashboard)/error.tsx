"use client";
import { useEffect } from "react";
import { Button } from "@/components/ui";
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Workspace error:", error);
  }, [error]);
  return (
    <div role="alert" className="p-8">
      <h1 className="mb-3 text-2xl">Unable to load the workspace</h1>
      <p className="mb-5">
        Check that the local database has been migrated, then try again.
      </p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
