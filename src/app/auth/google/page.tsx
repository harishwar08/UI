import { AuthShell } from "@/components/auth/AuthShell";
import { GoogleReturn } from "@/components/auth/GoogleReturn";

/** Where Google sends people back to from its account chooser (src/lib/auth/google-sign-in.ts). */
export default function GoogleReturnPage() {
  return (
    <AuthShell title="Signing you in" description="One moment while Google finishes.">
      <GoogleReturn />
    </AuthShell>
  );
}
