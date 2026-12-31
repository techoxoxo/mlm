"use client";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

/** Keeps new-plan-only members on the pages that exist for them. */
export function NpGuard({ allowed, home }: { allowed: string[]; home: string }) {
  const path = usePathname();
  const router = useRouter();
  useEffect(() => {
    if (!allowed.some((a) => path === a || path.startsWith(a + "/"))) router.replace(home);
  }, [path, allowed, home, router]);
  return null;
}
