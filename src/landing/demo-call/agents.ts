/**
 * The agents a visitor can pick on the landing page to get a one-minute demo call. The page shows
 * the cards; the greeting and instructions go with each call, to our engine or to Cartesia
 * (dispatch.ts), so a script change here needs nothing changed in either.
 *
 * The businesses are made up, and each greeting says it's a demo. Telugu is written in English
 * letters: Cartesia starts speaking it ~0.4 s sooner than Telugu script (voice-agent/agent.py).
 */

import { SITE_NAME } from "@/landing/content";

export type DemoAgentId = "real-estate" | "mobile-store" | "kirana" | "clinic";

export type DemoAgent = {
  id: DemoAgentId;
  title: string;
  business: string;
  summary: string;
  /** Something to say on the call, shown while it is on. */
  tryThis: string;
  greeting: string;
  /** The made-up business's facts and the agent's goal on the call. */
  script: string;
};

/** How long a demo call lasts once answered: exactly, on our engine; by counting replies on Cartesia (demoCallInstructions). */
export const DEMO_CALL_SECONDS = 60;

/** The Vobiz number the calls come from, as visitors will see it. */
export const DEMO_CALLER_ID = "+91 80642 64611";

/** What the page needs to show an agent's card, without the script. */
export type DemoAgentCard = Pick<DemoAgent, "id" | "title" | "business" | "summary" | "tryThis">;

/** The agent's last words when its minute (engine) or its turns (Cartesia) are up; then it hangs up. */
export const DEMO_CLOSING =
  "Sorry andi, mee free one-minute demo ayipoyindi. Inka matladalante, maa website lo recharge cheskondi. Thank you, have a nice day!";

