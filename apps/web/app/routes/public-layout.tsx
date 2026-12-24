import { Outlet } from 'react-router';

import { PageContainer } from '~/components/design';

export default function PublicLayout() {
  return (
    <main id="main-content" className="min-h-dvh px-[var(--page-gutter)] py-12">
      <PageContainer width="prose" className="mx-auto">
        <Outlet />
      </PageContainer>
    </main>
  );
}
