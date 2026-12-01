import { AuthShell } from "@/components/auth/AuthShell";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";

type PageProps = { searchParams: Promise<{ [key: string]: string | string[] | undefined }> };

export default async function ResetPasswordPage({ searchParams }: PageProps) {
  // ?first=1: a login still on a password someone else chose (accounts made before sign-up).
  const firstLogin = (await searchParams).first === "1";
  return firstLogin ? (
    <AuthShell
      title="Choose your password"
      description="You logged in with the password we sent you. Choose your own to open your dashboard."
    >
      <ResetPasswordForm firstLogin />
    </AuthShell>
  ) : (
    <AuthShell title="Set a new password" description="Choose the password you'll log in with from now on.">
      <ResetPasswordForm />
    </AuthShell>
  );
}
