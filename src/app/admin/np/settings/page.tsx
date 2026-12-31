import { MasterForm } from "@/components/MasterConfirm";
import { updateNpSettingsAction } from "@/app/actions/adminNp";
import { loadConfig } from "@/lib/newPlan/core";
import { DEFAULT_REWARD_TIERS } from "@/lib/newPlan/rules";
import { Card, stack } from "../ui";

export const dynamic = "force-dynamic";

function F({ name, label, value, hint, step }: { name: string; label: string; value: number | string; hint?: string; step?: string }) {
  return (
    <div>
      <label className="label">{label}</label>
      <input className="input" name={name} type={name === "timezone" ? "text" : "number"} step={step ?? "any"} defaultValue={value} style={{ width: "100%" }} />
      {hint && <div style={{ fontSize: 11, color: "var(--faint)", marginTop: 4 }}>{hint}</div>}
    </div>
  );
}
const g = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 14 } as const;
const h = { fontSize: 11, letterSpacing: ".1em", textTransform: "uppercase", color: "var(--gold)", fontWeight: 700, margin: "20px 0 10px" } as const;

export default async function NpSettings() {
  const cfg = await loadConfig();
  const s = cfg.settings;
  return (
    <div style={stack}>
      <Card title="Plan settings" hint="Most of the time you only need the first box. Changes affect future credits only; nothing already paid is rewritten. Saving needs the master password and is recorded in the audit log.">
        <MasterForm action={updateNpSettingsAction} submitLabel="Save settings">
          <div style={{ ...h, marginTop: 0 }}>Packages and withdrawals (the ones you will use)</div>
          <div style={g}>
            <F name="minPackage" label="Smallest package ($)" value={s.minPackage} />
            <F name="packageStep" label="Package goes up by ($)" value={s.packageStep} hint="100 means $100, $200, $300…" />
            <F name="maxPackage" label="Largest package ($)" value={s.maxPackage} />
            <F name="minWithdraw" label="Smallest withdrawal ($)" value={s.minWithdraw} />
            <F name="withdrawStep" label="Withdrawal goes up by ($)" value={s.withdrawStep} />
          </div>

          <details style={{ marginTop: 22 }}>
            <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 14.5 }}>Advanced: limits, spin, deductions, levels and reward steps <span style={{ color: "var(--faint)", fontWeight: 400, fontSize: 12.5 }}>(click to open)</span></summary>
            <p style={{ color: "var(--muted)", fontSize: 13, margin: "10px 0 0" }}>Only change these if the company plan changes. If unsure, leave them as they are.</p>
            <div style={h}>Earning limit</div>
            <div style={g}>
              <F name="capNonWorking" label="Normal member (×)" value={s.capNonWorking} hint="Package × this" />
              <F name="capWorking" label="Working member (×)" value={s.capWorking} hint="Has a referral who invested" />
            </div>
            <div style={h}>Daily spin and direct income</div>
            <div style={g}>
              <F name="spinBasePercent" label="Usual spin %" value={s.spinBasePercent} />
              <F name="spinMaxPercent" label="Bonus spin max %" value={s.spinMaxPercent} />
              <F name="spinBonusProbability" label="Bonus chance (0 to 1)" value={s.spinBonusProbability} hint="0.1 = 1 spin in 10" />
              <F name="directPercent" label="Direct income %" value={s.directPercent} hint="Paid once per package" />
            </div>
            <div style={h}>What is kept from each withdrawal</div>
            <div style={g}>
              <F name="greenWalletPercent" label="To Green Wallet %" value={s.greenWalletPercent} />
              <F name="poolPercent" label="To the pool %" value={s.poolPercent} />
            </div>
            <div style={h}>Team rule and timezone</div>
            <div style={g}>
              <F name="maxLegPercent" label="Biggest leg counts at most (%)" value={s.maxLegPercent} hint="60 means the 60:40 rule" />
              <F name="timezone" label="Timezone" value={s.timezone} hint="Sets weekdays and the Saturday closing" />
            </div>
            <div style={h}>ROI to ROI (share of a downline&apos;s spin, by level)</div>
            <div style={{ ...g, gridTemplateColumns: "repeat(auto-fit,minmax(90px,1fr))" }}>
              {cfg.levelPercents.map((p, i) => <F key={i} name={`level_${i + 1}`} label={`Level ${i + 1} %`} value={p} />)}
            </div>
            <div style={h}>Reward, salary and royalty steps</div>
            <div style={{ display: "grid", gap: 10 }}>
              {DEFAULT_REWARD_TIERS.map((d) => {
                const t = cfg.rewardTiers.find((x) => x.step === d.step) ?? d;
                return (
                  <div key={d.step} style={{ display: "grid", gridTemplateColumns: "50px repeat(4,minmax(110px,1fr))", gap: 10, alignItems: "end" }}>
                    <b style={{ paddingBottom: 10 }}>#{d.step}</b>
                    <F name={`r${d.step}_business`} label="Team business $" value={t.teamBusiness} />
                    <F name={`r${d.step}_reward`} label="Reward $ (once)" value={t.reward} />
                    <F name={`r${d.step}_salary`} label="Salary $/day" value={t.salaryPerDay} />
                    <F name={`r${d.step}_royalty`} label="Royalty $/week" value={t.royaltyPerWeek} />
                  </div>
                );
              })}
            </div>
          </details>
        </MasterForm>
      </Card>
    </div>
  );
}
