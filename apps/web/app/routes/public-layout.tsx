import { PageContainer } from '@ponti-studios/ui/layout';
import { Outlet } from 'react-router';
export default function PublicLayout() {
  return (
    <main id="main-content" className="min-h-dvh px-[var(--page-gutter)] py-12">
      <PageContainer width="prose" className="mx-auto">
        <Outlet />
      </PageContainer>
    </main>
  );
}
