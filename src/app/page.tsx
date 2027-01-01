import Link from "next/link";
import {
  ArrowRight, ShieldCheck, Wallet, Users, Zap,
  Star, CheckCircle, ChevronDown, TrendingUp, Lock,
  BarChart3, Network, Globe, Bot, Repeat, GitFork, Clock,
} from "lucide-react";
import { loadConfig } from "@/lib/newPlan/core";
import { DEFAULT_REWARD_TIERS, DEFAULT_SETTINGS } from "@/lib/newPlan/rules";
import { Logo } from "@/components/Logo";
import { getSession } from "@/lib/auth";
import { ScrollFX } from "@/components/landing/ScrollFX";
import { PinnedSlides } from "@/components/landing/PinnedSlides";
import { Carousel3D } from "@/components/landing/Carousel3D";
import { HeroScene } from "@/components/landing/HeroScene";
import { Reveal } from "@/components/landing/Reveal";
import { CountUp } from "@/components/landing/CountUp";
import { IncomeShowcase } from "@/components/landing/IncomeShowcase";
import { RewardLadder } from "@/components/landing/RewardLadder";
import { JourneyRoad } from "@/components/landing/JourneyRoad";

export const dynamic = "force-dynamic";

async function getLandingData() {
  try {
    const c = await loadConfig();
    return { settings: c.settings, tiers: c.rewardTiers };
  } catch (e) {
    console.error("Landing page: could not load plan settings, using defaults", e);
    return { settings: DEFAULT_SETTINGS, tiers: DEFAULT_REWARD_TIERS };
  }
}

function MiniChart() {
  return (
    <svg viewBox="0 0 140 46" width="140" height="40" style={{ display: "block" }}>
      <defs>
        <linearGradient id="chartFill2" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#22c55e" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#22c55e" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polyline points="0,38 18,30 36,33 54,20 72,24 90,10 108,16 126,6" fill="none" stroke="#22c55e" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="0,46 0,38 18,30 36,33 54,20 72,24 90,10 108,16 126,6 126,46" fill="url(#chartFill2)" />
    </svg>
  );
}

const FAQ_ITEMS = [
  { q: "How do I start?", a: "Create an account with your email and a one-time code, then buy a package in USDT (BEP-20). Your daily spin starts the next weekday." },
  { q: "How does the daily spin work?", a: "Once on every weekday you spin. Most days you earn 0.50% of your package, and some days a bonus spin pays more, up to 1.00%. The server picks the result, so nobody can change it. There is no spin on Saturday or Sunday." },
  { q: "Is there a limit on what I can earn?", a: "Yes. You can earn up to 2× your package on your own, and up to 5× once you have a direct referral who has invested. Everything you earn counts towards that limit, except Bonanza." },
  { q: "When do I get paid?", a: "Direct income is held until the Saturday closing and then paid out. Salary is earned on weekdays and paid with the weekly payout. Spin income reaches your balance as soon as you spin." },
  { q: "How do withdrawals work?", a: "The minimum is $10, in multiples of $10, paid in USDT. 20% of each withdrawal is kept: 10% goes to your Green Wallet for package top-ups and 10% goes to the pool shared by qualified members." },
  { q: "Can I join without a referral code?", a: "No. Every member joins through a sponsor link. If you do not have one, contact support." },
  { q: "Can I have more than one account?", a: "Yes, as long as each account has its own email address that has been verified with a one-time code." },
];

const TRUST_BADGES = [
  { icon: Bot, title: "Server-drawn spins", desc: "Your result is chosen on our server, not in your browser", bg: "rgba(59,130,246,0.08)", border: "rgba(59,130,246,0.2)", color: "#3b82f6" },
  { icon: Clock, title: "Clear weekly rhythm", desc: "The week closes on Saturday, then payouts follow", bg: "rgba(124,58,237,0.08)", border: "rgba(124,58,237,0.2)", color: "#9061f9" },
  { icon: BarChart3, title: "Full income history", desc: "Every credit is recorded in your account", bg: "rgba(245,198,23,0.08)", border: "rgba(245,198,23,0.2)", color: "var(--gold)" },
  { icon: Zap, title: "Simple limits", desc: "2× or 5× of your package, shown on your dashboard", bg: "rgba(59,130,246,0.08)", border: "rgba(59,130,246,0.2)", color: "#3b82f6" },
  { icon: ShieldCheck, title: "Protected admin changes", desc: "Plan changes need a master password and are logged", bg: "rgba(124,58,237,0.08)", border: "rgba(124,58,237,0.2)", color: "#9061f9" },
  { icon: Globe, title: "Paid in USDT", desc: "Deposits and withdrawals on BEP-20", bg: "rgba(245,198,23,0.08)", border: "rgba(245,198,23,0.2)", color: "var(--gold)" },
];

const INCOMES = [
  { icon: Users, title: "Direct income", desc: "Earn 5% once on every package your direct referral buys. Held for the Saturday closing, then paid out." },
  { icon: Repeat, title: "Daily ROI spin", desc: "Spin once each weekday. Usually 0.50% of your package, sometimes a bonus up to 1.00%." },
  { icon: Network, title: "ROI to ROI", desc: "Earn from the daily spin of your team across 15 levels, as long as they keep spinning." },
  { icon: Star, title: "Team rewards", desc: "Reach team business steps and unlock one-time cash rewards at every step, shown in the table below." },
  { icon: Wallet, title: "Daily salary", desc: "Every reward step also pays a salary for each weekday, collected and paid out weekly." },
  { icon: TrendingUp, title: "Weekly royalty", desc: "From the sixth step, earn a weekly royalty that grows with every step above it." },
  { icon: GitFork, title: "Pool share", desc: "Qualified members share the pool equally. The pool is funded by 10% of every withdrawal." },
  { icon: Zap, title: "Bonanza", desc: "Special bonus campaigns added by the company. Bonanza does not count towards your limit." },
];

