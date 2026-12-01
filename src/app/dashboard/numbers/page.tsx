import { formatRupees } from "@/lib/billing/credits";
import { NUMBER_RENT_PAISE } from "@/lib/numbers/buy";
import { kycView, readAccount, refreshKyc } from "@/lib/numbers/kyc";
import { canBuyNumbers } from "@/lib/numbers/vobiz";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadDeployData } from "@/v2/deploy/kit/load";
import { NumbersView, type Sale } from "@/v2/numbers/NumbersView";

/**
 * Phone numbers: rent one from RepeatFree once the business's KYC is done on Vobiz's page (which
 * sends the owner back with `?kyc`), or connect one from a phone company the business already uses.
 */
export default async function PhoneNumbersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const { agents, numbers, canManage, businessId, session } = await loadDeployData();
  const admin = createAdminClient();

  let sale: Sale = null;
  if (admin && businessId && canBuyNumbers()) {
    const account = await readAccount(admin, businessId);
    // An unfinished KYC is asked of Vobiz again, at once when the owner just came back from its page.
    const kyc = kycView(account ? await refreshKyc(admin, account, "kyc" in query) : null);
    sale = { rentLabel: formatRupees(NUMBER_RENT_PAISE), kyc, email: session.email };
  }

  return <NumbersView agents={agents} numbers={numbers} canManage={canManage} sale={sale} />;
}
