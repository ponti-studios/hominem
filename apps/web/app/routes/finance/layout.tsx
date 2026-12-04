import { Outlet } from 'react-router';

import { Container } from '~/components/design/container';
import { DomainNav } from '~/components/shell/domain-nav';

export const meta = () => [{ title: 'Finance' }];

export default function FinanceLayout() {
  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="min-h-0 flex-1 overflow-auto">
        <Container className="py-0" size="lg">
          <DomainNav domainId="finance" />
          <div className="py-6 sm:py-8">
            <Outlet />
          </div>
        </Container>
      </div>
    </div>
  );
}
