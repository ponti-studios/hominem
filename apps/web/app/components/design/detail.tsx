import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';

import { Button } from '~/components/ui/button';

import { SectionCard } from './surfaces';

/** Icon button back to the parent page, for the header's label row. */
export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Button aria-label={label} asChild size="icon-sm" variant="ghost">
      <Link to={to} viewTransition>
        <ArrowLeft />
      </Link>
    </Button>
  );
}

type DetailSectionProps = {
  title: string;
  children: React.ReactNode;
  index?: number;
};

/** Card section with an eyebrow title. Replaces every `cardClass` block. */
export function DetailSection({ title, children, index = 0 }: DetailSectionProps) {
  return (
    <SectionCard index={index}>
      <div className="p-5 sm:p-6">
        <h2 className="mb-4 font-mono text-[11px] tracking-[0.16em] text-muted-foreground uppercase">
          {title}
        </h2>
        {children}
      </div>
    </SectionCard>
  );
}

type DetailFieldProps = {
  label: string;
  value?: React.ReactNode;
  mono?: boolean;
};

/** Label/value fact. Renders nothing when the value is empty. */
export function DetailField({ label, value, mono }: DetailFieldProps) {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <p className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">
        {label}
      </p>
      <p
        className={mono ? 'mt-1 font-mono text-sm text-foreground' : 'mt-1 text-sm text-foreground'}
      >
        {value}
      </p>
    </div>
  );
}
