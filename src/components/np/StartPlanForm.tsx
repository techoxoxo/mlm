"use client";

import { useState } from "react";
import { MasterButton } from "@/components/MasterConfirm";
import { deleteUnstartedUserAction, startNpPlanAction } from "@/app/actions/adminNp";

/** Amount + payment type for one member, then the master-password confirm. */
export default function StartPlanForm({ userId, min, max, step, frozen }: { frozen?: boolean; userId: string; min: number; max: number; step: number }) {
  const [amount, setAmount] = useState(String(min));
  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
      {!frozen && (
        <>
      <input className="input" type="number" min={min} max={max} step={step} value={amount} onChange={(e) => setAmount(e.target.value)} style={{ width: 90, padding: "6px 8px" }} aria-label="Package amount" />
      <MasterButton small label="Start plan" action={(pw) => startNpPlanAction(userId, Number(amount), true, pw)} />
        </>
      )}
      <MasterButton small danger label="Delete" action={(pw) => deleteUnstartedUserAction(userId, pw)} />
    </span>
  );
}
