import {
  fetchGooglePlaceDetails,
  fetchGooglePlaceSuggestions,
  type GooglePlaceSuggestion,
} from '@hominem/utils/google-maps';
import { TextInput } from '@ponti-studios/ui/forms';
import { MapPin, Search } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';

import { useCreateSavedPlace } from '../hooks/use-places';

const DEFAULT_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? '').trim();

function newSessionToken() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function ManualPlaceDialog() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const navigate = useNavigate();
  const createPlace = useCreateSavedPlace();
  const trimmedName = name.trim();

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!trimmedName) return;
    const lat = latitude.trim() === '' ? null : Number(latitude);
    const lng = longitude.trim() === '' ? null : Number(longitude);
    createPlace.mutate(
      {
        googleMapsId: `manual-${crypto.randomUUID()}`,
        name: trimmedName,
        address: address.trim() || null,
        latitude: lat !== null && Number.isFinite(lat) ? lat : null,
        longitude: lng !== null && Number.isFinite(lng) ? lng : null,
      },
      {
        onSuccess: (place) => {
          setOpen(false);
          setName('');
          setAddress('');
          setLatitude('');
          setLongitude('');
          void navigate(`/places/${place.id}`);
        },
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="h-10 px-4" type="button" variant="outline">
          Add manually
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a place</DialogTitle>
        </DialogHeader>
        <form className="flex flex-col gap-3" onSubmit={handleSubmit}>
          <TextInput
            label="Name"
            name="name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <TextInput
            label="Address"
            name="address"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
          />
          <div className="grid grid-cols-2 gap-3">
            <TextInput
              label="Latitude"
              name="latitude"
              type="number"
              step="any"
              value={latitude}
              onChange={(event) => setLatitude(event.target.value)}
            />
            <TextInput
              label="Longitude"
              name="longitude"
              type="number"
              step="any"
              value={longitude}
              onChange={(event) => setLongitude(event.target.value)}
            />
          </div>
          {createPlace.isError ? (
            <p className="text-sm text-destructive-text">Could not save that place.</p>
          ) : null}
          <DialogFooter>
            <Button disabled={createPlace.isPending || !trimmedName} type="submit">
              {createPlace.isPending ? 'Saving…' : 'Save place'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Google Places search that saves the chosen place and opens it. */
export function PlaceSearch({ apiKey = DEFAULT_API_KEY }: { apiKey?: string }) {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<GooglePlaceSuggestion[]>([]);
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [pending, setPending] = useState(false);
  const sessionToken = useRef(newSessionToken()).current;
  const listId = useId();
  const navigate = useNavigate();
  const createPlace = useCreateSavedPlace();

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

  async function chooseSuggestion(suggestion: GooglePlaceSuggestion) {
    setSuggestions([]);
    setFocused(false);
    setPending(true);
    try {
      let label = suggestion.label;
      let latitude: number | null = null;
      let longitude: number | null = null;
      try {
        const details = await fetchGooglePlaceDetails({
          apiKey,
          placeId: suggestion.placeId,
          sessionToken,
        });
        label = details.label || label;
        latitude = details.latitude;
        longitude = details.longitude;
      } catch {
        // The prediction still carries enough to save a basic place.
      }
      const place = await createPlace.mutateAsync({
        googleMapsId: suggestion.placeId,
        name: suggestion.mainText || suggestion.label,
        address: label,
        latitude,
        longitude,
      });
      setQuery('');
      void navigate(`/places/${place.id}`);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-64 flex-1">
          <div className="relative">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              aria-activedescendant={
                activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined
              }
              aria-autocomplete="list"
              aria-controls={suggestions.length > 0 ? listId : undefined}
              aria-expanded={suggestions.length > 0}
              aria-label="Search for a place"
              className="h-10 pl-9"
              disabled={!apiKey || pending}
              onBlur={() => {
                setFocused(false);
                setActiveIndex(-1);
              }}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(-1);
              }}
              onFocus={() => setFocused(true)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown' && suggestions.length > 0) {
                  event.preventDefault();
                  setActiveIndex((current) => (current + 1) % suggestions.length);
                } else if (event.key === 'ArrowUp' && suggestions.length > 0) {
                  event.preventDefault();
                  setActiveIndex((current) =>
                    current <= 0 ? suggestions.length - 1 : current - 1,
                  );
                } else if (event.key === 'Enter' && activeIndex >= 0) {
                  event.preventDefault();
                  const suggestion = suggestions[activeIndex];
                  if (suggestion) void chooseSuggestion(suggestion);
                } else if (event.key === 'Escape') {
                  setSuggestions([]);
                  setFocused(false);
                }
              }}
              placeholder={
                apiKey
                  ? 'Search Google Places for somewhere to save…'
                  : 'Google Places API key not set'
              }
              role="combobox"
              value={query}
            />
            {suggestions.length > 0 ? (
              <ul
                className="absolute z-20 mt-1 w-full overflow-hidden rounded-lg border border-border bg-popover p-1 shadow-md"
                id={listId}
                role="listbox"
              >
                {suggestions.map((suggestion, index) => (
                  <li key={suggestion.placeId} role="option" aria-selected={index === activeIndex}>
                    <button
                      className="flex w-full items-start gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-muted"
                      id={`${listId}-option-${index}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        void chooseSuggestion(suggestion);
                      }}
                      type="button"
                    >
                      <MapPin
                        aria-hidden
                        className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                      />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{suggestion.mainText}</span>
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
          {!apiKey ? (
            <p className="mt-1.5 text-sm text-muted-foreground">
              Set <code>VITE_GOOGLE_MAPS_API_KEY</code> to search Google Places, or add one
              manually.
            </p>
          ) : null}
        </div>
        <ManualPlaceDialog />
      </div>
      {createPlace.isError ? (
        <p className="text-sm text-destructive-text">Could not save that place.</p>
      ) : null}
    </div>
  );
}
