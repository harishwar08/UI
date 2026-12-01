/**
 * What the landing page says about us. The voice guide on the page answers from these same
 * facts (src/landing/voice-guide/prompt.ts), so a change here reaches both.
 */

/** The product's name. The page, Priya and the demo calls all read it from here. */
export const SITE_NAME = "Repeat Free";

/** The company the product belongs to, which makes many products. The header, footer and Priya credit it. */
export const COMPANY_NAME = "Enviguide";

export const CONTACT = "hellolakshmibuilds@gmail.com";

/** The company's postal address, shown on the about, contact and receipt pages. */
export const ADDRESS = "Hyderabad, Telangana, India";

/** The free credits the bar at the top of the page offers for signing up: what sign-up really grants. */
export { SIGNUP_CREDITS } from "@/lib/billing/plans";

/** The languages the agents speak, Telugu first, as listed on the sign-up and login pages. */
export const LANGUAGES = ["Telugu", "Hindi", "Tamil", "Kannada", "Malayalam", "Marathi", "Bengali", "English"];

/** The voice agent visitors can talk to from the corner of the page. */
export const GUIDE_NAME = "Priya";

/** The short, single greeting shown and spoken when a visitor talks to Priya. */
export const GUIDE_WELCOME = `Namaskaram! I'm ${GUIDE_NAME} from ${SITE_NAME}. How can I help you?`;

export type Demo = {
  category: string;
  title: string;
  description: string;
  /** Omitted when no recording exists yet. */
  src?: string;
};

/** The recorded calls under "Demos". */
export const DEMOS: Demo[] = [
  {
    category: "Real Estate",
    title: "AI Voice Agent for Real Estate",
    description:
      "Understands buyer requirements, recommends properties, and schedules site visits — all in one natural conversation.",
    src: "/landing/audio/real-estate.mp3",
  },
  {
    category: "Mobile Store",
    title: "AI Voice Agent for Mobile Store",
    description:
      "Finds the right products, checks compatibility, and guides customers all the way to purchase.",
    src: "/landing/audio/mobile-store.mp3",
  },
  {
    category: "Retail",
    title: "Kirana order on the phone",
    description:
      "Inbound. The agent takes a spoken grocery list with quantities, repeats the total and confirms the delivery slot.",
  },
];

export type LiveCall = {
  category: string;
  title: string;
  description: string;
  /** Length in seconds, shown before the video has loaded (it only loads on play). */
  seconds: number;
  src: string;
  /** A frame from the video, the agent's opening line. */
  poster: string;
};

/**
 * Two calls filmed on a phone in one take, at the top of "Demos": nothing cut, no gaps trimmed out, so the
 * wait before each reply is the agent's real speed. The captions are burned into the videos.
 * The files are 720p H.264 re-encodes of the 4K originals (ffmpeg -crf 26), under public/landing/video/.
 */
export const LIVE_CALLS: LiveCall[] = [
  {
    category: "Interior design",
    title: "Interior design enquiry",
    description:
      "The agent calls back a lead from Jubilee Hills, learns it's a ready 3BHK independent house wanting a full interior, and sets up a site visit.",
    seconds: 140,
    src: "/landing/video/live-call-1.mp4",
    poster: "/landing/video/live-call-1.webp",
  },
  {
    category: "Real estate",
    title: "Home buyer, Shamshabad",
    description:
      "The agent pins down what Ravi wants, an independent house in Shamshabad for ₹1 crore within two months, then asks which day suits a site visit.",
    seconds: 87,
    src: "/landing/video/live-call-2.mp4",
    poster: "/landing/video/live-call-2.webp",
  },
];

export const FAQS = [
  {
    q: "Which dialects does it handle?",
    a: "Telangana and coastal Andhra speech, plus Telugu mixed with English and Hindi words, and regional accents in the other languages we support. Rayalaseema is in testing.",
  },
  {
    q: "How does it connect to our numbers?",
    a: "Over SIP or a standard telephony provider. Existing IVR numbers keep working — the agent sits behind them.",
  },
  {
    q: "What happens when it cannot help?",
    a: "It transfers to your team with a short summary of the call, or records a callback request outside working hours.",
  },
  {
    q: "Where do recordings and transcripts live?",
    a: "In your account, where only your team can see them. Our database is in Mumbai; some of the voice and AI services we use work outside India, and our privacy policy lists them. We keep calls while your account is open and delete them on request, or within 30 days of you closing it.",
  },
  {
    q: "How long does a deployment take?",
    a: "Only about a week. In four to five days we set everything up for your business, reach out to your customers and your team, and put it to work.",
  },
  {
    q: "Do you support other languages?",
    a: "Yes. Telugu is where our coverage is deepest, and the same agents run in Hindi, Tamil, Kannada, Malayalam, Marathi, Bengali and English, including calls that switch mid-sentence.",
  },
];

/** The four cards under "Capabilities". */
export const CAPABILITIES = [
  {
    title: "Answer Calls 24/7",
    description: "Answer incoming calls anytime, including nights, weekends, and holidays.",
  },
  {
    title: "Qualify Leads Automatically",
    description: "Identify high-intent prospects and qualify leads through AI-powered conversations.",
  },
  {
    title: "Book Appointments",
    description: "Schedule appointments and handle rescheduling automatically.",
  },
  {
    title: "Automated Follow-Ups",
    description: "Follow up with leads and customers without manual effort.",
  },
];

/** The businesses under "Use cases", each with what its agent does on the phone. */
export const USE_CASES = [
  {
    title: "Loans & insurance",
    description: "Calls back loan and policy enquiries, asks the eligibility questions, and reminds customers about EMIs and renewals.",
  },
  {
    title: "Real estate",
    description: "Asks buyers their budget and preferred area, suggests matching projects, and books site visits.",
  },
  {
    title: "Coaching institutes",
    description: "Answers questions on courses, batches and fees, follows up with enquiries, and books demo classes.",
  },
  {
    title: "Hospitals & clinics",
    description: "Books, moves and confirms appointments, and answers questions on doctors, timings and fees.",
  },
  {
    title: "Car dealerships",
    description: "Follows up on enquiries from ads, books test drives, and reminds owners when a service is due.",
  },
  {
    title: "E-commerce",
    description: "Confirms cash-on-delivery orders before they ship, and answers questions about orders and returns.",
  },
  {
    title: "Restaurants",
    description: "Takes table bookings and phone orders, and answers questions about the menu and timings.",
  },
  {
    title: "Recruitment",
    description: "Screens candidates on a first call, asks notice period and expected salary, and schedules interviews.",
  },
  {
    title: "Phone shops",
    description: "Answers questions on models, prices and offers, and gets callers into the store to buy.",
  },
];

/** "From conversation to action": what happens on a call, in order. */
export const STEPS = [
  { title: "A conversation begins", description: "Your agent answers a call or reaches out to a lead." },
  {
    title: "The agent understands the need",
    description: "It asks questions, responds naturally, and gathers relevant information.",
  },
  {
    title: "The next step happens",
    description: "It captures details, arranges appointments, or triggers follow-ups based on its configuration.",
  },
];
