"use client";
import { sliceFor } from "@/lib/wheel";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { initiateNpPackageDepositAction } from "@/app/actions/payment";
import { requestNpWithdrawalAction, spinAction, upgradeWithGreenWalletAction } from "@/app/actions/newPlan";

const msgStyle = (ok: boolean): React.CSSProperties => ({ fontSize: 13, color: ok ? "#22c55e" : "#ef4444", margin: "8px 0 0" });

/** A live countdown to the moment the next spin opens. */
function NextSpin({ at, tz }: { at: string; tz?: string }) {
  const router = useRouter();
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const target = new Date(at).getTime();
    let done = false;
    const tick = () => {
      const ms = target - Date.now();
      setLeft(Math.max(0, ms));
      if (ms <= 0 && !done) { done = true; router.refresh(); }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [at, router]);
  if (left === null) return null;
  const sec = Math.floor(left / 1000);
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const x = sec % 60;
  const box = (n: number, l: string) => (
    <div style={{ minWidth: 58, textAlign: "center", padding: "8px 6px", borderRadius: 12, background: "rgba(255,211,92,.1)", border: "1px solid rgba(255,211,92,.35)" }}>
      <div className="tnum" style={{ fontSize: 24, fontWeight: 900, color: "#ffd35c", lineHeight: 1.1 }}>{String(n).padStart(2, "0")}</div>
      <div style={{ fontSize: 10, letterSpacing: ".1em", color: "var(--muted)" }}>{l}</div>
    </div>
  );
  return (
    <div style={{ textAlign: "center" }}>
      <div style={{ fontSize: 12, letterSpacing: ".12em", color: "var(--muted)", marginBottom: 8 }}>NEXT SPIN OPENS IN</div>
      <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
        {d > 0 && box(d, "DAYS")}
        {box(h, "HRS")}
        {box(m, "MIN")}
        {box(x, "SEC")}
      </div>
      {tz && <div style={{ fontSize: 11, color: "var(--faint)", marginTop: 8 }}>Spin opens at 6:00 AM ({tz})</div>}
    </div>
  );
}


/** Confetti burst: falls from the top of the screen for a few seconds, then removes itself. */
function Confetti({ count }: { count: number }) {
  const [alive, setAlive] = useState(true);
  useEffect(() => { const t = setTimeout(() => setAlive(false), 5200); return () => clearTimeout(t); }, []);
  const pieces = useMemo(() => {
    const colors = ["#ffd35c", "#ff4fa3", "#8ee05a", "#a855f7", "#38bdf8", "#fb923c", "#ffffff"];
    return Array.from({ length: count }, (_, i) => ({
      i,
      left: Math.random() * 100,
      dx: Math.round((Math.random() - 0.5) * 240),
      rot: Math.round((Math.random() > 0.5 ? 1 : -1) * (360 + Math.random() * 720)),
      delay: Math.random() * 0.9,
      dur: 2.6 + Math.random() * 1.8,
      w: 6 + Math.random() * 7,
      h: 8 + Math.random() * 10,
      color: colors[i % colors.length],
      round: Math.random() > 0.7,
    }));
  }, [count]);
  if (!alive) return null;
  return (
    <div className="npconf" aria-hidden style={{ position: "fixed", inset: 0, pointerEvents: "none", overflow: "hidden", zIndex: 60 }}>
      {pieces.map((p) => (
        <span
          key={p.i}
          style={{
            position: "absolute", top: 0, left: `${p.left}%`, width: p.w, height: p.h, background: p.color,
            borderRadius: p.round ? "50%" : 2, opacity: 0.95,
            ["--dx" as string]: `${p.dx}px`, ["--rot" as string]: `${p.rot}deg`,
            animation: `npfall ${p.dur}s ${p.delay}s cubic-bezier(.3,.6,.4,1) forwards`,
          }}
        />
      ))}
    </div>
  );
}

