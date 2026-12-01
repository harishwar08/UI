import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";
import { loginErrorMessage } from "@/lib/auth/callback-errors";

export default async function LoginPage(props: PageProps<"/login">) {
  const { error } = await props.searchParams;
  const initialError = loginErrorMessage(error);
  return (
    <AuthShell
      title="Log into your account"
      description="Open your dashboard to build, train and run your agents."
    >
      <LoginForm initialError={initialError} />
    </AuthShell>
  );
}
