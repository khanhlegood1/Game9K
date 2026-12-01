"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function WorkerOpsAutoRefresh() {
  const router = useRouter();

  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 30_000);
    return () => clearInterval(timer);
  }, [router]);

  return <span className="worker-ops-auto-refresh">AUTO-REFRESH · 30 SEC</span>;
}