/** The daily spin. The server draws the rate; the wheel only animates to that answer. */
export function SpinCard({ canSpin, spunToday, hasPackage, weekend, phase, nextSpinAt, timezone }: { canSpin: boolean; spunToday: boolean; hasPackage: boolean; weekend: boolean; phase?: "weekend" | "before" | "open" | "after"; nextSpinAt?: string | null; timezone?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [rot, setRot] = useState(0);
  const [ease, setEase] = useState("none");
  const [out, setOut] = useState<{ ok: boolean; text: string; pct?: number; amount?: number; bonus?: boolean; fresh?: boolean } | null>(null);
  const [burst, setBurst] = useState(0);

  const spin = async () => {
    if (busy) return;
    setBusy(true);
    setOut(null);
    // wind-up: spin fast while the server decides
    setEase("transform 1.6s cubic-bezier(.45,0,.9,.6)");
    setRot((r) => r + 360 * 3);
    const [r] = await Promise.all([spinAction(), new Promise((res) => setTimeout(res, 1200))]);
    if (!r.ok) {
      setEase("transform .6s ease-out");
      setRot((x) => x - (x % 360) + 360);
      setBusy(false);
      return setOut({ ok: false, text: r.error });
    }
    const d = r.data;
    const k = sliceFor(d.percent, !!d.bonus);
    const jitter = (Math.random() - 0.5) * 26;
    setEase("transform 4.2s cubic-bezier(.12,.72,.1,1)");
    setRot((x) => x - (x % 360) + 360 * 5 + (360 - (k * 45 + 22.5)) + jitter);
    await new Promise((res) => setTimeout(res, 4300));
    setOut({
      ok: true,
      pct: d.percent,
      amount: d.credited,
      bonus: !!d.bonus,
      fresh: !d.alreadyClaimed,
      text: d.alreadyClaimed
        ? `Already spun today: ${d.percent}% ($${d.credited.toFixed(2)}).`
        : `${d.bonus ? "Bonus spin! " : ""}You got ${d.percent}%: $${d.credited.toFixed(2)} added to your balance.${d.cut > 0 ? ` ($${d.cut.toFixed(2)} was over your limit.)` : ""}`,
    });
    if (!d.alreadyClaimed) setBurst((b) => b + 1);
    setBusy(false);
    router.refresh();
  };

  const label = !hasPackage ? "Buy a package to spin" : weekend ? "No spin on Saturday and Sunday" : spunToday ? "Spun today. Come back on the next weekday" : phase === "before" ? "The spin opens at 6:00 AM" : phase === "after" ? "Today's spin window (6:00 AM to 6:00 PM) is closed. A day you miss earns nothing" : "Spin now";
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
      <div style={{ position: "relative", width: "min(300px, 78vw)", aspectRatio: "1", filter: out?.bonus ? "drop-shadow(0 0 26px rgba(255,200,70,.7))" : "drop-shadow(0 12px 24px rgba(0,0,0,.45))" }}>
        {/* pointer */}
        <div aria-hidden style={{ position: "absolute", top: -10, left: "50%", marginLeft: -14, width: 0, height: 0, borderLeft: "14px solid transparent", borderRight: "14px solid transparent", borderTop: "26px solid #ffd35c", zIndex: 3, filter: "drop-shadow(0 3px 3px rgba(0,0,0,.5))" }} />
        <img
          src="/landing/wheel.svg"
          alt="Daily spin wheel"
          draggable={false}
          style={{ width: "100%", height: "100%", transform: `rotate(${rot}deg)`, transition: ease }}
        />
        <button
          type="button"
          className="btn btn-primary"
          onClick={spin}
          disabled={!canSpin || busy}
          aria-label="Spin the wheel"
          style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%,-50%)", width: 84, height: 84, borderRadius: "50%", padding: 0, fontWeight: 900, letterSpacing: ".06em", zIndex: 4 }}
        >
          {busy ? "…" : "SPIN"}
        </button>
      </div>
      <div style={{ fontSize: 13, color: "var(--muted)", textAlign: "center" }}>{canSpin ? (busy ? "Spinning…" : "Press SPIN to draw today's rate") : label}</div>
      {!canSpin && !busy && nextSpinAt && <NextSpin at={nextSpinAt} tz={timezone} />}
      {burst > 0 && out?.fresh && <Confetti key={burst} count={out.bonus ? 150 : 100} />}
      {out && out.ok && (
        <div style={{ textAlign: "center", padding: "14px 22px", borderRadius: 16, border: "1.5px solid #ffd35c", background: "linear-gradient(160deg,rgba(255,211,92,.16),rgba(120,40,190,.18))", animation: "nppop .5s cubic-bezier(.2,1.4,.4,1)" }}>
          <div style={{ fontSize: 12, letterSpacing: ".12em", color: "#ffd35c", fontWeight: 800 }}>{out.fresh ? (out.bonus ? "🎉 BONUS SPIN! 🎉" : "🎉 CONGRATULATIONS! 🎉") : "TODAY'S REWARD"}</div>
          <div style={{ fontSize: 34, fontWeight: 900, color: "#fff" }}>{out.pct}%</div>
          <div style={{ fontSize: 15, color: "#22c55e", fontWeight: 700 }}>+${(out.amount ?? 0).toFixed(2)} added to your balance</div>
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>{out.text}</div>
        </div>
      )}
      {out && !out.ok && <p style={msgStyle(false)}>{out.text}</p>}
      <style>{`@keyframes npfall{0%{transform:translate3d(0,-10vh,0) rotate(0)}100%{transform:translate3d(var(--dx),110vh,0) rotate(var(--rot))}}@media (prefers-reduced-motion:reduce){.npconf{display:none}}@keyframes nppop{from{opacity:0;transform:scale(.7) translateY(10px)}to{opacity:1;transform:none}}`}</style>
    </div>
  );
}