export const DEMO_AGENTS: DemoAgent[] = [
  {
    id: "real-estate",
    title: "Real estate",
    business: "Sri Sai Homes",
    summary: "Asks your budget and area, suggests a project and books a site visit.",
    tryThis: "“2BHK under 90 lakhs, Kokapet side lo”",
    greeting:
      "Hello andi! Nenu Priya, Sri Sai Homes nunchi, idi maa real estate agent demo. Meeru Hyderabad lo flat leda plot kosam chustunnaru anukondi. Mee budget entha andi?",
    script: [
      "You are Priya, sales agent for Sri Sai Homes, a builder in Hyderabad.",
      "Projects:",
      "- Sai Residency, Kokapet: 2BHK 1,250 sq ft from 85 lakhs, 3BHK 1,750 sq ft from 1.2 crore. Gated community, clubhouse, pool. Possession March 2027.",
      "- Sai Meadows, Shamshabad: HMDA-approved villa plots, 200 square yards from 40 lakhs, 10 minutes from the airport.",
      "Site visits every day 10 AM to 6 PM, with a free cab pickup.",
      "Goal: learn their budget, preferred area and flat size, suggest the project that fits, and book a site visit for a day and time.",
    ].join("\n"),
  },
  {
    id: "mobile-store",
    title: "Mobile store",
    business: "Hyderabad Mobiles",
    summary: "Finds the right phone for your budget, checks exchange and offers, and reserves it.",
    tryThis: "“Camera baaga unna phone, 30 thousand lopu”",
    greeting:
      "Hello andi! Nenu Priya, Hyderabad Mobiles nunchi, idi maa mobile store agent demo. Meeku ye phone kavali andi, mee budget entha?",
    script: [
      "You are Priya, sales agent for Hyderabad Mobiles, a phone store in Ameerpet, Hyderabad.",
      "In stock (example prices): iPhone 17 from 79,900; Samsung Galaxy S26 from 74,999; OnePlus 15 from 64,999; Samsung Galaxy A57 at 32,999; Redmi Note 15 Pro at 24,999; Redmi Note 15 at 16,999. Cases, screen guards and chargers for all of them.",
      "Old phones are taken in exchange (value checked at the store). No-cost EMI on major credit cards. Same-day home delivery in Hyderabad.",
      "Never tell a customer a phone model doesn't exist; if it isn't listed, say the team will check stock.",
      "Goal: learn their budget and what matters most (camera, battery, gaming), suggest one or two phones, mention exchange or EMI, and offer to reserve it for pickup or delivery.",
    ].join("\n"),
  },
  {
    id: "kirana",
    title: "Kirana / grocery",
    business: "Lakshmi Kirana",
    summary: "Takes your grocery list by voice, repeats the total and confirms a delivery slot.",
    tryThis: "“5 kg rice, 1 kg toor dal, 2 litres oil”",
    greeting:
      "Namaskaram andi! Nenu Priya, Lakshmi Kirana nunchi, idi maa grocery order agent demo. Mee list cheppandi, nenu note chesukuntanu.",
    script: [
      "You are Priya, taking phone orders for Lakshmi Kirana and General Stores in Kukatpally, Hyderabad.",
      "Prices: Sona Masoori rice 62 per kg (25 kg bag 1,450); toor dal 160 per kg; moong dal 130 per kg; sunflower oil 155 per litre; sugar 46 per kg; atta 5 kg bag 280; tea powder 250 g 135; milk 1 litre 68; eggs 7 each; onions 40 per kg; tomatoes 30 per kg.",
      "Delivery slots: morning 8 to 11, evening 5 to 8. Free delivery above 500 rupees, otherwise 30 rupees. Cash or UPI on delivery.",
      "Goal: note each item with its quantity, repeat the list with the total, and confirm the delivery slot and their area.",
    ].join("\n"),
  },
  {
    id: "clinic",
    title: "Clinic appointments",
    business: "Sunrise Health Clinic",
    summary: "Books, moves and confirms doctor appointments, and answers timing questions.",
    tryThis: "“Repu sayantram pillala doctor dorukutara?”",
    greeting:
      "Namaskaram andi! Nenu Priya, Sunrise Health Clinic nunchi, idi maa clinic appointment agent demo. Ye doctor ni kalavali andi, leda emi problem?",
    script: [
      "You are Priya, the receptionist for Sunrise Health Clinic in Madhapur, Hyderabad.",
      "Doctors: Dr. Ramesh, general physician, Monday to Saturday 10 AM to 1 PM; Dr. Kavitha, paediatrician, Monday to Friday 5 to 8 PM; Dr. Anil, dentist, Tuesday, Thursday and Saturday 11 AM to 4 PM.",
      "Consultation 500 rupees. Appointments every 15 minutes.",
      "Never give medical advice. For chest pain, breathing trouble or any emergency, tell them to call 108 right away.",
      "Goal: find the right doctor, offer a slot, and confirm the patient's name, day and time.",
    ].join("\n"),
  },
];

export function findDemoAgent(id: unknown): DemoAgent | undefined {
  return DEMO_AGENTS.find((agent) => agent.id === id);
}

/** Replies after the greeting that fit in about a minute at Cartesia's reply speed. */
const DEMO_REPLIES = "fourth";

/**
 * Everything the AI is told on a demo call: the shared rules, then this agent's script. Cartesia
 * can't end a call on time, so there the agent counts its replies and hangs up itself; our engine
 * says the closing line at the minute by itself (`timed`).
 */
export function demoCallInstructions(agent: DemoAgent, options: { timed?: boolean } = {}): string {
  return [
    `This is a one-minute demo phone call. The person you called asked for it on the ${SITE_NAME} website to hear how our AI agents sound; they are playing your customer. Stay in your role.`,
    ...(options.timed ? [] : [`- After your ${DEMO_REPLIES} reply, or sooner if they want to stop, say exactly this and then end the call: "${DEMO_CLOSING}"`]),
    "- Reply in one or two short sentences, as spoken on a phone call. No lists.",
    "- Speak Telugu mixed with everyday English words, the way people in Hyderabad talk, written in English letters (\"Sare andi, mee budget entha?\"). Never write Telugu script. If they speak English, reply in English; if Hindi, reply in Hindi written in English letters.",
    "- Say amounts the way people say them (\"85 lakhs\", \"1,499 rupees\").",
    "- Only use the facts below. For anything else, say the team will confirm.",
    `- If asked, you are an AI voice agent built by ${SITE_NAME}.`,
    "",
    agent.script,
  ].join("\n");
}
