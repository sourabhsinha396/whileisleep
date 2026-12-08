"use client";

import clsx from "clsx";
import { MessageSquareText, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useCallback, useState } from "react";
import { ChatText } from "@/components/chat-message";
import { Button, EmptyState, ErrorText, Field, inputClass, PageHeader } from "@/components/ui";
import { useWorkspace } from "@/components/workspace-context";
import { api, type SavedReply } from "@/lib/api";
import { usePoll } from "@/lib/use-poll";

type Draft = Omit<SavedReply, "id"> & { id?: number };

const EMPTY: Draft = { shortcut: "", body: "" };

/** What a shortcut may be: lowercase letters, digits and dashes (the server checks too). */
function cleanShortcut(value: string) {
  return value
    .toLowerCase()
    .replace(/^\/+/, "")
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .slice(0, 32);
}

export default function SavedRepliesPage() {
  const { workspace } = useWorkspace();
  const base = `/workspaces/${workspace.id}/saved-replies`;
  const { data, reload } = usePoll(useCallback(() => api<SavedReply[]>(base), [base]), 60000);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [query, setQuery] = useState("");
  const replies = data ?? [];
  const q = query.trim().toLowerCase();
  const shown = q ? replies.filter((r) => r.shortcut.includes(q) || r.body.toLowerCase().includes(q)) : replies;

  async function remove(reply: SavedReply) {
    if (!window.confirm(`Delete the saved reply /${reply.shortcut}?`)) return;
    await api(`${base}/${reply.id}`, { method: "DELETE" });
    if (draft?.id === reply.id) setDraft(null);
    reload();
  }

  return (
    <>
      <PageHeader title="Saved replies" description="Answers your team sends often, ready to drop into any chat by typing / in the reply box.">
        <Button onClick={() => setDraft(EMPTY)} disabled={draft !== null && !draft.id}>
          <Plus size={16} /> New reply
        </Button>
      </PageHeader>
      <div className="mx-auto max-w-3xl space-y-4 p-8">
        {draft && !draft.id && <Editor draft={draft} base={base} onChange={setDraft} onDone={() => (setDraft(null), reload())} />}

        {data && replies.length === 0 && !draft && (
          <EmptyState icon={MessageSquareText} title="No saved replies yet">
            <p>Save the answers you type again and again: your refund policy, how to reset a password, where to find an invoice.</p>
            <SlashHint />
            <Button className="mt-4" onClick={() => setDraft(EMPTY)}>
              <Plus size={16} /> Create your first reply
            </Button>
          </EmptyState>
        )}

        {replies.length > 0 && (
          <>
            {replies.length > 5 && (
              <label className="relative block">
                <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground" />
                <input
                  aria-label="Search saved replies"
                  placeholder="Search saved replies…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className={clsx(inputClass, "pl-9")}
                />
              </label>
            )}
            <ul className="divide-y overflow-hidden rounded-xl border bg-surface shadow-sm">
              {shown.length === 0 && <li className="px-5 py-6 text-center text-sm text-muted-foreground">No saved reply matches “{query}”.</li>}
              {shown.map((reply) =>
                draft?.id === reply.id ? (
                  <li key={reply.id} className="p-3">
                    <Editor draft={draft} base={base} onChange={setDraft} onDone={() => (setDraft(null), reload())} onDelete={() => remove(reply)} />
                  </li>
                ) : (
                  <li key={reply.id} className="group flex items-start gap-4 px-5 py-4 transition-colors hover:bg-muted/40">
                    <span className="mt-0.5 shrink-0 rounded-md bg-primary-soft px-2 py-0.5 font-mono text-xs font-semibold text-primary-text">/{reply.shortcut}</span>
                    <div className="line-clamp-3 min-w-0 flex-1 text-sm text-muted-foreground">
                      <ChatText text={reply.body} />
                    </div>
                    <div className="flex shrink-0 gap-1 opacity-60 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      <IconButton label={`Edit /${reply.shortcut}`} onClick={() => setDraft(reply)}>
                        <Pencil size={15} />
                      </IconButton>
                      <IconButton label={`Delete /${reply.shortcut}`} danger onClick={() => remove(reply)}>
                        <Trash2 size={15} />
                      </IconButton>
                    </div>
                  </li>
                ),
              )}
            </ul>
            <p className="text-center text-xs text-muted-foreground">
              In the inbox, type <kbd className="rounded border bg-surface px-1 font-mono">/</kbd> then a shortcut. Your whole team shares these.
            </p>
          </>
        )}
      </div>
    </>
  );
}

