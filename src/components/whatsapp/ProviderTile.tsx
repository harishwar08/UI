import { AisensyMark, IntegrationTile, MetaMark } from "@/components/integrations/IntegrationTile";
import type { WhatsAppProviderId } from "@/lib/database.types";

export const PROVIDER_NAME: Record<WhatsAppProviderId, string> = {
  aisensy: "AiSensy",
  meta: "Meta Cloud API",
};

/** The order the two ways to send are offered in. */
export const PROVIDERS: WhatsAppProviderId[] = ["aisensy", "meta"];

const MARK: Record<WhatsAppProviderId, () => React.ReactElement> = { aisensy: AisensyMark, meta: MetaMark };

type Props = {
  provider: WhatsAppProviderId;
  /** "not set up", "connected"… shown after "WhatsApp ·". */
  status: string;
  /** Picked in a chooser. */
  selected?: boolean;
} & ({ href: string; onSelect?: never } | { onSelect: () => void; href?: never });

/** One way to send WhatsApp, as a card: a link to its setup, or a choice on the setup page. */
export function ProviderTile({ provider, status, ...rest }: Props) {
  const Mark = MARK[provider];
  return <IntegrationTile mark={<Mark />} name={PROVIDER_NAME[provider]} status={`WhatsApp · ${status}`} {...rest} />;
}
