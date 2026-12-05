import { PageFrame } from '~/components/design/page-frame';
import { PageHeader } from '~/components/design/page-header';
import { createCareerServerClient } from '~/modules/career/lib/server-client';

import { Route } from './+types/p.$slug';

export async function loader({ request, params }: Route.LoaderArgs) {
  const response = await createCareerServerClient(request).portfolio[':slug'].$get({
    param: { slug: params.slug },
  });
  if (response.status === 404) throw new Response('Profile not found', { status: 404 });
  if (!response.ok) throw new Response('Failed to load profile', { status: 500 });
  return response.json();
}

export const meta: Route.MetaFunction = ({ params }) => [{ title: `${params.slug} | Hominem` }];

export default function PublicProfilePage({ loaderData }: Route.ComponentProps) {
  const { profile, positions, projects, skills } = loaderData;

  return (
    <PageFrame className="max-w-2xl py-12">
      <PageHeader
        eyebrow="Portfolio"
        title={`${profile.firstName} ${profile.lastName}`}
        description={[profile.headline, profile.location].filter(Boolean).join(' · ') || undefined}
      />
      {profile.summary && (
        <p className="body-1 mb-12 max-w-prose whitespace-pre-wrap">{profile.summary}</p>
      )}

      {positions.length > 0 && (
        <section className="mb-12">
          <h2 className="heading-2 mb-6">Experience</h2>
          <div className="space-y-8">
            {positions.map((pos) => (
              <div key={pos.id}>
                <h3 className="heading-3">{pos.title}</h3>
                <p className="body-2 text-muted-foreground">
                  {pos.company}
                  {pos.location ? ` — ${pos.location}` : ''}
                </p>
                <p className="caption1 text-muted-foreground mt-0.5">
                  {pos.startDate ? formatDate(pos.startDate) : '?'} —{' '}
                  {pos.isCurrent ? 'Present' : pos.endDate ? formatDate(pos.endDate) : '?'}
                </p>
                {pos.description && (
                  <p className="body-2 mt-3 whitespace-pre-wrap">{pos.description}</p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {projects.length > 0 && (
        <section className="mb-12">
          <h2 className="heading-2 mb-6">Projects</h2>
          <div className="grid gap-6 sm:grid-cols-2">
            {projects.map((p) => (
              <div key={p.id} className="rounded-lg border p-4">
                <h3 className="heading-3">{p.title}</h3>
                {p.description && (
                  <p className="body-2 text-muted-foreground mt-2">{p.description}</p>
                )}
                {p.liveUrl && (
                  <a
                    href={p.liveUrl}
                    className="body-2 mt-2 inline-block underline"
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    View project
                  </a>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {skills.length > 0 && (
        <section className="mb-12">
          <h2 className="heading-2 mb-6">Skills</h2>
          <div className="flex flex-wrap gap-2">
            {skills.map((s) => (
              <span key={s.id} className="rounded-full bg-muted px-3 py-1 caption1">
                {s.name}
              </span>
            ))}
          </div>
        </section>
      )}

      {profile.copyright && (
        <footer className="mt-16 border-t pt-6">
          <p className="caption1 text-muted-foreground">{profile.copyright}</p>
        </footer>
      )}
    </PageFrame>
  );
}

function formatDate(date: string): string {
  const d = new Date(date);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short' });
}
