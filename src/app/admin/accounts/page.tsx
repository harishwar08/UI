import { AccountsTable } from "@/components/admin/AccountsTable";
import { Empty, PageHeader } from "@/components/admin/parts";
import { listAccounts } from "@/lib/admin/accounts";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata = { title: "Accounts" };

/** Every account on the platform. A name opens the account; the switch sets its platform-number access. */
export default async function AdminAccountsPage() {
  const supabase = createAdminClient();
  const accounts = supabase ? await listAccounts(supabase).catch((err: Error) => (console.error(`[Admin] ${err.message}`), null)) : null;

  return (
    <>
      <PageHeader
        title="Accounts"
        intro={
          <>
            Every account can test with &ldquo;Call my phone&rdquo; from the platform number. Campaigns, lead callbacks and Go live need a number of the
            account&apos;s own, unless you switch on the platform number for it here. Open an account to see everything in it.
          </>
        }
      />
      {accounts ? <AccountsTable initial={accounts} /> : <Empty>Couldn&apos;t read the accounts just now. Reload the page to try again.</Empty>}
    </>
  );
}
