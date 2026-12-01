import { DemoCallButton } from "@/landing/demo-call/DemoCallDialog";
import { GHOST_BUTTON, LIGHT_BUTTON } from "@/landing/ui/buttons";
import { MicIcon, PhoneIcon } from "@/landing/ui/icons";
import { TalkToAgentButton } from "@/landing/voice-guide/VoiceGuide";

/**
 * The pair of buttons on the blue gradients (hero and closing call to action): get a call from our
 * agent and talk to Priya. Demo calls need LiveKit configured; without it Priya leads and the
 * second button goes to the recordings.
 */
export function TryActions({ calls }: { calls: boolean }) {
  return calls ? (
    <>
      <DemoCallButton className={LIGHT_BUTTON}>
        <PhoneIcon />
        Get a call from our agent
      </DemoCallButton>
      <TalkToAgentButton className={GHOST_BUTTON}>
        <MicIcon />
        Talk to Priya live
      </TalkToAgentButton>
    </>
  ) : (
    <>
      <TalkToAgentButton className={LIGHT_BUTTON}>
        <MicIcon />
        Talk to Priya live
      </TalkToAgentButton>
      <a href="#demos" className={GHOST_BUTTON}>
        Hear the demos
      </a>
    </>
  );
}
