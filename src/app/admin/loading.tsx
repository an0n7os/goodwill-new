import React from "react";

export default function AdminLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading page"
      className="flex flex-col gap-6 animate-pulse motion-reduce:animate-none"
    >
      <div className="flex flex-col gap-2">
        <div className="h-7 w-44 rounded-lg bg-ink/10" />
        <div className="h-4 w-72 max-w-full rounded-md bg-ink/[0.06]" />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="adm-card p-5 h-24 bg-white/80" />
        ))}
      </div>

      <div className="adm-card p-5 h-72 bg-white/80" />
    </div>
  );
}
