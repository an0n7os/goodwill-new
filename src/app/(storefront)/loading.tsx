import React from "react";

export default function StorefrontLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading"
      className="w-full min-h-[65vh] flex flex-col items-center justify-center px-4 bg-paper"
    >
      <span className="w-8 h-8 rounded-full border-[2.5px] border-ink/10 border-t-ink animate-spin motion-reduce:animate-none" />
      <span className="mt-3.5 text-xs font-medium tracking-[0.14em] uppercase text-slate-500">
        Loading
      </span>
    </div>
  );
}
