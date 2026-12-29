import { RowLink as KitRowLink } from '@ponti-studios/ui/data-display';
import type { ComponentProps } from 'react';
import { Link } from 'react-router';

export {
  ListItems,
  ListPagination,
  ListRoot,
  ListRow,
  ListSearch,
  listHeadingClass,
} from '@ponti-studios/ui/data-display';

/** App-bound list row: hands the kit row to React Router's Link. */
export function RowLink({
  to,
  ...props
}: Omit<ComponentProps<typeof KitRowLink>, 'href' | 'renderLink'> & { to: string }) {
  return (
    <KitRowLink
      {...props}
      renderLink={(linkProps) => <Link to={to} viewTransition {...linkProps} />}
    />
  );
}
