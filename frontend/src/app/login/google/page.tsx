"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { Spinner } from "@/components/ui";
import { api, setSignedIn, type User } from "@/lib/api";
import { identifyUser } from "@/lib/replay";

/** Where a login with Google ends: a cookie only the server can read is swapped for the login cookie. */
export default function GoogleLoginPage() {
  const router = useRouter();
  // The cookie works once, and React runs effects twice in development.
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api<{ user: User }>("/auth/google/session", { method: "POST" }).then(
      ({ user }) => {
        setSignedIn(true);
        identifyUser(user);
        router.replace("/app");
      },
      () => router.replace("/login?error=google_expired"),
    );
  }, [router]);

  return (
    <div className="h-screen">
      <Spinner label="Logging in…" />
    </div>
  );
}
