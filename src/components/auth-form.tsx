"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import {
  requestPasswordResetAction,
  signInAction,
  signUpAction,
  updatePasswordAction,
} from "@/app/actions/auth";
import type { AuthActionState } from "@/lib/auth-action-state";

type AuthFormMode = "sign-in" | "sign-up" | "reset-request" | "new-password";

function SubmitButton({ children }: { children: string }) {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} type="submit" className="mt-2 flex w-full items-center justify-center rounded-xl bg-[var(--forest)] px-4 py-4 text-[14px] font-semibold text-white transition hover:bg-[var(--forest-deep)] disabled:cursor-wait disabled:opacity-60">
      {pending ? "One moment…" : children}
    </button>
  );
}

export function AuthForm({ mode }: { mode: AuthFormMode }) {
  const action = mode === "sign-in" ? signInAction
    : mode === "sign-up" ? signUpAction
    : mode === "reset-request" ? requestPasswordResetAction
    : updatePasswordAction;
  const [state, formAction] = useActionState<AuthActionState, FormData>(action, {});

  return (
    <form action={formAction} data-managed-pending="true" className="space-y-5">
      {mode === "sign-up" && <Field id="name" label="Your name" type="text" autoComplete="name" placeholder="How should we address you?" minLength={2} maxLength={60}/>}
      {mode !== "new-password" && <Field id="email" label="Email address" type="email" autoComplete="email" placeholder="you@example.com"/>}
      {(mode === "sign-in" || mode === "sign-up") && <Field id="password" label="Password" type="password" autoComplete={mode === "sign-up" ? "new-password" : "current-password"} placeholder={mode === "sign-up" ? "At least 10 characters" : "Your password"} minLength={mode === "sign-up" ? 10 : 1} maxLength={128}/>}
      {mode === "new-password" && <>
        <Field id="password" label="New password" type="password" autoComplete="new-password" placeholder="At least 10 characters" minLength={10} maxLength={128}/>
        <Field id="confirmPassword" label="Confirm new password" type="password" autoComplete="new-password" placeholder="Enter it once more" minLength={10} maxLength={128}/>
      </>}
      {state.error && <p className="rounded-xl border border-[#efdbd5] bg-[#fff5f2] px-4 py-3 text-[15px] leading-relaxed text-[#8a382e]" role="alert">{state.error}</p>}
      {state.message && <p className="rounded-xl border border-[#dce9dc] bg-[#f2f8f1] px-4 py-3 text-[15px] leading-relaxed text-[#426743]" role="status">{state.message}</p>}
      <SubmitButton>{mode === "sign-in" ? "Sign in" : mode === "sign-up" ? "Create your account" : mode === "reset-request" ? "Send reset link" : "Save new password"}</SubmitButton>
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-[15px] text-[var(--muted)]">
        {mode === "sign-in" && <><Link className="hover:text-[var(--forest)]" href="/forgot-password">Forgot password?</Link><Link className="font-medium text-[var(--forest)] hover:underline" href="/register">Create account <span aria-hidden>→</span></Link></>}
        {mode === "sign-up" && <><span>Already have an account?</span><Link className="font-medium text-[var(--forest)] hover:underline" href="/login">Sign in <span aria-hidden>→</span></Link></>}
        {(mode === "reset-request" || mode === "new-password") && <Link className="font-medium text-[var(--forest)] hover:underline" href="/login">Return to sign in <span aria-hidden>→</span></Link>}
      </div>
    </form>
  );
}

function Field({ id, label, type, autoComplete, placeholder, minLength, maxLength }: {
  id: string;
  label: string;
  type: string;
  autoComplete: string;
  placeholder: string;
  minLength?: number;
  maxLength?: number;
}) {
  return (
    <label className="block text-[15px] font-medium text-[var(--charcoal)]" htmlFor={id}>
      {label}
      <input id={id} name={id} type={type} autoComplete={autoComplete} placeholder={placeholder} required minLength={minLength} maxLength={maxLength}
        className="mt-2 w-full rounded-xl border border-[var(--line)] bg-white px-4 py-3.5 text-[15px] outline-none transition placeholder:text-[#8c938b] focus:border-[#52765c] focus:ring-4 focus:ring-[#728d6f]/15"/>
    </label>
  );
}

