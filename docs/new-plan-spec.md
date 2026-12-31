# New plan: developer specification (v3)

Source of truth: the owner's plan message plus the answers below. Everything marked **admin** must be a setting editable in the admin portal, behind master-password approval (section 8). Nothing in this file should be hard-coded.

## 1. Decisions (final)

| Topic | Decision |
|---|---|
| Cap | `package x 2` (not working) or `package x 5` (working). Once a member is working, they stay working (permanent). |
| Working | The member has brought in new business: at least one direct referral has invested. Minimum amount: admin (default 1 USDT, i.e. any investment). |
| What counts toward the cap | **Everything**: direct, daily ROI, ROI to ROI, reward, salary, royalty, pool. **Bonanza does not count** (owner decision). |
| Daily spin | Mon to Fri. 90% of spins pay exactly 0.50%. 10% pay a random value between 0.50% and 1.00% (bonus spin). Both numbers admin. |
| Salary | Per weekday (Mon to Fri), credited to the withdrawable balance every Monday. Continues only while the member brings new business (section 4.4). |
| Weekends | **No income of any kind is accrued or credited on Saturday or Sunday** (salary, spin, level income, royalty). |
| IDs | A person may hold any number of IDs. Every ID needs its own unique email (verified by OTP). A mobile number is collected but need not be unique. |
| Royalty | Weekly, from Reward 6, paid **on top of** the $125/day salary. It follows the same 2-month new-business rule as the salary. |
| Withdrawal deduction | 20% of every withdrawal: 10% Green Wallet, 10% Pool. Minimum and multiple: 10 USDT. |
| Closing / payout | Closing every Saturday, payout every Monday. |
| Leg rule | 60:40, biggest leg vs all other legs. |

## 2. Wallets (chosen design)
Fewer balances, more ledger tags. Every credit is a typed ledger row (the app already does this with `transactions.type`), so the cap, reports and withdrawals read one source.

| Wallet | Purpose |
|---|---|
| **Deposit wallet** | Money the member pays in to buy or top up a package. Not withdrawable. |
| **Income wallet** (withdrawable) | **All** earnings land here: direct, spin ROI, ROI to ROI, reward, salary, royalty, pool, bonanza. This is the only balance a member can withdraw from. Each credit keeps its type tag for reports. |
| **Green Wallet** | Locked. Receives 10% of every withdrawal. Used only to upgrade or re-top-up a package (it is treated as the old "upgrade wallet"). |
| **Pool reserve** (system) | Receives 10% of every withdrawal. |

Why one income wallet: the 2x/5x cap counts all incomes together, withdrawals take 20% of everything, and the Monday payout is one number per member. Separate ROI and main wallets (as today) would force two caps and two withdrawal paths.
Migration: the existing ROI plan's `roiWithdrawableBalance` and main `pointsBalance` need a one-time merge plan before this goes live.

## 3. Cap function (one place for every credit)
```
cap       = active_package * (is_working ? 5 : 2)      # multipliers: admin
headroom  = cap - total_earned_all_streams
credit    = min(amount, headroom)                       # excess is forfeited
```
- Lock the member row, compute headroom, credit, write the ledger row, all in one transaction.
- Gross amounts count (the 20% deduction does not reduce `total_earned`).
- At headroom 0 all income stops until upgrade or re-top-up. Show a banner.
- Reaching `is_working = true` raises the cap from that moment; old credits are not rewritten.

## 4. Income streams

### 4.1 Direct income
5% of the referral's package, once, closing Saturday, paid Monday.

### 4.2 Daily ROI (spin)
- Weekdays only. **Saturday and Sunday: no spin and no income of any kind** (admin timezone). One claim per member per day: unique `(user_id, claim_date)`. A missed day is forfeited.
- Server draws the result with a secure RNG:
  ```
  if rng() < bonus_probability (default 0.10): pct = uniform(base_pct, max_pct)   # 0.50 .. 1.00
  else: pct = base_pct                                                             # 0.50
  credit = package * pct / 100
  ```
- Store drawn `pct`, package and draw time on the claim row for audit. `POST /api/roi/spin-claim` is idempotent.
- Expected payout is about 0.525% a day (`0.9*0.5 + 0.1*0.75`).

