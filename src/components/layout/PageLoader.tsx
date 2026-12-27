"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import BrandLogo from "@/components/layout/BrandLogo";

export default function PageLoader() {
  const pathname = usePathname();
  const [stage, setStage] = useState<"visible" | "fading" | "hidden">("visible");

  useEffect(() => {
    if (pathname.startsWith("/admin")) {
      const t = window.setTimeout(() => setStage("hidden"), 0);
      return () => window.clearTimeout(t);
    }

    let seen = false;
    try {
      seen = sessionStorage.getItem("gw_intro_seen") === "1";
      sessionStorage.setItem("gw_intro_seen", "1");
    } catch {
      // Ignore storage errors (private browsing, etc.)
    }

    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (seen || reduced) {
      const t = window.setTimeout(() => setStage("hidden"), 0);
      return () => window.clearTimeout(t);
    }

    const fadeTimer = window.setTimeout(() => setStage("fading"), 500);
    const hideTimer = window.setTimeout(() => setStage("hidden"), 880);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
    // Run only once on initial page load
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (pathname.startsWith("/admin") || stage === "hidden") return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading Goodwill Electrical World"
      className={`fixed inset-0 z-[120] flex flex-col items-center justify-center bg-paper transition-opacity duration-350 ease-out ${
        stage === "fading" ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      <div className="flex flex-col items-center gap-5 animate-fade-in">
        <BrandLogo tone="dark" size="lg" priority />
        <div className="w-36 h-[2px] rounded-full bg-ink/10 overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-gold-dark via-gold to-gold-light animate-loader-slide" />
        </div>
      </div>
    </div>
  );
}
