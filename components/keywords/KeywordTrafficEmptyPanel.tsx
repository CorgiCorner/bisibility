import type { ReactNode } from "react";

export function KeywordTrafficEmptyPanel({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="mt-3 rounded-control border border-dashed border-border px-4 py-5">
      {children}
    </div>
  );
}
