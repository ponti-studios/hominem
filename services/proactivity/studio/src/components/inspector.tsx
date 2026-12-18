import { useEffect, useRef, useState } from 'react';

import {
  evidenceName,
  formatDateShort,
  formatFactValue,
  formatRelative,
  formatTime,
  friendlyDefer,
  humanizeKey,
  isSensitiveKey,
  kindLabel,
  matchTarget,
  IconCheck,
  IconClose,
  IconMail,
  IconRefresh,
} from '../format';
import type { Evidence, StudioEvent, StudioResult } from '../types';

export type InspectTab = 'decision' | 'evidence' | 'email';

type InspectorProps = {
  result: StudioResult;
  event: StudioEvent;
  actioned: boolean;
  rerunning: boolean;
  initialTab: InspectTab;
  onClose: () => void;
  onRerun: () => void;
  onAccept: () => void;
  onSnooze: () => void;
  onResume: () => void;
};

const TABS: InspectTab[] = ['decision', 'evidence', 'email'];
const TAB_LABELS: Record<InspectTab, string> = {
  decision: 'Decision',
  evidence: 'Evidence',
  email: 'Email',
};

export function Inspector({
  result,
  event,
  actioned,
  rerunning,
  initialTab,
  onClose,
  onRerun,
  onAccept,
  onSnooze,
  onResume,
}: InspectorProps) {
  const [tab, setTab] = useState<InspectTab>(initialTab);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    closeRef.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
      if (dialog.open) dialog.close();
    };
  }, []);

  const target = matchTarget(result.decision.kind, result.expected);

  return (
    <dialog
      ref={dialogRef}
      className="sheet dialog-sheet"
      aria-labelledby="sheet-title"
      closedby="any"
      onCancel={(cancelEvent) => {
        cancelEvent.preventDefault();
        onClose();
      }}
    >
      <SheetHeader result={result} event={event} closeRef={closeRef} onClose={onClose} />
      <InspectTabs tab={tab} onChange={setTab} />
      <div className="sheet-body">
        {tab === 'decision' ? <DecisionPanel result={result} target={target} /> : null}
        {tab === 'evidence' ? <EvidencePanel result={result} event={event} /> : null}
        {tab === 'email' ? <EmailPanel result={result} /> : null}
      </div>
      <InspectorFooter
        result={result}
        actioned={actioned}
        rerunning={rerunning}
        onRerun={onRerun}
        onAccept={onAccept}
        onSnooze={onSnooze}
        onResume={onResume}
      />
    </dialog>
  );
}

