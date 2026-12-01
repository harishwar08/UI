import { CalendarDays, Megaphone, MessageCircle } from "lucide-react";

/** RepeatFree's working integrations. */
export const NATIVE = {
  whatsapp: { name: "WhatsApp", description: "Send photos and brochures after calls, and read replies.", icon: MessageCircle, tint: "text-[#1f8a4c]" },
  calendar: { name: "Google Calendar", description: "Put visits booked on calls straight into your calendar.", icon: CalendarDays, tint: "text-rf-brand" },
  meta: { name: "Facebook & Instagram", description: "Call leads from your ad forms the moment they come in.", icon: Megaphone, tint: "text-[#1877f2]" },
} as const;
