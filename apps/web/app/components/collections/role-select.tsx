import { useState } from 'react';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '~/components/ui/select';
import { isInvitableRole, useUpdateMemberRole } from '~/hooks/use-collections';

export function RoleSelect({
  collectionId,
  memberId,
  role,
}: {
  collectionId: string;
  memberId: string;
  role: 'editor' | 'viewer';
}) {
  const updateRole = useUpdateMemberRole(collectionId);
  const [optimistic, setOptimistic] = useState<{ from: string; value: string } | null>(null);
  const value = optimistic?.from === role ? optimistic.value : role;

  function handleChange(next: string) {
    if (!isInvitableRole(next) || next === value) return;
    setOptimistic({ from: role, value: next });
    updateRole.mutate({ memberId, role: next }, { onError: () => setOptimistic(null) });
  }

  return (
    <Select disabled={updateRole.isPending} onValueChange={handleChange} value={value}>
      <SelectTrigger aria-label="Collaborator role" className="w-24" size="sm">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="viewer">Viewer</SelectItem>
        <SelectItem value="editor">Editor</SelectItem>
      </SelectContent>
    </Select>
  );
}
