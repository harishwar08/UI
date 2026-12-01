"use client";

import { Fragment } from "react";

import { CopyButton } from "../settings/parts";

// JSON keys, strings and punctuation, coloured like the reference's snippet.
const TOKEN = /("(?:[^"\\]|\\.)*")(\s*:)?|([{}[\],])/g;

function highlight(line: string) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const match of line.matchAll(TOKEN)) {
    const at = match.index ?? 0;
    if (at > last) parts.push(line.slice(last, at));
    if (match[1]) {
      parts.push(
        <span key={at} className={match[2] ? "text-rf-brand" : "text-rf-good"}>
          {match[1]}
        </span>,
      );
      if (match[2]) parts.push(match[2]);
    } else {
      parts.push(
        <span key={at} className="text-rf-muted">
          {match[3]}
        </span>,
      );
    }
    last = at + match[0].length;
  }
  if (last < line.length) parts.push(line.slice(last));
  return parts;
}

/** A file-named code card with a copy button, as the reference's mcp.json. */
export function CodeBlock({ filename, code }: { filename: string; code: string }) {
  return (
    <div className="overflow-hidden rounded-xl border border-rf-line">
      <div className="flex items-center justify-between border-b border-rf-line px-3.5 py-2">
        <span className="text-[0.75rem] text-rf-muted">{filename}</span>
        <CopyButton value={code} label={`Copy ${filename}`} />
      </div>
      <pre className="rf-scroll overflow-x-auto px-4 py-3.5 font-mono text-[0.7813rem] leading-[1.75] text-rf-ink">
        {code.split("\n").map((line, i) => (
          <Fragment key={i}>
            {highlight(line)}
            {"\n"}
          </Fragment>
        ))}
      </pre>
    </div>
  );
}
