"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";

export function ScoutRefresh() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") startTransition(() => router.refresh());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [router]);
  return <button className="btn" disabled={pending} onClick={() => startTransition(() => router.refresh())}>
    {pending ? "Refreshing activity…" : "Refresh activity"}
  </button>;
}
