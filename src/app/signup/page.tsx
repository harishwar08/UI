import Link from "next/link";

import { AuthShell } from "@/components/auth/AuthShell";
import { SignupForm } from "@/components/auth/SignupForm";
import { SUBMIT } from "@/components/auth/styles";
import { ASK_FOR_ACCOUNT_HREF, SIGNUPS_OPEN } from "@/lib/auth/signups";

export default function SignupPage() {
  if (!SIGNUPS_OPEN) {
    return (
      <AuthShell
        title="We're opening accounts one by one"
        description="For now we set up each account ourselves and send you the login. Ask us for yours."
      >
        <div className="space-y-6 short:space-y-4">
          <Link href={ASK_FOR_ACCOUNT_HREF} className={`${SUBMIT} flex items-center justify-center hover:text-surface`}>
            Ask for an account
          </Link>
          <p className="text-center text-[15px] text-foreground">
            Already have a login?{" "}
            <Link href="/login" className="font-semibold text-accent hover:underline">
              Log in
            </Link>
          </p>
        </div>
      </AuthShell>
    );
  }
  return (
    <AuthShell
      title="Create your account"
      description="Build an AI agent that calls your leads, train it on your business, and run it yourself."
    >
      <SignupForm />
    </AuthShell>
  );
}
