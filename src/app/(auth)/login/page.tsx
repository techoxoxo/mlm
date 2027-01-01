import Link from "next/link";
import { AuthForm } from "@/components/AuthForm";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <>
      {/* kicker */}
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          padding: "4px 12px",
          borderRadius: 99,
          background: "rgba(139, 92, 246, 0.12)",
          border: "1px solid rgba(139, 92, 246, 0.25)",
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          color: "#c084fc",
          marginBottom: 16,
        }}
      >
        ✦ Revolutionary Group
      </div>

      <h1 style={{ fontSize: 30, margin: "0 0 6px", letterSpacing: "-0.02em", color: "#ffffff" }}>Welcome back</h1>
      <p style={{ color: "#94a3b8", fontSize: 14.5, margin: "0 0 28px", lineHeight: 1.5 }}>
        Log in to your dashboard and keep climbing.
      </p>

      <AuthForm mode="login" next={next} />

      <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "26px 0 16px", color: "#64748b", fontSize: 12.5, letterSpacing: ".08em", textTransform: "uppercase" }}>
        <span style={{ flex: 1, height: 1, background: "rgba(148,163,184,.25)" }} />
        New here?
        <span style={{ flex: 1, height: 1, background: "rgba(148,163,184,.25)" }} />
      </div>
      <Link
        href="/register"
        style={{
          display: "flex", alignItems: "center", justifyContent: "center", width: "100%", padding: "14px 18px", borderRadius: 12,
          fontSize: 16, fontWeight: 800, color: "#1a1204", textDecoration: "none",
          background: "linear-gradient(135deg,#ffd35c,#f0a81c)", boxShadow: "0 8px 24px rgba(240,168,28,.28)",
        }}
      >
        Create a new account
      </Link>
      <p style={{ color: "#94a3b8", fontSize: 12.5, marginTop: 10, textAlign: "center" }}>Free to join. You need a referral code from your sponsor.</p>
    </>
  );
}
