'use client';

import { useEffect, useState } from "react";
import { Clock4, ScrollText, X } from "lucide-react";

import { DecisionBadge } from "@/components/decision-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AUDIT_SELECTION_PARAM,
  applyAuditSelectionToUrl,
  createAuditSelectionLoader,
  parseAuditSelection,
  type AuditSelectionState,
} from "@/lib/audit/selection";
import { formatAuditTimestamp } from "@/lib/utils/format";
import type { AuditEntry } from "@/lib/types/domain";

async function fetchAuditEntry(entryId: string): Promise<AuditEntry | null> {
  const response = await fetch(`/api/audit/${encodeURIComponent(entryId)}`, {
    cache: "no-store",
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error("Failed to load audit entry.");
  }

  const payload = (await response.json()) as { entry?: AuditEntry };
  return payload.entry ?? null;
}

function SelectedEntryPanel({
  selection,
  onClose,
}: {
  selection: AuditSelectionState;
  onClose: () => void;
}) {
  if (selection.status === "idle") {
    return null;
  }

  if (selection.status === "loading") {
    return (
      <Card data-testid="audit-selection-loading">
        <CardContent className="py-6 text-sm text-[hsl(var(--muted-foreground))]">
          Loading decision…
        </CardContent>
      </Card>
    );
  }

  if (selection.status === "missing") {
    // Missing and inaccessible records share this state on purpose: the UI must
    // not tell a caller whether an id exists under another account.
    return (
      <Card data-testid="audit-selection-unavailable">
        <CardContent className="flex items-center justify-between gap-4 py-6 text-sm text-[hsl(var(--muted-foreground))]">
          <span>This decision is no longer available.</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[hsl(var(--border))] px-3 py-1 text-xs text-white"
          >
            Close
          </button>
        </CardContent>
      </Card>
    );
  }

  const { entry } = selection;
  const timeInfo = formatAuditTimestamp(entry.timestamp);

  return (
    <Card data-testid="audit-selection-detail">
      <CardHeader className="flex-row items-start justify-between gap-4">
        <div className="min-w-0">
          <CardDescription>Selected decision</CardDescription>
          <CardTitle className="break-words">{entry.action.name}</CardTitle>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close selected decision"
          className="rounded-md border border-[hsl(var(--border))] p-1 text-[hsl(var(--muted-foreground))]"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </CardHeader>
      <CardContent className="space-y-3 text-sm text-[hsl(var(--muted-foreground))]">
        <div className="flex flex-wrap items-center gap-3">
          <DecisionBadge decision={entry.decision} />
          {timeInfo.isValid && timeInfo.dateTime ? (
            <time dateTime={timeInfo.dateTime}>{timeInfo.formatted}</time>
          ) : (
            <time>{timeInfo.formatted}</time>
          )}
          <span>{entry.action.amountXLM} XLM</span>
        </div>
        <p className="rounded-lg bg-[hsl(var(--muted)/0.35)] px-3 py-2 break-words">
          {entry.explanation}
        </p>
        <p className="inline-flex items-center gap-1 text-xs break-all">
          <ScrollText aria-hidden="true" className="h-3 w-3 shrink-0" /> {entry.id}
        </p>
      </CardContent>
    </Card>
  );
}

export function ActivityTimeline({
  entries = [],
  compact = false,
}: {
  entries?: AuditEntry[];
  compact?: boolean;
}) {
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [selection, setSelection] = useState<AuditSelectionState>({ status: "idle" });

  // The URL is the source of truth, so direct links and back/forward both land
  // on the same selection without keeping a second copy of the history.
  useEffect(() => {
    if (compact) {
      return;
    }

    const syncFromLocation = () => {
      setSelectedEntryId(parseAuditSelection(window.location.search));
    };

    syncFromLocation();
    window.addEventListener("popstate", syncFromLocation);

    return () => {
      window.removeEventListener("popstate", syncFromLocation);
    };
  }, [compact]);

  useEffect(() => {
    if (compact || !selectedEntryId) {
      return;
    }

    const loader = createAuditSelectionLoader(fetchAuditEntry);
    let active = true;

    void loader.load(selectedEntryId).then((result) => {
      if (!active || result.stale) {
        return;
      }

      setSelection(result.state);
    });

    return () => {
      active = false;
      loader.cancel();
    };
  }, [compact, selectedEntryId]);

  // A selection change is visible immediately as "loading"; the effect above
  // only ever settles the state asynchronously, so no effect writes state in
  // the same render pass it was registered in.
  const activeSelection: AuditSelectionState =
    compact || selectedEntryId === null
      ? { status: "idle" }
      : selection.status !== "idle" && selection.entryId === selectedEntryId
        ? selection
        : { status: "loading", entryId: selectedEntryId };

  function selectEntry(entryId: string | null) {
    const url = applyAuditSelectionToUrl(window.location.href, entryId);
    window.history.pushState({ [AUDIT_SELECTION_PARAM]: entryId }, "", url);
    setSelectedEntryId(entryId);
  }

  if (!entries || entries.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-[hsl(var(--muted-foreground))]">
          No audit entries yet. Run an evaluation in the Console to populate this timeline.
        </CardContent>
      </Card>
    );
  }

  const visible = compact ? entries.slice(0, 5) : entries;

  return (
    <div className="space-y-3">
      {!compact ? (
        <SelectedEntryPanel selection={activeSelection} onClose={() => selectEntry(null)} />
      ) : null}
      <div className="relative space-y-3">
        {!compact ? (
          <div className="absolute bottom-0 left-[7px] top-0 hidden w-px bg-[hsl(var(--border))] md:block" />
        ) : null}
        {visible.map((entry) => {
          const timeInfo = formatAuditTimestamp(entry.timestamp);
          const isSelected = !compact && selectedEntryId === entry.id;

          return (
            <div
              key={entry.id}
              data-testid={`audit-entry-${entry.id}`}
              className={`relative surface rounded-xl p-4 transition hover:border-[hsl(var(--accent)/0.15)] ${
                compact ? "" : "md:ml-5"
              } ${isSelected ? "border-[hsl(var(--accent)/0.5)]" : ""}`}
            >
              {!compact ? (
                <div className="absolute -left-[3px] top-6 hidden h-2 w-2 rounded-full border border-[hsl(var(--accent)/0.5)] bg-[hsl(var(--accent)/0.3)] md:block" />
              ) : null}
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1">
                  <p className="font-medium break-words">{entry.action.name}</p>
                  <p className="mt-0.5 text-xs text-[hsl(var(--muted-foreground))]">
                    {timeInfo.isValid && timeInfo.dateTime ? (
                      <time dateTime={timeInfo.dateTime}>{timeInfo.formatted}</time>
                    ) : (
                      <time>{timeInfo.formatted}</time>
                    )}{" "}
                    · {entry.action.amountXLM} XLM
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2 sm:block">
                  <DecisionBadge decision={entry.decision} />
                </div>
              </div>
              {!compact ? (
                <div className="mt-3 space-y-2 text-sm text-[hsl(var(--muted-foreground))]">
                  <p className="rounded-lg bg-[hsl(var(--muted)/0.35)] px-3 py-2 break-words">
                    {entry.explanation}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="inline-flex items-center gap-1 text-xs break-all">
                      <ScrollText aria-hidden="true" className="h-3 w-3 shrink-0" /> {entry.id}
                    </p>
                    <button
                      type="button"
                      onClick={() => selectEntry(entry.id)}
                      aria-pressed={isSelected}
                      data-testid={`audit-entry-select-${entry.id}`}
                      className="rounded-md border border-[hsl(var(--border))] px-3 py-1 text-xs text-white"
                    >
                      View decision
                    </button>
                  </div>
                </div>
              ) : (
                <p className="mt-2 truncate text-xs text-[hsl(var(--muted-foreground))]">
                  {entry.explanation}
                </p>
              )}
              {!compact ? (
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  <div className="rounded-lg bg-[hsl(var(--muted)/0.35)] px-3 py-2 text-xs">
                    <p className="mb-0.5 uppercase tracking-wider text-[hsl(var(--accent))]">Tool</p>
                    <p className="truncate" title={entry.action.name}>
                      {entry.action.name}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[hsl(var(--muted)/0.35)] px-3 py-2 text-xs">
                    <p className="mb-0.5 uppercase tracking-wider text-[hsl(var(--accent))]">Amount</p>
                    {entry.action.amountXLM} XLM
                  </div>
                  <div className="rounded-lg bg-[hsl(var(--muted)/0.35)] px-3 py-2 text-xs">
                    <p className="mb-0.5 inline-flex items-center gap-1 uppercase tracking-wider text-[hsl(var(--accent))]">
                      <Clock4 aria-hidden="true" className="h-3 w-3" /> Time
                    </p>
                    {timeInfo.isValid && timeInfo.dateTime ? (
                      <time dateTime={timeInfo.dateTime}>{timeInfo.timeOnly}</time>
                    ) : (
                      <time>{timeInfo.timeOnly}</time>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
