"use client";

import { FileText, Upload, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useRef, useState } from "react";

import { Button } from "../ui/Button";
import { cn } from "../ui/cn";

export const ACCEPT = ".pdf,.doc,.docx,.ppt,.pptx,.txt,.md,.html,.htm,.csv,.xls,.xlsx,.json";

function size(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** The dashed upload box: an upload tile, the accepted types, and "Browse files"; picks list under it. */
export function Dropzone({ files, onChange }: { files: File[]; onChange: (files: File[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const add = (list: FileList | null) => list && onChange([...files, ...Array.from(list).filter((f) => !files.some((x) => x.name === f.name && x.size === f.size))]);

  return (
    <div className="space-y-2">
      <div
        role="button"
        tabIndex={0}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          add(e.dataTransfer.files);
        }}
        className={cn(
          "flex cursor-pointer items-center gap-4 rounded-2xl border border-dashed px-5 py-6 transition-colors duration-150",
          over ? "border-rf-brand bg-rf-brand-softer" : "border-rf-line-strong bg-rf-panel hover:bg-rf-tile",
        )}
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-rf-tile text-rf-ink-2">
          <Upload className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[0.8438rem] font-medium">Click or drop files to upload</p>
          <p className="text-[0.7813rem] text-rf-muted">PDF, Word, PowerPoint, text, Markdown, HTML, CSV, Excel, or JSON</p>
        </div>
        <Button
          size="lg"
          onClick={(e) => {
            e.stopPropagation();
            input.current?.click();
          }}
        >
          Browse files
        </Button>
        <input ref={input} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => (add(e.target.files), (e.target.value = ""))} />
      </div>
      <AnimatePresence initial={false}>
        {files.map((f) => (
          <motion.div key={`${f.name}-${f.size}`} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <div className="flex items-center gap-2.5 rounded-xl border border-rf-line px-3 py-2">
              <FileText className="size-4 text-rf-muted" />
              <span className="min-w-0 flex-1 truncate text-[0.7813rem]">{f.name}</span>
              <span className="text-[0.7188rem] text-rf-subtle">{size(f.size)}</span>
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => onChange(files.filter((x) => x !== f))} className="grid size-6 place-items-center rounded-full text-rf-muted hover:bg-rf-pill hover:text-rf-ink">
                <X className="size-3" />
              </button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
