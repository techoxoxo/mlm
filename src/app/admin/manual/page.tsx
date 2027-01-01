import Link from "next/link";
import type { ReactNode } from "react";
import { Card, stack } from "../np/ui";


const sections = [
  ["start", "1. The short version"],
  ["daily", "2. Your daily routine"],
  ["week", "3. What happens each week"],
  ["withdrawals", "4. Paying withdrawals, step by step"],
  ["members", "5. Members: pause salary, add to pool"],
  ["bonanza", "6. Bonanza and the pool"],
  ["settings", "7. Changing settings"],
  ["onoff", "8. Turning the plan on or off"],
  ["words", "9. Words you will see"],
  ["problems", "10. Something looks wrong"],
  ["safety", "11. Staying safe"],
] as const;

const p = { margin: "0 0 10px", color: "var(--muted)", fontSize: 14.5, lineHeight: 1.7 } as const;

function Steps({ items }: { items: ReactNode[] }) {
  return (
    <ol style={{ margin: "0 0 10px", paddingLeft: 22, listStyle: "decimal", color: "var(--muted)", fontSize: 14.5, lineHeight: 1.8 }}>
      {items.map((x, i) => <li key={i}>{x}</li>)}
    </ol>
  );
}
function Note({ children, tone = "tip" }: { children: ReactNode; tone?: "tip" | "warn" }) {
  const c = tone === "warn" ? "#f59e0b" : "#22c55e";
  return <div style={{ border: `1px solid ${c}66`, background: `${c}12`, borderRadius: 12, padding: "10px 14px", fontSize: 13.5, lineHeight: 1.6, margin: "4px 0 12px", color: "var(--text)" }}><b style={{ color: c }}>{tone === "warn" ? "Careful: " : "Tip: "}</b>{children}</div>;
}
function Sec({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return <div id={id} style={{ scrollMarginTop: 90 }}><Card title={title}>{children}</Card></div>;
}
const B = ({ children }: { children: ReactNode }) => <b style={{ color: "var(--text)" }}>{children}</b>;

export default function Manual() {
  return (
    <div style={stack}>
      <style>{`.mn-pill{font-size:13px;color:#fff!important;-webkit-text-fill-color:#fff;border:1px solid rgba(255,205,100,.45);background:rgba(255,205,100,.08);border-radius:999px;padding:5px 12px;text-decoration:none}.mn-pill:hover{background:rgba(255,205,100,.2)}`}</style>
      <Card title="Admin user manual" hint="Plain-language guide to running the new income plan. You do not need to be technical.">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {sections.map(([id, t]) => (
            <a key={id} href={`#${id}`} className="mn-pill">{t}</a>
          ))}
        </div>
      </Card>

      <Sec id="start" title="1. The short version">
        <p style={p}>Members buy a <B>package</B> (for example $1,000). Every weekday they press <B>Spin</B> once and earn a small percentage of their package. They also earn when they bring in other members. Everything a member earns is limited to <B>2× their package</B>, or <B>5×</B> once one of their referrals has invested.</p>
        <p style={p}>Almost everything is <B>automatic</B>: spins, income, salary, royalty, the Monday release and the pool. Your real work is small:</p>
        <Steps items={[
          <>Open <Link href="/admin/np" style={{ color: "var(--gold)" }}>Home</Link> and look at <B>Needs your attention</B>.</>,
          <>Approve and pay <B>withdrawals</B> (section 4).</>,
          <>Answer <B>Support</B> tickets from members.</>,
        ]} />
        <Note>If the “Needs your attention” box shows green ticks, you are done for the day.</Note>
      </Sec>

      <Sec id="daily" title="2. Your daily routine (about 5 minutes)">
        <Steps items={[
          <>Open <B>Home</B>. Read “Needs your attention”.</>,
          <>If there are withdrawals waiting, open <B>Withdrawals</B> and follow section 4.</>,
          <>Open <B>Support</B> and reply to new tickets.</>,
          <>Glance at the numbers on Home. If “Spins today” is 0 on a weekday, check that the plan is Live and the worker is running (section 10).</>,
        ]} />
      </Sec>

      <Sec id="week" title="3. What happens each week">
        <p style={p}>You do not need to do any of this. It is here so you know what to expect.</p>
        <ul style={{ ...p, paddingLeft: 22, listStyle: "disc" }}>
          <li><B>Monday to Friday, 6:00 AM to 6:00 PM (India time):</B> members can spin once a day, only inside that window. Salary builds up each weekday for members who reached Reward 1 or higher.</li>
          <li><B>Saturday and Sunday:</B> no spins and no income of any kind.</li>
          <li><B>Direct income (5%):</B> earned when a member’s referral buys a package. It is held, then released after the Saturday closing. A sale on Sunday goes to the next closing.</li>
          <li><B>Every night (just after midnight, server time):</B> due payouts are released to members’ balances and the day’s salary is added.</li>
          <li><B>Every Monday:</B> weekly royalty is paid (Reward 6 and above), then the pool is shared equally among qualified members.</li>
        </ul>
        <Note tone="warn">The server’s clock decides when these jobs run. If the server is switched off for a day, use <B>Home → Run a job by hand</B> to catch up. It is safe to press twice.</Note>
      </Sec>

      <Sec id="withdrawals" title="4. Paying withdrawals, step by step">
        <p style={p}>A member asks to withdraw (minimum $10, in steps of $10). 20% is kept: 10% goes to their Green Wallet and 10% to the pool. They receive the other 80% (“Net to pay”).</p>
        <Steps items={[
          <>Open <B>Withdrawals</B>. Requests that need you are at the top, under “To do”.</>,
          <>Press <B>Approve</B>, type the master password, press Confirm. The 10% and 10% are moved automatically.</>,
          <>Send the <B>Net to pay</B> amount in <B>USDT on the BEP-20 network</B> to the address shown in that row. Copy it carefully. This step is done in your own wallet; the system does not send crypto for you.</>,
          <>Come back and press <B>Mark as paid</B>.</>,
        ]} />
        <p style={p}>To refuse a request press <B>Reject</B> and type a reason. The member gets the <B>full</B> amount back and sees your reason.</p>
        <Note tone="warn">Always press Approve before you send money, and Mark as paid after. If you send money first and forget to mark it, the request will keep showing as “approved, pay now”.</Note>
      </Sec>

      <Sec id="members" title="5. Members: pause salary, add to pool">
        <p style={p}>Open <B>Members</B> to see every member with a package: package size, what they have earned against their limit, balances and reward step.</p>
        <ul style={{ ...p, paddingLeft: 22, listStyle: "disc" }}>
          <li><B>Pause salary / Resume salary:</B> use this when a member does not meet the company’s “new business in two months” condition. While paused they get no salary and no royalty. It does not change anything already paid.</li>
          <li><B>Add to pool / Remove from pool:</B> members qualify <B>automatically</B> with any one of: Reward 1, a first package of $1,000 or more, or opening Level 15 (a team 15 levels deep) within 30 days of their own activation. Use this button only to override, for example to correct a mistake.</li>
        </ul>
        <p style={p}>To freeze or unfreeze an account, open <B>All users</B>, choose the person and use the freeze control.</p>
      </Sec>

      <Sec id="bonanza" title="6. Bonanza and the pool">
        <p style={p}><B>Bonanza</B> is a special campaign bonus. Open <B>Pool & Bonanza</B>, enter the member’s email, the amount and a campaign name, then press Credit. It is paid on top and does <B>not</B> count towards their 2×/5× limit. The member must already have a package.</p>
        <p style={p}><B>The pool</B> fills up from the 10% kept on withdrawals and is shared equally every Monday. You can also press <B>Share pool now</B>. It only pays once per day, so pressing it twice does no harm.</p>
      </Sec>

      <Sec id="settings" title="7. Changing settings">
        <p style={p}>Open <B>Settings</B>. The first box holds what you will actually change: package sizes and withdrawal minimums. Everything else is tucked under <B>Advanced</B> and should only change if the company plan changes.</p>
        <Steps items={[
          <>Change the number.</>,
          <>Type the master password at the bottom and press <B>Save settings</B>.</>,
        ]} />
        <Note>A change only affects money credited <B>from now on</B>. Nothing that was already paid is changed. Every save is written to the audit log with who did it and what it was before.</Note>
      </Sec>

      <Sec id="onoff" title="8. Turning the plan on or off">
        <p style={p}>On <B>Home</B> the top box shows <B>Live</B> or <B>Off</B>. While Off, nobody can sign up for a package, spin or withdraw, and new sign-ups are blocked. Use it for emergencies or maintenance. Turning it on again restores everything. Both need the master password.</p>
      </Sec>

      <Sec id="words" title="9. Words you will see">
        <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "minmax(140px,200px) 1fr", gap: "8px 18px", fontSize: 14.5, color: "var(--muted)", lineHeight: 1.6 }}>
          {[
            ["Package", "The amount a member paid to join. Members can add to it later."],
            ["Limit (cap)", "The most a member can earn: 2× the package, or 5× if they are a working member. Bonanza is outside the limit."],
            ["Working member", "Someone with at least one direct referral who has invested. It is permanent."],
            ["Spin", "The daily percentage earning, drawn by the server (usually 0.50%, sometimes up to 1.00%)."],
            ["Direct income", "5% once, on every package a member’s direct referral buys."],
            ["ROI to ROI", "A share of a team member’s spin paid up the line, over 15 levels."],
            ["Team business", "Packages bought by a member’s team. Counted with the 60:40 rule: the biggest leg cannot count for more than its share."],
            ["Reward step", "One of 9 milestones of team business. Each pays a one-time reward and a daily salary. From step 6 a weekly royalty is added."],
            ["Salary / Royalty", "Daily and weekly payments that come with a reward step."],
            ["Green Wallet", "The 10% kept from withdrawals. The member can only use it to top up their package."],
            ["Pool", "The other 10%, shared equally among qualified members."],
            ["Closing", "Saturday. The week ends and held income is released for payout."],
            ["Held", "Income earned but not yet released to the withdrawable balance."],
            ["Master password", "A second password needed for every change in this panel."],
          ].map(([t, d]) => (<div key={t} style={{ display: "contents" }}><dt style={{ color: "var(--text)", fontWeight: 700 }}>{t}</dt><dd style={{ margin: 0 }}>{d}</dd></div>))}
        </dl>
      </Sec>

      <Sec id="problems" title="10. Something looks wrong">
        <ul style={{ ...p, paddingLeft: 22, listStyle: "disc" }}>
          <li><B>“I paid but have no package.”</B> Open <B>Payments</B> and find the payment. If it says completed, wait a minute: the package is added by the background worker. If it stays missing, the worker is probably not running. Tell your developer; do not pay the member by hand.</li>
          <li><B>“I cannot spin.”</B> It is Saturday or Sunday, the member has no package, they already spun today, the account is frozen, or the plan is Off.</li>
          <li><B>“My direct income is not in my balance.”</B> It is held until the Saturday closing and appears after the next nightly release.</li>
          <li><B>“I get no salary.”</B> They have not reached Reward 1 yet, or their salary is paused on the Members page.</li>
          <li><B>“Master password rejected.”</B> Check for extra spaces. After too many tries the panel waits 15 minutes.</li>
          <li><B>Nothing happens overnight.</B> The worker or the server clock may be off. Use <B>Home → Run a job by hand</B>, then tell your developer.</li>
        </ul>
      </Sec>

      <Sec id="safety" title="11. Staying safe">
        <ul style={{ ...p, paddingLeft: 22, listStyle: "disc" }}>
          <li>Keep the <B>master password</B> private and long. Never send it in chat or email. Change it on the server if anyone who knew it leaves.</li>
          <li>Never send money before approving. Never approve a request you do not understand: Reject it with a reason instead.</li>
          <li>Double-check wallet addresses before sending. Crypto payments cannot be undone.</li>
          <li>Log out on shared computers.</li>
        </ul>
        <Note>Old plans: the “Old plans” switch at the top shows the previous slab, royalty and ROI screens. They only matter for members who joined before the new plan. New sign-ups never use them.</Note>
      </Sec>
    </div>
  );
}
