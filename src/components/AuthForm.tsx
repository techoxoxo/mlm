"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Loader2, Eye, EyeOff } from "lucide-react";
import { loginAction, registerAction, sendOtpAction, type ActionState } from "@/app/actions/auth";

export function AuthForm({ mode, refCode, next, isFirstUser = false }: { mode: "login" | "register"; refCode?: string; next?: string; isFirstUser?: boolean }) {
  const action = mode === "login" ? loginAction : registerAction;
  const [state, formAction, pending] = useActionState<ActionState, FormData>(action, null);
  
  const [otpSent, setOtpSent] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [emailInput, setEmailInput] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [confirmPasswordInput, setConfirmPasswordInput] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [refInput, setRefInput] = useState(refCode || "");
  const [consentChecked, setConsentChecked] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);

  const handleSendOtp = async () => {
    setClientError(null);
    if (!emailInput || !emailInput.includes("@")) {
      setClientError("Please enter a valid email address first.");
      return;
    }
    if (mode === "register" && !nameInput.trim()) {
      setClientError("Please enter your full name.");
      return;
    }
    if (mode === "register" && passwordInput.length < 8) {
      setClientError("Password must be at least 8 characters long.");
      return;
    }
    if (mode === "register" && passwordInput !== confirmPasswordInput) {
      setClientError("Passwords do not match.");
      return;
    }
    if (mode === "register" && !isFirstUser && !refInput.trim()) {
      setClientError("Referral code is required. You cannot register without a valid referral code.");
      return;
    }
    if (mode === "register" && !consentChecked) {
      setClientError("You must agree to the Terms of Service, Privacy Policy, and Refund Policy to register.");
      return;
    }

    setSendingOtp(true);
    try {
      const res = await sendOtpAction(emailInput, refInput);
      if (res.ok) {
        setOtpSent(true);
        setOtpCooldown(60);
        const timer = setInterval(() => {
          setOtpCooldown((prev) => {
            if (prev <= 1) {
              clearInterval(timer);
              return 0;
            }
            return prev - 1;
          });
        }, 1000);
      } else {
        setClientError(res.error || "Failed to send verification code.");
      }
    } catch {
      setClientError("An unexpected error occurred. Please try again.");
    } finally {
      setSendingOtp(false);
    }
  };

  const errorMessage = clientError || state?.error;

  return (
    <form action={formAction} className="auth-form-cyber" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <style>{`
        .auth-form-cyber input.input {
          background: rgba(18, 14, 28, 0.8) !important;
          border: 1px solid rgba(139, 92, 246, 0.2) !important;
          color: #f5f0e8 !important;
          border-radius: 12px !important;
          padding: 12px 14px !important;
          width: 100% !important;
          display: block !important;
          transition: all 0.25s ease !important;
        }
        .auth-form-cyber input.input:focus {
          border-color: #a78bfa !important;
          box-shadow: 0 0 12px rgba(139, 92, 246, 0.4) !important;
          background: rgba(18, 14, 28, 0.95) !important;
          outline: none !important;
        }
        .auth-form-cyber label.label {
          color: #94a3b8 !important;
          font-weight: 600 !important;
          font-size: 13px !important;
          margin-bottom: 6px !important;
          display: block !important;
        }
        .auth-form-cyber .btn-primary {
          background: linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%) !important;
          border: none !important;
          color: #ffffff !important;
          font-weight: 800 !important;
          border-radius: 12px !important;
          width: 100% !important;
          transition: all 0.25s ease !important;
          box-shadow: 0 4px 15px rgba(139, 92, 246, 0.3) !important;
          cursor: pointer;
        }
        .auth-form-cyber .btn-primary:hover {
          transform: translateY(-2px) !important;
          box-shadow: 0 6px 20px rgba(139, 92, 246, 0.5) !important;
          color: #ffffff !important;
        }
      `}</style>
      {next && <input type="hidden" name="next" value={next} />}
      
      {/* Step 1 Form Fields */}
      <div style={{ display: otpSent ? "none" : "flex", flexDirection: "column", gap: 14 }}>
        {mode === "register" && (
          <div>
            <label className="label">Full name</label>
            <input 
              name="name" 
              className="input" 
              placeholder="Ada Lovelace" 
              value={nameInput} 
              onChange={(e) => setNameInput(e.target.value)}
              required={!otpSent} 
            />
          </div>
        )}
        <div>
          <label className="label">Email</label>
          <input 
            name="email" 
            type="email" 
            className="input" 
            placeholder="you@example.com" 
            value={emailInput} 
            onChange={(e) => setEmailInput(e.target.value)}
            required={!otpSent} 
          />
        </div>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <label className="label" style={{ marginBottom: 0 }}>Password</label>
            {mode === "login" && (
              <Link href="/forgot-password" style={{ fontSize: 12.5, color: "#8b5cf6", fontWeight: 600, textDecoration: "none" }}>
                Forgot password?
              </Link>
            )}
          </div>
          <div style={{ position: "relative" }}>
            <input
              name="password"
              type={showPassword ? "text" : "password"}
              className="input"
              placeholder="••••••••"
              value={passwordInput}
              onChange={(e) => setPasswordInput(e.target.value)}
              required={!otpSent}
              style={{ paddingRight: 44 }}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--faint)", padding: 0, display: "flex", alignItems: "center" }}
              tabIndex={-1}
              aria-label={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </div>
        {mode === "register" && (
          <div>
            <label className="label">Confirm password</label>
            <div style={{ position: "relative" }}>
              <input
                type={showConfirmPassword ? "text" : "password"}
                className="input"
                placeholder="••••••••"
                value={confirmPasswordInput}
                onChange={(e) => setConfirmPasswordInput(e.target.value)}
                required={!otpSent}
                style={{ paddingRight: 44 }}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((v) => !v)}
                style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--faint)", padding: 0, display: "flex", alignItems: "center" }}
                tabIndex={-1}
                aria-label={showConfirmPassword ? "Hide password" : "Show password"}
              >
                {showConfirmPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>
        )}
        {mode === "register" && (
          <div>
            <label className="label">Referral code</label>
            <input 
              name="ref" 
              className="input" 
              value={refInput}
              onChange={(e) => setRefInput(e.target.value)}
              placeholder="ABCD1234" 
              required={!otpSent && !isFirstUser}
            />
          </div>
        )}
        {mode === "register" && (
          <div style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 10 }}>
            <input 
              type="checkbox" 
              id="consent" 
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              style={{ accentColor: "#8b5cf6", marginTop: 4, cursor: "pointer" }}
            />
            <label htmlFor="consent" style={{ fontSize: 13, color: "#94a3b8", lineHeight: 1.4, cursor: "pointer" }}>
              I agree to the <Link href="/terms" target="_blank" style={{ color: "#a855f7", textDecoration: "underline" }}>Terms of Service</Link>, <Link href="/privacy" target="_blank" style={{ color: "#a855f7", textDecoration: "underline" }}>Privacy Policy</Link>, and <Link href="/refund" target="_blank" style={{ color: "#a855f7", textDecoration: "underline" }}>Refund Policy</Link>, and understand all package purchases are strictly non-refundable.
            </label>
          </div>
        )}
      </div>

      {/* Step 2 Form Fields (Only visible after OTP dispatch) */}
      {mode === "register" && otpSent && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Hidden inputs to preserve values on submit */}
          <input type="hidden" name="name" value={nameInput} />
          <input type="hidden" name="email" value={emailInput} />
          <input type="hidden" name="password" value={passwordInput} />
          <input type="hidden" name="ref" value={refInput} />

          <div style={{ background: "rgba(248,198,23,0.05)", border: "1px solid rgba(248,198,23,0.15)", borderRadius: 10, padding: 12, fontSize: 13.5, color: "var(--muted)", textAlign: "center" }}>
            We've sent a 6-digit verification code to <b>{emailInput}</b>. Please enter it below.
          </div>
          <div>
            <label className="label">Verification Code (OTP)</label>
            <input 
              name="otp" 
              type="text" 
              pattern="[0-9]{6}" 
              maxLength={6} 
              className="input mono" 
              placeholder="123456" 
              required 
              style={{ textAlign: "center", fontSize: 20, letterSpacing: 6, fontWeight: 700 }}
            />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8 }}>
              <span style={{ fontSize: 12, color: "#94a3b8" }}>Didn't receive the code?</span>
              <button
                type="button"
                disabled={sendingOtp || otpCooldown > 0}
                onClick={handleSendOtp}
                style={{
                  background: "none",
                  border: "none",
                  color: otpCooldown > 0 ? "#64748b" : "#8b5cf6",
                  fontSize: 12.5,
                  fontWeight: 600,
                  cursor: otpCooldown > 0 ? "not-allowed" : "pointer",
                  padding: 0,
                  textDecoration: otpCooldown > 0 ? "none" : "underline",
                }}
              >
                {sendingOtp ? "Sending..." : otpCooldown > 0 ? `Resend in ${otpCooldown}s` : "Resend Code"}
              </button>
            </div>
          </div>
        </div>
      )}

      {errorMessage && (
        <div style={{ color: "var(--color-danger)", fontSize: 13, background: "color-mix(in oklab, var(--color-danger) 12%, transparent)", padding: "9px 12px", borderRadius: 10 }}>
          {errorMessage}
        </div>
      )}

      {mode === "register" && !otpSent ? (
        <button 
          type="button" 
          onClick={handleSendOtp} 
          className="btn btn-primary" 
          style={{ marginTop: 4, padding: "12px" }} 
          disabled={sendingOtp}
        >
          {sendingOtp && <Loader2 size={16} className="spin" />}
          Send Verification Code
        </button>
      ) : (
        <button 
          type="submit" 
          className="btn btn-primary" 
          style={{ marginTop: 4, padding: "12px" }} 
          disabled={pending}
        >
          {pending && <Loader2 size={16} className="spin" />}
          {mode === "login" ? "Log in" : "Verify & Create account"}
        </button>
      )}
    </form>
  );
}
