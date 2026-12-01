import Link from "next/link";

/** Under the log-in and sign-up forms; covers the Google button and the email form alike. */
export function AgreeToTerms() {
  return (
    <p className="text-center text-xs leading-relaxed text-muted">
      By continuing, you agree to our{" "}
      <Link href="/terms" target="_blank" className="underline hover:text-ink">
        Terms of service
      </Link>{" "}
      and{" "}
      <Link href="/privacy" target="_blank" className="underline hover:text-ink">
        Privacy policy
      </Link>
      .
    </p>
  );
}
