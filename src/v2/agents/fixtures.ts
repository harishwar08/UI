/**
 * Demo data for the agent editor where the reference has a feature our backend doesn't yet:
 * the voice library cards, the 11 Indian languages a caller may switch between, and tool kinds.
 */

export type VoiceGender = "Female" | "Male";
export type VoiceCard = {
  id: string;
  name: string;
  title: string;
  description: string;
  gender: VoiceGender;
  model: "Natural" | "Natural Pro";
  use: string;
  language: string;
  tint: string;
};

const BLUE = "from-[#3d6bf0] to-[#1d4fd8]";
const GOLD = "from-[#e7b54a] to-[#b7860f]";
const GREEN = "from-[#4caf6d] to-[#1f8a4c]";
const ROSE = "from-[#e05a7c] to-[#b0284e]";
const RED = "from-[#e2564b] to-[#b5261d]";

export const VOICES: VoiceCard[] = [
  { id: "priya", name: "Priya", title: "Support Agent", description: "A warm, clear female voice in Telugu and English. Best for customer support calls.", gender: "Female", model: "Natural Pro", use: "Customer Support", language: "Telugu", tint: BLUE },
  { id: "arjun", name: "Arjun", title: "Documentary Voice", description: "A clear, low and slow male voice in Hindi.", gender: "Male", model: "Natural", use: "Narration", language: "Hindi", tint: BLUE },
  { id: "kavya", name: "Kavya", title: "English Market Analyst", description: "A high-energy, bright and light female voice in English. Best for share market and finance updates.", gender: "Female", model: "Natural Pro", use: "Customer Support", language: "English", tint: GOLD },
  { id: "rohan", name: "Rohan", title: "AI Companion", description: "A low and lively male voice in English and Hindi.", gender: "Male", model: "Natural", use: "Companion", language: "English", tint: BLUE },
  { id: "vikram", name: "Vikram", title: "Expressive Banking Agent", description: "A warm, soft-spoken and expressive male voice in English and Hindi. Best for banking and BFSI support calls.", gender: "Male", model: "Natural Pro", use: "Customer Support", language: "English", tint: BLUE },
  { id: "aditya", name: "Aditya", title: "Conversational Voice", description: "A high and flowing male voice in Bengali. Best for natural back-and-forth conversation.", gender: "Male", model: "Natural", use: "Conversational", language: "Bengali", tint: RED },
  { id: "meera", name: "Meera", title: "Conversational Voice", description: "A low and brisk female voice in Kannada. Best for natural back-and-forth conversation.", gender: "Female", model: "Natural", use: "Conversational", language: "Kannada", tint: GREEN },
  { id: "ananya", name: "Ananya", title: "Support Agent", description: "A sweet, high and soft-spoken female voice in Hindi. Best for customer support calls.", gender: "Female", model: "Natural Pro", use: "Customer Support", language: "Hindi", tint: ROSE },
  { id: "karan", name: "Karan", title: "Support Agent", description: "A warm, soft-spoken and expressive male voice in Punjabi. Best for customer support calls.", gender: "Male", model: "Natural", use: "Customer Support", language: "Punjabi", tint: ROSE },
  { id: "divya", name: "Divya", title: "AI Companion", description: "An intimate and breathy female voice in English and Hindi.", gender: "Female", model: "Natural", use: "Companion", language: "English", tint: ROSE },
  { id: "neha", name: "Neha", title: "Support Agent", description: "A calm, low and brisk female voice in English. Best for customer support calls.", gender: "Female", model: "Natural Pro", use: "Customer Support", language: "English", tint: RED },
  { id: "lakshmi", name: "Lakshmi", title: "Interactive E-Learning Tutor", description: "An engaging, high and high-energy female voice in Hindi. Best for e-learning and training material.", gender: "Female", model: "Natural", use: "Educational", language: "Hindi", tint: ROSE },
  { id: "sneha", name: "Sneha", title: "Hindi Influencer Voice", description: "A punchy, rough and high female voice in Hindi.", gender: "Female", model: "Natural", use: "Social Media", language: "Hindi", tint: GOLD },
  { id: "isha", name: "Isha", title: "Expressive Banking Agent", description: "A warm, low and brisk female voice in English and Hindi. Best for banking and BFSI support calls.", gender: "Female", model: "Natural Pro", use: "Customer Support", language: "English", tint: GREEN },
  { id: "rahul", name: "Rahul", title: "Conversational Voice", description: "A friendly, highly expressive and light male voice in Hindi. Best for natural back-and-forth conversation.", gender: "Male", model: "Natural", use: "Conversational", language: "Hindi", tint: RED },
  { id: "sai", name: "Sai", title: "Recovery Agent", description: "A firm, high and soft-spoken male voice in English. Best for collections and payment recovery calls.", gender: "Male", model: "Natural Pro", use: "Collections & Recovery", language: "English", tint: GREEN },
];

/** The 11 languages the reference lists, each with a letter in its own script for the menu. */
export const ALL_LANGUAGES: { code: string; label: string; glyph: string }[] = [
  { code: "bn", label: "Bengali", glyph: "অ" },
  { code: "en", label: "English", glyph: "A" },
  { code: "gu", label: "Gujarati", glyph: "અ" },
  { code: "hi", label: "Hindi", glyph: "अ" },
  { code: "kn", label: "Kannada", glyph: "ಅ" },
  { code: "ml", label: "Malayalam", glyph: "അ" },
  { code: "mr", label: "Marathi", glyph: "म" },
  { code: "od", label: "Odia", glyph: "ଅ" },
  { code: "pa", label: "Punjabi", glyph: "ਅ" },
  { code: "ta", label: "Tamil", glyph: "அ" },
  { code: "te", label: "Telugu", glyph: "అ" },
];

export function languageLabel(code: string): string {
  return ALL_LANGUAGES.find((l) => l.code === code)?.label ?? code;
}

export type ToolKind = "api" | "validator" | "verifier" | "mock" | "mcp";

export const TOOL_KINDS: { kind: ToolKind; name: string; detail: string }[] = [
  { kind: "api", name: "API Tool", detail: "Call your API to fetch or update data, such as a caller's booking details." },
  { kind: "validator", name: "Data Validator", detail: "Check a value's format and validity, such as an email or phone number." },
  { kind: "verifier", name: "Data Verifier", detail: "Match a value against one on file, such as the last 4 digits of a phone number." },
  { kind: "mock", name: "Mock API", detail: "Test tool calls before your API exists." },
  { kind: "mcp", name: "MCP", detail: "Bind tools from a connected MCP server." },
];

export type CustomTool = { id: string; kind: ToolKind; name: string; description: string };

export type InputVariable = { id: string; name: string; value: string; inContext: boolean };
export type OutputVariable = { id: string; name: string; type: "string" | "number" | "boolean"; prompt: string };

export const DEFAULT_OUTPUTS: OutputVariable[] = [
  { id: "out-1", name: "call_summary", type: "string", prompt: "A short 1-2 line description of what happened on the call" },
];

export type TestCase = { id: string; name: string; scenario: string; behaviors: string[]; status: "idle" | "running" | "passed" | "failed" };

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
