"use client";

import clsx from "clsx";
import { Globe, Loader2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, ErrorText, inputClass } from "@/components/ui";
import { api } from "@/lib/api";

export interface ImportStatus {
  status: "none" | "running" | "done" | "failed";
  url: string;
  pages: number;
  created: number;
  updated: number;
  error: string;
}

const POLL_MS = 2000;

/** Reads the pages under a web address into articles, in the background, and shows how it goes. */
export function WebsiteImport({ base, open, onClose, onArticles }: { base: string; open: boolean; onClose: () => void; onArticles: () => void }) {
  const path = `${base}/import`;
  const [state, setState] = useState<ImportStatus | null>(null);
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const saved = useRef(0);

  const check = useCallback(async () => {
    const next = await api<ImportStatus>(path);
    setState(next);
    // New or refreshed articles: show them as they arrive.
    const count = next.created + next.updated;
    if (count !== saved.current) {
      saved.current = count;
      onArticles();
    }
    return next;
  }, [path, onArticles]);

  const running = state?.status === "running";
  // Polls while an import runs, and once when the panel opens.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    async function poll() {
      const next = await check().catch(() => null);
      if (!stopped && next?.status === "running") timer = setTimeout(poll, POLL_MS);
    }
    if (open || running) poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [open, running, check]);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      saved.current = 0;
      setState(await api<ImportStatus>(path, { method: "POST", body: { url } }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!open && !running) return null;
  const where = state?.url.replace(/^https?:\/\//, "");

  return (
    <div className="mx-8 mt-6 space-y-3 rounded-lg border bg-surface p-4 shadow-sm">
      <div className="flex items-start gap-3">
        <Globe size={18} className="mt-0.5 text-primary-text" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">Import from your website</p>
          <p className="text-sm text-muted-foreground">
            We read the pages under the address you give, up to 100, and add each one as an article. Import again later to pick up changes; an article you edit
            here keeps your words.
          </p>
        </div>
        {!running && (
          <button aria-label="Close" className="text-muted-foreground hover:text-foreground" onClick={onClose}>
            <X size={16} />
          </button>
        )}
      </div>

      {running ? (
        <p className="flex items-center gap-2 text-sm">
          <Loader2 size={15} className="animate-spin text-primary-text" />
          Reading {where}… {state.pages} {state.pages === 1 ? "page" : "pages"} so far.
        </p>
      ) : (
        <form onSubmit={start} className="flex gap-2">
          <input
            aria-label="Website address"
            className={clsx(inputClass, "flex-1")}
            placeholder="https://example.com/help"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <Button type="submit" disabled={busy || !url.trim()}>
            Import
          </Button>
        </form>
      )}

      {state?.status === "done" && (
        <p className="text-sm text-success">
          Read {state.pages} {state.pages === 1 ? "page" : "pages"} from {where}: {state.created} new {state.created === 1 ? "article" : "articles"}, {state.updated}{" "}
          updated.
        </p>
      )}
      {state?.status === "failed" && <ErrorText>{state.error}</ErrorText>}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}
