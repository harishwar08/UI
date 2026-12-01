import type { CaptureField, CapturedValue } from "@/lib/voice/capture-fields";

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

// Every login is a business owner (phase 34); the column stays for the database's own checks.
export type PlatformRole = "business_owner";
export type BusinessMemberRole = "owner" | "manager" | "staff";

export type Profile = {
  id: string;
  email: string;
  full_name: string | null;
  platform_role: PlatformRole;
  // Phase 45: who they said they are at onboarding; null before it, or for accounts made earlier.
  // Phase 46 swapped "student" for "side_hustle".
  user_type: "business_owner" | "side_hustle" | "developer" | "other" | null;
  // Phase 46: what they typed when they picked "other".
  user_type_other: string | null;
  created_at: string;
  updated_at: string;
};

export type Business = {
  id: string;
  name: string;
  industry: string | null;
  phone: string | null;
  email: string | null;
  timezone: string;
  status: "active" | "inactive" | "onboarding";
  rate_per_minute_paise: number;
  // Phase 26: shown in Settings. Absent from the row until that migration has run.
  address?: string | null;
  gst_number?: string | null;
  // Phase 54: shown on Business Information. Absent from the row until that migration has run.
  website?: string | null;
  founded_year?: number | null;
  employee_count?: string | null;
  description?: string | null;
  // Phase 31: "self_serve" for sign-ups; "managed" for the accounts made before sign-up existed.
  // Absent from the row until that migration has run, which reads as managed.
  account_type?: "managed" | "self_serve";
  // Phase 58: may call from the platform's number (ours only). Absent until that migration has run.
  uses_platform_number?: boolean;
  created_at: string;
  updated_at: string;
};

export type BusinessMember = {
  id: string;
  business_id: string;
  user_id: string;
  role: BusinessMemberRole;
  created_at: string;
};

export type AiEmployee = {
  id: string;
  business_id: string;
  name: string;
  description: string | null;
  status: "draft" | "testing" | "live" | "paused";
  current_version_id: string | null;
  capture_fields: CaptureField[];
  // Provider-neutral; read through sanitizeAgentSettings, which fills defaults.
  agent_settings: Json;
  agent_tests: Json;
  // The business's own Cartesia agent (phase 19); null until the agent is first published.
  cartesia_agent_id: string | null;
  // A record of training done in the voice provider's console before the Studio; nothing reads it now.
  agent_training: Json | null;
  // Phase 27; read through sanitizeWhatsAppSettings. Absent from the row until that migration has run.
  whatsapp_settings?: Json;
  // Phase 41: what a good call does, read through sanitizeQualityCriteria. Absent until that migration has run.
  quality_criteria?: Json;
  created_at: string;
  updated_at: string;
};

export type KnowledgeDocument = {
  id: string;
  business_id: string;
  ai_employee_id: string;
  name: string;
  source_type: "voice_transcript" | "document_upload" | "direct_note";
  file_type: string;
  raw_text: string;
  summary: string | null;
  status: "pending" | "processing" | "indexed" | "failed";
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};

export type KnowledgeChunk = {
  id: string;
  document_id: string;
  business_id: string;
  ai_employee_id: string;
  chunk_index: number;
  content: string;
  embedding: number[] | null;
  // Phase 39: multilingual vectors for Telugu and Tanglish search (multilingual-embeddings.ts).
  embedding_768: number[] | string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

export type Lead = {
  id: string;
  business_id: string;
  ai_employee_id: string | null;
  name: string;
  phone: string;
  email: string | null;
  enquiry: string | null;
  source: string;
  utm: Record<string, unknown>;
  ip_hash: string | null;
  external_id: string | null;
  status: "new" | "calling" | "contacted" | "unreachable" | "converted" | "closed";
  // Phase 21: the time the customer asked to be called back, and how that callback stands.
  callback_at: string | null;
  callback_status: "scheduled" | "calling" | "done" | "failed" | null;
  // Phase 52: a first call waiting for one of the business's lines to free up (leads/callbacks.ts).
  waiting_for_line?: boolean;
  created_at: string;
  updated_at: string;
};

export type CallTranscriptTurn = {
  role: "agent" | "user";
  /** What was said, as the provider wrote it down: despite the name, in any language or script. */
  en_text: string;
  /** Seconds from the start of the call, when the provider reports it. */
  at?: number;
  /** When the turn started and ended, in seconds to two decimals, for reply times (see reply-times.ts). */
  start?: number;
  end?: number;
  /** The turn in the call's language and its own script, in English letters, and in English (see translate-transcript.ts). */
  script?: string;
  latin?: string;
  english?: string;
};

// A lead's call that never went out (phase 16); see src/lib/voice/call-failures.ts for the reasons.
export type CallFailure = {
  id: string;
  business_id: string;
  ai_employee_id: string | null;
  lead_id: string | null;
  reason: "no_credits" | "no_balance" | "agent" | "number" | "auth" | "settings" | "network" | "other";
  message: string;
  created_at: string;
};

/** A one-minute demo call a visitor asked for on the landing page (phase 24). */
export type DemoCall = {
  id: string;
  phone: string;
  agent: string;
  ip_hash: string | null;
  room: string;
  status: "queued" | "dialling" | "on_call" | "ended" | "no_answer" | "busy" | "failed";
  error: string | null;
  answered_at: string | null;
  ended_at: string | null;
  seconds: number | null;
  created_at: string;
};

/** A landing-page visitor asking us to set the product up for their business (phase 51). */
export type SetupRequest = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  business_name: string;
  business_type: string;
  wants: string[];
  calls_per_month: string | null;
  languages: string[];
  notes: string | null;
  ip_hash: string | null;
  status: "new" | "contacted" | "closed";
  created_at: string;
};

