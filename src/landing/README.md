# Landing page

Everything the public landing page at `/` uses. `src/app/page.tsx` only serves `LandingPage`, and the two
API routes behind the page stay under `src/app/api/` because their URLs are fixed by where they sit.

The design is Harishwar's "Voice Agent Site v2" theme ([harishwar08/ai-voice-agent-website-theme](https://github.com/harishwar08/ai-voice-agent-website-theme)),
ported into this app's Tailwind style, with our own words and the two things his version didn't have: getting a
demo call and talking to Priya.

| Path | What it is |
| --- | --- |
| `LandingPage.tsx` | The page itself: the sections in the order they appear, the demo call dialog and Priya |
| `content.ts` | The words on the page: recorded calls, capabilities, use cases, steps, FAQs, the contact email (email only since 29 Oct, no phone) and postal address, Priya's name and welcome. Priya answers from these too |
| `theme/landing-theme.module.css` | The colours, as `--lp-*` tokens on the page root, which the dialog and Priya's widget read as well |
| `sections/` | One file per section:<br>• `SignupBar`: the strip pinned to the top, offering our done-for-you setup<br>• `SiteNav`: the header<br>• `Hero`<br>• `Demos`: first the two calls filmed in one take (`LiveCallVideo`, one video's player, from `LIVE_CALLS`), then the ways to try an agent, then `RecordedCall`, one recording's player<br>• `Capabilities`, `UseCases`, `HowItWorks`<br>• `Pricing`: the two voice prices, and the plans only when `PLANS_ON_SALE` is on, all read from `src/lib/billing/plans.ts`, the numbers the dashboard charges by<br>• `SetupOffer`: under the prices<br>• `Faq`, `FinalCta`, `SiteFooter` |
| `setup-request/` | "Contact us for setup": the form (`SetupRequestDialog.tsx`, its questions in `questions.ts`). It posts to `src/app/api/setup-request`, which saves the request and emails us. The top strip and `SetupOffer` open it |
| `ui/` | Small shared pieces: the pill button classes, `Badge`, `LogoMark`, `Waveform`, icons, and `TryActions` (the "Get a call" / "Talk to Priya" pair on the blue gradients) |
| `demo-call/` | "Get a call from our agent": the popup (`DemoCallDialog.tsx`), the agents a visitor can pick (`agents.ts`), and the server code that starts the call (`dispatch.ts`, used by `src/app/api/demo-call`). The calls are made by the worker in `voice-agent/` |
| `voice-guide/` | Priya, the agent in the corner: the widget (`VoiceGuide.tsx`), its microphone and playback (`guide-audio.ts`), and the server side used by `src/app/api/guide`: her instructions (`prompt.ts`), the model (`model.ts`), hearing and speaking (`speech.ts`) |

Demo calls need `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`. Without them every "Get a call" button
gives way to "Talk to Priya", and the footer's use cases link to the recordings instead of opening the dialog.

The recordings are in `public/landing/audio/` and are served from `/landing/audio/...`. The filmed calls and their
posters are in `public/landing/video/`: 720p H.264 re-encodes of the 4K phone originals, uncut, which load only when played. Priya's orb animations and
the playing waveform's are in `src/app/globals.css`.

The product's name is `SITE_NAME` in `content.ts` ("Repeat Free"), and `COMPANY_NAME` is Enviguide, the
company it belongs to. Renaming is a one-line change there: the header, the footer's sign-off
(`sections/CompanySignOff.tsx`), the page title, Priya and the demo calls all read these two. So do the sign-up, login,
password and onboarding pages (`src/components/auth/AuthShell.tsx`), whose small card on the Hyderabad picture also lists
`CAPABILITIES` and `LANGUAGES`, and which borrow `ui/LogoMark.tsx`. The header carries the
product's name alone; Enviguide is credited in the footer. Wherever the company's name shows, it wears Enviguide's
lime from enviguide.com (`--lp-company`, #9afb00): on black, or as a highlighter under black text
(`ui/CompanyName.tsx`), never as lime text on white, which is unreadable. The link preview signs with Enviguide's own
logo instead, `public/landing/enviguide-logo.png` (from enviguide.com).
