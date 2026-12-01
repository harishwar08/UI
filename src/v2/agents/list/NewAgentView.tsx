"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { TEMPLATES } from "../../data/templates";
import { createAgent, draftFromTemplate, freshAgentName } from "./createAgent";

/** /dashboard/agents/new?template=…&ai=1: makes the agent, then opens it in the editor. */
export function NewAgentView({ templateId, withAi }: { templateId: string | null; withAi: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const template = TEMPLATES.find((t) => t.id === templateId) ?? null;
    void (async () => {
      const result = await createAgent(template?.name ?? freshAgentName(), template ? draftFromTemplate(template) : {});
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const prompt = template ? `Customise the ${template.name} template for my business.` : null;
      const query = withAi && prompt ? `?ai=1&q=${encodeURIComponent(prompt)}` : "";
      router.replace(`/dashboard/agents/${result.id}${query}`);
    })();
  }, [router, templateId, withAi]);

  return (
    <div className="flex h-full min-h-[60vh] flex-col items-center justify-center gap-3 text-[0.8438rem] text-rf-muted">
      {error ? (
        <>
          <p className="text-rf-bad">{error}</p>
          <Link href="/dashboard/agents" className="text-rf-ink underline underline-offset-2">
            Back to agents
          </Link>
        </>
      ) : (
        <>
          <Loader2 className="size-5 animate-spin" />
          <p>Creating your agent…</p>
        </>
      )}
    </div>
  );
}
