"use client";
import { createContext, useContext, useState } from "react";
type Notice = { message: string; error: boolean };
const ToastContext = createContext<(message: string, error?: boolean) => void>(
  () => {},
);
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [notice, setNotice] = useState<Notice | null>(null);
  return (
    <ToastContext.Provider
      value={(message, error = false) => setNotice({ message, error })}
    >
      {children}
      {notice && (
        <div
          role={notice.error ? "alert" : "status"}
          className={`fixed bottom-6 right-6 z-50 flex max-w-lg items-start gap-4 rounded-xl border p-4 shadow-lg ${notice.error ? "border-red-200 bg-red-50 text-red-900" : "border-green-200 bg-white text-green-900"}`}
        >
          <p>{notice.message}</p>
          <button
            aria-label="Dismiss notification"
            onClick={() => setNotice(null)}
          >
            ×
          </button>
        </div>
      )}
    </ToastContext.Provider>
  );
}
export const useToast = () => useContext(ToastContext);
