import { InitialsAvatar } from '@ponti-studios/ui/primitives';
import { Activity, LogOut, Settings } from 'lucide-react';
import { useNavigate } from 'react-router';

import { DockMenuContent, DockMenuItem } from '~/components/shell/dock-menu';
import { Button } from '~/components/ui/button';
import { DropdownMenu, DropdownMenuTrigger } from '~/components/ui/dropdown-menu';
import { useCollaborationInvites } from '~/hooks/use-collaboration-invites';
import type { User } from '~/lib/auth.server';

export function AccountMenu({
  user,
  open,
  onOpenChange,
}: {
  user: User;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const { count } = useCollaborationInvites();

  return (
    <DropdownMenu onOpenChange={onOpenChange} open={open}>
      <DropdownMenuTrigger asChild>
        <Button aria-label="Open account menu" className="relative" size="icon-sm" variant="ghost">
          <InitialsAvatar name={user.name.trim() || user.email} />
          {count > 0 ? (
            <span
              aria-label="Unread notifications"
              className="absolute top-1 right-1 size-2 rounded-full bg-destructive"
            />
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DockMenuContent>
        <p className="text-muted-foreground truncate px-3.5 pt-1 pb-2 text-xs">{user.email}</p>
        <DockMenuItem
          icon={<Activity aria-hidden className="size-5" />}
          label="Usage"
          to="/usage"
        />
        <DockMenuItem
          icon={<Settings aria-hidden className="size-5" />}
          label="Settings"
          to="/settings"
        />
        <DockMenuItem
          icon={<LogOut aria-hidden className="size-5" />}
          label="Sign out"
          onSelect={(event) => {
            event.preventDefault();
            if (window.confirm('Are you sure you want to sign out?')) navigate('/logout');
          }}
        />
      </DockMenuContent>
    </DropdownMenu>
  );
}