/** Buy or top up a package by paying in USDT. Waits for the payment to confirm. */
export function PackageForm({ min, max, step, current }: { min: number; max: number; step: number; current: number }) {
  const router = useRouter();
  const [amount, setAmount] = useState(Math.max(min, current ? step : min));
  const [pending, start] = useTransition();
  const [waiting, setWaiting] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!waiting) return;
    const es = new EventSource("/api/events");
    es.onmessage = (e) => {
      try {
        const ev = JSON.parse(e.data) as { type: string; status?: string };
        if (ev.type === "payment_update") {
          if (ev.status === "completed") { setWaiting(false); setMsg({ ok: true, text: "Payment received. Your package is active." }); }
          router.refresh();
        }
      } catch { /* keep-alive */ }
    };
    const t = setInterval(() => router.refresh(), 6000);
    return () => { es.close(); clearInterval(t); };
  }, [waiting, router]);

  const pay = () =>
    start(async () => {
      setMsg(null);
      const r = await initiateNpPackageDepositAction(amount);
      if (!r.ok || !r.data) return setMsg({ ok: false, text: r.error || "Could not create the payment" });
      window.open(r.data.invoiceUrl, "_blank");
      setWaiting(true);
    });

  const valid = Number.isInteger(amount) && amount >= min && amount <= max && amount % step === 0;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <span className="mono" style={{ fontSize: 18 }}>$</span>
        <input className="input" type="number" min={min} max={max} step={step} value={amount} onChange={(e) => { setAmount(Number(e.target.value)); setWaiting(false); }} style={{ width: 160 }} />
        <button className="btn btn-primary" disabled={!valid || pending || waiting} onClick={pay}>
          {waiting ? "Waiting for payment…" : pending ? "…" : current ? `Top up $${amount || 0}` : `Buy $${amount || 0} package`}
        </button>
      </div>
      <div style={{ fontSize: 12, color: "var(--faint)" }}>From ${min} to ${max}, in steps of ${step}. Paid in USDT.</div>
      {!valid && amount !== 0 && <p style={msgStyle(false)}>Choose between ${min} and ${max} in multiples of ${step}.</p>}
      {msg && <p style={msgStyle(msg.ok)}>{msg.text}</p>}
    </div>
  );
}

