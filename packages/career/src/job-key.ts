const TRACKING_PARAM =
  /^(utm_.*|mc_.*|ref|ref_?id|referrer|referral|src|source|gh_src|lever-source|lever-origin|fbclid|gclid|msclkid|igshid|trk|trk_?info|tracking.*|campaign|medium|channel|via|from|origin|share.*|_hs.*|cid|sid|session.*)$/i;

export function jobPostingUrlKey(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  if (!url.hostname) return null;

  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const path = url.pathname.replace(/\/+$/, '');
  const kept: string[] = [];
  for (const [key, value] of url.searchParams) {
    if (TRACKING_PARAM.test(key) || !value) continue;
    kept.push(`${key.toLowerCase()}=${value}`);
  }
  kept.sort();
  return `${host}${path}${kept.length > 0 ? `?${kept.join('&')}` : ''}`;
}

export function jobExternalKey(
  source: string | null | undefined,
  externalId: string | null | undefined,
): string | null {
  const board = source?.trim().toLowerCase();
  const id = externalId?.trim();
  return board && id ? `${board}:${id}` : null;
}
