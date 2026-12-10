import type { ShouldRevalidateFunctionArgs } from 'react-router';

/**
 * For pages whose transactions card keeps its filters in the URL: changing the query string
 * alone doesn't rerun the page's loader, because the card fetches its own rows.
 */
export function shouldRevalidate({
  currentUrl,
  nextUrl,
  formMethod,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  const onlyFilters =
    !formMethod && currentUrl.pathname === nextUrl.pathname && currentUrl.search !== nextUrl.search;
  return onlyFilters ? false : defaultShouldRevalidate;
}