### 4.3 ROI to ROI
- Fires when a downline's spin is credited. Upline at level N gets `level_pct[N]` of the downline's **credited** ROI (after the downline's own cap).
- Levels 1 to 15: 10, 10, 5, 5, 4, 4, 3, 3, 2, 2, 1, 1, 0.5, 0.5, 0.5. All admin.
- Skip uplines with no active package, frozen accounts, or no headroom.
- Level-unlock rule: not defined by the owner. Build as config, default all 15 open.
- Run as a queue job (one spin pays up to 15 wallets).

### 4.4 Team reward, salary, royalty
Counted business for target `T`: the power leg counts at most `0.60 * T`; the other legs together must supply at least `0.40 * T`. (Example: A $60,000, B $25,000, C $15,000 = $100,000 counts in full. A $80,000 with others $20,000 counts $30,000 + $20,000 = $50,000.)

| Reward | Team business | Reward (once) | Income after reaching it |
|---|---|---|---|
| 1 | $5,000 | $250 | salary $2.50 / day |
| 2 | $15,000 | $750 | salary $7.50 / day |
| 3 | $30,000 | $1,500 | salary $15 / day |
| 4 | $75,000 | $3,750 | salary $35 / day |
| 5 | $150,000 | $12,500 | salary $125 / day |
| 6 | $300,000 | $25,000 | royalty $250 / week **plus** the $125 / day salary continues |
| 7 | $500,000 | $40,000 | royalty $400 / week **plus** the $125 / day salary continues |
| 8 | $750,000 | $50,000 | royalty $500 / week **plus** the $125 / day salary continues |
| 9 | $1,000,000 | $75,000 | royalty $750 / week **plus** the $125 / day salary continues |

- Reward is credited once through the cap function.
- **Salary continuation rule (admin):** every `salary_window_months` (default 2) the member must bring at least `salary_threshold[step]` of new business (new package amounts invested by their team in the window).
  - Met: salary keeps accruing.
  - Missed: salary **pauses**. It resumes from the day the threshold is met again. No back-pay for paused days.
  - Threshold amounts per step: set by the company later, not strict. Store per step in admin, default 0 (no condition).
- Salary accrues for each weekday only (Mon to Fri) and is paid to the income wallet on Monday for the previous week. Nothing accrues on Saturday or Sunday.
- A higher step's salary replaces the lower one (assumed). From Reward 6 the **$125 / day salary continues and the weekly royalty is paid on top** (owner decision). The 2-month new-business rule applies to that salary too (owner confirmed).
- **Royalty uses the same 2-month slab as the salary** (owner decision): if the member misses the threshold, salary and royalty both pause and resume together once it is met.

### 4.5 Pool income
- Funded by the 10% of every withdrawal.
- Eligible (`is_pool_eligible`), any one: reached Reward 1; opened Level 15 within 30 days of activation; first package at least $1,000.
- Distribution (admin schedule): `payout = floor(pool_balance / eligible_count)`. Remainder stays in the pool. Passes through the cap function; what the cap cuts returns to the pool.

### 4.6 Bonanza
Admin campaign: dates, target volume, reward, pause/end. Paid to the income wallet but **does not count toward the cap** (do not pass it through the cap function).

## 5. Withdrawals
- Minimum 10 USDT, multiples of 10. Closing Saturday 23:59 (admin timezone), batch approval and payout Monday.
- On approval, one transaction: 10% Green Wallet, 10% Pool reserve, 80% payout, with idempotency keys. Rejection returns the full amount.

## 6. Refunds and reversals
Reversing an investment must claw back: the direct income, the level income it produced, any reward or salary it helped reach, and pool eligibility if it was the qualifying package. Define the wallet order for clawback.

## 7. Admin portal (everything above is a setting)
Spin (base, max, bonus probability, weekdays, timezone) · level percentages and unlocks · cap multipliers and working test · reward table, salary and royalty amounts · salary window and per-step thresholds · deduction split and minimum withdrawal · pool schedule and distribute button · bonanza creator · Monday payout queue · onboarding switch.

## 8. Master-password approval
- A separate **master password** (not the admin login password), stored as a slow hash (argon2/bcrypt), never in env or code.
- Every settings change, manual payout run, pool distribution and onboarding-switch change requires it.
- Rate-limit attempts and lock after repeated failures.
- Every approved change writes an audit row: who, what, old value, new value, time, IP. (The app already has `audit.ts`.)
- Changes to money-affecting settings take effect from the next cycle, never retroactively, unless an explicit "apply now" step is confirmed.

## 9. Fit with the current code
Reuse `roiSettings`, `roiLevelTiers` (extend to 15), `roiInvestments`, `roiTransactions`, `post()` and `withTxRetry`. Replace `runRoiDailyDistribution` with the spin claim and a level-income job. New: cap function, leg-business calculation, reward/salary/royalty engine, Monday payout job, withdrawal deduction, Green Wallet, pool, bonanza, master password. `ALLOW_NEW_ONBOARDING` stays closed until the owner opens it.

## 10. Resolved by the owner
- Threshold amounts: set by the company later, not strict. Store per step in admin, default 0 (no condition).
- The $125/day salary also applies from Reward 6 onward, under the same 2-month rule.
- Weekends: no income of any type.
- Royalty: same 2-month slab as salary.
- Wallets: left to the developer. Chosen design in section 2.
- Bonanza: outside the cap.
- Multiple IDs: allowed, each with a unique email (OTP-verified).

## 11. Decisions confirmed (latest round)
1. **Weekend investments:** direct income goes into the next Saturday closing and is paid Monday.
2. **Unique IDs:** account creation by email and OTP (already working in the existing plans) is enough. No separate mobile OTP check.
3. **Pool:** a first package of $1,000 or more qualifies. No per-person cap.
4. **Working:** a direct referral who has invested. Permanent once earned. Any investment amount counts.
5. **Reward steps count cumulatively:** a member's total team business (with the 60:40 rule) is compared with each step's total, for example $75,000 for Reward 4, not a fresh $75,000 after Reward 3.
6. **Salary and royalty conditions:** explained manually to members at onboarding. Not in the member PDF. Keep the threshold as an admin setting.
7. **Green Wallet:** same behaviour as the old upgrade wallet (locked, used only to upgrade or top up).
8. **Green Wallet top-ups are recycled money:** they raise the member's package and limit, but pay no direct income and add no team business (decided to keep the plan from paying out more than fresh money brings in).

No open questions remain.
