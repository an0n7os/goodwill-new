import React from "react";

export default function StorefrontLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading"
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-paper px-4"
    >
      <span className="w-9 h-9 rounded-full border-[2.5px] border-ink/15 border-t-ink animate-spin motion-reduce:animate-none" />
      <p className="mt-4 text-sm font-medium tracking-wide text-ink/70">
        Loading…
      </p>
    </div>
  );
}
