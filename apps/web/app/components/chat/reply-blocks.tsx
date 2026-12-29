import { renderGenerativeUI, type GenerativeUILibrary } from '@assistant-ui/generative-ui/react';
import {
  captureBlockDataSchema,
  chartBlockDataSchema,
  listBlockDataSchema,
  parseBlock,
  statsBlockDataSchema,
  timelineBlockDataSchema,
  type Block,
  type BlockValue,
  type ChartUnit,
} from '@hominem/chat';
import { formatCurrency } from '@hominem/utils';
import { Fragment, useState } from 'react';
import { z } from 'zod';

import { List } from '~/components/design';
import { ChartCard } from '~/components/design/chart-card';
import { listHeadingClass } from '~/components/design/lists';
import { Stat } from '~/components/design/surfaces';

import { CaptureProposalCard } from './capture-proposal-card';

const COLLAPSED_ROWS = 5;
const dayFormat = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short' });

function formatDay(day: string) {
  const [year, month, date] = day.split('-').map(Number);
  return dayFormat.format(new Date(year!, month! - 1, date!));
}

function formatValue(value: BlockValue) {
  return value.kind === 'money' ? formatCurrency(value.amount, value.currency) : value.text;
}

function formatPoint(value: number, unit: ChartUnit) {
  return unit.kind === 'money'
    ? formatCurrency(value, unit.currency)
    : `${value}${unit.suffix ? ` ${unit.suffix}` : ''}`;
}

