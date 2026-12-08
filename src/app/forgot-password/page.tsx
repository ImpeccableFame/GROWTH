import { AuthForm } from "@/components/auth-form";
import { AuthShell } from "@/components/auth-shell";

export default function ForgotPasswordPage() {
  return <AuthShell eyebrow="Account recovery" title="Let’s get you back in." description="Enter the email connected to your account. If we find it, we’ll send a secure reset link.">
    <AuthForm mode="reset-request"/>
  </AuthShell>;
}

