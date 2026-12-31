import { useApiClient } from '@hominem/rpc/react';
import type { ProactivityOverview } from '@hominem/rpc/types';
import { BlockSkeleton } from '@ponti-studios/ui/feedback';
import { PageHeader } from '@ponti-studios/ui/layout';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Button } from '~/components/ui/button';

import {
  buildOverviewView,
  OVERVIEW_KEY,
  type ApplyActionInput,
  type Filter,
} from './proactivity-dashboard-helpers';
import {
  CapabilityNotice,
  DashboardDescription,
  FilterTabs,
  FindingsList,
  ProactivityFooter,
} from './proactivity-dashboard-parts';

export function ProactivityDashboard() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Filter>('all');

  const overviewQuery = useQuery({
    queryKey: OVERVIEW_KEY,
    queryFn: async () => (await client.api.proactivity.overview.$get()).json(),
  });

  const updateActions = (action: ProactivityOverview['actions'][number]) => {
    queryClient.setQueryData<ProactivityOverview>(OVERVIEW_KEY, (current) =>
      current
        ? {
            ...current,
            actions: [...current.actions.filter((row) => row.id !== action.id), action],
          }
        : current,
    );
  };

  const applyAction = useMutation({
    mutationFn: async (input: ApplyActionInput) => {
      const response = await client.api.proactivity.actions.$post({
        json: { triggerId: input.triggerId, goalId: input.goalId, kind: input.kind },
      });
      return response.json();
    },
    onSuccess: updateActions,
  });

  const undoAction = useMutation({
    mutationFn: async (actionId: string) => {
      const response = await client.api.proactivity.actions[':id'].undo.$post({
        param: { id: actionId },
      });
      return response.json();
    },
    onSuccess: updateActions,
  });

  const run = useMutation({
    mutationFn: async () => (await client.api.proactivity.run.$post()).json(),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: OVERVIEW_KEY });
    },
  });

  if (overviewQuery.isPending) {
    return (
      <div className="space-y-3">
        <BlockSkeleton className="h-9 w-44" />
        <BlockSkeleton className="h-16" />
        <BlockSkeleton className="h-28" />
        <BlockSkeleton className="h-28" />
      </div>
    );
  }

  if (overviewQuery.isError) {
    return (
      <div>
        <p className="text-sm text-destructive">Could not load your findings.</p>
        <Button
          className="mt-4"
          onClick={() => overviewQuery.refetch()}
          size="sm"
          variant="outline"
        >
          Try again
        </Button>
      </div>
    );
  }

  const overview = overviewQuery.data;
  const view = buildOverviewView(overview, filter);
  const checking = run.isPending;

  return (
    <div>
      <PageHeader
        title="Findings"
        actions={
          <Button disabled={checking} onClick={() => run.mutate()} size="sm" variant="ghost">
            {checking ? 'Checking…' : 'Check again'}
          </Button>
        }
        description={<DashboardDescription checked={view.checked} needsCount={view.needsCount} />}
      />

      <CapabilityNotice />
      <FilterTabs counts={view.counts} filter={filter} onFilter={setFilter} />
      <FindingsList
        busy={applyAction.isPending || undoAction.isPending}
        checking={checking}
        onApply={(input) => applyAction.mutate(input)}
        onCheck={() => run.mutate()}
        onUndo={(actionId) => undoAction.mutate(actionId)}
        overview={overview}
        view={view}
      />
      <ProactivityFooter overview={overview} />
    </div>
  );
}
