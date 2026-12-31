"use client";

import { useState } from "react";

type Tier = { step: number; teamBusiness: number; reward: number; salaryPerDay: number; royaltyPerWeek: number };
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** A staircase of the nine reward steps. Drag the slider: the trophy climbs and the numbers update. */
export function RewardLadder({ tiers }: { tiers: Tier[] }) {
  const [s, setS] = useState(1);
  const cur = tiers.find((t) => t.step === s) ?? tiers[0];
  const totalRewards = tiers.filter((t) => t.step <= s).reduce((a, t) => a + t.reward, 0);
  const maxLog = Math.log(tiers[tiers.length - 1].reward + 1);

  return (
    <div className="rl">
      <div className="rl-stairs" role="img" aria-label="Reward steps">
        {tiers.map((t) => {
          const h = 16 + (Math.log(t.reward + 1) / maxLog) * 84;
          const on = t.step <= s;
          return (
            <button key={t.step} type="button" className={`rl-bar ${on ? "on" : ""} ${t.step === s ? "cur" : ""}`} style={{ height: `${h}%` }} onClick={() => setS(t.step)} aria-label={`Step ${t.step}`}>
              {t.step === s && <img src="/landing/trophy.svg" alt="" className="rl-trophy" />}
              <span className="rl-n">{t.step}</span>
              <span className="rl-amt">{t.reward >= 1000 ? `$${t.reward / 1000}k` : `$${t.reward}`}</span>
            </button>
          );
        })}
      </div>

      <div className="rl-ctl">
        <label htmlFor="rl-range">Drag to see each reward step</label>
        <input id="rl-range" type="range" min={1} max={tiers.length} step={1} value={s} onChange={(e) => setS(Number(e.target.value))} />
      </div>

      <div className="rl-cards">
        <div className="rl-card tilt"><small>Team business</small><b>{usd(cur.teamBusiness)}</b></div>
        <div className="rl-card hot tilt"><small>One-time reward</small><b>{usd(cur.reward)}</b></div>
        <div className="rl-card tilt"><small>Salary</small><b>{usd(cur.salaryPerDay)}<em> / day</em></b></div>
        <div className="rl-card tilt"><small>Royalty</small><b>{cur.royaltyPerWeek ? <>{usd(cur.royaltyPerWeek)}<em> / week</em></> : <em>from step 6</em>}</b></div>
      </div>
      <p className="rl-total">Rewards collected up to step {s}: <b>{usd(totalRewards)}</b></p>
    </div>
  );
}