function LedgerListCard({
  title,
  subtitle,
  total,
  rows,
  totalRows,
}: {
  title: string;
  subtitle?: string;
  total?: BlockValue;
  rows: {
    id: string;
    group?: string;
    title: string;
    subtitle?: string;
    date?: string;
    value?: BlockValue;
  }[];
  totalRows?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? rows : rows.slice(0, COLLAPSED_ROWS);
  const canToggle = rows.length > COLLAPSED_ROWS;
  const notSent = (totalRows ?? rows.length) - rows.length;

  return (
    <section
      aria-label={title}
      className="w-full max-w-2xl overflow-hidden rounded-3xl border border-border bg-card"
    >
      <header className="flex items-start justify-between gap-4 px-4 py-3.5 sm:px-5">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-foreground">{title}</h3>
          {subtitle ? <p className="mt-0.5 text-[13px] text-muted-foreground">{subtitle}</p> : null}
        </div>
        {total ? (
          <p className="shrink-0 text-[15px] font-semibold text-foreground tabular-nums">
            {formatValue(total)}
          </p>
        ) : null}
      </header>
      {rows.length === 0 ? (
        <p className="border-t border-border px-4 py-4 text-sm text-muted-foreground sm:px-5">
          Nothing to show yet.
        </p>
      ) : (
        <List.Items
          as="div"
          className="divide-y divide-border border-t border-border"
          ariaLabel={title}
        >
          {shown.map((row, index) => {
            const detail = [row.date ? formatDay(row.date) : null, row.subtitle]
              .filter(Boolean)
              .join(' · ');
            const value = row.value ? formatValue(row.value) : null;
            const showGroup = row.group && row.group !== shown[index - 1]?.group;
            return (
              <Fragment key={row.id}>
                {showGroup ? <p className={listHeadingClass}>{row.group}</p> : null}
                <List.Row
                  subtitle={detail || undefined}
                  title={row.title}
                  trailing={
                    value ? (
                      <span className="font-medium text-foreground tabular-nums">{value}</span>
                    ) : undefined
                  }
                />
              </Fragment>
            );
          })}
        </List.Items>
      )}
      {(canToggle || notSent > 0) && (
        <footer className="flex items-center justify-between gap-4 border-t border-border px-4 py-2.5 text-sm sm:px-5">
          {notSent > 0 ? (
            <span className="text-xs text-muted-foreground">{notSent} more not shown</span>
          ) : (
            <span />
          )}
          {canToggle ? (
            <button
              type="button"
              className="font-medium text-primary hover:underline"
              onClick={() => setExpanded((open) => !open)}
            >
              {expanded ? 'Show less' : `Show all ${rows.length}`}
            </button>
          ) : null}
        </footer>
      )}
    </section>
  );
}

function LedgerStatsCard({
  title,
  subtitle,
  facts,
}: {
  title: string;
  subtitle?: string;
  facts: { label: string; value: BlockValue }[];
}) {
  return (
    <section
      aria-label={title}
      className="w-full max-w-2xl rounded-3xl border border-border bg-card p-4 sm:p-5"
    >
      <header>
        <h3 className="text-[15px] font-semibold text-foreground">{title}</h3>
        {subtitle ? <p className="mt-0.5 text-[13px] text-muted-foreground">{subtitle}</p> : null}
      </header>
      <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
        {facts.map((fact) => (
          <Stat
            key={`${fact.label}:${formatValue(fact.value)}`}
            label={fact.label}
            value={formatValue(fact.value)}
          />
        ))}
      </div>
    </section>
  );
}

function LedgerChartCard({
  title,
  subtitle,
  total,
  unit,
  series,
}: {
  title: string;
  subtitle?: string;
  total?: BlockValue;
  unit: ChartUnit;
  series: readonly [{ name: string; points: readonly { x: string; y: number }[] }];
}) {
  const points = series[0].points;
  const largest = Math.max(...points.map((point) => point.y));

  return (
    <ChartCard
      title={title}
      subtitle={subtitle}
      action={
        total ? (
          <span className="text-[15px] font-semibold text-foreground tabular-nums">
            {formatValue(total)}
          </span>
        ) : undefined
      }
      className="w-full max-w-2xl"
      height="sm"
    >
      <div className="flex h-full flex-col justify-center gap-2.5 overflow-y-auto pr-1">
        {points.map((point) => (
          <div key={`${point.x}:${point.y}`}>
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="truncate text-foreground">{point.x}</span>
              <span className="shrink-0 text-muted-foreground tabular-nums">
                {formatPoint(point.y, unit)}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${largest > 0 ? (point.y / largest) * 100 : 0}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </ChartCard>
  );
}

function LedgerTimelineCard({
  title,
  subtitle,
  items,
  totalItems,
}: {
  title: string;
  subtitle?: string;
  items: readonly { time?: string; title: string; detail?: string }[];
  totalItems?: number;
}) {
  const hidden = (totalItems ?? items.length) - items.length;

  return (
    <section
      aria-label={title}
      className="w-full max-w-2xl rounded-3xl border border-border bg-card p-4 sm:p-5"
    >
      <header>
        <h3 className="text-[15px] font-semibold text-foreground">{title}</h3>
        {subtitle ? <p className="mt-0.5 text-[13px] text-muted-foreground">{subtitle}</p> : null}
      </header>
      <ol className="mt-4">
        {items.map((item, index) => (
          <li key={`${item.time ?? ''}:${item.title}:${item.detail ?? ''}`} className="flex gap-3">
            <div className="flex w-5 shrink-0 flex-col items-center">
              {item.time ? (
                <span className="mt-1.5 size-2 rounded-full bg-primary ring-4 ring-primary/10" />
              ) : (
                <span className="mt-0.5 flex size-5 items-center justify-center rounded-full bg-muted text-[11px] font-medium text-foreground tabular-nums">
                  {index + 1}
                </span>
              )}
              {index < items.length - 1 ? <span className="my-1 w-px flex-1 bg-border" /> : null}
            </div>
            <div className="min-w-0 pb-4">
              {item.time ? <p className="text-xs text-muted-foreground">{item.time}</p> : null}
              <p className="text-sm font-medium text-foreground">{item.title}</p>
              {item.detail ? (
                <p className="mt-0.5 text-sm text-muted-foreground">{item.detail}</p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      {hidden > 0 ? (
        <p className="mt-1 text-xs text-muted-foreground">{hidden} more not shown</p>
      ) : null}
    </section>
  );
}

const ledgerGenerativeUILibrary = {
  LedgerList: {
    description:
      'A compact finance or ledger list with a title, optional total, and rows with optional dates, details, and values.',
    properties: listBlockDataSchema,
    render: ({ title, subtitle, total, rows, totalRows }) => (
      <LedgerListCard
        title={title}
        subtitle={subtitle}
        total={total}
        rows={rows}
        totalRows={totalRows}
      />
    ),
  },
  LedgerStats: {
    description: 'A small grid of headline finance figures, each with a label and value.',
    properties: statsBlockDataSchema,
    render: ({ title, subtitle, facts }) => (
      <LedgerStatsCard title={title} subtitle={subtitle} facts={facts} />
    ),
  },
  LedgerChart: {
    description: 'A horizontal bar chart for a single finance series.',
    properties: chartBlockDataSchema,
    render: ({ title, subtitle, total, unit, series }) => (
      <LedgerChartCard
        title={title}
        subtitle={subtitle}
        total={total}
        unit={unit}
        series={series}
      />
    ),
  },
  LedgerTimeline: {
    description: 'An ordered finance or travel timeline of dated events or numbered steps.',
    properties: timelineBlockDataSchema,
    render: ({ title, subtitle, items, totalItems }) => (
      <LedgerTimelineCard title={title} subtitle={subtitle} items={items} totalItems={totalItems} />
    ),
  },
  CaptureProposal: {
    description:
      'A brain dump proposal of tasks and notes with inline selection and save controls.',
    properties: captureBlockDataSchema,
    render: (props) => <CaptureProposalCard {...props} />,
  },
} satisfies GenerativeUILibrary;

function blockNode(block: Block) {
  switch (block.type) {
    case 'list':
      return { $type: 'LedgerList', ...block.data };
    case 'stats':
      return { $type: 'LedgerStats', ...block.data };
    case 'chart':
      return { $type: 'LedgerChart', ...block.data };
    case 'timeline':
      return { $type: 'LedgerTimeline', ...block.data };
    case 'capture':
      return { $type: 'CaptureProposal', ...block.data };
  }
}

/** Renders server reply cards through the standalone generative-ui tree renderer. */
export function ReplyBlocks({ blocks }: { blocks: readonly unknown[] }) {
  if (blocks.length === 0) return null;
  return (
    <div className="mt-3 flex w-full flex-col gap-3">
      {blocks.map((input) => {
        const parsed = parseBlock(input);
        if (parsed.status === 'invalid') return null;
        if (parsed.status === 'fallback') {
          const id = z.object({ id: z.string().min(1) }).safeParse(input);
          return (
            <p
              key={`fallback-${id.success ? id.data.id : parsed.fallback}`}
              className="max-w-2xl rounded-2xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground"
            >
              {parsed.fallback}
            </p>
          );
        }
        return (
          <div key={parsed.block.id} className="min-w-0">
            {renderGenerativeUI(blockNode(parsed.block), ledgerGenerativeUILibrary)}
          </div>
        );
      })}
    </div>
  );
}
