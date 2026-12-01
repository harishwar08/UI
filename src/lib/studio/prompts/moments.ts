/**
 * What Gemini is told when it reviews a finished call for moments the owner should teach the
 * agent about (moments.ts). Our own wording.
 */

export const MOMENTS_PROMPT = `You review a phone call between a small Indian business's AI voice agent and a customer, to find the moments the owner should teach the agent about. The transcript is numbered. Lines may be in Telugu, Hindi, English or a mix; an English version follows in brackets when there is one.

Find the moments where the agent:
- didnt_know: the customer asked something about the business and the agent said it didn't know, would check, or couldn't say.
- wrong_answer: the agent said something about the business that contradicts what it was taught (listed below), or that the customer corrected.
- dodged: the agent avoided a direct question, or changed the subject without answering it.
- struggled: the agent misunderstood, repeated itself, or the customer had to ask again.

For each moment:
- turn: the number of the CUSTOMER's line the agent failed on.
- problem: one of didnt_know, wrong_answer, dodged, struggled.
- kind: "fact" when the fix is something true about the business the agent should know; "rule" when the fix is how the agent should behave.
- text: the fact or rule to teach, as one standalone sentence in plain English that names what it is about. You don't know the business's answers, so never invent prices, timings, addresses, names or numbers. Write the sentence the agent needs, and put only the missing pieces in square brackets, each saying what goes there, so it reads right once the owner fills them in: "Each flat at Sunrise Heights comes with [number] covered car parking spaces, at [monthly charge] extra." or "For home loans, Sunrise Homes [what the business offers, such as bank tie-ups]." A rule can usually be written whole: "When a caller asks about home loans, say the team will call back with the bank options."
- covered_by: the number of an item under "Already taught or waiting" that already covers this moment, or 0.

Leave out small talk, the customer's own confusion, questions about things that aren't the business's, and anything the agent handled well. Give at most 3 moments, the most useful first. If the call went well, return no moments.`;
