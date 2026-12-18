import type { CallOptions, ClientContext } from '../context.ts';
import { getContinuations } from '../continuations.ts';
import { YTMusicUserError } from '../errors.ts';
import { MRLIR, MUSIC_SHELF, SECTION_LIST, TEXT_RUN_TEXT, TITLE_TEXT, nav } from '../nav.ts';
import { getSearchResultTypes } from '../parsers/i18n.ts';
import { has, truthy } from '../parsers/py.ts';
import {
  getSearchParams,
  parseSearchResults,
  parseSearchSuggestions,
  parseTopResult,
  type SearchFilter,
  type SearchScope,
} from '../parsers/search.ts';
import type { SearchResult, SearchSuggestion } from '../types/results.ts';

export type { SearchFilter, SearchScope };

const FILTERS = [
  'albums',
  'artists',
  'playlists',
  'community_playlists',
  'featured_playlists',
  'songs',
  'videos',
  'profiles',
  'podcasts',
  'episodes',
] as const;
const SCOPES = ['library', 'uploads'] as const;

export interface SearchOptions extends CallOptions {
  filter?: Exclude<SearchFilter, 'uploads'>;
  scope?: SearchScope;
  limit?: number;
  ignoreSpelling?: boolean;
}

export const searchMethods = {
  async search(
    this: ClientContext,
    query: string,
    options: SearchOptions = {},
  ): Promise<SearchResult[]> {
    const { filter, scope, limit = 20, ignoreSpelling = false, signal } = options;
    const body: Record<string, string> = { query };
    const results: SearchResult[] = [];

    if (filter && !(FILTERS as readonly string[]).includes(filter)) {
      throw new YTMusicUserError(
        `Invalid filter provided. Please use one of the following filters or leave out the parameter: ${FILTERS.join(', ')}`,
      );
    }
    if (scope) this.checkAuth();
    if (scope && !(SCOPES as readonly string[]).includes(scope)) {
      throw new YTMusicUserError(
        `Invalid scope provided. Please use one of the following scopes or leave out the parameter: ${SCOPES.join(', ')}`,
      );
    }
    if (scope === 'uploads' && filter) {
      throw new YTMusicUserError(
        'No filter can be set when searching uploads. Please unset the filter parameter when scope is set to uploads. ',
      );
    }
    if (
      scope === 'library' &&
      (filter === 'community_playlists' || filter === 'featured_playlists')
    ) {
      throw new YTMusicUserError(
        `${filter} cannot be set when searching library. Please use one of the following filters or leave out the parameter: ` +
          [...FILTERS.slice(0, 3), ...FILTERS.slice(5)].join(', '),
      );
    }

    const params = getSearchParams(filter, scope, ignoreSpelling);
    if (params) body.params = params;

    const response = await this.sendRequest('search', body, { signal });
    if (!has(response, 'contents')) return results;

    let contents = response.contents;
    if (has(contents, 'tabbedSearchResultsRenderer')) {
      const tabIndex = !scope || filter ? 0 : SCOPES.indexOf(scope) + 1;
      contents = nav(contents, [
        'tabbedSearchResultsRenderer',
        'tabs',
        tabIndex,
        'tabRenderer',
        'content',
      ]);
    }
    const sectionList: any[] = nav(contents, SECTION_LIST);

    if (sectionList.length === 1 && has(sectionList[0], 'itemSectionRenderer')) {
      const first = nav(sectionList[0], ['itemSectionRenderer', 'contents', 0], true);
      if (!has(first, MRLIR)) return results;
    }

    let internalFilter: string | null = filter ?? null;
    let resultType: string | null = null;
    if (internalFilter && internalFilter.includes('playlists')) {
      internalFilter = 'playlists';
    } else if (scope === 'uploads') {
      internalFilter = 'uploads';
      resultType = 'upload';
    }

    for (const res of sectionList) {
      let category: string | null = null;
      let shelfContents: any[];

      if (has(res, 'musicCardShelfRenderer')) {
        results.push(
          parseTopResult(res.musicCardShelfRenderer, getSearchResultTypes(this.t)) as SearchResult,
        );
        shelfContents = nav(res, ['musicCardShelfRenderer', 'contents'], true);
        if (!truthy(shelfContents)) continue;
        shelfContents = [...shelfContents];
        if (has(shelfContents[0], 'messageRenderer')) {
          category = nav(shelfContents.shift(), ['messageRenderer', ...TEXT_RUN_TEXT]);
        }
      } else if (has(res, 'musicShelfRenderer')) {
        shelfContents = res.musicShelfRenderer.contents;
        if (!has(shelfContents[0], MRLIR)) continue;
        category = nav(res, [...MUSIC_SHELF, ...TITLE_TEXT], true);
      } else if (has(res, 'itemSectionRenderer')) {
        shelfContents = res.itemSectionRenderer.contents;
        if (!has(shelfContents[0], MRLIR)) continue;
      } else {
        continue;
      }

      if (
        (has(res, 'musicShelfRenderer') || has(res, 'itemSectionRenderer')) &&
        internalFilter &&
        scope !== 'uploads'
      ) {
        const expectedCategory = this.t(internalFilter.slice(0, -1));
        if (category && !category.toLowerCase().includes(expectedCategory.toLowerCase())) continue;
        resultType = internalFilter.slice(0, -1).toLowerCase();
      }

      results.push(...(parseSearchResults(shelfContents, resultType, category) as SearchResult[]));

      if (internalFilter && has(res, 'musicShelfRenderer')) {
        const shelfResultType = resultType;
        const shelfCategory = category;
        const requestFn = (additionalParams: string) =>
          this.sendRequest('search', body, { additionalParams, signal });
        results.push(
          ...((await getContinuations(
            res.musicShelfRenderer,
            'musicShelfContinuation',
            limit - results.length,
            requestFn,
            (c) => parseSearchResults(c, shelfResultType, shelfCategory),
          )) as SearchResult[]),
        );
      }
    }
    return results;
  },

  async getSearchSuggestions<Detailed extends boolean = false>(
    this: ClientContext,
    query: string,
    options: SearchSuggestionsOptions<Detailed> = {},
  ): Promise<Detailed extends true ? SearchSuggestion[] : string[]> {
    const response = await this.sendRequest(
      'music/get_search_suggestions',
      { input: query },
      { signal: options.signal },
    );
    return parseSearchSuggestions(response, options.detailedRuns ?? false) as Detailed extends true
      ? SearchSuggestion[]
      : string[];
  },

  async removeSearchSuggestions(
    this: ClientContext,
    suggestions: readonly SearchSuggestion[],
    options: RemoveSearchSuggestionsOptions = {},
  ): Promise<boolean> {
    this.checkAuth();
    if (!suggestions.some((s) => s.fromHistory)) {
      throw new YTMusicUserError(
        'No search result from history provided. Please run getSearchSuggestions first to retrieve suggestions. ' +
          'Ensure that you have searched a similar term before.',
      );
    }
    const indices = options.indices ?? suggestions.map((_, i) => i);
    if (indices.some((i) => i >= suggestions.length || i < 0)) {
      throw new YTMusicUserError(
        'Index out of range. Index must be smaller than the length of suggestions',
      );
    }
    const feedbackTokens = indices
      .map((i) => suggestions[i]!.feedbackToken)
      .filter((t): t is string => t != null);
    if (feedbackTokens.length === 0) return false;

    const response = await this.sendRequest(
      'feedback',
      { feedbackTokens },
      { signal: options.signal, retry: false },
    );
    return Boolean(nav(response, ['feedbackResponses', 0, 'isProcessed'], true));
  },
};

export interface SearchSuggestionsOptions<Detailed extends boolean = false> extends CallOptions {
  detailedRuns?: Detailed;
}

export interface RemoveSearchSuggestionsOptions extends CallOptions {
  indices?: readonly number[];
}

export type SearchMethods = typeof searchMethods;