function SheetHeader({
  result,
  event,
  closeRef,
  onClose,
}: {
  result: StudioResult;
  event: StudioEvent;
  closeRef: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  return (
    <header className="sheet-head">
      <div className="sheet-heading">
        <div className="sheet-eyebrow">
          <span className={`kind-badge kind-${result.decision.kind}`}>
            {kindLabel[result.decision.kind]}
          </span>
          <span>{formatTime(event.at)}</span>
          <span className="separator">/</span>
          <span>{event.sourceLabel}</span>
          {event.injected ? <span className="mini-tag whatif">What if</span> : null}
        </div>
        <h2 id="sheet-title">{result.goalTitle}</h2>
        <p className="sheet-event">{event.title}</p>
      </div>
      <button
        ref={closeRef}
        type="button"
        className="icon-button"
        onClick={onClose}
        aria-label="Close details"
      >
        <IconClose />
      </button>
    </header>
  );
}

function InspectTabs({ tab, onChange }: { tab: InspectTab; onChange: (tab: InspectTab) => void }) {
  return (
    <div className="tabs" role="tablist" aria-label="Decision details">
      {TABS.map((name) => (
        <button
          key={name}
          type="button"
          role="tab"
          id={`tab-${name}`}
          aria-selected={tab === name}
          aria-controls={`panel-${name}`}
          onClick={() => onChange(name)}
        >
          {TAB_LABELS[name]}
        </button>
      ))}
    </div>
  );
}

function DecisionPanel({
  result,
  target,
}: {
  result: StudioResult;
  target: ReturnType<typeof matchTarget>;
}) {
  return (
    <div role="tabpanel" id="panel-decision" aria-labelledby="tab-decision">
      {result.decision.kind === 'propose' ? (
        <p className="decision-summary">{result.decision.summary}</p>
      ) : null}
      <ReasonSection result={result} />
      <NextStepSection result={result} />
      <DeferSection result={result} />
      <CitedEvidence result={result} />
      <TargetNote result={result} target={target} />
      <RunSection result={result} />
    </div>
  );
}

function ReasonSection({ result }: { result: StudioResult }) {
  return (
    <section className="sheet-section">
      <p className="sheet-label">Why</p>
      <p className="sheet-copy">
        {result.decision.kind === 'defer'
          ? friendlyDefer(result.decision.reason)
          : result.decision.reason}
      </p>
    </section>
  );
}

function NextStepSection({ result }: { result: StudioResult }) {
  if (result.decision.kind !== 'propose') return null;
  return (
    <section className="sheet-section">
      <p className="sheet-label">One next step</p>
      <p className="sheet-step">{result.decision.nextStep}</p>
    </section>
  );
}

function DeferSection({ result }: { result: StudioResult }) {
  if (result.decision.kind !== 'defer') return null;
  return (
    <section className="sheet-section">
      <p className="sheet-label">Next check</p>
      <p className="sheet-copy">
        {formatDateShort(result.decision.reevaluateAt)} · Hominem will look again.
      </p>
    </section>
  );
}

function CitedEvidence({ result }: { result: StudioResult }) {
  if (result.decision.evidenceIds.length === 0) return null;
  return (
    <section className="sheet-section">
      <p className="sheet-label">Cited evidence</p>
      <div className="evidence-chips">
        {result.decision.evidenceIds.map((id) => {
          const evidence =
            result.evidence.find((item) => item.id === id) ??
            result.previousEvidence.find((item) => item.id === id);
          const isCurrent = result.evidence.some((item) => item.id === id);
          return (
            <span key={id} className="evidence-chip-static">
              {evidence ? evidenceName(evidence) : id}
              {isCurrent ? '' : ' · before'}
            </span>
          );
        })}
      </div>
    </section>
  );
}

function TargetNote({
  result,
  target,
}: {
  result: StudioResult;
  target: ReturnType<typeof matchTarget>;
}) {
  if (!result.expected) {
    return (
      <div className="target target-none">
        <span className="sheet-label">What-if</span>
        <span>No fixture target. This is an injected fact.</span>
      </div>
    );
  }
  return (
    <div className={`target target-${target}`}>
      <span className="sheet-label">Evaluation fixture</span>
      <span>
        Target <b>{result.expected}</b>
        {target === 'match' ? ' · matches' : ` · actual ${result.decision.kind}`}
      </span>
    </div>
  );
}

function RunSection({ result }: { result: StudioResult }) {
  return (
    <section className="sheet-section">
      <p className="sheet-label">Run</p>
      <dl className="meta-grid">
        <div>
          <dt>Source</dt>
          <dd>{sourceLabel(result.source)}</dd>
        </div>
        <div>
          <dt>Model</dt>
          <dd>{result.model}</dd>
        </div>
        <div>
          <dt>Latency</dt>
          <dd>{result.latencyMs} ms</dd>
        </div>
        <div>
          <dt>Evaluated</dt>
          <dd title={result.evaluatedAt}>
            {formatRelative(result.evaluatedAt, new Date().toISOString())}
          </dd>
        </div>
      </dl>
      <p className="source-note">{sourceNote(result.source)}</p>
    </section>
  );
}

function sourceLabel(source: StudioResult['source']): string {
  if (source === 'model') return 'Model decision';
  if (source === 'preflight') return 'Safety preflight';
  return 'Journal replay';
}

function sourceNote(source: StudioResult['source']): string {
  if (source === 'model') {
    return 'A fresh structured-output call. The decision was validated against the supplied evidence before it reached the engine.';
  }
  if (source === 'preflight') {
    return 'No model call was made. The evidence failed a deterministic safety check, so the engine deferred before spending a call.';
  }
  return 'Replayed from the SQLite journal. Run the check again for a fresh live decision.';
}

function EvidencePanel({ result, event }: { result: StudioResult; event: StudioEvent }) {
  return (
    <div role="tabpanel" id="panel-evidence" aria-labelledby="tab-evidence">
      <p className="sheet-intro">
        Exactly what the engine saw at {formatTime(event.at)} on {formatDateShort(event.at)}.
        Changed values are marked.
      </p>
      {result.evidence.map((evidence) => (
        <EvidenceBlock
          key={evidence.id}
          current={evidence}
          previous={findPrevious(evidence, result.previousEvidence)}
        />
      ))}
      {result.previousEvidence.length === 0 ? (
        <p className="section-empty">No prior state was supplied.</p>
      ) : null}
    </div>
  );
}

function InspectorFooter({
  result,
  actioned,
  rerunning,
  onRerun,
  onAccept,
  onSnooze,
  onResume,
}: {
  result: StudioResult;
  actioned: boolean;
  rerunning: boolean;
  onRerun: () => void;
  onAccept: () => void;
  onSnooze: () => void;
  onResume: () => void;
}) {
  return (
    <footer className="sheet-foot">
      <button type="button" className="btn secondary" onClick={onRerun} disabled={rerunning}>
        <IconRefresh size={12} /> {rerunning ? 'Running…' : 'Run again'}
      </button>
      <ProposalActions
        result={result}
        actioned={actioned}
        onAccept={onAccept}
        onSnooze={onSnooze}
        onResume={onResume}
      />
    </footer>
  );
}

function ProposalActions({
  result,
  actioned,
  onAccept,
  onSnooze,
  onResume,
}: {
  result: StudioResult;
  actioned: boolean;
  onAccept: () => void;
  onSnooze: () => void;
  onResume: () => void;
}) {
  if (result.decision.kind !== 'propose') return null;
  if (result.held) {
    return (
      <button type="button" className="btn" onClick={onResume}>
        Resume delivery
      </button>
    );
  }
  if (actioned) {
    return (
      <span className="added">
        <IconCheck size={12} /> In your plan
      </span>
    );
  }
  return (
    <>
      <button type="button" className="btn" onClick={onAccept}>
        Add to plan
      </button>
      <button type="button" className="btn ghost" onClick={onSnooze}>
        Not now
      </button>
    </>
  );
}

function EmailPanel({ result }: { result: StudioResult }) {
  if (result.decision.kind !== 'propose') {
    return (
      <div className="email-withheld">
        <span className="sheet-label">No message</span>
        <p>
          Hominem only writes when it proposes. This check came back{' '}
          {result.decision.kind === 'defer' ? 'waiting for better evidence' : 'quiet'}, so nothing
          was sent.
        </p>
      </div>
    );
  }

  if (result.held) {
    return (
      <div className="email-withheld">
        <span className="sheet-label">Held by your preference</span>
        <p>
          This would have been an email. You asked Hominem to hold this goal until{' '}
          {formatDateShort(result.heldUntil ?? result.evaluatedAt)}.
        </p>
      </div>
    );
  }

  if (!result.delivery) {
    return (
      <div className="email-withheld">
        <span className="sheet-label">No message</span>
        <p>No delivery intent was planned for this decision.</p>
      </div>
    );
  }

  return <EmailPreview delivery={result.delivery} />;
}

function EmailPreview({ delivery }: { delivery: NonNullable<StudioResult['delivery']> }) {
  return (
    <div>
      <p className="sheet-intro">
        This is the exact message the delivery policy produced. Nothing is actually sent in the
        demo.
      </p>
      <article className="email-preview">
        <header className="email-head">
          <div className="email-row">
            <span>To</span>
            <strong>Maya Chen</strong>
          </div>
          <div className="email-row">
            <span>Subject</span>
            <strong>{delivery.subject}</strong>
          </div>
          <div className="email-row">
            <span>Queued</span>
            <span>{formatRelative(delivery.sendAt, new Date().toISOString())}</span>
          </div>
        </header>
        <div className="email-body">{delivery.body}</div>
      </article>
      <p className="source-note">
        <IconMail size={12} /> Idempotency key: {delivery.idempotencyKey}
      </p>
    </div>
  );
}

type EvidenceRow = {
  key: string;
  label: string;
  before: unknown;
  after: unknown;
  changed: boolean;
  added: boolean;
};

function EvidenceBlock({ current, previous }: { current: Evidence; previous?: Evidence }) {
  const rows = rowsFor(previous, current);
  return (
    <section className="ev-block">
      <header className="ev-head">
        <div>
          <h3>{evidenceName(current)}</h3>
          <p>
            {current.domain} · observed {formatDateShort(current.observedAt)}
          </p>
        </div>
        <span className="ev-id">{current.id}</span>
      </header>
      <div className="ev-table-wrap">
        <table className="ev-table">
          <thead>
            <tr>
              <th scope="col">Fact</th>
              {previous ? <th scope="col">Before</th> : null}
              <th scope="col">{previous ? 'After' : 'Value'}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className={row.changed ? 'is-changed' : ''}>
                <th scope="row">{row.label}</th>
                {previous ? (
                  <td className={row.before === undefined ? 'is-missing' : ''}>
                    {row.before === undefined ? '—' : renderValue(row.key, row.before)}
                  </td>
                ) : null}
                <td>{renderValue(row.key, row.after)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function rowsFor(previous: Evidence | undefined, current: Evidence): EvidenceRow[] {
  const keys = new Set([...Object.keys(previous?.facts ?? {}), ...Object.keys(current.facts)]);
  return [...keys].sort().map((key) => {
    const before = previous?.facts[key];
    const after = current.facts[key];
    return {
      key,
      label: humanizeKey(key),
      before,
      after,
      changed: !sameValue(before, after),
      added: before === undefined && after !== undefined,
    };
  });
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

function renderValue(key: string, value: unknown) {
  if (isSensitiveKey(key)) return <span className="redacted">[redacted]</span>;
  return formatFactValue(value);
}

function findPrevious(current: Evidence, previous: Evidence[]): Evidence | undefined {
  return previous.find((item) => item.domain === current.domain && item.source === current.source);
}