export function WithdrawForm({ balance, min, step, greenPct, poolPct }: { balance: number; min: number; step: number; greenPct: number; poolPct: number }) {
  const router = useRouter();
  const [amount, setAmount] = useState(min);
  const [address, setAddress] = useState("");
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const net = amount - (amount * (greenPct + poolPct)) / 100;
  const ok = amount >= min && amount % step === 0 && amount <= balance && address.trim().length > 10;

  const go = () =>
    start(async () => {
      setMsg(null);
      const r = await requestNpWithdrawalAction(amount, address);
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setMsg({ ok: true, text: `Requested. You will receive $${r.data.net.toFixed(2)} on ${r.data.payoutOn}.` });
      router.refresh();
    });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", padding: "10px 14px", borderRadius: 12, border: "1px solid var(--border-2)", background: "rgba(255,255,255,.03)" }}>
        <span style={{ fontSize: 13, color: "var(--muted)" }}>Available to withdraw</span>
        <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <b className="tnum" style={{ fontSize: 20, color: "#22c55e" }}>${balance.toFixed(2)}</b>
          <button type="button" className="btn btn-ghost" style={{ padding: "4px 10px", fontSize: 12 }} disabled={balance < min} onClick={() => setAmount(Math.floor(balance / step) * step)}>Max</button>
        </span>
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <input className="input" type="number" min={min} max={Math.floor(balance)} step={step} value={amount} onChange={(e) => setAmount(Number(e.target.value))} style={{ width: 130 }} />
        <input className="input" placeholder="USDT wallet address (BEP20)" value={address} onChange={(e) => setAddress(e.target.value)} style={{ flex: 1, minWidth: 220 }} />
      </div>
      <div style={{ fontSize: 13, color: "var(--muted)" }}>
        You receive <b>${net.toFixed(2)}</b> · {greenPct}% (${((amount * greenPct) / 100).toFixed(2)}) goes to your Green Wallet · {poolPct}% (${((amount * poolPct) / 100).toFixed(2)}) goes to the pool.
      </div>
      {amount > balance && <p style={msgStyle(false)}>That is more than your available balance (${balance.toFixed(2)}).</p>}
      {balance < min && <p style={{ ...msgStyle(false), color: "var(--muted)" }}>You need at least ${min} to withdraw.</p>}
      <button className="btn btn-primary" disabled={!ok || pending} onClick={go} style={{ alignSelf: "flex-start" }}>
        {pending ? "…" : `Withdraw $${amount || 0}`}
      </button>
      <div style={{ fontSize: 12, color: "var(--faint)" }}>Minimum ${min}, in multiples of ${step}. Requests close on Saturday and are paid on Monday.</div>
      {msg && <p style={msgStyle(msg.ok)}>{msg.text}</p>}
    </div>
  );
}

export function GreenForm({ balance }: { balance: number }) {
  const router = useRouter();
  const [amount, setAmount] = useState(Math.floor(balance));
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const go = () =>
    start(async () => {
      const r = await upgradeWithGreenWalletAction(amount);
      setMsg(r.ok ? { ok: true, text: `Package topped up by $${r.data.amount}.` } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    });
  return (
    <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
      <input className="input" type="number" min={1} max={Math.floor(balance)} value={amount} onChange={(e) => setAmount(Number(e.target.value))} style={{ width: 130 }} />
      <button className="btn btn-primary" disabled={pending || amount < 1 || amount > balance} onClick={go}>{pending ? "…" : `Top up $${amount || 0} from Green Wallet`}</button>
      {msg && <p style={{ ...msgStyle(msg.ok), flexBasis: "100%" }}>{msg.text}</p>}
    </div>
  );
}