/** A business's own phone number its agents call from (phase 52, src/lib/numbers/). */
export type PhoneNumber = {
  id: string;
  business_id: string;
  number: string;
  source: "connected" | "bought";
  provider: string;
  sip_address: string;
  sip_username: string | null;
  // Encrypted; never sent to the browser.
  sip_password: string | null;
  sip_transport: "tcp" | "udp" | "auto";
  channels: number;
  ai_employee_id: string | null;
  livekit_trunk_id: string | null;
  status: "new" | "active" | "paused";
  test_status: "calling" | "passed" | "failed" | null;
  test_call_id: string | null;
  test_error: string | null;
  tested_at: string | null;
  monthly_rent_paise: number;
  next_rent_at: string | null;
  // Phase 57: the owner stopped renting a bought number; it leaves their account then.
  rent_ends_at: string | null;
  // Phase 62: false while the owner has turned the number's incoming calls off. Missing before the phase.
  incoming_on?: boolean;
  last_used_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/** A business's Vobiz sub-account for numbers bought through us: its KYC and SIP set-up (phase 57). */
export type NumberAccount = {
  business_id: string;
  vobiz_account: string;
  // Encrypted.
  vobiz_token: string;
  business_type: string;
  email: string;
  kyc_status: "pending" | "verified" | "failed";
  kyc_name: string | null;
  kyc_checked_at: string | null;
  sip_domain: string | null;
  sip_username: string | null;
  // Encrypted.
  sip_password: string | null;
  credential_id: string | null;
  outbound_trunk_id: string | null;
  inbound_trunk_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type NumberLineTake = {
  result: "ok" | "busy" | "paused" | "none";
  phone_number_id: string | null;
  number: string | null;
  livekit_trunk_id: string | null;
};

export type CallAttempt = {
  id: string;
  lead_id: string;
  business_id: string;
  attempt_id: string;
  interaction_id: string | null;
  status: "dispatched" | "connected" | "no_answer" | "busy" | "failed";
  duration: number | null;
  failure_reason: string | null;
  transcript: CallTranscriptTurn[] | null;
  final_variables: Record<string, unknown> | null;
  summary: string | null;
  visit_requested: boolean | null;
  preferred_visit_at: string | null;
  outcome: CallOutcomeLabel | null;
  sentiment: "positive" | "neutral" | "negative" | null;
  unanswered_questions: string[];
  topics: string[];
  captured: CapturedValue[];
  billed_minutes: number | null;
  // Phase 43: talk time billed in 30-second blocks.
  billed_seconds: number | null;
  charge_paise: number | null;
  // Phase 20; read through sanitizeCallDetails.
  call_details: Json | null;
  // Phase 27: whether the caller asked for details on WhatsApp, and what (see WhatsAppRequest).
  whatsapp_requested?: boolean | null;
  whatsapp_request?: Json | null;
  // Phase 41: how the call measured up to its agent's criteria; read through readCallQuality.
  quality?: Json | null;
  // Phase 47: the voice the call used and its rate, kept from when it started (billing/rates.ts).
  voice_id?: string | null;
  rate_per_minute_paise?: number | null;
  // Phase 52: the business's own number the call went out from; null for the platform's.
  phone_number_id?: string | null;
  created_at: string;
  updated_at: string;
};

export type MetaPageConnection = {
  id: string;
  business_id: string;
  page_id: string;
  page_name: string;
  page_access_token: string;
  connected_by: string | null;
  last_lead_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

/** A business's Google Calendar, where booked visits are added (phase 30). */
export type GoogleCalendarConnection = {
  id: string;
  business_id: string;
  google_email: string | null;
  calendar_id: string;
  refresh_token_encrypted: string;
  connected_by: string | null;
  last_event_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

export type Campaign = {
  id: string;
  business_id: string;
  ai_employee_id: string | null;
  name: string;
  status: "draft" | "running" | "paused" | "completed";
  max_concurrent: number;
  window_start: string;
  window_end: string;
  time_zone: string;
  max_attempts: number;
  retry_after_minutes: number;
  created_by: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type CampaignContact = {
  id: string;
  campaign_id: string;
  business_id: string;
  name: string;
  phone: string;
  notes: string | null;
  status: "queued" | "calling" | "completed" | "unreachable" | "failed" | "do_not_call";
  attempts: number;
  next_attempt_at: string;
  lead_id: string | null;
  last_call_status: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

export type DoNotCall = {
  business_id: string;
  phone: string;
  reason: string | null;
  created_at: string;
};

export type CreditLedgerEntry = {
  id: string;
  business_id: string;
  // signup, bonus and test_call since phase 43; number_rent since phase 57.
  kind: "topup" | "call_charge" | "adjustment" | "signup" | "bonus" | "test_call" | "number_rent";
  amount_paise: number;
  call_attempt_id: string | null;
  // Phase 43: the once-only key ("signup:<business>", "payment:<payment>", "test_call:<call>").
  ref: string | null;
  payment_id: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
};

/** Phase 43: a Razorpay order for credits, settled into the ledger once paid. */
export type Payment = {
  id: string;
  business_id: string;
  user_id: string | null;
  kind: "plan" | "custom";
  plan_id: "starter" | "growth" | "business" | null;
  amount_paise: number;
  bonus_paise: number;
  description: string;
  status: "created" | "paid";
  razorpay_order_id: string;
  razorpay_payment_id: string | null;
  method: string | null;
  receipt_number: string | null;
  paid_at: string | null;
  created_at: string;
};

export type DeliveryKind = "email" | "sheet" | "webhook";

export type DeliveryTarget = {
  id: string;
  business_id: string;
  kind: DeliveryKind;
  destination: string;
  secret: string;
  enabled: boolean;
  last_status: "sent" | "failed" | null;
  last_error: string | null;
  last_sent_at: string | null;
  created_at: string;
  updated_at: string;
};

export type Delivery = {
  id: string;
  target_id: string;
  business_id: string;
  call_attempt_id: string;
  status: "pending" | "sent" | "failed";
  response_code: number | null;
  error: string | null;
  created_at: string;
  updated_at: string;
};

// Phase 27: WhatsApp follow-ups and every message on a business's number.
export type WhatsAppSender = {
  id: string;
  business_id: string;
  phone_number_id: string;
  waba_id: string;
  display_phone: string | null;
  verified_name: string | null;
  // Service role only; null sends with the platform's WHATSAPP_ACCESS_TOKEN.
  access_token_encrypted: string | null;
  pin_encrypted: string | null;
  onboarding_type: "manual" | "new" | "coexistence";
  status: "connected" | "restricted" | "banned" | "disconnected";
  enabled: boolean;
  quality_rating: string | null;
  messaging_limit: string | null;
  connected_at: string;
  // Phase 28: the business's Meta portfolio, and the import of a WhatsApp Business app number's chats.
  meta_business_id: string | null;
  sync_requested_at: string | null;
  history_sync_status: "requested" | "importing" | "done" | "declined" | "failed" | null;
  history_sync_progress: number | null;
  sync_error: string | null;
  // Phase 29: the service it sends through. For AiSensy, phone_number_id and waba_id both hold
  // "aisensy:<business id>" (see aisensySenderId), and access_token_encrypted the project's API key.
  provider: WhatsAppProviderId;
  // Service role only. Unused since AiSensy numbers moved to the API key: they send no webhooks.
  webhook_secret_encrypted: string | null;
  created_at: string;
  updated_at: string;
};

export type WhatsAppProviderId = "meta" | "aisensy";

export type WhatsAppAsset = {
  id: string;
  business_id: string;
  kind: "image" | "document" | "video";
  title: string;
  tags: string[];
  storage_path: string;
  mime_type: string;
  file_name: string | null;
  caption: string | null;
  is_default: boolean;
  enabled: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type WhatsAppConversation = {
  id: string;
  business_id: string;
  customer_phone: string;
  customer_name: string | null;
  lead_id: string | null;
  last_message_at: string | null;
  last_inbound_at: string | null;
  window_expires_at: string | null;
  opted_in_at: string | null;
  opt_in_call_attempt_id: string | null;
  opted_out_at: string | null;
  created_at: string;
  updated_at: string;
};

export type WhatsAppMessageStatus = "waiting" | "queued" | "sent" | "delivered" | "read" | "failed" | "received";

export type WhatsAppMessage = {
  id: string;
  business_id: string;
  conversation_id: string;
  lead_id: string | null;
  call_attempt_id: string | null;
  /** The call a send during the call was made on (phase 53); one per call. */
  call_id: string | null;
  direction: "in" | "out";
  source: "agent" | "dashboard" | "business_app" | "customer" | "history";
  kind: "template" | "text" | "image" | "document" | "video" | "audio" | "sticker" | "location" | "button" | "other";
  template_name: string | null;
  body: string | null;
  asset_id: string | null;
  media_storage_path: string | null;
  media_mime_type: string | null;
  provider_message_id: string | null;
  status: WhatsAppMessageStatus;
  error_code: number | null;
  error: string | null;
  sent_by_user_id: string | null;
  sent_at: string | null;
  delivered_at: string | null;
  read_at: string | null;
  created_at: string;
  updated_at: string;
};

export type WhatsAppTemplate = {
  id: string;
  business_id: string | null;
  waba_id: string;
  name: string;
  language: string;
  category: string | null;
  meta_template_id: string | null;
  status: "pending" | "approved" | "rejected" | "paused" | "disabled";
  rejected_reason: string | null;
  created_at: string;
  updated_at: string;
};

export type WhatsAppWebhookEvent = {
  id: string;
  received_at: string;
  waba_id: string | null;
  phone_number_id: string | null;
  field: string;
  payload: Json;
  // Phase 29.
  provider: WhatsAppProviderId;
  business_id: string | null;
  status: "received" | "processed" | "unrouted" | "ignored" | "failed";
  error: string | null;
  processed_at: string | null;
};

// Phase 2; nothing wrote it until the Studio publishes (configuration is a full snapshot).
export type AiVersion = {
  id: string;
  ai_employee_id: string;
  version_number: number;
  configuration: Json;
  status: "draft" | "testing" | "approved" | "live" | "archived";
  created_by: string | null;
  created_at: string;
  deployed_at: string | null;
};

// Phase 33 (Studio). draft and published are read through sanitizeAgentConfig.
export type AgentConfigRow = {
  ai_employee_id: string;
  business_id: string;
  owned_by_platform: boolean;
  draft: Json;
  published: Json | null;
  draft_revision: number;
  published_revision: number;
  // Generated by the database from the two revisions.
  has_unpublished_changes: boolean;
  published_at: string | null;
  provider: "cartesia";
  provider_agent_id: string | null;
  preview_agent_id: string | null;
  provider_version_id: string | null;
  published_hash: string | null;
  // Phase 37: checks run against the draft (src/lib/studio/checks.ts).
  checks: Json;
  // Phase 38: what the drift watch found on the live agent (src/lib/studio/drift.ts); null when it matches.
  drift: Json | null;
  drift_checked_at: string | null;
  // Phase 48: which places the agent's calls (src/lib/engine/switch.ts).
  runtime?: "cartesia" | "engine";
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};

// Phase 37. What the Studio counts per business per day (src/lib/studio/usage.ts); phase 40 adds transfer_code, 42 voice.
export type StudioUseKind = "ai" | "chat" | "checks" | "phone_code" | "test_call" | "transfer_code" | "voice" | "number_test";

// Phase 40. A number a business's agents may transfer calls to (src/lib/studio/transfer-numbers.ts).
export type StudioTransferNumber = {
  id: string;
  business_id: string;
  phone: string;
  verified_at: string | null;
  code_hash: string | null;
  code_expires_at: string | null;
  code_tries: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

// Phase 42. A voice cloned from a recording, with the speaker's recorded consent (src/lib/studio/own-voices.ts).
export type VoiceRow = {
  id: string;
  business_id: string;
  provider: "cartesia";
  provider_voice_id: string;
  // The provider's copy of the recording, when it could be found.
  provider_clip_id: string | null;
  name: string;
  language: string;
  added_languages: string[];
  status: "pending" | "saved";
  speaker_name: string;
  consent_statement: string;
  consent_by: string | null;
  consent_email: string | null;
  consent_at: string;
  sample_path: string | null;
  // Set when the voice was removed; the row stays as the consent record.
  removed_at: string | null;
  created_at: string;
  updated_at: string;
};

// Phase 42. How a business's agents say a word (src/lib/studio/pronunciations.ts).
export type PronunciationRow = {
  id: string;
  business_id: string;
  word: string;
  say_as: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

// Phase 42. The provider dictionary made for one set of a business's pronunciations.
// last_used_at is when a publish or test copy last asked for it, which the daily sweep goes by.
export type PronunciationDictRow = { business_id: string; content_hash: string; provider_dict_id: string; created_at: string; last_used_at: string };

// Phase 40. What checking a typed-back code answered.
export type CodeCheck = { result: "ok" | "wrong" | "no_code" | "expired" | "too_many"; tries: number };

export type StudioTestPhone = {
  user_id: string;
  business_id: string;
  phone: string;
  verified_at: string | null;
  code_hash: string | null;
  code_expires_at: string | null;
  code_tries: number;
  updated_at: string;
};

export type StudioTestCall = {
  id: string;
  business_id: string;
  ai_employee_id: string | null;
  user_id: string | null;
  kind: "phone_code" | "test_call" | "talk";
  phone: string;
  provider_call_id: string;
  created_at: string;
  // Phase 43: a test call's billed length and charge; billed_at is set once it's settled.
  seconds: number | null;
  charge_paise: number | null;
  billed_at: string | null;
  // Phase 47: the draft voice the test call used and its rate, kept from when it started.
  voice_id?: string | null;
  rate_per_minute_paise?: number | null;
  // Phase 48: a test call on our engine; the draft it rang with and what the worker reported.
  engine_draft?: Json | null;
  engine_state?: Json | null;
};

// Phase 48: one row per running engine worker (src/lib/engine/heartbeat.ts).
export type EngineHeartbeat = {
  worker_id: string;
  agent_name: string;
  host: string | null;
  calls: number;
  capacity: number;
  started_at: string;
  seen_at: string;
};

export type TrainingItemKind = "fact" | "rule";

// Phase 33. A null ai_employee_id applies to every agent of the business.
export type TrainingItem = {
  id: string;
  business_id: string;
  ai_employee_id: string | null;
  kind: TrainingItemKind;
  category: string;
  content: string;
  is_core: boolean;
  source: "typed" | "voice" | "photo" | "call" | "document";
  source_call_attempt_id: string | null;
  source_quote: string | null;
  status: "active" | "archived";
  position: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

// Phase 33.
export type TrainingSuggestion = {
  id: string;
  business_id: string;
  ai_employee_id: string;
  call_attempt_id: string;
  quote: string;
  at_seconds: number | null;
  problem: "didnt_know" | "wrong_answer" | "dodged" | "struggled";
  proposed_kind: TrainingItemKind;
  proposed_content: string;
  status: "pending" | "accepted" | "dismissed";
  training_item_id: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
};

export type CallOutcomeLabel =
  | "interested"
  | "not_interested"
  | "callback_requested"
  | "wrong_number"
  | "no_answer"
  | "unclear";

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: Profile;
        Insert: {
          id: string;
          email: string;
          full_name?: string | null;
          platform_role: PlatformRole;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Profile>;
        Relationships: [];
      };
      businesses: {
        Row: Business;
        Insert: {
          id?: string;
          name: string;
          industry?: string | null;
          phone?: string | null;
          email?: string | null;
          timezone?: string;
          status?: Business["status"];
          account_type?: Business["account_type"];
          uses_platform_number?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Business>;
        Relationships: [];
      };
      business_members: {
        Row: BusinessMember;
        Insert: {
          id?: string;
          business_id: string;
          user_id: string;
          role: BusinessMemberRole;
          created_at?: string;
        };
        Update: Partial<BusinessMember>;
        Relationships: [];
      };
      ai_employees: {
        Row: AiEmployee;
        Insert: {
          id?: string;
          business_id: string;
          name: string;
          description?: string | null;
          status?: AiEmployee["status"];
          current_version_id?: string | null;
          capture_fields?: CaptureField[];
          agent_settings?: Json;
          agent_tests?: Json;
          cartesia_agent_id?: string | null;
          agent_training?: Json | null;
          // Phase 27; only sent when it was read back, so the column exists.
          whatsapp_settings?: Json;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<AiEmployee>;
        Relationships: [];
      };
      knowledge_documents: {
        Row: KnowledgeDocument;
        Insert: {
          id?: string;
          business_id: string;
          ai_employee_id: string;
          name: string;
          source_type: KnowledgeDocument["source_type"];
          file_type?: string;
          raw_text: string;
          summary?: string | null;
          status?: KnowledgeDocument["status"];
          metadata?: Record<string, unknown>;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<KnowledgeDocument>;
        Relationships: [];
      };
      knowledge_chunks: {
        Row: KnowledgeChunk;
        Insert: {
          id?: string;
          document_id: string;
          business_id: string;
          ai_employee_id: string;
          chunk_index: number;
          content: string;
          embedding?: number[] | string | null;
          embedding_768?: number[] | string | null;
          metadata?: Record<string, unknown>;
          created_at?: string;
        };
        Update: Partial<KnowledgeChunk>;
        Relationships: [];
      };
      leads: {
        Row: Lead;
        Insert: {
          id?: string;
          business_id: string;
          ai_employee_id?: string | null;
          name: string;
          phone: string;
          email?: string | null;
          enquiry?: string | null;
          source?: string;
          utm?: Record<string, unknown>;
          ip_hash?: string | null;
          external_id?: string | null;
          status?: Lead["status"];
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Lead>;
        Relationships: [];
      };
      call_attempts: {
        Row: CallAttempt;
        Insert: {
          id?: string;
          lead_id: string;
          business_id: string;
          attempt_id: string;
          interaction_id?: string | null;
          status?: CallAttempt["status"];
          duration?: number | null;
          failure_reason?: string | null;
          transcript?: CallTranscriptTurn[] | null;
          final_variables?: Record<string, unknown> | null;
          summary?: string | null;
          visit_requested?: boolean | null;
          preferred_visit_at?: string | null;
          outcome?: CallOutcomeLabel | null;
          sentiment?: CallAttempt["sentiment"];
          unanswered_questions?: string[];
          topics?: string[];
          captured?: CapturedValue[];
          // Phase 47's voice_id and rate_per_minute_paise are left out: they're written apart (keepCallVoice), so a
          // database without them still saves the call.
          phone_number_id?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<CallAttempt>;
        Relationships: [];
      };
      call_failures: {
        Row: CallFailure;
        Insert: {
          id?: string;
          business_id: string;
          ai_employee_id?: string | null;
          lead_id?: string | null;
          reason: CallFailure["reason"];
          message: string;
          created_at?: string;
        };
        Update: Partial<CallFailure>;
        Relationships: [];
      };
      demo_calls: {
        Row: DemoCall;
        Insert: {
          id?: string;
          phone: string;
          agent: string;
          ip_hash?: string | null;
          room: string;
          status?: DemoCall["status"];
          error?: string | null;
          answered_at?: string | null;
          ended_at?: string | null;
          seconds?: number | null;
          created_at?: string;
        };
        Update: Partial<DemoCall>;
        Relationships: [];
      };
      delivery_targets: {
        Row: DeliveryTarget;
        Insert: {
          id?: string;
          business_id: string;
          kind: DeliveryKind;
          destination: string;
          secret?: string;
          enabled?: boolean;
          last_status?: DeliveryTarget["last_status"];
          last_error?: string | null;
          last_sent_at?: string | null;
        };
        Update: Partial<DeliveryTarget>;
        Relationships: [];
      };
      meta_page_connections: {
        Row: MetaPageConnection;
        Insert: {
          id?: string;
          business_id: string;
          page_id: string;
          page_name: string;
          page_access_token: string;
          connected_by?: string | null;
          last_lead_at?: string | null;
          last_error?: string | null;
        };
        Update: Partial<MetaPageConnection>;
        Relationships: [];
      };
      google_calendar_connections: {
        Row: GoogleCalendarConnection;
        Insert: Partial<GoogleCalendarConnection> & { business_id: string; refresh_token_encrypted: string };
        Update: Partial<GoogleCalendarConnection>;
        Relationships: [];
      };
      campaigns: {
        Row: Campaign;
        Insert: Partial<Campaign> & { business_id: string; name: string };
        Update: Partial<Campaign>;
        Relationships: [];
      };
      campaign_contacts: {
        Row: CampaignContact;
        Insert: Partial<CampaignContact> & {
          campaign_id: string;
          business_id: string;
          name: string;
          phone: string;
        };
        Update: Partial<CampaignContact>;
        Relationships: [];
      };
      do_not_call: {
        Row: DoNotCall;
        Insert: { business_id: string; phone: string; reason?: string | null };
        Update: Partial<DoNotCall>;
        Relationships: [];
      };
      credit_ledger: {
        Row: CreditLedgerEntry;
        Insert: Partial<CreditLedgerEntry> & {
          business_id: string;
          kind: CreditLedgerEntry["kind"];
          amount_paise: number;
        };
        Update: Partial<CreditLedgerEntry>;
        Relationships: [];
      };
      payments: {
        Row: Payment;
        Insert: Pick<Payment, "business_id" | "kind" | "amount_paise" | "description" | "razorpay_order_id"> & Partial<Payment>;
        Update: Partial<Payment>;
        Relationships: [];
      };
      deliveries: {
        Row: Delivery;
        Insert: {
          id?: string;
          target_id: string;
          business_id: string;
          call_attempt_id: string;
          status?: Delivery["status"];
          response_code?: number | null;
          error?: string | null;
        };
        Update: Partial<Delivery>;
        Relationships: [];
      };
      whatsapp_senders: {
        Row: WhatsAppSender;
        Insert: Partial<WhatsAppSender> & { business_id: string; phone_number_id: string; waba_id: string };
        Update: Partial<WhatsAppSender>;
        Relationships: [];
      };
      whatsapp_assets: {
        Row: WhatsAppAsset;
        Insert: Partial<WhatsAppAsset> & {
          business_id: string;
          kind: WhatsAppAsset["kind"];
          title: string;
          storage_path: string;
          mime_type: string;
        };
        Update: Partial<WhatsAppAsset>;
        Relationships: [];
      };
      whatsapp_conversations: {
        Row: WhatsAppConversation;
        Insert: Partial<WhatsAppConversation> & { business_id: string; customer_phone: string };
        Update: Partial<WhatsAppConversation>;
        Relationships: [];
      };
      whatsapp_messages: {
        Row: WhatsAppMessage;
        Insert: Partial<WhatsAppMessage> & {
          business_id: string;
          conversation_id: string;
          direction: WhatsAppMessage["direction"];
          source: WhatsAppMessage["source"];
          kind: WhatsAppMessage["kind"];
          status: WhatsAppMessageStatus;
        };
        Update: Partial<WhatsAppMessage>;
        Relationships: [];
      };
      whatsapp_templates: {
        Row: WhatsAppTemplate;
        Insert: Partial<WhatsAppTemplate> & { waba_id: string; name: string; language: string };
        Update: Partial<WhatsAppTemplate>;
        Relationships: [];
      };
      whatsapp_webhook_events: {
        Row: WhatsAppWebhookEvent;
        Insert: Partial<WhatsAppWebhookEvent> & { field: string; payload: Json };
        Update: Partial<WhatsAppWebhookEvent>;
        Relationships: [];
      };
      ai_versions: {
        Row: AiVersion;
        Insert: Partial<AiVersion> & { ai_employee_id: string; version_number: number };
        Update: Partial<AiVersion>;
        Relationships: [];
      };
      agent_configs: {
        Row: AgentConfigRow;
        Insert: Partial<Omit<AgentConfigRow, "has_unpublished_changes">> & {
          ai_employee_id: string;
          business_id: string;
        };
        Update: Partial<Omit<AgentConfigRow, "has_unpublished_changes">>;
        Relationships: [];
      };
      training_items: {
        Row: TrainingItem;
        Insert: Partial<TrainingItem> & Pick<TrainingItem, "business_id" | "kind" | "content" | "source">;
        Update: Partial<TrainingItem>;
        Relationships: [];
      };
      training_suggestions: {
        Row: TrainingSuggestion;
        Insert: Partial<TrainingSuggestion> &
          Pick<
            TrainingSuggestion,
            "business_id" | "ai_employee_id" | "call_attempt_id" | "quote" | "problem" | "proposed_kind" | "proposed_content"
          >;
        Update: Partial<TrainingSuggestion>;
        Relationships: [];
      };
      agent_write_leases: {
        Row: { agent_id: string; holder: string; expires_at: string };
        Insert: { agent_id: string; holder: string; expires_at: string };
        Update: Partial<{ agent_id: string; holder: string; expires_at: string }>;
        Relationships: [];
      };
      studio_daily_uses: {
        Row: { business_id: string; day: string; kind: StudioUseKind; uses: number };
        Insert: { business_id: string; day: string; kind: StudioUseKind; uses?: number };
        Update: Partial<{ business_id: string; day: string; kind: StudioUseKind; uses: number }>;
        Relationships: [];
      };
      studio_test_phones: {
        Row: StudioTestPhone;
        Insert: Pick<StudioTestPhone, "user_id" | "business_id" | "phone"> & Partial<StudioTestPhone>;
        Update: Partial<StudioTestPhone>;
        Relationships: [];
      };
      studio_test_calls: {
        Row: StudioTestCall;
        Insert: Pick<StudioTestCall, "business_id" | "kind" | "phone" | "provider_call_id"> & Partial<StudioTestCall>;
        Update: Partial<StudioTestCall>;
        Relationships: [];
      };
      engine_heartbeats: {
        Row: EngineHeartbeat;
        Insert: Pick<EngineHeartbeat, "worker_id" | "agent_name"> & Partial<EngineHeartbeat>;
        Update: Partial<EngineHeartbeat>;
        Relationships: [];
      };
      studio_service_agents: {
        Row: { purpose: string; agent_id: string; created_at: string };
        Insert: { purpose: string; agent_id: string; created_at?: string };
        Update: Partial<{ purpose: string; agent_id: string; created_at: string }>;
        Relationships: [];
      };
      studio_transfer_numbers: {
        Row: StudioTransferNumber;
        Insert: Pick<StudioTransferNumber, "business_id" | "phone"> & Partial<StudioTransferNumber>;
        Update: Partial<StudioTransferNumber>;
        Relationships: [];
      };
      voices: {
        Row: VoiceRow;
        Insert: Pick<VoiceRow, "business_id" | "provider_voice_id" | "name" | "language" | "speaker_name" | "consent_statement"> & Partial<VoiceRow>;
        Update: Partial<VoiceRow>;
        Relationships: [];
      };
      pronunciations: {
        Row: PronunciationRow;
        Insert: Pick<PronunciationRow, "business_id" | "word" | "say_as"> & Partial<PronunciationRow>;
        Update: Partial<PronunciationRow>;
        Relationships: [];
      };
      pronunciation_dicts: {
        Row: PronunciationDictRow;
        Insert: Pick<PronunciationDictRow, "business_id" | "content_hash" | "provider_dict_id"> & Partial<PronunciationDictRow>;
        Update: Partial<PronunciationDictRow>;
        Relationships: [];
      };
      studio_phone_code_uses: {
        Row: { phone: string; day: string; uses: number };
        Insert: { phone: string; day: string; uses?: number };
        Update: Partial<{ phone: string; day: string; uses: number }>;
        Relationships: [];
      };
      // Phase 49 (src/lib/engine/watch.ts).
      engine_events: {
        Row: { id: number; kind: "moved_to_cartesia" | "alert_sent"; attempt_id: string | null; detail: string | null; created_at: string };
        Insert: { kind: "moved_to_cartesia" | "alert_sent"; attempt_id?: string | null; detail?: string | null; created_at?: string };
        Update: Partial<{ kind: "moved_to_cartesia" | "alert_sent"; attempt_id: string | null; detail: string | null; created_at: string }>;
        Relationships: [];
      };
      // Phase 51 (src/app/api/setup-request/route.ts).
      setup_requests: {
        Row: SetupRequest;
        Insert: Omit<SetupRequest, "id" | "status" | "created_at"> & Partial<Pick<SetupRequest, "id" | "status" | "created_at">>;
        Update: Partial<SetupRequest>;
        Relationships: [];
      };
      // Phase 52 (src/lib/numbers/).
      phone_numbers: {
        Row: PhoneNumber;
        Insert: Pick<PhoneNumber, "business_id" | "number" | "sip_address"> & Partial<PhoneNumber>;
        Update: Partial<PhoneNumber>;
        Relationships: [];
      };
      // Phase 57 (src/lib/numbers/kyc.ts).
      number_accounts: {
        Row: NumberAccount;
        Insert: Pick<NumberAccount, "business_id" | "vobiz_account" | "vobiz_token" | "business_type" | "email"> & Partial<NumberAccount>;
        Update: Partial<NumberAccount>;
        Relationships: [];
      };
      phone_number_lines: {
        Row: { call_id: string; phone_number_id: string; business_id: string; taken_at: string; released_at: string | null };
        Insert: { call_id: string; phone_number_id: string; business_id: string; taken_at?: string; released_at?: string | null };
        Update: Partial<{ call_id: string; phone_number_id: string; business_id: string; taken_at: string; released_at: string | null }>;
        Relationships: [];
      };
    };
    Views: {
      business_balances: {
        Row: { business_id: string; balance_paise: number };
        Relationships: [];
      };
    };
    Functions: {
      // Phase 43.
      settle_payment: {
        Args: { p_order_id: string; p_payment_id: string; p_method: string };
        Returns: Payment[];
      };
      take_agent_write_lease: {
        Args: { p_agent_id: string; p_holder: string; p_seconds: number };
        Returns: boolean;
      };
      take_studio_use: {
        Args: { p_business_id: string; p_kind: StudioUseKind; p_limit: number };
        Returns: boolean;
      };
      // Phase 40.
      take_phone_code: {
        Args: { p_phone: string; p_limit: number };
        Returns: boolean;
      };
      // Phase 59.
      claim_engine_move: {
        Args: { p_attempt_id: string };
        Returns: boolean;
      };
      note_engine_progress: {
        Args: { p_attempt_id: string; p_status: "ringing" | "live" };
        Returns: boolean;
      };
      try_cron_lease: {
        Args: { p_name: string; p_ttl_secs: number; p_holder: string };
        Returns: boolean;
      };
      release_cron_lease: {
        Args: { p_name: string; p_holder: string };
        Returns: undefined;
      };
      take_intake_slot: {
        Args: { p_phone_key: string; p_ip_key: string | null; p_phone_secs: number; p_ip_secs: number; p_ip_max: number };
        Returns: "phone" | "ip" | null;
      };
      // Phase 52.
      take_number_line: {
        Args: { p_business_id: string; p_employee_id: string | null; p_call_id: string; p_hold_minutes: number };
        Returns: NumberLineTake[];
      };
      check_transfer_code: {
        Args: { p_business_id: string; p_phone: string; p_hash: string };
        Returns: CodeCheck[];
      };
      check_test_phone_code: {
        Args: { p_user_id: string; p_hash: string };
        Returns: CodeCheck[];
      };
      match_knowledge_chunks: {
        Args: {
          query_embedding: number[] | string;
          match_threshold?: number;
          match_count?: number;
          filter_employee_id?: string;
          filter_business_id?: string;
        };
        Returns: Array<{
          id: string;
          document_id: string;
          content: string;
          metadata: Record<string, unknown>;
          similarity: number;
        }>;
      };
      // Phase 39.
      match_knowledge_chunks_768: {
        Args: {
          query_embedding: number[] | string;
          match_threshold?: number;
          match_count?: number;
          filter_employee_id?: string | null;
          filter_business_id?: string | null;
        };
        Returns: Array<{
          id: string;
          document_id: string;
          content: string;
          metadata: Record<string, unknown>;
          similarity: number;
        }>;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
