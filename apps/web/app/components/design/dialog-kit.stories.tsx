import type { Meta, StoryObj } from '@storybook/react-vite';
import { Check } from 'lucide-react';
import { useState } from 'react';

import {
  ActionDialog,
  AmountField,
  DeltaChip,
  FilterTabs,
  QuickPicks,
  ResultPanel,
  SettingsAction,
  SettingsList,
  SettingsRow,
  StatusLabel,
} from '~/components/design';
import { Button } from '~/components/ui/button';

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="min-h-full bg-background p-6 text-foreground">{children}</div>;
}

const meta = {
  title: 'Design System/Dialog kit',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;

function AmountFieldDemo() {
  const [whole, setWhole] = useState('22000');
  const [cents, setCents] = useState('22019.5');
  return (
    <Shell>
      <div className="grid max-w-sm gap-8">
        <AmountField
          ariaLabel="Spend"
          caption="spend"
          onChange={setWhole}
          symbol="$"
          value={whole}
        />
        <AmountField
          allowNegative
          ariaLabel="Bank balance"
          caption="your bank says"
          decimals={2}
          onChange={setCents}
          symbol="$"
          value={cents}
        />
      </div>
    </Shell>
  );
}

export const AmountFieldStory: StoryObj = {
  name: 'AmountField',
  render: () => <AmountFieldDemo />,
};

function QuickPicksDemo() {
  const [value, setValue] = useState('');
  return (
    <Shell>
      <div className="max-w-sm">
        <QuickPicks
          onPick={setValue}
          options={[500, 1000, 5000, 10000].map((n) => ({
            label: `$${n >= 1000 ? `${n / 1000}k` : n}`,
            value: String(n),
          }))}
        />
        <p className="mt-3 text-center text-sm text-muted-foreground">Picked: {value || '—'}</p>
      </div>
    </Shell>
  );
}

export const QuickPicksStory: StoryObj = {
  name: 'QuickPicks',
  render: () => <QuickPicksDemo />,
};

export const ResultPanelStory: StoryObj = {
  name: 'ResultPanel + DeltaChip',
  render: () => (
    <Shell>
      <div className="grid max-w-sm gap-3">
        <ResultPanel tone="ok">
          <span className="text-3xl font-semibold tabular-nums">38</span>
          <span className="text-[15px] text-muted-foreground">months</span>
        </ResultPanel>
        <ResultPanel tone="warning">
          <span className="text-3xl font-semibold tabular-nums">9</span>
          <span className="text-[15px] text-muted-foreground">months</span>
          <DeltaChip tone="danger">−29</DeltaChip>
        </ResultPanel>
        <ResultPanel tone="danger">
          <span className="text-3xl font-semibold tabular-nums">3</span>
          <span className="text-[15px] text-muted-foreground">months</span>
          <DeltaChip tone="danger">−35</DeltaChip>
        </ResultPanel>
        <ResultPanel>
          <span className="text-[13px] text-muted-foreground">Hominem</span>
          <span className="text-[15px] font-medium tabular-nums">$22,061.20</span>
          <DeltaChip tone="warning">−$41.70</DeltaChip>
        </ResultPanel>
        <ResultPanel>
          <span className="text-[13px] text-muted-foreground">Hominem</span>
          <span className="text-[15px] font-medium tabular-nums">$22,061.20</span>
          <DeltaChip tone="ok">Matches</DeltaChip>
        </ResultPanel>
      </div>
    </Shell>
  ),
};

function SettingsListDemo() {
  const [currency, setCurrency] = useState('USD');
  return (
    <Shell>
      <SettingsList className="max-w-sm">
        <SettingsRow label="Currency">
          <FilterTabs
            ariaLabel="Currency"
            onChange={setCurrency}
            options={[
              { value: 'USD', label: 'USD' },
              { value: 'EUR', label: 'EUR' },
            ]}
            surface="inset"
            value={currency}
          />
        </SettingsRow>
        <SettingsRow label="Food">
          <span className="text-[15px] text-muted-foreground tabular-nums">600 / mo</span>
        </SettingsRow>
        <SettingsRow label="Travel">
          <span className="text-[15px] text-muted-foreground tabular-nums">1,200 / mo</span>
        </SettingsRow>
        <SettingsAction onClick={() => undefined}>+ Add cap</SettingsAction>
      </SettingsList>
    </Shell>
  );
}

export const SettingsListStory: StoryObj = {
  name: 'SettingsList',
  render: () => <SettingsListDemo />,
};

export const StatusLabelStory: StoryObj = {
  name: 'StatusLabel',
  render: () => (
    <Shell>
      <div className="grid gap-3">
        <StatusLabel tone="ok">Matched 3d ago</StatusLabel>
        <StatusLabel tone="warning">Matched 5w ago</StatusLabel>
        <StatusLabel tone="danger">Matched 3mo ago</StatusLabel>
        <StatusLabel tone="warning">Never matched</StatusLabel>
        <StatusLabel icon={<Check aria-hidden className="size-4" />} tone="ok">
          Linked
        </StatusLabel>
      </div>
    </Shell>
  ),
};

function ActionDialogDemo() {
  const [open, setOpen] = useState(true);
  const [bank, setBank] = useState('22019.5');
  return (
    <Shell>
      <Button onClick={() => setOpen(true)}>Open dialog</Button>
      <ActionDialog onOpenChange={setOpen} open={open} title="Everyday Checking">
        <AmountField
          ariaLabel="Bank balance"
          caption="your bank says"
          className="pt-4 pb-1"
          decimals={2}
          onChange={setBank}
          symbol="$"
          value={bank}
        />
        <ResultPanel className="mt-4" tone="warning">
          <span className="text-[13px] text-muted-foreground">Hominem</span>
          <span className="text-[15px] font-medium tabular-nums">$22,061.20</span>
          <DeltaChip tone="warning">−$41.70</DeltaChip>
        </ResultPanel>
        <Button className="mt-4 h-11 w-full rounded-xl text-[15px]">Match</Button>
      </ActionDialog>
    </Shell>
  );
}

export const ActionDialogStory: StoryObj = {
  name: 'ActionDialog (composed)',
  render: () => <ActionDialogDemo />,
};
