import {
  fetchGooglePlaceDetails,
  fetchGooglePlaceSuggestions,
  googleMapsEmbedUrl,
  googleMapsSearchUrl,
  type GooglePlaceSuggestion,
} from '@hominem/utils/google-maps';
import { ExternalLink, MapPin } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

import { cn } from '~/lib/utils';

const DEFAULT_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim();

function fitHeight(field: HTMLTextAreaElement) {
  field.style.height = 'auto';
  field.style.height = `${field.scrollHeight}px`;
}

function newSessionToken() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function usePlaceSuggestions(input: {
  apiKey: string;
  focused: boolean;
  query: string;
  sessionToken: string;
}) {
  const [suggestions, setSuggestions] = useState<GooglePlaceSuggestion[]>([]);
  const { apiKey, focused, query, sessionToken } = input;

  useEffect(() => {
    if (!apiKey || !focused || query.trim().length < 3) {
      setSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetchGooglePlaceSuggestions({
        apiKey,
        query,
        sessionToken,
        signal: controller.signal,
      })
        .then((next) => {
          if (!controller.signal.aborted) setSuggestions(next.slice(0, 5));
        })
        .catch(() => {
          if (!controller.signal.aborted) setSuggestions([]);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [apiKey, focused, query, sessionToken]);

  return { suggestions, setSuggestions };
}

/**
 * Task location field: inline text saving like the other task rows, with
 * Google Places suggestions when an API key is configured and a map preview
 * once there is a location.
 */
export function TaskLocationField({
  value,
  onSave,
  apiKey = DEFAULT_API_KEY,
}: {
  value: string;
  onSave: (value: string) => Promise<boolean>;
  apiKey?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [previewLocation, setPreviewLocation] = useState(value.trim());
  const [activeIndex, setActiveIndex] = useState(-1);
  const [lookupPending, setLookupPending] = useState(false);
  const reverting = useRef(false);
  const saving = useRef<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const sessionToken = useRef(newSessionToken()).current;
  const listId = useId();
  const shown = draft ?? value;
  const { suggestions, setSuggestions } = usePlaceSuggestions({
    apiKey,
    focused,
    query: shown,
    sessionToken,
  });

  useLayoutEffect(() => {
    setPreviewLocation(value.trim());
  }, [value]);

  useLayoutEffect(() => {
    if (ref.current) fitHeight(ref.current);
  }, [shown]);

  useLayoutEffect(() => {
    const field = ref.current;
    if (!field || typeof ResizeObserver === 'undefined') return;
    let width = field.clientWidth;
    const observer = new ResizeObserver(() => {
      if (field.clientWidth === width) return;
      width = field.clientWidth;
      fitHeight(field);
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, []);

  async function commit() {
    const next = draft?.trim();
    if (reverting.current || next === undefined) {
      reverting.current = false;
      setDraft(null);
      return;
    }
    if (next === (saving.current ?? value)) {
      if (saving.current === null) setDraft(null);
      return;
    }
    saving.current = next;
    const saved = await onSave(next);
    if (saving.current === next) saving.current = null;
    if (saved) {
      setPreviewLocation(next);
      setDraft((current) => (current === draft ? null : current));
    }
  }

  async function chooseSuggestion(suggestion: GooglePlaceSuggestion) {
    setSuggestions([]);
    setActiveIndex(-1);
    setFocused(false);
    setDraft(suggestion.label);
    setPreviewLocation(suggestion.label);
    setLookupPending(true);
    let label = suggestion.label;
    try {
      const details = await fetchGooglePlaceDetails({
        apiKey,
        placeId: suggestion.placeId,
        sessionToken,
      });
      if (details.label) label = details.label;
    } catch {
      // Saving the prediction text is still useful if details are unavailable.
    } finally {
      setLookupPending(false);
    }
    setDraft(label);
    setPreviewLocation(label);
    const saved = await onSave(label);
    if (saved) setDraft((current) => (current === label ? null : current));
  }

  return (
    <div className="min-w-0">
      <div className="relative">
        <textarea
          aria-activedescendant={activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined}
          aria-autocomplete="list"
          aria-controls={suggestions.length > 0 ? listId : undefined}
          aria-expanded={suggestions.length > 0}
          aria-label="Location"
          className={cn(
            'block w-[calc(100%+1rem)] resize-none overflow-hidden rounded-md bg-transparent text-sm leading-7 outline-none',
            'placeholder:text-muted-foreground/70 hover:bg-muted/40 focus:bg-muted/40',
            '-mx-2 px-2 py-0.5 transition-colors',
          )}
          maxLength={500}
          onBlur={() => {
            setFocused(false);
            setSuggestions([]);
            setActiveIndex(-1);
            void commit();
          }}
          onChange={(event) => {
            setDraft(event.target.value.replace(/\n/g, ' '));
            setActiveIndex(-1);
          }}
          onFocus={() => {
            setFocused(true);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              if (suggestions.length > 0) {
                setSuggestions([]);
                setActiveIndex(-1);
                return;
              }
              reverting.current = true;
              event.currentTarget.blur();
            } else if (event.key === 'ArrowDown' && suggestions.length > 0) {
              event.preventDefault();
              setActiveIndex((current) => (current + 1) % suggestions.length);
            } else if (event.key === 'ArrowUp' && suggestions.length > 0) {
              event.preventDefault();
              setActiveIndex((current) => (current <= 0 ? suggestions.length - 1 : current - 1));
            } else if (event.key === 'Enter') {
              event.preventDefault();
              const suggestion = activeIndex >= 0 ? suggestions[activeIndex] : undefined;
              if (suggestion) {
                void chooseSuggestion(suggestion);
              } else {
                event.currentTarget.blur();
              }
            }
          }}
          placeholder="Add a location"
          ref={ref}
          role="combobox"
          rows={1}
          value={shown}
        />
        {suggestions.length > 0 ? (
          <ul
            className="absolute top-full left-0 z-30 mt-1 w-full overflow-hidden rounded-xl border border-border bg-popover p-1 shadow-lg"
            id={listId}
            role="listbox"
          >
            {suggestions.map((suggestion, index) => (
              <li key={suggestion.placeId} role="presentation">
                <button
                  aria-selected={index === activeIndex}
                  className={cn(
                    'flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none',
                    index === activeIndex && 'bg-muted',
                  )}
                  id={`${listId}-option-${index}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    void chooseSuggestion(suggestion);
                  }}
                  role="option"
                  type="button"
                >
                  <MapPin aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0">
                    <span className="block truncate text-foreground">{suggestion.mainText}</span>
                    {suggestion.secondaryText ? (
                      <span className="block truncate text-xs text-muted-foreground">
                        {suggestion.secondaryText}
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {lookupPending ? (
        <p className="mt-1 text-xs text-muted-foreground" role="status">
          Looking up address…
        </p>
      ) : null}
      {previewLocation ? (
        <div className="mt-2 space-y-1.5">
          <div className="overflow-hidden rounded-xl border border-border bg-muted">
            <iframe
              className="h-36 w-full border-0"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              src={googleMapsEmbedUrl(previewLocation)}
              title={`Map preview for ${previewLocation}`}
            />
          </div>
          <a
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            href={googleMapsSearchUrl(previewLocation)}
            rel="noreferrer"
            target="_blank"
          >
            <ExternalLink aria-hidden className="size-3.5" />
            Open in Google Maps
          </a>
        </div>
      ) : null}
    </div>
  );
}