function Editor({ draft, base, onChange, onDone, onDelete }: { draft: Draft; base: string; onChange: (d: Draft) => void; onDone: () => void; onDelete?: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = draft.shortcut.length > 0 && draft.body.trim().length > 0 && !busy;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError("");
    try {
      const body = { shortcut: draft.shortcut, body: draft.body };
      await api(draft.id ? `${base}/${draft.id}` : base, { method: draft.id ? "PUT" : "POST", body });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="rounded-xl border border-primary/30 bg-primary-soft/30 p-5 shadow-sm">
      <div className="grid gap-5 md:grid-cols-[1fr_15rem]">
        <div className="space-y-4">
          <Field label="Shortcut" hint="What you type after the /. Letters, numbers and dashes.">
            <div className="flex items-center rounded-md border bg-surface focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30">
              <span className="pl-3 font-mono text-sm text-muted-foreground">/</span>
              <input
                autoFocus
                aria-label="Shortcut"
                className="w-full bg-transparent py-2 pr-3 pl-0.5 font-mono text-sm outline-none"
                placeholder="refund"
                value={draft.shortcut}
                onChange={(e) => onChange({ ...draft, shortcut: cleanShortcut(e.target.value) })}
              />
            </div>
          </Field>
          <Field label="Reply" hint={<>**bold**, *italic*, [a link](https://…) and lists with - work. You can edit it before sending.</>}>
            <textarea
              aria-label="Reply"
              className={clsx(inputClass, "min-h-36")}
              placeholder={"If you don't pass, we refund 90% of the test engine price within 60 days.\n\nEmail us a screenshot of your score report and we'll take it from there."}
              value={draft.body}
              maxLength={5000}
              onChange={(e) => onChange({ ...draft, body: e.target.value })}
            />
          </Field>
        </div>
        <div>
          <p className="mb-1.5 text-sm font-medium">Preview</p>
          <div className="rounded-xl border bg-muted/40 p-3">
            {draft.body.trim() ? (
              <div className="ml-auto w-fit max-w-full rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm leading-relaxed text-primary-foreground shadow-sm">
                <ChatText text={draft.body} />
              </div>
            ) : (
              <p className="py-6 text-center text-xs text-muted-foreground">Your reply shows here as the visitor will see it.</p>
            )}
          </div>
        </div>
      </div>
      <ErrorText>{error}</ErrorText>
      <div className="mt-4 flex gap-2">
        <Button type="submit" disabled={!ready}>
          {draft.id ? "Save changes" : "Save reply"}
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        {onDelete && (
          <Button type="button" variant="danger" className="ml-auto" onClick={onDelete}>
            Delete
          </Button>
        )}
      </div>
    </form>
  );
}

function IconButton({ label, danger, children, ...props }: { label: string; danger?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={clsx("grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted", danger ? "hover:text-danger" : "hover:text-foreground")}
      {...props}
    >
      {children}
    </button>
  );
}

/** How it looks in the reply box: a / and the menu above it. */
function SlashHint() {
  return (
    <div aria-hidden className="mx-auto mt-5 w-72 text-left">
      <div className="rounded-lg border bg-surface p-1.5 shadow-md">
        <div className="flex items-baseline gap-2 rounded-md bg-primary-soft px-2 py-1.5">
          <span className="font-mono text-[11px] font-semibold text-primary-text">/refund</span>
          <span className="truncate text-xs text-muted-foreground">We refund 90% if you don&apos;t pass…</span>
        </div>
        <div className="flex items-baseline gap-2 px-2 py-1.5">
          <span className="font-mono text-[11px] font-semibold">/reset-password</span>
          <span className="truncate text-xs text-muted-foreground">Open the login page and…</span>
        </div>
      </div>
      <div className="mt-2 rounded-lg border bg-surface px-3 py-2 font-mono text-xs shadow-sm">
        /ref<span className="ml-px inline-block h-3.5 w-px translate-y-0.5 animate-pulse bg-foreground" />
      </div>
    </div>
  );
}
