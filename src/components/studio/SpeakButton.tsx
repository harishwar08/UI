"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { SmallButton } from "@/components/studio/fields";
import type { StudioLanguage } from "@/lib/studio/agent-config";

type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  onresult: ((event: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

const LOCALES: Record<StudioLanguage, string> = {
  te: "te-IN",
  hi: "hi-IN",
  en: "en-IN",
  ta: "ta-IN",
  kn: "kn-IN",
  ml: "ml-IN",
  mr: "mr-IN",
  bn: "bn-IN",
  gu: "gu-IN",
};

function recognitionClass(): (new () => Recognition) | null {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const noSubscribe = () => () => {};

/**
 * Dictation through the browser's own speech recognition, as the knowledge base's voice notes
 * do. Each finished sentence goes to `onText`. Hidden in browsers that have none.
 */
export function SpeakButton({ language, onText }: { language: StudioLanguage; onText: (text: string) => void }) {
  const supported = useSyncExternalStore(noSubscribe, () => recognitionClass() !== null, () => false);
  const [listening, setListening] = useState(false);
  const recognition = useRef<Recognition | null>(null);

  useEffect(() => () => recognition.current?.stop(), []);

  function start() {
    const Recognition = recognitionClass();
    if (!Recognition) return;
    const r = new Recognition();
    r.lang = LOCALES[language];
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (event) => {
      let text = "";
      for (let i = event.resultIndex; i < event.results.length; i++) if (event.results[i].isFinal) text += event.results[i][0].transcript;
      if (text.trim()) onText(text.trim());
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    recognition.current = r;
    r.start();
    setListening(true);
  }

  if (!supported) return null;
  return (
    <SmallButton onClick={listening ? () => recognition.current?.stop() : start} label={listening ? "Stop listening" : "Speak instead of typing"}>
      {listening ? "● Stop" : "Speak"}
    </SmallButton>
  );
}
