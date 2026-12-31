"use client";

import { useEffect, useState } from "react";

type Item = { key: string; tab: string; title: string; art: string; line: string; points: string[]; example: string; chip: string };

/** Eight incomes as an interactive showcase: pick one, see the picture, the rule and an example. */
export function IncomeShowcase({ spinBase, spinMax, direct, capLow, capHigh }: { spinBase: number; spinMax: number; direct: number; capLow: number; capHigh: number }) {
  const items: Item[] = [
    { key: "spin", tab: "Daily ROI", title: "Daily spin", art: "wheel", chip: `${spinBase}% to ${spinMax}% a day`, line: "Spin once every weekday. The server draws your rate, so it is fair and cannot be changed.",
      points: [`Usually ${spinBase}% of your package`, `Sometimes a bonus, up to ${spinMax}%`, "Weekdays only: no spin on Saturday or Sunday"], example: `$1,000 package × ${spinBase}% = $${((1000 * spinBase) / 100).toFixed(2)} on a usual day` },
    { key: "direct", tab: "Direct income", title: "Direct income", art: "gift", chip: `${direct}% once`, line: "Bring a friend. When they buy a package you earn a share of it, once.",
      points: [`${direct}% of every package your direct referral buys`, "Held until the Saturday closing, then paid out", "A Sunday sale goes to the next closing"], example: `Friend buys $1,000 → you earn $${((1000 * direct) / 100).toFixed(0)}` },
    { key: "level", tab: "ROI to ROI", title: "ROI to ROI", art: "people", chip: "15 levels deep", line: "When someone in your team spins, you earn a small share of their spin, up to 15 levels down.",
      points: ["Largest share on levels 1 and 2", "Shares get smaller down to level 15", "You earn while your team keeps spinning"], example: "A team member's spin pays $5 → your Level 1 gets $0.50" },
    { key: "reward", tab: "Team reward", title: "Team rewards", art: "trophy", chip: "9 reward steps", line: "Grow your team business and unlock one-time cash rewards at nine steps.",
      points: ["Steps add up as your team grows", "Business counts with the 60:40 rule: one big leg is not enough", "Rewards from $250 up to $75,000"], example: "Reach $5,000 of team business → $250 reward" },
    { key: "salary", tab: "Salary", title: "Daily salary", art: "calendar", chip: "up to $125 a day", line: "Every reward step also pays a salary for each weekday, for life.",
      points: ["$2.50 a day from Reward 1", "$125 a day from Reward 5", "Keeps paying as long as you keep the step"], example: "Reward 5: $125 a day, every weekday" },
    { key: "royalty", tab: "Royalty", title: "Weekly royalty", art: "crown", chip: "up to $750 a week", line: "From Reward 6 a weekly royalty is added on top of your salary.",
      points: ["$250 a week at Reward 6", "Grows to $750 a week at Reward 9", "Paid with the weekly payout"], example: "Reward 9: $125 a day + $750 a week" },
    { key: "pool", tab: "Pool", title: "Pool income", art: "globe", chip: "Shared equally", line: "10% of every withdrawal goes into a pool that qualified members share equally.",
      points: ["Qualify with Reward 1, or a $1,000+ first package", "Or open Level 15 within a month of activating", "Everyone qualified gets the same share"], example: "Pool $10,000 ÷ 200 members = $50 each" },
    { key: "bonanza", tab: "Bonanza", title: "Bonanza", art: "bolt", chip: "Special campaigns", line: "From time to time the company runs special bonus campaigns.",
      points: ["Paid on top of everything else", `Does not count towards your ${capLow}× / ${capHigh}× limit`, "Announced to members when they start"], example: "Campaign bonus credited straight to your balance" },
  ];
  const [i, setI] = useState(0);
  const [auto, setAuto] = useState(true);
  useEffect(() => {
    if (!auto) return;
    const t = window.setInterval(() => setI((n) => (n + 1) % items.length), 6500);
    return () => window.clearInterval(t);
  }, [auto, items.length]);
  const it = items[i];

  return (
    <div className="isc" onPointerDown={() => setAuto(false)}>
      <div className="isc-tabs" role="tablist">
        {items.map((x, n) => (
          <button key={x.key} role="tab" aria-selected={n === i} className={`isc-tab ${n === i ? "on" : ""}`} onClick={() => { setI(n); setAuto(false); }}>
            <span className="isc-num">{n + 1}</span>{x.tab}
          </button>
        ))}
      </div>
      <div className="isc-stage" key={it.key}>
        <div className="isc-art">
          <div className="isc-halo" />
          <img src={`/landing/${it.art}.svg`} alt="" className="isc-img" />
          <span className="isc-chip">{it.chip}</span>
        </div>
        <div className="isc-body">
          <div className="isc-kick">Income {i + 1} of {items.length}</div>
          <h3>{it.title}</h3>
          <p className="isc-line">{it.line}</p>
          <ul>{it.points.map((p) => <li key={p}>{p}</li>)}</ul>
          <div className="isc-ex"><b>Example</b> {it.example}</div>
          <div className="isc-bar"><i style={{ animationPlayState: auto ? "running" : "paused" }} key={`${it.key}-${auto}`} /></div>
        </div>
      </div>
    </div>
  );
}