export default async function Landing() {
  const [{ settings: cfg, tiers }, session] = await Promise.all([getLandingData(), getSession()]);

  const tickerItems = [
    "Spin every weekday", "Direct income 5%", `Spin ${cfg.spinBasePercent}% to ${cfg.spinMaxPercent}%`,
    "Weekly closing on Saturday", "15 levels of ROI to ROI", "Limit 2× or 5× of your package",
    "Pool shared by qualified members", "Paid in USDT",
  ];
  const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

  return (
    <main className="lpx" style={{ paddingBottom: 0 }}>
      <ScrollFX />
      <style>{`
        /* ── Hero: dark mode dark navy, light mode lavender ── */
        .lp-hero {
          position: relative; overflow: hidden;
          background: linear-gradient(160deg, #f8f5ff 0%, #efe8ff 30%, #e8eeff 65%, #f4f0ff 100%);
        }
        [data-theme="dark"] .lp-hero {
          background: linear-gradient(160deg, #090514 0%, #0c0827 40%, #050212 100%);
        }
        .lp-hero::before {
          content:''; position:absolute; inset:0; pointer-events:none;
          background:
            radial-gradient(700px 480px at 72% 35%, rgba(124,58,237,0.11), transparent 60%),
            radial-gradient(500px 320px at 5% 75%, rgba(168,85,247,0.06), transparent 55%),
            radial-gradient(400px 300px at 85% 85%, rgba(59,130,246,0.08), transparent 60%);
        }
        [data-theme="dark"] .lp-hero::before {
          background:
            radial-gradient(900px 600px at 68% 38%, rgba(139,92,246,0.18), transparent 62%),
            radial-gradient(600px 400px at 12% 68%, rgba(59,130,246,0.12), transparent 58%),
            radial-gradient(400px 300px at 50% 100%, rgba(139,92,246,0.1), transparent 60%);
        }

        /* Hero text: purple accent on light, gold on dark */
        .lp-h1-accent { color: #7c3aed; -webkit-text-fill-color: #7c3aed; background: none; }
        [data-theme="dark"] .lp-h1-accent { color: #a855f7; -webkit-text-fill-color: #a855f7; }

        /* Hero h1: light says "Build today. Benefit forever.", dark says "Take full control of your future." */
        .lp-h1-light { display:block; }
        .lp-h1-dark  { display:none;  }
        [data-theme="dark"] .lp-h1-light { display:none;  }
        [data-theme="dark"] .lp-h1-dark  { display:block; }

        /* Hero text color */
        .lp-hero-text { color: #1e1b4b; }
        [data-theme="dark"] .lp-hero-text { color: white; }
        .lp-hero-sub { color: rgba(30,27,75,0.65); }
        [data-theme="dark"] .lp-hero-sub { color: rgba(255,255,255,0.6); }

        /* Badge */
        .lp-badge {
          display:inline-flex; align-items:center; gap:8px;
          background: rgba(124,58,237,0.08); border: 1px solid rgba(124,58,237,0.25);
          border-radius:999px; padding:6px 16px; font-size:11px; font-weight:700;
          letter-spacing:0.18em; color:#7c3aed; text-transform:uppercase;
        }
        [data-theme="dark"] .lp-badge {
          background:rgba(139,92,246,0.12); border-color:rgba(139,92,246,0.3); color:#c084fc;
        }

        /* Stats card */
        .lp-stats-card {
          background: rgba(255,255,255,0.85); border:1px solid rgba(124,58,237,0.15);
          border-radius:20px; backdrop-filter:blur(16px); padding:20px 24px;
          box-shadow: 0 8px 32px rgba(124,58,237,0.1);
        }
        [data-theme="dark"] .lp-stats-card {
          background: rgba(255,255,255,0.04); border-color:rgba(255,255,255,0.1);
          box-shadow: 0 8px 32px rgba(0,0,0,0.3);
        }
        .lp-stats-label { font-size:11px; font-weight:600; letter-spacing:0.08em; color:rgba(30,27,75,0.5); margin-bottom:4px; }
        [data-theme="dark"] .lp-stats-label { color:rgba(255,255,255,0.5); }
        .lp-stats-val { font-size:24px; font-weight:800; color:#1e1b4b; font-family:var(--font-num); margin-bottom:8px; }
        [data-theme="dark"] .lp-stats-val { color:white; }

        /* Feature tags */
        .lp-ftag { display:inline-flex; align-items:center; gap:7px; font-size:14px; font-weight:600; color:rgba(30,27,75,0.75); }
        [data-theme="dark"] .lp-ftag { color:rgba(255,255,255,0.75); }
        .lp-fdot { width:8px; height:8px; border-radius:50%; background:#7c3aed; }
        [data-theme="dark"] .lp-fdot { background:#8b5cf6; }

        /* Outline button in hero */
        .lp-hero-outline {
          display:inline-flex; align-items:center; gap:8px; font-size:15px; font-weight:600;
          color:rgba(30,27,75,0.8); padding:14px 22px; border:1.5px solid rgba(30,27,75,0.2);
          border-radius:999px; transition:all 0.2s ease; backdrop-filter:blur(8px);
          background: rgba(255,255,255,0.4);
        }
        [data-theme="dark"] .lp-hero-outline {
          color:rgba(255,255,255,0.8); border-color:rgba(255,255,255,0.15);
          background:rgba(255,255,255,0.04);
        }

        /* Avatars */
        .lp-avatar-txt { font-size:14px; font-weight:700; color:rgba(30,27,75,0.9); }
        [data-theme="dark"] .lp-avatar-txt { color:white; }
        .lp-avatar-sub { font-weight:400; color:rgba(30,27,75,0.5); font-size:13px; }
        [data-theme="dark"] .lp-avatar-sub { color:rgba(255,255,255,0.5); }

        /* Nav text */
        .lp-nav-link { font-size:13.5px; font-weight:600; color:rgba(30,27,75,0.7); transition:color 0.2s; }
        [data-theme="dark"] .lp-nav-link { color:rgba(255,255,255,0.7); }

        /* ── Layout ── */
        .lp-hero-grid { display:grid; grid-template-columns:1fr 1fr; gap:40px; align-items:center; padding:80px 0 64px; }
        .lp-hl-grid { display:grid; grid-template-columns:1fr 1fr; gap:20px; }
        .lp-pools-grid { display:grid; grid-template-columns:1fr auto 1fr; gap:20px; align-items:center; }
        .lp-pool-connector { display:flex; align-items:center; justify-content:center; z-index:2; }
        .lp-steps-grid { display:grid; grid-template-columns:repeat(4,1fr); gap:16px; }
        .lp-testi-grid { display:grid; grid-template-columns:repeat(3,1fr); gap:20px; }
        .lp-trust-grid { display:grid; grid-template-columns:repeat(6,1fr); gap:1px; background:rgba(0,0,0,0.06); }
        [data-theme="dark"] .lp-trust-grid { background:rgba(255,255,255,0.06); }
        .lp-trust-item { background:var(--bg); padding:28px 16px; display:flex; flex-direction:column; align-items:center; text-align:center; gap:10px; }

        /* Matrix/Pool cards */
        .lp-matrix-card { background:linear-gradient(150deg,#3d1fcc 0%,#5b2ef5 55%,#6c3af8 100%); border-radius:24px; padding:28px; border:1px solid rgba(255,255,255,0.15); display:flex; flex-direction:column; justify-content:space-between; height:100%; }
        .lp-pool-card   { background:linear-gradient(150deg,#1a3a8c 0%,#1d4ed8 55%,#2563eb 100%); border-radius:24px; padding:28px; border:1px solid rgba(255,255,255,0.15); display:flex; flex-direction:column; justify-content:space-between; height:100%; }

        /* Pool tier cards */
        .lp-pool-tier { background:var(--surface); border:1.5px solid var(--border-2); border-radius:20px; padding:32px 28px; position:relative; overflow:hidden; }

        /* Slot row */
        .lp-slots-row { display:flex; gap:10px; overflow-x:auto; padding-bottom:8px; justify-content:center; }
        .lp-slot-card { flex:1 1 0; min-width:100px; max-width:140px; background:var(--surface); border:1.5px solid var(--border-2); border-radius:18px; padding:18px 10px; text-align:center; display:flex; flex-direction:column; align-items:center; gap:4px; transition:all 0.22s ease; }
        .lp-slot-card:hover { border-color:var(--border-3); transform:translateY(-3px); box-shadow:var(--shadow-md); }

        /* Calculator */
        .lp-calc-section { background:linear-gradient(135deg,rgba(124,58,237,0.06) 0%,rgba(245,198,23,0.04) 100%); border-top:1px solid var(--border); border-bottom:1px solid var(--border); }
        .calc-select { background:var(--surface-2); border:1px solid var(--border-2); border-radius:12px; padding:11px 16px; font-size:14px; font-weight:600; color:var(--text); cursor:pointer; font-family:var(--font-sans); outline:none; width:100%; }

        /* CTA section */
        .lp-cta-card {
          background: #2d1b5c url('/images/cta_mountain_peak.png') no-repeat right center / cover;
          border-radius:22px; overflow:hidden; position:relative; padding:40px 36px;
        }
        .lp-cta-card::before {
          content:''; position:absolute; inset:0; pointer-events:none;
          background:radial-gradient(500px 350px at 80% 50%,rgba(245,198,23,0.15),transparent 60%);
        }

        /* Onboarding Step Cards - Premium Redesign */
        .lp-step-card-dynamic {
          background: rgba(255, 255, 255, 0.015);
          border: 1px solid rgba(255, 255, 255, 0.05);
          border-radius: 20px;
          padding: 28px 24px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          min-height: 280px;
          transition: all 0.4s cubic-bezier(0.16, 1, 0.3, 1);
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
          position: relative;
          overflow: hidden;
          text-align: left;
          backdrop-filter: blur(10px);
        }
        .lp-step-card-dynamic .step-watermark {
          position: absolute;
          top: -10px;
          right: 8px;
          font-size: 80px;
          font-weight: 800;
          font-family: var(--font-num);
          line-height: 1;
          opacity: 0.04;
          transition: all 0.4s cubic-bezier(0.16, 1, 0.3, 1);
          user-select: none;
          pointer-events: none;
        }
        .lp-step-card-dynamic:hover .step-watermark {
          opacity: 0.12;
          transform: scale(1.1) translateY(6px);
        }
        .lp-step-card-dynamic .step-icon-container {
          display: inline-flex;
          width: 44px;
          height: 44px;
          align-items: center;
          justify-content: center;
          border-radius: 12px;
          margin-bottom: 20px;
          transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
          box-shadow: 0 4px 12px rgba(0,0,0,0.2);
        }
        .lp-step-card-dynamic:hover .step-icon-container {
          transform: scale(1.08) translateY(-2px);
          box-shadow: 0 8px 16px rgba(0,0,0,0.3);
        }
        .lp-step-card-dynamic .step-badge {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          background: rgba(245, 198, 23, 0.05);
          border: 1px solid rgba(245, 198, 23, 0.12);
          border-radius: 999px;
          padding: 4px 12px;
          transition: all 0.3s ease;
          width: fit-content;
        }
        .lp-step-card-dynamic:hover .step-badge {
          background: rgba(245, 198, 23, 0.1);
          border-color: rgba(245, 198, 23, 0.25);
          transform: translateX(4px);
        }

        .lp-step-card-dynamic.step-blue { background: linear-gradient(135deg, rgba(59,130,246,0.02) 0%, rgba(255,255,255,0.005) 100%); }
        .lp-step-card-dynamic.step-purple { background: linear-gradient(135deg, rgba(124,58,237,0.02) 0%, rgba(255,255,255,0.005) 100%); }
        .lp-step-card-dynamic.step-gold { background: linear-gradient(135deg, rgba(245,198,23,0.02) 0%, rgba(255,255,255,0.005) 100%); }
        .lp-step-card-dynamic.step-white { background: linear-gradient(135deg, rgba(255,255,255,0.02) 0%, rgba(255,255,255,0.005) 100%); }

        .lp-step-card-dynamic:hover {
          background: rgba(255, 255, 255, 0.035);
          transform: translateY(-5px);
          box-shadow: 0 15px 40px rgba(0, 0, 0, 0.45);
        }
        .lp-step-card-dynamic.step-blue:hover { border-color: rgba(59,130,246,0.45); box-shadow: 0 0 25px rgba(59,130,246,0.12), 0 15px 40px rgba(0,0,0,0.45); }
        .lp-step-card-dynamic.step-purple:hover { border-color: rgba(124,58,237,0.45); box-shadow: 0 0 25px rgba(124,58,237,0.12), 0 15px 40px rgba(0,0,0,0.45); }
        .lp-step-card-dynamic.step-gold:hover { border-color: rgba(245,198,23,0.45); box-shadow: 0 0 25px rgba(245,198,23,0.12), 0 15px 40px rgba(0,0,0,0.45); }
        .lp-step-card-dynamic.step-white:hover { border-color: rgba(255,255,255,0.45); box-shadow: 0 0 20px rgba(255,255,255,0.08), 0 15px 40px rgba(0,0,0,0.45); }

        /* Core Benefits Grid & Cards - Premium Redesign */
        .lp-benefits-grid {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 24px;
        }
        .lp-benefit-card {
          background: rgba(255, 255, 255, 0.015);
          border: 1px solid rgba(255, 255, 255, 0.05);
          border-radius: 20px;
          padding: 24px;
          display: flex;
          gap: 20px;
          align-items: flex-start;
          transition: all 0.35s cubic-bezier(0.16, 1, 0.3, 1);
          box-shadow: 0 8px 30px rgba(0, 0, 0, 0.3);
          backdrop-filter: blur(10px);
        }
        .lp-benefit-card:hover {
          background: rgba(255, 255, 255, 0.035);
          transform: translateY(-4px);
          box-shadow: 0 16px 36px rgba(0, 0, 0, 0.45);
        }
        .lp-benefit-card .icon-wrapper {
          display: inline-flex;
          width: 44px;
          height: 44px;
          align-items: center;
          justify-content: center;
          border-radius: 12px;
          flex-shrink: 0;
          transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
          box-shadow: 0 4px 10px rgba(0, 0, 0, 0.25);
        }
        .lp-benefit-card:hover .icon-wrapper {
          transform: scale(1.08) rotate(4deg);
          box-shadow: 0 8px 16px rgba(0, 0, 0, 0.35);
        }
        .lp-benefit-card.card-blue:hover { border-color: rgba(59,130,246,0.45); box-shadow: 0 0 20px rgba(59,130,246,0.1), 0 16px 36px rgba(0, 0, 0, 0.45); }
        .lp-benefit-card.card-purple:hover { border-color: rgba(124,58,237,0.45); box-shadow: 0 0 20px rgba(124,58,237,0.1), 0 16px 36px rgba(0, 0, 0, 0.45); }
        .lp-benefit-card.card-gold:hover { border-color: rgba(245,198,23,0.45); box-shadow: 0 0 20px rgba(245,198,23,0.1), 0 16px 36px rgba(0, 0, 0, 0.45); }

        /* Testimonial */
        .lp-testi-card { background:var(--surface); border:1px solid var(--border); border-radius:20px; padding:24px; }

        /* Login button custom glow */
        .lp-login-btn {
          background: transparent !important;
          border: 1.5px solid rgba(245, 198, 23, 0.35) !important;
          color: var(--gold-bright) !important;
          transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1) !important;
        }
        .lp-login-btn:hover {
          border-color: var(--gold) !important;
          box-shadow: 0 0 16px rgba(245, 198, 23, 0.35) !important;
          color: var(--gold-soft) !important;
          background: rgba(245, 198, 23, 0.05) !important;
          transform: translateY(-1px);
        }

        /* FAQ */
        .faq-item { border-radius:16px; border:1px solid rgba(255,255,255,0.07); background:rgba(255,255,255,0.025); overflow:hidden; transition:border-color 0.2s,background 0.2s; }
        :root .faq-item { background:rgba(0,0,0,0.02); border-color:rgba(0,0,0,0.06); }
        .faq-item+.faq-item { margin-top:8px; }
        .faq-item:hover { border-color:rgba(124,58,237,0.22); background:rgba(124,58,237,0.02); }
        [data-theme="dark"] .faq-item:hover { border-color:rgba(248,198,23,0.22); background:rgba(248,198,23,0.03); }
        .faq-item[open] { border-color:rgba(124,58,237,0.32); background:rgba(124,58,237,0.04); }
        [data-theme="dark"] .faq-item[open] { border-color:rgba(248,198,23,0.32); background:rgba(248,198,23,0.055); }
        .faq-item summary { list-style:none; }
        .faq-item summary::-webkit-details-marker { display:none; }
        .faq-chevron { transition:transform 0.25s; flex-shrink:0; }
        .faq-item[open] .faq-chevron { transform:rotate(180deg); }
        .faq-divider { height:1px; background:rgba(124,58,237,0.12); margin:0 20px; display:none; }
        [data-theme="dark"] .faq-divider { background:rgba(248,198,23,0.12); }
        .faq-item[open] .faq-divider { display:block; }

        /* Footer dark always */
        .lp-footer { background:rgba(5,5,12,0.98); border-top:1px solid rgba(255,255,255,0.06); }
        .lp-footer-head { font-size:11px; font-weight:800; letter-spacing:0.14em; text-transform:uppercase; color:rgba(255,255,255,0.28); margin-bottom:16px; }
        .lp-footer-link { display:block; font-size:14px; color:rgba(255,255,255,0.48); margin-bottom:10px; transition:color 0.2s; }
        .lp-footer-link:hover { color:rgba(255,255,255,0.8); }

        /* Ticker */
        .ticker-strip { border-top:1px solid var(--border-2); border-bottom:1px solid var(--border); background:rgba(18,16,30,0.95); overflow:hidden; padding:14px 0; }
        .ticker-track { display:flex; width:max-content; animation:marquee 30s linear infinite; }
        .ticker-item { display:inline-flex; align-items:center; gap:9px; padding:0 30px; font-family:var(--font-num); font-size:13.5px; font-weight:500; color:rgba(255,255,255,0.85); white-space:nowrap; }
        .coin-dot { display:inline-flex; width:18px; height:18px; border-radius:999px; background:linear-gradient(180deg,#ffe27a,#eeb705); border:1.5px solid #8a6a05; align-items:center; justify-content:center; font-size:10px; font-weight:800; color:#5c4603; }


        @import url("https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700;800&display=swap");
        /* ═══ Premium dark gold theme (always on for the landing page) ═══ */
        .lpx {
          --bg:#07030f; --bg-2:#0d0720; --surface:rgba(34,16,66,0.6); --surface-2:rgba(42,20,78,0.7); --surface-3:rgba(50,24,92,0.8);
          --border:rgba(255,255,255,0.08); --border-2:rgba(255,205,100,0.3); --border-3:rgba(255,205,100,0.55);
          --text:#ffffff; --muted:#dccdf0; --faint:#a995c6;
          --gold:#ffd35c; --gold-bright:#ffe08a; --gold-soft:#fff0b8;
          color:#fff; font-family:"Poppins",var(--font-sans),system-ui,sans-serif;
          background:
            radial-gradient(900px 600px at 85% 4%, rgba(160,60,230,0.28), transparent 60%),
            radial-gradient(800px 600px at 0% 38%, rgba(230,18,138,0.16), transparent 60%),
            radial-gradient(900px 700px at 100% 72%, rgba(120,50,220,0.22), transparent 60%),
            linear-gradient(180deg,#0a0418 0%,#12072b 45%,#07030f 100%);
        }
        .lpx h1,.lpx h2,.lpx h3,.lpx h4 { font-family:"Poppins",var(--font-display),sans-serif; letter-spacing:-0.01em; }
        .lpx h2 { color:#fff; background:none; -webkit-text-fill-color:#fff; text-shadow:0 2px 24px rgba(180,80,255,0.35); font-weight:800; }
        .lpx .kicker { color:var(--gold); letter-spacing:0.22em; font-weight:700; }
        .lpx header { background:rgba(12,5,28,0.88)!important; border-bottom:1px solid rgba(255,205,100,0.28)!important; }
        .lpx .lp-nav-link { color:rgba(255,255,255,0.82); }
        .lpx .lp-nav-link:hover { color:var(--gold); }
        .lp-plate { display:inline-flex; align-items:center; background:#fff; border:2px solid #ffd35c; border-radius:14px; padding:4px 12px; box-shadow:0 0 22px rgba(255,190,70,0.35); }
        .lp-plate span { width:auto!important; }
        .lp-plate img { height:40px!important; }
        .lpx .lp-hero { background:transparent; }
        .lpx .lp-hero::before { background:radial-gradient(800px 560px at 72% 40%, rgba(180,70,255,0.28), transparent 62%), radial-gradient(500px 360px at 8% 80%, rgba(230,18,138,0.16), transparent 60%); }
        .lpx .lp-hero-text { color:#fff; }
        .lpx .lp-hero-sub { color:rgba(255,255,255,0.78); }
        .lpx .lp-h1-accent { color:var(--gold); -webkit-text-fill-color:var(--gold); text-shadow:0 0 30px rgba(255,190,70,0.45); }
        .lpx .lp-badge { background:rgba(255,205,100,0.1); border:1px solid rgba(255,205,100,0.45); color:var(--gold-bright); }
        .lpx .lp-fdot { background:var(--gold); box-shadow:0 0 10px rgba(255,205,100,0.8); }
        .lpx .lp-ftag, .lpx .lp-avatar-txt { color:rgba(255,255,255,0.88); }
        .lpx .lp-avatar-sub { color:rgba(255,255,255,0.55); }
        .lpx .lp-hero-outline { color:#fff; border:1.5px solid rgba(255,205,100,0.55); background:rgba(255,255,255,0.05); }
        .lpx .lp-hero-outline:hover { background:rgba(255,205,100,0.12); }
        .lpx .btn-primary { background:linear-gradient(135deg,#ffe08a 0%,#f5b63a 55%,#e8921a 100%); color:#2a1300; border:none; font-weight:700; box-shadow:0 8px 26px rgba(245,166,35,0.35); }
        .lpx .btn-secondary { background:rgba(255,255,255,0.06); border:1px solid rgba(255,205,100,0.4); color:#fff; }
        .lpx .lp-login-btn { border-color:rgba(255,205,100,0.5)!important; color:var(--gold-bright)!important; }
        /* Gold-ringed glass cards */
        .lpx .lp-benefit-card, .lpx .lp-step-card-dynamic, .lpx .lp-stats-card, .lpx .card, .lpx .faq-item, .lpx .lp-testi-card {
          background:linear-gradient(160deg,rgba(78,34,132,0.62),rgba(26,10,52,0.72));
          border:1.5px solid rgba(255,205,100,0.42); border-radius:22px;
          box-shadow:0 0 0 1px rgba(255,205,100,0.06) inset, 0 14px 38px rgba(0,0,0,0.5);
        }
        .lpx .lp-benefit-card:hover, .lpx .lp-step-card-dynamic:hover { border-color:var(--gold); box-shadow:0 0 28px rgba(255,205,100,0.2), 0 16px 40px rgba(0,0,0,0.55); background:linear-gradient(160deg,rgba(96,42,160,0.7),rgba(30,12,60,0.78)); }
        .lpx .lp-benefit-card .icon-wrapper, .lpx .lp-step-card-dynamic .step-icon-container { background:radial-gradient(circle at 30% 25%,rgba(255,224,138,0.28),rgba(60,24,100,0.9))!important; border:2px solid #ffd35c!important; box-shadow:0 0 16px rgba(255,205,100,0.35); }
        .lpx .lp-benefit-card .icon-wrapper svg, .lpx .lp-step-card-dynamic .step-icon-container svg { color:#ffd35c; stroke:#ffd35c; }
        .lpx .lp-step-card-dynamic .step-watermark { opacity:0.08; color:#ffd35c!important; }
        .lpx .lp-stats-label { color:rgba(255,255,255,0.6); } .lpx .lp-stats-val { color:var(--gold-bright); }
        .lpx .lp-trust-grid { background:rgba(255,205,100,0.14); }
        .lpx .lp-trust-item { background:rgba(14,6,32,0.92); }
        .lpx .lp-trust-item > div:first-child { background:radial-gradient(circle at 30% 25%,rgba(255,224,138,0.22),rgba(60,24,100,0.9))!important; border:2px solid #ffd35c!important; }
        .lpx .lp-trust-item svg { color:#ffd35c; stroke:#ffd35c; }
        .lpx .ticker-strip { background:linear-gradient(90deg,#3a0f66,#8e1a74,#3a0f66); border-color:rgba(255,205,100,0.4); }
        .lpx .lp-calc-section { background:linear-gradient(135deg,rgba(142,36,168,0.22),rgba(255,190,70,0.08)); border-color:rgba(255,205,100,0.25); }
        .lpx .card thead tr { background:linear-gradient(180deg,#ffe08a,#e8a932); }
        .lpx .card thead th { color:#2a1300!important; font-weight:700; font-size:13px!important; }
        .lpx .card tbody tr:nth-child(even) { background:rgba(255,255,255,0.03); }
        .lpx .card { overflow:hidden; }
        .lpx .lp-cta-card { background:linear-gradient(150deg,#6a1fb0 0%,#a3166f 60%,#e6128a 120%); border:1.5px solid #ffd35c; box-shadow:0 0 40px rgba(255,190,70,0.25); }
        .lpx .faq-item:hover, .lpx .faq-item[open] { border-color:var(--gold); background:linear-gradient(160deg,rgba(96,42,160,0.7),rgba(30,12,60,0.78)); }
        .lpx .lp-why { background:linear-gradient(160deg,rgba(90,36,150,0.6),rgba(24,8,48,0.75)); border:2px solid #ffd35c; box-shadow:0 0 50px rgba(255,190,70,0.22), 0 20px 50px rgba(0,0,0,0.5); }
        .lpx .lp-why-item { background:rgba(10,4,24,0.45); border:1.5px solid rgba(255,205,100,0.35); }
        .lpx .lp-footer { background:rgba(6,2,14,0.98); border-top:1px solid rgba(255,205,100,0.3); }
        .lpx .lp-hero-art { filter:drop-shadow(0 20px 50px rgba(160,60,230,0.45)); animation:floaty 6s ease-in-out infinite; }


        /* ═══ Motion and interactive pieces ═══ */
        @keyframes hsfloat { 0%,100% { transform: translateY(0) rotate(-2deg); } 50% { transform: translateY(-14px) rotate(2deg); } }
        @keyframes hsspin { to { transform: rotate(360deg); } }
        @keyframes hsburst { 0% { transform: rotate(var(--a)) translateY(0) scale(1); opacity: 1; } 100% { transform: rotate(var(--a)) translateY(calc(var(--d) * -1)) scale(.4); opacity: 0; } }
        @keyframes jrdash { to { stroke-dashoffset: -72; } }
        @keyframes iscfill { from { width: 0; } to { width: 100%; } }
        @keyframes iscin { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
        @keyframes pinpop { 0% { transform: scale(.3); opacity: 0; } 70% { transform: scale(1.12); } 100% { transform: scale(1); opacity: 1; } }
        @keyframes shine { to { background-position: 200% 0; } }
        .rv { opacity: 0; transform: translateY(26px); transition: opacity .7s ease, transform .7s cubic-bezier(.16,1,.3,1); }
        .rv.in { opacity: 1; transform: none; }

        .hs-glow { position:absolute; inset:6%; border-radius:50%; background:radial-gradient(circle, rgba(190,80,255,.55), rgba(120,40,200,.15) 55%, transparent 70%); filter:blur(14px); }
        .hs-ring { position:absolute; border-radius:50%; pointer-events:none; }
        .hs-ring1 { inset:7%; border:2px dashed rgba(255,205,100,.5); animation:hsspin 40s linear infinite; }
        .hs-ring2 { inset:-2%; border:1.5px solid rgba(255,111,181,.35); animation:hsspin 70s linear infinite reverse; }
        .hs-l { position:absolute; transition:transform .25s ease-out; will-change:transform; }
        .hs-f { width:100%; display:block; animation:hsfloat 6s ease-in-out infinite; filter:drop-shadow(0 18px 24px rgba(0,0,0,.45)); }
        .hs-wheelwrap { position:relative; width:100%; height:100%; }
        .hs-wheel { width:100%; height:100%; display:block; user-select:none; }
        .hs-pointer { position:absolute; left:50%; top:-3%; width:0; height:0; transform:translateX(-50%); border-left:14px solid transparent; border-right:14px solid transparent; border-top:30px solid #ffd35c; filter:drop-shadow(0 4px 6px rgba(0,0,0,.5)); z-index:3; }
        .hs-go { position:absolute; left:50%; top:50%; width:23%; aspect-ratio:1; transform:translate(-50%,-50%); border-radius:50%; border:3px solid #fff; cursor:pointer; font:800 clamp(12px,1.6vw,18px) "Poppins",sans-serif; letter-spacing:.08em; color:#2a1300; background:linear-gradient(135deg,#ffe08a,#f5b63a 55%,#e8921a); box-shadow:0 0 0 5px rgba(255,205,100,.25), 0 10px 26px rgba(0,0,0,.5); z-index:4; transition:transform .15s; }
        .hs-go:hover:not(:disabled) { transform:translate(-50%,-50%) scale(1.08); }
        .hs-go:disabled { cursor:default; filter:saturate(.7); }
        .hs-res { position:absolute; left:50%; bottom:-78px; transform:translateX(-50%); width:min(100%,440px); text-align:center; padding:12px 18px; border-radius:18px; font-size:14px; line-height:1.5; color:#eadff7; background:linear-gradient(160deg,rgba(78,34,132,.8),rgba(26,10,52,.85)); border:1.5px solid rgba(255,205,100,.5); box-shadow:0 12px 30px rgba(0,0,0,.45); }
        .hs-res small { display:block; margin-top:3px; font-size:11.5px; color:#a995c6; }
        .hs-burst { position:absolute; left:50%; top:46%; width:0; height:0; z-index:5; pointer-events:none; }
        .hs-burst i { position:absolute; left:-7px; top:-7px; width:14px; height:14px; border-radius:50%; background:radial-gradient(circle at 30% 30%,#fff3b0,#f5b63a 60%,#b9780a); animation:hsburst 1s ease-out forwards; }

        .lp-band { display:grid; grid-template-columns:repeat(5,1fr); gap:0; border-top:1px solid rgba(255,205,100,.3); border-bottom:1px solid rgba(255,205,100,.3); background:linear-gradient(90deg,rgba(78,34,132,.55),rgba(142,26,116,.45),rgba(78,34,132,.55)); }
        .lp-band > div { padding:26px 12px; text-align:center; border-right:1px solid rgba(255,205,100,.14); }
        .lp-band > div:last-child { border-right:none; }
        .lp-band b { display:block; font:800 clamp(24px,3.2vw,38px) "Poppins",sans-serif; color:#ffd35c; text-shadow:0 0 24px rgba(255,190,70,.4); }
        .lp-band > div > span { font-size:12.5px; color:#dccdf0; letter-spacing:.04em; }

        .isc { display:grid; grid-template-columns:230px 1fr; gap:26px; text-align:left; }
        .isc-tabs { display:flex; flex-direction:column; gap:8px; }
        .isc-tab { display:flex; align-items:center; gap:12px; padding:11px 14px; border-radius:14px; cursor:pointer; text-align:left; font:600 14px "Poppins",sans-serif; color:#dccdf0; background:rgba(255,255,255,.04); border:1.5px solid rgba(255,205,100,.18); transition:all .2s; }
        .isc-tab:hover { border-color:rgba(255,205,100,.6); transform:translateX(3px); }
        .isc-tab.on { color:#2a1300; background:linear-gradient(135deg,#ffe08a,#f5b63a 60%,#e8921a); border-color:#ffd35c; box-shadow:0 8px 24px rgba(245,166,35,.35); }
        .isc-num { width:26px; height:26px; flex:none; border-radius:50%; display:grid; place-items:center; font-size:12px; font-weight:800; background:rgba(0,0,0,.25); color:#ffd35c; }
        .isc-tab.on .isc-num { background:#2a1300; color:#ffd35c; }
        .isc-stage { display:grid; grid-template-columns:1fr 1.15fr; gap:26px; align-items:center; padding:30px; border-radius:26px; min-height:380px; background:linear-gradient(160deg,rgba(78,34,132,.62),rgba(26,10,52,.78)); border:1.5px solid rgba(255,205,100,.45); box-shadow:0 18px 50px rgba(0,0,0,.5); animation:iscin .5s ease both; }
        .isc-art { position:relative; display:grid; place-items:center; min-height:260px; }
        .isc-halo { position:absolute; width:78%; aspect-ratio:1; border-radius:50%; background:radial-gradient(circle,rgba(255,205,100,.38),rgba(190,80,255,.2) 55%,transparent 72%); filter:blur(6px); }
        .isc-img { position:relative; width:74%; max-width:300px; animation:hsfloat 5s ease-in-out infinite; filter:drop-shadow(0 18px 28px rgba(0,0,0,.5)); }
        .isc-chip { position:absolute; bottom:4px; left:50%; transform:translateX(-50%); white-space:nowrap; padding:6px 16px; border-radius:999px; font:700 13px "Poppins",sans-serif; color:#2a1300; background:linear-gradient(135deg,#ffe08a,#e8921a); box-shadow:0 6px 18px rgba(0,0,0,.4); }
        .isc-kick { font-size:11.5px; letter-spacing:.2em; text-transform:uppercase; color:#ffd35c; font-weight:700; }
        .isc-body h3 { font-size:clamp(24px,3vw,34px); margin:6px 0 8px; color:#fff; -webkit-text-fill-color:#fff; background:none; }
        .isc-line { color:#eadff7; font-size:15.5px; line-height:1.6; margin:0 0 12px; }
        .isc-body ul { margin:0 0 14px; padding:0; list-style:none; display:grid; gap:7px; }
        .isc-body li { position:relative; padding-left:24px; font-size:14px; color:#dccdf0; line-height:1.5; }
        .isc-body li::before { content:""; position:absolute; left:0; top:6px; width:12px; height:12px; border-radius:50%; background:radial-gradient(circle at 30% 30%,#fff3b0,#f5b63a); box-shadow:0 0 10px rgba(255,205,100,.6); }
        .isc-ex { padding:11px 14px; border-radius:14px; font-size:13.5px; color:#eadff7; background:rgba(0,0,0,.28); border:1px dashed rgba(255,205,100,.45); }
        .isc-ex b { color:#ffd35c; margin-right:8px; }
        .isc-bar { height:3px; border-radius:3px; background:rgba(255,255,255,.1); margin-top:16px; overflow:hidden; }
        .isc-bar i { display:block; height:100%; background:linear-gradient(90deg,#e6128a,#ffd35c); animation:iscfill 6.5s linear forwards; }

        .rl { max-width:980px; margin:0 auto; }
        .rl-stairs { display:flex; align-items:flex-end; gap:8px; height:300px; padding:0 4px; }
        .rl-bar { position:relative; flex:1; min-width:0; border-radius:12px 12px 4px 4px; cursor:pointer; border:1.5px solid rgba(255,205,100,.25); background:linear-gradient(180deg,rgba(78,34,132,.55),rgba(26,10,52,.7)); transition:all .35s cubic-bezier(.16,1,.3,1); color:#a995c6; display:flex; flex-direction:column; align-items:center; justify-content:flex-start; padding-top:8px; }
        .rl-bar.on { border-color:#ffd35c; background:linear-gradient(180deg,#ffe08a,#e8921a 70%,#b9780a); color:#2a1300; box-shadow:0 0 22px rgba(255,190,70,.35); }
        .rl-bar.cur { transform:translateY(-6px); box-shadow:0 0 34px rgba(255,190,70,.6); }
        .rl-n { font:800 clamp(14px,2vw,22px) "Poppins",sans-serif; }
        .rl-amt { font:700 clamp(9px,1.2vw,12px) "Poppins",sans-serif; opacity:.85; margin-top:2px; }
        .rl-trophy { position:absolute; left:50%; bottom:100%; width:clamp(44px,7vw,82px); transform:translate(-50%,6px); animation:hsfloat 3s ease-in-out infinite; filter:drop-shadow(0 10px 14px rgba(0,0,0,.5)); pointer-events:none; }
        .rl-ctl { margin:22px 0 14px; text-align:center; }
        .rl-ctl label { display:block; font-size:13px; color:#dccdf0; margin-bottom:8px; }
        .rl-ctl input { width:min(100%,560px); accent-color:#ffd35c; height:6px; }
        .rl-cards { display:grid; grid-template-columns:repeat(4,1fr); gap:12px; }
        .rl-card { padding:16px; border-radius:18px; text-align:center; background:linear-gradient(160deg,rgba(78,34,132,.62),rgba(26,10,52,.72)); border:1.5px solid rgba(255,205,100,.35); }
        .rl-card.hot { border-color:#ffd35c; box-shadow:0 0 26px rgba(255,190,70,.25); }
        .rl-card small { display:block; font-size:12px; color:#bfa9de; margin-bottom:4px; }
        .rl-card b { font:800 clamp(18px,2.4vw,26px) "Poppins",sans-serif; color:#ffd35c; }
        .rl-card em { font:500 12px "Poppins",sans-serif; color:#dccdf0; font-style:normal; }
        .rl-total { text-align:center; margin:14px 0 0; color:#dccdf0; font-size:14px; }
        .rl-total b { color:#7ee0a0; }

        .jr { position:relative; }
        .jr-road { position:absolute; left:0; right:0; top:10px; width:100%; height:190px; opacity:.9; }
        .jr-dash { animation:jrdash 1.6s linear infinite; }
        .jr-steps { position:relative; display:grid; grid-template-columns:repeat(4,1fr); gap:18px; padding-top:20px; }
        .jr-step { text-align:center; padding:0 6px; }
        .jr-step:nth-child(odd) .jr-pin { margin-top:30px; } .jr-step:nth-child(even) .jr-pin { margin-top:60px; }
        .jr-pin { width:74px; height:74px; margin:0 auto 16px; border-radius:50% 50% 50% 8%; transform:rotate(-45deg); display:grid; place-items:center; background:linear-gradient(135deg,#ffe08a,#e8921a); border:3px solid #fff; box-shadow:0 10px 26px rgba(0,0,0,.5),0 0 24px rgba(255,190,70,.45); }
        .jr-step.in .jr-pin { animation:pinpop .7s cubic-bezier(.2,1.4,.4,1) both; animation-delay:inherit; }
        .jr-pin span { transform:rotate(45deg); font:800 24px "Poppins",sans-serif; color:#2a1300; }
        .jr-step h3 { font-size:17px; margin:0 0 6px; color:#fff; -webkit-text-fill-color:#fff; background:none; }
        .jr-step p { margin:0 0 10px; font-size:13.5px; line-height:1.55; color:#dccdf0; }
        .jr-tag { display:inline-block; padding:4px 14px; border-radius:999px; font:700 12px "Poppins",sans-serif; color:#ffd35c; background:rgba(255,205,100,.1); border:1px solid rgba(255,205,100,.4); }

        .lpx .btn-primary { background-size:200% 100%; }
        .lpx .btn-primary:hover { animation:shine 1.2s linear infinite; background-image:linear-gradient(110deg,#e8921a 0%,#ffe08a 35%,#fff3b0 50%,#ffe08a 65%,#e8921a 100%); }
        .lpx .lp-benefit-card, .lpx .lp-step-card-dynamic { transition:transform .25s, border-color .25s, box-shadow .25s; }

        @media (max-width: 960px) {
          .isc { grid-template-columns:1fr; }
          .isc-tabs { flex-direction:row; overflow-x:auto; padding-bottom:6px; }
          .isc-tab { white-space:nowrap; }
          .isc-stage { grid-template-columns:1fr; padding:22px; }
          .lp-band { grid-template-columns:repeat(2,1fr); }
          .lp-band > div { border-bottom:1px solid rgba(255,205,100,.14); }
          .rl-cards { grid-template-columns:repeat(2,1fr); }
          .jr-road { display:none; }
          .jr-steps { grid-template-columns:repeat(2,1fr); gap:30px 18px; }
          .jr-step .jr-pin, .jr-step:nth-child(n) .jr-pin { margin-top:0; }
          .hs-res { bottom:-96px; }
        }
        @media (max-width: 560px) { .jr-steps { grid-template-columns:1fr; } .rl-stairs { height:230px; } .hs-ring2 { display:none; } }

        /* ── Modern motion layer: progress, parallax, 3D ── */
        .fx-progress { position:fixed; top:0; left:0; right:0; height:3px; z-index:60; background:transparent; pointer-events:none; }
        .fx-progress > div { height:100%; transform-origin:0 50%; transform:scaleX(0); background:linear-gradient(90deg,#ff2d95,#ffd35c,#7cd13a); }
        [data-px], [data-pxx] { will-change:transform; }
        .tilt { transform:perspective(900px) rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg)); transition:transform .18s ease-out; transform-style:preserve-3d; }

        .net { position:relative; overflow:hidden; padding:96px 0; background:radial-gradient(ellipse at 70% 40%,rgba(120,40,190,.38),transparent 60%),linear-gradient(180deg,#0b041c,#150832 50%,#0b041c); border-top:1px solid rgba(255,205,100,.2); border-bottom:1px solid rgba(255,205,100,.2); }
        .net-orb { position:absolute; border-radius:50%; filter:blur(70px); opacity:.55; transform:translate3d(0,var(--py,0),0); pointer-events:none; }
        .net-orb.o1 { width:380px; height:380px; background:#ff2d95; left:-100px; top:40px; }
        .net-orb.o2 { width:340px; height:340px; background:#ffb52e; right:-80px; bottom:20px; opacity:.35; }
        .net-grid { position:relative; display:grid; grid-template-columns:1fr 1.05fr; gap:48px; align-items:center; }
        .net-copy h2 { font-size:clamp(28px,4.2vw,48px); margin:12px 0 16px; }
        .net-copy p { color:#d8c9ee; line-height:1.75; font-size:16px; margin:0 0 22px; }
        .net-bar { display:flex; height:44px; border-radius:14px; overflow:hidden; border:1.5px solid rgba(255,205,100,.5); margin-bottom:22px; }
        .net-bar i { display:flex; align-items:center; justify-content:center; font-style:normal; font-weight:800; color:#2a1300; }
        .net-bar i:first-child { background:linear-gradient(90deg,#ffe08a,#e8921a); }
        .net-bar i:last-child { background:linear-gradient(90deg,#c24be0,#ff2d95); color:#fff; }
        .net-list { list-style:none; margin:0; padding:0; display:grid; gap:10px; }
        .net-list li { padding:12px 16px; border-radius:14px; background:rgba(255,255,255,.05); border:1px solid rgba(255,205,100,.2); color:#e9defa; font-size:14.5px; }
        .net-list b { color:#ffd35c; }
        .net-scene { position:relative; height:500px; }
        .net-scene img { position:absolute; display:block; transform:translate3d(0,var(--py,0),0); filter:drop-shadow(0 20px 30px rgba(0,0,0,.5)); }
        .ns-pyr { width:62%; left:19%; bottom:2%; }
        .ns-globe { width:30%; right:2%; top:4%; animation:hsspin 40s linear infinite; }
        .ns-ppl { width:34%; left:0; top:10%; }
        .ns-coins { width:36%; right:4%; bottom:6%; }
        .cube-wrap { position:absolute; left:42%; top:14%; width:120px; height:120px; perspective:700px; transform:translate3d(0,var(--py,0),0); }
        .cube { position:relative; width:100%; height:100%; transform-style:preserve-3d; animation:cubespin 16s linear infinite; }
        .cube .f { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-weight:800; font-size:15px; color:#2a1300; background:linear-gradient(135deg,#ffe08a,#e8921a); border:2px solid #fff3c4; border-radius:14px; box-shadow:inset 0 0 24px rgba(255,255,255,.35); backface-visibility:visible; opacity:.94; }
        .cube .f1 { transform:translateZ(60px); } .cube .f2 { transform:rotateY(90deg) translateZ(60px); background:linear-gradient(135deg,#ff6bb5,#c0188a); color:#fff; }
        .cube .f3 { transform:rotateY(180deg) translateZ(60px); } .cube .f4 { transform:rotateY(-90deg) translateZ(60px); background:linear-gradient(135deg,#b868f0,#6a24b8); color:#fff; }
        .cube .f5 { transform:rotateX(90deg) translateZ(60px); background:linear-gradient(135deg,#9be05a,#4a9a1c); } .cube .f6 { transform:rotateX(-90deg) translateZ(60px); }
        @keyframes cubespin { from { transform:rotateX(-20deg) rotateY(0); } to { transform:rotateX(-20deg) rotateY(360deg); } }

        .bigwords { overflow:hidden; padding:34px 0; background:#0b041c; white-space:nowrap; }
        .bigwords > div { font-size:clamp(46px,9vw,120px); font-weight:900; letter-spacing:-.02em; line-height:1.05; color:#ffd35c; transform:translate3d(var(--pxx,0),0,0); width:max-content; }
        .bigwords > div.o { color:transparent; -webkit-text-stroke:1.5px rgba(255,205,100,.55); margin-left:-300px; }

        .c3-wrap { position:relative; user-select:none; touch-action:pan-y; }
        .c3-stage { position:relative; height:290px; perspective:1400px; perspective-origin:50% 40%; display:flex; justify-content:center; }
        .c3-card { position:absolute; top:0; width:min(360px,78%); min-height:260px; padding:28px; border-radius:24px; text-align:left; background:linear-gradient(160deg,#6a2cb0,#240c46); border:1.5px solid rgba(255,205,100,.35); box-shadow:0 24px 50px rgba(0,0,0,.55); transition:transform .7s cubic-bezier(.2,.8,.2,1), opacity .5s; cursor:pointer; }
        .c3-card.on { border-color:#ffd35c; box-shadow:0 0 40px rgba(255,190,70,.3), 0 24px 50px rgba(0,0,0,.55); cursor:default; }
        .c3-num { display:inline-flex; width:38px; height:38px; border-radius:50%; align-items:center; justify-content:center; font-weight:850; font-size:13px; color:#2a1300; background:linear-gradient(135deg,#ffe08a,#e8921a); margin-bottom:16px; }
        .c3-card h4 { font-size:20px; font-weight:800; margin:0 0 10px; color:#ffd35c; background:none; -webkit-text-fill-color:#ffd35c; }
        .c3-card p { margin:0; color:#e3d6f5; font-size:14.5px; line-height:1.65; }
        .c3-ctl { display:flex; align-items:center; justify-content:center; gap:18px; margin-top:18px; }
        .c3-ctl > button { width:42px; height:42px; border-radius:50%; border:1.5px solid rgba(255,205,100,.6); background:rgba(255,255,255,.06); color:#ffd35c; font-size:22px; line-height:1; cursor:pointer; }
        .c3-dots { display:flex; gap:8px; }
        .c3-dots button { width:9px; height:9px; border-radius:50%; border:0; padding:0; background:rgba(255,255,255,.25); cursor:pointer; transition:all .3s; }
        .c3-dots button.on { width:26px; border-radius:6px; background:#ffd35c; }

        .lp-hero::before { content:""; position:absolute; inset:0; background:radial-gradient(circle at 20% 20%,rgba(255,45,149,.18),transparent 40%); pointer-events:none; }
        @media (max-width: 900px) { .net-grid { grid-template-columns:1fr; } .net-scene { height:400px; } .c3-stage { height:300px; } }

        html:has(.lpx), html:has(.lpx) body { overflow-x:clip !important; }
        .lpx { overflow-x:clip; }
        .ps { position:relative; background:radial-gradient(ellipse at 50% 0%,#3a1470,#0b041c 70%); }
        .ps-pin { position:sticky; top:0; height:100vh; overflow:hidden; }
        .ps-bar { position:absolute; left:6%; right:6%; top:86px; height:4px; border-radius:4px; background:rgba(255,255,255,.12); z-index:3; }
        .ps-bar > div { height:100%; border-radius:4px; transform-origin:0 50%; transform:scaleX(0); background:linear-gradient(90deg,#ff2d95,#ffd35c); }
        .ps-track { display:flex; height:100%; will-change:transform; }
        .ps-slide { flex:none; height:100%; display:flex; align-items:center; }
        .ps-in { width:100%; max-width:1180px; margin:0 auto; padding:110px 28px 60px; display:grid; grid-template-columns:1fr 1fr; gap:40px; align-items:center; }
        .ps-txt { will-change:transform,opacity; }
        .ps-no { display:block; font-size:clamp(70px,11vw,150px); font-weight:900; line-height:.9; color:transparent; -webkit-text-stroke:2px rgba(255,205,100,.6); margin-bottom:10px; }
        .ps-no small { font-size:.28em; -webkit-text-stroke:0; color:#bda8e0; }
        .ps-txt h3 { font-size:clamp(30px,5vw,58px); margin:10px 0 14px; line-height:1.05; }
        .ps-txt p { color:#e0d3f3; font-size:clamp(15px,1.6vw,19px); line-height:1.7; max-width:480px; margin:0 0 22px; }
        .ps-tag { display:inline-block; padding:10px 20px; border-radius:999px; font-weight:800; color:#2a1300; background:linear-gradient(135deg,#ffe08a,#e8921a); box-shadow:0 0 30px rgba(255,190,70,.4); }
        .ps-art { position:relative; display:flex; align-items:center; justify-content:center; min-height:380px; }
        .ps-ring { position:absolute; width:min(420px,80%); aspect-ratio:1; border-radius:50%; border:2px dashed rgba(255,205,100,.45); animation:hsspin 30s linear infinite; }
        .ps-img { position:relative; width:min(380px,78%); filter:drop-shadow(0 30px 40px rgba(0,0,0,.6)); will-change:transform; }
        .ps-hint { position:absolute; right:6%; bottom:26px; color:#ffd35c; font-weight:700; font-size:13px; letter-spacing:.08em; animation:hsfloat 2s ease-in-out infinite; }
        @media (max-width: 800px) { .ps-in { grid-template-columns:1fr; gap:10px; padding-top:100px; } .ps-art { min-height:230px; order:-1; } .ps-no { font-size:64px; } }
        @media (prefers-reduced-motion: reduce) { .cube,.ns-globe { animation:none; } .c3-card { transition:none; } }
        @media (prefers-reduced-motion: reduce) { .rv { opacity:1; transform:none; transition:none; } .hs-f,.isc-img,.rl-trophy,.hs-ring,.jr-dash { animation:none; } .isc-bar i { animation:none; width:100%; } }

        /* Responsive */
        @media(max-width:960px){
          .lp-hero-grid{grid-template-columns:1fr!important;gap:24px!important;padding:48px 0 32px!important;}
          .lp-hero-right{padding-bottom:110px;}
          .lp-trust-grid{grid-template-columns:repeat(3,1fr)!important;}
          .lp-steps-grid{grid-template-columns:repeat(2,1fr)!important;}
          .lp-benefits-grid{grid-template-columns:repeat(2,1fr)!important;}
          .lp-hl-grid{grid-template-columns:1fr!important;}
          .lp-pools-grid{grid-template-columns:1fr!important;}
          .lp-pool-connector{display:none!important;}
          .lp-calc-inner{grid-template-columns:1fr!important;}
          .lp-faq-row{grid-template-columns:1fr!important;}
        }
        @media(max-width:640px){
          .lp-trust-grid{grid-template-columns:repeat(2,1fr)!important;}
          .lp-steps-grid{grid-template-columns:1fr!important;}
          .lp-benefits-grid{grid-template-columns:1fr!important;}
          .lp-testi-grid{grid-template-columns:1fr!important;}
          .landing-nav-links{display:none!important;}
          .lp-footer-grid{grid-template-columns:1fr 1fr!important;}
        }
        @media(max-width:500px){
          .lp-login-btn, .landing-nav-auth-btn {
            padding: 6px 10px !important;
            font-size: 12px !important;
          }
        }
      `}</style>

      {/* ─── NAV ─── */}
      <header style={{ position: "sticky", top: 0, zIndex: 30, backdropFilter: "blur(16px)", background: "rgba(255,255,255,0.85)", borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
        <style>{`[data-theme="dark"] header{background:rgba(8,9,18,0.88)!important;border-bottom-color:rgba(255,255,255,0.06)!important;}`}</style>
        <div className="container" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", height: 70 }}>
          <span className="lp-plate"><Logo size={19} /></span>
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <nav className="landing-nav-links" style={{ display: "flex", gap: 26, alignItems: "center" }}>
              {[["How it works", "#how"], ["Ways to earn", "#incomes"], ["Rewards", "#ladder"], ["FAQ", "#faq"]].map(([l, h]) => (
                <Link key={l} href={h} className="lp-nav-link">{l}</Link>
              ))}
            </nav>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {session ? (
                <Link href={session.role === "admin" ? "/admin/np" : "/dashboard"} className="btn btn-primary landing-nav-auth-btn" style={{ padding: "8px 16px", fontSize: 13.5 }}>
                  <Wallet size={15} /> Dashboard
                </Link>
              ) : (
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <Link href="/login" className="btn lp-login-btn" style={{ padding: "8px 16px", fontSize: 13.5, fontWeight: 700 }}>Log in</Link>
                  <Link href="/register" className="btn btn-primary landing-nav-auth-btn" style={{ padding: "9px 18px", fontSize: 14, fontWeight: 800 }}>Create account</Link>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* ─── HERO ─── */}
      <section className="lp-hero">
        <div className="net-orb o1" data-px="0.35" style={{ top: 120 }} />
        <div className="net-orb o2" data-px="-0.3" style={{ bottom: 40 }} />
        <div className="container">
          <div className="lp-hero-grid">
            {/* Left */}
            <div>
              <div className="lp-badge" style={{ marginBottom: 24 }}>
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: "currentColor", display: "inline-block" }} />
                New Income Plan. Simple. Clear.
              </div>

              <h1 className="lp-hero-text" style={{ fontSize: "clamp(40px,5.4vw,66px)", lineHeight: 1.06, marginBottom: 0, background: "none", WebkitTextFillColor: "#fff", color: "#fff", fontWeight: 800 }}>
                Spin. Earn.<br />
                Grow. <span className="lp-h1-accent">Win.</span>
              </h1>

              <p className="lp-hero-sub" style={{ fontSize: 16, maxWidth: 420, margin: "20px 0 32px", lineHeight: 1.65, fontWeight: 400 }}>
                Eight ways to earn: a daily spin on every weekday, direct income, team income, rewards, salary, royalty and a shared pool. Clear limits, paid every week.
              </p>

              {/* Feature tags */}
              <div style={{ display: "flex", gap: 18, marginBottom: 28, flexWrap: "wrap" }}>
                {["Weekday spin", "Weekly payouts", "Clear limits"].map((f) => (
                  <div key={f} className="lp-ftag">
                    <span className="lp-fdot" />{f}
                  </div>
                ))}
              </div>

              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 32 }}>
                <Link href="/register" className="btn btn-primary" style={{ padding: "14px 26px", fontSize: 15 }}>
                  Create your account <ArrowRight size={16} />
                </Link>
                <Link href="#how" className="lp-hero-outline">
                  See how it works <ArrowRight size={15} />
                </Link>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div className="lp-avatar-txt">
                  {cfg.capNonWorking}× / {cfg.capWorking}×
                  <span className="lp-avatar-sub"> earning limit on your package</span>
                </div>
              </div>
            </div>

            {/* Right */}
            <div className="lp-hero-right" style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center", padding: "8px 0 80px" }}>
              <HeroScene base={cfg.spinBasePercent} max={cfg.spinMaxPercent} bonusChance={cfg.spinBonusProbability} />
            </div>
          </div>
        </div>
      </section>

      {/* ─── NUMBERS BAND ─── */}
      <div className="lp-band">
        <div><b><CountUp to={8} /></b><span>ways to earn</span></div>
        <div><b><CountUp to={15} /></b><span>levels of ROI to ROI</span></div>
        <div><b><CountUp to={9} /></b><span>reward steps</span></div>
        <div><b><CountUp to={125} prefix="$" /></b><span>salary per day</span></div>
        <div><b><CountUp to={75000} prefix="$" /></b><span>biggest reward</span></div>
      </div>

      {/* ─── WAYS TO EARN ─── */}
      <section id="incomes" className="container" style={{ padding: "72px 24px 20px", textAlign: "center" }}>
        <div className="kicker" style={{ justifyContent: "center", marginBottom: 14 }}>
          <span>Eight</span><span style={{ color: "var(--border-3)", margin: "0 8px" }}>•</span><span>Ways</span><span style={{ color: "var(--border-3)", margin: "0 8px" }}>•</span><span>To earn</span>
        </div>
        <h2 style={{ fontSize: "clamp(26px,4vw,44px)", marginBottom: 14 }}>One package. Eight incomes.</h2>
        <p style={{ color: "var(--muted)", fontSize: 16, lineHeight: 1.7, maxWidth: 680, margin: "0 auto 40px" }}>
          Buy a package, spin every weekday, and grow a team. Your income comes from your own spin and from the people you bring in.
        </p>
        <Reveal>
          <IncomeShowcase spinBase={cfg.spinBasePercent} spinMax={cfg.spinMaxPercent} direct={cfg.directPercent} capLow={cfg.capNonWorking} capHigh={cfg.capWorking} />
        </Reveal>
      </section>

      {/* ─── NETWORK / PARALLAX SCENE ─── */}
      <section id="team" className="net">
        <div className="net-orb o1" data-px="0.18" />
        <div className="net-orb o2" data-px="-0.12" />
        <div className="container net-grid">
          <div className="net-copy">
            <span className="kicker">Build a team</span>
            <h2>Two legs. One growing team.</h2>
            <p>Your team income is counted on both sides of your network. The bigger leg counts for at most {cfg.maxLegPercent}% of the total, so building on every side is what moves you up the reward steps.</p>
            <div className="net-bar" role="img" aria-label="60 to 40 legs"><i style={{ width: "60%" }}>60%</i><i style={{ width: "40%" }}>40%</i></div>
            <ul className="net-list">
              <li><b>15 levels</b> of ROI to ROI income from your team's spins</li>
              <li><b>5% direct</b> income when someone you invite buys a package</li>
              <li><b>9 reward steps</b> as your team business grows</li>
            </ul>
          </div>
          <div className="net-scene tilt">
            <img className="ns-pyr" src="/landing/pyramid.svg" alt="" data-px="0.12" />
            <img className="ns-globe" src="/landing/globe.svg" alt="" data-px="0.35" />
            <img className="ns-ppl" src="/landing/people.svg" alt="" data-px="-0.25" />
            <img className="ns-coins" src="/landing/coins.svg" alt="" data-px="0.5" />
            <div className="cube-wrap" data-px="0.3">
              <div className="cube">
                <span className="f f1">60:40</span><span className="f f2">15 levels</span><span className="f f3">5% direct</span>
                <span className="f f4">8 incomes</span><span className="f f5">9 steps</span><span className="f f6">USDT</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ─── BIG MOVING WORDS ─── */}
      <div className="bigwords" aria-hidden>
        <div data-pxx="0.35">SPIN · EARN · GROW · WIN · SPIN · EARN · GROW · WIN</div>
        <div className="o" data-pxx="-0.35">WEEKDAY SPIN · WEEKLY PAYOUTS · CLEAR LIMITS</div>
      </div>

      {/* ─── PINNED SLIDES ─── */}
      <PinnedSlides
        slides={[
          { kicker: "Step one", title: "Pick a package", body: `Start from ${usd(cfg.minPackage)} and pay in USDT. Your package sets your daily spin and your earning limit.`, img: "/landing/coins.svg", tag: `From ${usd(cfg.minPackage)}` },
          { kicker: "Step two", title: "Spin every weekday", body: `One spin a day. The server draws ${cfg.spinBasePercent}% on most days and up to ${cfg.spinMaxPercent}% on a bonus day.`, img: "/landing/wheel.svg", tag: `${cfg.spinBasePercent}% to ${cfg.spinMaxPercent}% a day` },
          { kicker: "Step three", title: "Grow your team", body: "Invite people, earn 5% direct income and ROI to ROI income down 15 levels. Build both legs.", img: "/landing/pyramid.svg", tag: "15 levels" },
          { kicker: "Step four", title: "Climb and get paid", body: "Nine reward steps, a daily salary, a weekly royalty and a shared pool. The week closes on Saturday.", img: "/landing/trophy.svg", tag: "9 reward steps" },
        ]}
      />

      {/* ─── TICKER ─── */}
      <div className="ticker-strip">
        <div className="ticker-track">
          {[...tickerItems, ...tickerItems].map((t, i) => (
            <span key={i} className="ticker-item"><span className="coin-dot">★</span>{t}</span>
          ))}
        </div>
      </div>

      {/* ─── HOW IT WORKS ─── */}
      <section id="how" className="container" style={{ padding: "72px 24px 60px" }}>
        <div style={{ textAlign: "center", marginBottom: 48 }}>
          <span className="kicker" style={{ justifyContent: "center", marginBottom: 12 }}>How it works</span>
          <h2 style={{ fontSize: "clamp(26px,4vw,42px)" }}>Four simple steps.</h2>
          <p style={{ color: "var(--muted)", fontSize: 15, maxWidth: 420, margin: "14px auto 0", lineHeight: 1.65 }}>From joining to your first payout.</p>
        </div>
        <JourneyRoad
          steps={[
            { n: "1", title: "Join and buy a package", body: "Register with your email and a one-time code, then pay in USDT.", tag: `From ${usd(cfg.minPackage)}` },
            { n: "2", title: "Spin every weekday", body: "One spin a day. Most days pay the base rate, some days pay a bonus.", tag: `${cfg.spinBasePercent}% to ${cfg.spinMaxPercent}%` },
            { n: "3", title: "Build your team", body: "Share your link. Earn 5% direct income and income from your team's spins.", tag: "5% direct" },
            { n: "4", title: "Get paid every week", body: "The week closes on Saturday. Withdraw $10 or more to your USDT wallet.", tag: "Weekly payout" },
          ]}
        />
      </section>

      {/* ─── REWARD STEPS + LIMIT ─── */}
      <section id="ladder" className="container" style={{ padding: "72px 24px 60px" }}>
        <div style={{ textAlign: "center", marginBottom: 36 }}>
          <span className="kicker" style={{ justifyContent: "center", marginBottom: 10 }}>Team rewards</span>
          <h2 style={{ fontSize: "clamp(26px,4vw,42px)" }}>Nine steps to climb</h2>
          <p style={{ color: "var(--muted)", fontSize: 15, maxWidth: 560, margin: "12px auto 0", lineHeight: 1.65 }}>
            Each step pays a one-time reward and a daily salary. From step 6, a weekly royalty is added. Steps add up as your team grows.
          </p>
        </div>
        <Reveal><RewardLadder tiers={tiers} /></Reveal>
        <details style={{ maxWidth: 860, margin: "26px auto 0" }}>
          <summary style={{ cursor: "pointer", textAlign: "center", color: "var(--gold)", fontWeight: 700, fontSize: 14, listStyle: "none" }}>Show the full table</summary>
          <div className="card" style={{ padding: 0, overflowX: "auto", marginTop: 14 }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: "left", color: "var(--faint)", fontSize: 12 }}>
                {["Step", "Team business", "Reward", "Salary per day", "Royalty per week"].map((h) => <th key={h} style={{ padding: "14px 16px" }}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {tiers.map((t) => (
                <tr key={t.step} style={{ borderTop: "1px solid var(--border)" }}>
                  <td style={{ padding: "12px 16px", fontWeight: 700 }}>{t.step}</td>
                  <td style={{ padding: "12px 16px" }}>{usd(t.teamBusiness)}</td>
                  <td style={{ padding: "12px 16px", color: "var(--gold)", fontWeight: 700 }}>{usd(t.reward)}</td>
                  <td style={{ padding: "12px 16px" }}>{usd(t.salaryPerDay)}</td>
                  <td style={{ padding: "12px 16px" }}>{t.royaltyPerWeek ? usd(t.royaltyPerWeek) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </details>
        <div className="card" style={{ marginTop: 28, padding: "20px 24px", maxWidth: 780, marginInline: "auto" }}>
          <h4 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 6px" }}>Your earning limit and the 60:40 rule</h4>
          <p style={{ fontSize: 13.5, color: "var(--muted)", margin: 0, lineHeight: 1.65 }}>
            You can earn up to <b>{cfg.capNonWorking}×</b> your package, or <b>{cfg.capWorking}×</b> once a direct referral of yours has invested. For team business, your biggest leg counts for at most 60% of the total, so building on every side pays best.
          </p>
        </div>
      </section>

      {/* ─── WHY JOIN US ─── */}
      <section id="benefits" className="container" style={{ padding: "60px 24px" }}>
        <div className="lp-why" style={{ borderRadius: 28, padding: "48px 36px", maxWidth: 960, margin: "0 auto", textAlign: "center" }}>
          <h2 style={{ fontSize: "clamp(26px,4vw,40px)", fontWeight: 800, color: "#fff", background: "none", WebkitTextFillColor: "#fff", WebkitBackgroundClip: "initial", marginBottom: 16 }}>
            Why Join Revolutionary Group?
          </h2>
          <p style={{ color: "#dccdf0", fontSize: 16, lineHeight: 1.7, maxWidth: 740, margin: "0 auto 36px", fontWeight: 500 }}>
            Clear rules, a clear limit and a weekly rhythm you can plan around.
          </p>
          <Carousel3D
            slides={[
              { title: "Know your limit", desc: `Your dashboard shows how much you have earned and how much room is left, up to ${cfg.capNonWorking}× or ${cfg.capWorking}× of your package.` },
              { title: "Fair spin", desc: "The daily spin result is drawn on the server and recorded. It cannot be changed from your browser." },
              { title: "Weekly payouts", desc: "The week closes on Saturday and payouts follow every week, so you always know when money arrives." },
              ...TRUST_BADGES.slice(2, 5).map((b) => ({ title: b.title, desc: b.desc })),
            ]}
          />
        </div>
      </section>

      {/* ─── FAQ + CTA side by side ─── */}
      <section id="faq" className="container" style={{ padding: "20px 24px 80px" }}>
        <div className="lp-faq-row" style={{ display: "grid", gridTemplateColumns: "1.1fr 0.9fr", gap: 32, alignItems: "start" }}>
          {/* FAQ side */}
          <div>
            <div style={{ marginBottom: 32 }}>
              <span className="kicker" style={{ marginBottom: 10, display: "block" }}>Got questions?</span>
              <h2 style={{ fontSize: "clamp(26px,4vw,38px)", marginBottom: 10 }}>We&apos;ve got answers.</h2>
              
            </div>
            {FAQ_ITEMS.map((f) => {
              const answer = f.a;
              return (
                <details key={f.q} className="faq-item">
                  <summary style={{ display: "flex", alignItems: "center", gap: 14, padding: "17px 20px", cursor: "pointer", userSelect: "none" }}>
                    <span style={{ flex: 1, fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 14.5 }}>{f.q}</span>
                    <ChevronDown size={15} color="var(--gold)" className="faq-chevron" />
                  </summary>
                  <div className="faq-divider" />
                  <div style={{ padding: "14px 20px 20px", color: "var(--muted)", fontSize: 14, lineHeight: 1.75 }}>{answer}</div>
                </details>
              );
            })}
          </div>

          {/* CTA side */}
          <div style={{ position: "sticky", top: 90 }}>
            <div className="lp-cta-card">
              <div style={{ position: "relative", zIndex: 1 }}>
                <h2 style={{ fontSize: "clamp(24px,3vw,36px)", color: "white", background: "none", WebkitTextFillColor: "white", lineHeight: 1.15, marginBottom: 14 }}>
                  Ready to<br />start climbing?
                </h2>
                <p style={{ fontSize: 15, color: "rgba(255,255,255,0.7)", margin: "0 0 28px", lineHeight: 1.6 }}>
                  Secure your future. Build your legacy.<br />The system is ready. Are you?
                </p>
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
                  <Link href="/register" className="btn btn-primary" style={{ padding: "13px 24px", fontSize: 14 }}>
                    Create your account <ArrowRight size={15} />
                  </Link>
                </div>
                <Link href="/login" style={{ fontSize: 14, fontWeight: 600, color: "rgba(255,255,255,0.7)" }}>Log in</Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ─── PDF WHITE-PAPER VIEWER ─── */}
      <section id="whitepaper" className="container" style={{ padding: "60px 24px 80px" }}>
        <div style={{ textAlign: "center", marginBottom: 36 }}>
          <span className="kicker" style={{ justifyContent: "center", marginBottom: 12 }}>Official Documentation</span>
          <h2 style={{ fontSize: "clamp(26px,4vw,38px)" }}>Revolution New Income Plan</h2>
          <p style={{ color: "var(--muted)", fontSize: 15, maxWidth: 540, margin: "12px auto 0", lineHeight: 1.65 }}>
            Read or download the full guide to the new income plan: every income, the limits and the reward steps.
          </p>
        </div>

        <div style={{
          background: "linear-gradient(160deg,rgba(78,34,132,0.5),rgba(20,8,42,0.7))",
          border: "1.5px solid rgba(255,205,100,0.42)",
          borderRadius: 24,
          padding: 24,
          maxWidth: 960,
          margin: "0 auto",
          boxShadow: "0 12px 40px rgba(0, 0, 0, 0.25)",
          backdropFilter: "blur(12px)"
        }}>
          {/* Controls toolbar */}
          <div style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 16,
            paddingBottom: 16,
            borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
            flexWrap: "wrap",
            gap: 12
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ width: 10, height: 10, borderRadius: "50%", background: "#ef4444" }} />
              <span style={{ fontSize: 13, fontWeight: 700, color: "rgba(255,255,255,0.8)" }}>Revolution-New-Income-Plan.pdf</span>
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <a
                href="/Revolution-New-Income-Plan.pdf"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary"
                style={{ padding: "6px 14px", fontSize: 13, borderRadius: 10, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                Open Fullscreen
              </a>
              <a
                href="/Revolution-New-Income-Plan.pdf"
                download="Revolution-New-Income-Plan.pdf"
                className="btn btn-primary"
                style={{ padding: "6px 14px", fontSize: 13, borderRadius: 10, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                Download PDF
              </a>
            </div>
          </div>

          {/* IFrame Viewer */}
          <div style={{
            borderRadius: 16,
            overflow: "hidden",
            background: "rgba(0,0,0,0.3)",
            border: "1px solid rgba(255,255,255,0.05)",
            position: "relative",
            width: "100%",
            height: "550px"
          }}>
            <iframe
              src="/Revolution-New-Income-Plan.pdf#toolbar=0"
              style={{
                width: "100%",
                height: "100%",
                border: "none",
                borderRadius: 16
              }}
              title="Revolution New Income Plan Viewer"
            />
          </div>
        </div>
      </section>

      {/* ─── FOOTER ─── */}
      <footer className="lp-footer">
        <div className="container lp-footer-grid" style={{ padding: "52px 24px 32px", display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr 1fr 1.2fr", gap: 28 }}>
          <div>
            <span className="lp-plate"><Logo size={18} /></span>
            <p style={{ color: "rgba(255,255,255,0.32)", fontSize: 13, marginTop: 14, lineHeight: 1.7, maxWidth: 200 }}>
              A team-based income platform with clear rules, clear limits and weekly payouts.
            </p>
            <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
              {[
                { l: "𝕏", c: "#1d9bf0" },
                { l: "f", c: "#1877f2" },
                { l: "in", c: "#e1306c" },
                { l: "▶", c: "#ff0000" },
              ].map((s, i) => (
                <div key={i} style={{ width: 32, height: 32, borderRadius: "50%", background: s.c, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, color: "white", cursor: "pointer", fontWeight: 700 }}>
                  {s.l}
                </div>
              ))}
            </div>
          </div>
          {[
            { head: "Navigate", links: [["How it works", "#how"], ["Ways to earn", "#incomes"], ["Rewards", "#ladder"], ["FAQ", "#faq"]] },
            { head: "Account", links: [["Log in", "/login"], ["Create account", "/register"], ["My dashboard", "/dashboard"], ["My referrals", "/dashboard"], ["Support", "/login"]] },
            { head: "Resources", links: [["Privacy Policy", "/privacy"], ["Terms of Service", "/terms"], ["Refund Policy", "/refund"], ["Disclaimer", "/disclaimer"]] },
          ].map((col) => (
            <div key={col.head}>
              <div className="lp-footer-head">{col.head}</div>
              {col.links.map(([label, href]) => (
                <Link key={label} href={href} className="lp-footer-link">{label}</Link>
              ))}
            </div>
          ))}
          <div>
            <div className="lp-footer-head">Stay connected</div>
            <div style={{ display: "flex", gap: 0, borderRadius: 10, overflow: "hidden", border: "1px solid rgba(255,255,255,0.1)" }}>
              <input
                placeholder="Your email"
                style={{ flex: 1, background: "rgba(255,255,255,0.05)", border: "none", padding: "10px 14px", color: "white", fontSize: 13, outline: "none", minWidth: 0 }}
              />
              <button style={{ background: "var(--gold)", border: "none", padding: "10px 14px", cursor: "pointer", display: "flex", alignItems: "center" }}>
                <ArrowRight size={16} color="#0a0a0a" />
              </button>
            </div>
            <p style={{ fontSize: 12, color: "rgba(255,255,255,0.25)", marginTop: 10, lineHeight: 1.6 }}>
              No spam. Unsubscribe anytime.
            </p>
          </div>
        </div>
        <div className="container" style={{ padding: "0 24px 28px" }}>
          <div style={{ borderTop: "1px solid rgba(255,255,255,0.06)", paddingTop: 22, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
            <span style={{ color: "rgba(255,255,255,0.22)", fontSize: 12 }}>© {new Date().getFullYear()} Revolutionary Group. All rights reserved.</span>
            <span style={{ color: "rgba(255,255,255,0.22)", fontSize: 12 }}>Weekday spin • Weekly payouts • Clear limits</span>
          </div>
        </div>
      </footer>
    </main>
  );
}
