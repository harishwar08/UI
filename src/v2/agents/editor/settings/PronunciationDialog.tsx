"use client";

import { FileJson, Upload, X } from "lucide-react";
import { useRef, useState } from "react";

import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";

const MAX_BYTES = 5 * 1024 * 1024;
const SAMPLE = JSON.stringify({ RepeatFree: "repeat free", EMI: "ee em eye", "Sri Mobile": "shree mobile" }, null, 2);

/** "Upload pronunciation dictionary": a JSON file of words and how to say them, up to 5 MB. */
export function PronunciationDialog({ open, onClose, onUpload }: { open: boolean; onClose: () => void; onUpload: (fileName: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [over, setOver] = useState(false);

  const take = (f: File | undefined) => {
    setError("");
    if (!f) return;
    if (!f.name.toLowerCase().endsWith(".json")) return setError("Pick a JSON file.");
    if (f.size > MAX_BYTES) return setError("The file is over 5 MB.");
    setFile(f);
  };

  const upload = async () => {
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return setError("The file should map each word to how it's said.");
      onUpload(file.name);
    } catch {
      setError("That file isn't valid JSON.");
    }
  };

  const sampleHref = `data:application/json;charset=utf-8,${encodeURIComponent(SAMPLE)}`;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Upload pronunciation dictionary"
      width="max-w-[32rem]"
      footer={
        <>
          <Button variant="secondary" size="lg" onClick={onClose}>
            Cancel
          </Button>
          <Button size="lg" disabled={!file} onClick={upload}>
            Upload
          </Button>
        </>
      }
    >
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files[0]);
        }}
        onClick={() => input.current?.click()}
        className={`flex cursor-pointer items-center gap-4 rounded-2xl border border-dashed px-5 py-6 transition-colors ${over ? "border-rf-brand bg-rf-brand-softer" : "border-rf-line-strong hover:bg-rf-tile"}`}
      >
        <span className="flex size-10 items-center justify-center rounded-xl bg-rf-pill">
          {file ? <FileJson className="size-[1.125rem]" /> : <Upload className="size-[1.125rem]" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.875rem]">{file ? file.name : "Drag & drop or click to upload"}</p>
          <p className="text-[0.8125rem] text-rf-ink-2">JSON file · up to 5 MB</p>
        </div>
        {file ? (
          <Button variant="ghost" size="sm" onClick={(e) => (e.stopPropagation(), setFile(null))} icon={<X className="size-3.5" />}>
            Remove
          </Button>
        ) : (
          <Button size="lg">Upload File</Button>
        )}
        <input ref={input} type="file" accept="application/json,.json" hidden onChange={(e) => take(e.target.files?.[0])} />
      </div>
      {error && <p className="mt-2 text-[0.7813rem] text-rf-bad">{error}</p>}
      <p className="mt-3 text-[0.8125rem] text-rf-ink-2">
        Not sure about the format?{" "}
        <a href={sampleHref} download="pronunciations-sample.json" className="text-rf-muted underline underline-offset-2 hover:text-rf-ink">
          Download sample file
        </a>
      </p>
    </Dialog>
  );
}
