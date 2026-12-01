"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Cloudflare Turnstile in the browser, for the forms bots would abuse: sign-up, login, password
 * reset, the setup request and demo calls. It runs unseen and shows a box only when Cloudflare
 * wants the visitor to tick it. Off (no widget, no token) when NEXT_PUBLIC_TURNSTILE_SITE_KEY
 * isn't set. The server side is src/lib/turnstile.ts and Supabase's [auth.captcha].
 */

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? "";
const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const WAIT_MS = 15_000;

type TurnstileApi = {
  render(el: HTMLElement, options: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let script: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  script ??= new Promise<TurnstileApi>((resolve, reject) => {
    const tag = document.createElement("script");
    tag.src = SCRIPT_URL;
    tag.async = true;
    tag.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("Turnstile didn't load")));
    tag.onerror = () => {
      script = null;
      tag.remove();
      reject(new Error("Turnstile didn't load"));
    };
    document.head.appendChild(tag);
  });
  return script;
}

/**
 * `widget` goes inside the form; `getToken()` before sending (undefined when Turnstile is off, null
 * when no pass came in time); `reset()` after every send, since a token works only once.
 */
export function useTurnstile(action: string) {
  const holder = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const token = useRef<string | null>(null);
  const waiting = useRef<((value: string | null) => void)[]>([]);

  const settle = (value: string | null) => {
    const resolvers = waiting.current;
    waiting.current = [];
    resolvers.forEach((resolve) => resolve(value));
  };

  useEffect(() => {
    if (!SITE_KEY) return;
    let gone = false;
    loadTurnstile()
      .then((api) => {
        if (gone || !holder.current) return;
        widgetId.current = api.render(holder.current, {
          sitekey: SITE_KEY,
          action,
          appearance: "interaction-only",
          callback: (value: string) => {
            token.current = value;
            settle(value);
          },
          "expired-callback": () => {
            token.current = null;
          },
          "error-callback": () => {
            token.current = null;
          },
        });
      })
      .catch(() => settle(null));
    return () => {
      gone = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [action]);

  const getToken = useCallback((): Promise<string | null | undefined> => {
    if (!SITE_KEY) return Promise.resolve(undefined);
    if (token.current) return Promise.resolve(token.current);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        waiting.current = waiting.current.filter((r) => r !== done);
        resolve(null);
      }, WAIT_MS);
      const done = (value: string | null) => {
        clearTimeout(timer);
        resolve(value);
      };
      waiting.current.push(done);
    });
  }, []);

  const reset = useCallback(() => {
    token.current = null;
    if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
  }, []);

  const widget = SITE_KEY ? <div ref={holder} className="flex justify-center empty:hidden" /> : null;
  return { widget, getToken, reset };
}

export const NO_TURNSTILE_TOKEN = "We're still checking that you're a person. Wait a moment, tick the box if one shows, and try again.";
