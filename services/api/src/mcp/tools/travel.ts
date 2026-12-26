import { getTravelAirport, listTravelAirports } from '../../application/airport-catalogue.service';
/**
 * Place and Travel model. A person discovers and saves places and records independent
 * relationships and events involving them. A physical location has one canonical Place per owner
 * (app.places, owner-scoped UUID). Do not encode the rest as one status field on Place.
 * - Travel place (app.travel_places): travel intent and archive state only, unique
 *   (owner_userid, place_id). A Place may exist with none, for example one used only by a Visit.
 * - Journey: a planned or completed home-to-home trip. Journey stop: one ordered occurrence at a
 *   Place within it, unique (journey_id, seq); repeated stops at one Place are allowed, and a stop
 *   needs no Travel place. Transport: a leg between endpoints, optionally linked to the stops it
 *   leaves and reaches; a leg is not a Place visit. Stay: lodging evidence, planned or historical.
 * - Visit: a dated, provenanced occurrence that references a Place directly. An explicit Visit is
 *   not counted twice when summaries are derived from stops.
 * - Residence is not Travel data (tools are place_residence_*): one parent per (owner, Place) and
 *   one app.place_residence_periods row per lived-in interval (start, nullable end, ongoing flag,
 *   precision, note), sorted deterministically and grouped into `periods[]`. An unknown end is not
 *   ongoing; never invent an end date or ongoing state. At most one ongoing period per person
 *   across all Places. `Lived in` is import vocabulary only, never a persisted status.
 *
 * Identity. UUIDs are the persisted identities and no table or tool returns sheet legacy ids.
 * Names, country and nearby coordinates are never proof that two Places are the same, so never
 * merge on them. With provider identity, store a provider-qualified source reference unique by
 * (owner_userid, provider, provider_place_id); otherwise keep Places separate until a person or
 * operator reconciles them. Id-less writes converge by: Travel place (owner, place); Journey exact
 * (owner, name, startDate, endDate) or UUID; stop UUID or (journey, seq); Transport UUID or the exact
 * journey, date, origin, destination, carrier and number; Stay UUID or (segment, property,
 * checkIn); Residence UUID or (owner, place), with periods matched by UUID, never dates alone.
 * Ambiguous Place references are rejected, not guessed. Source ids in an import are payload-local
 * aliases and are never stored. `travel_export` is native-only and round-trips UUIDs.
 *
 * Integrity: personal tables have row-level security and owner-safe foreign keys; one Travel place
 * and one Residence per Place; place search data stays separate from personal Place rows and never
 * exposes another owner's notes. Do not use public Nominatim for product autocomplete.
 *
 * Authorization. Reads need `travel:read`, mutations `travel:write` (dry runs too). Every mutation
 * is owner-scoped, validated and audited; multi-row operations are atomic; dry-run returns the same
 * projected counters and validation as a real run without writing rows or audit events. Import,
 * reconciliation and maintenance never silently repair source discrepancies.
 *
 * `travel_countries` groups places by canonical country code (unresolvable countries are omitted)
 * with independent presence evidence: Journey stops, layovers, Visits and Residence periods. It
 * picks no single definition of "visited" and returns no count, since that depends on the question.
 * A layover is two consecutive air legs in a Journey, ordered by date then creation time then id,
 * whose arrival and onward-departure airport codes match, with neither endpoint linked to a stop;
 * undated legs establish none. The response carries both transport ids.
 *
 * Airports have two layers. OurAirports reference rows are operator-refreshed (atomic, removed
 * rows kept inactive, drift logged for pinned or leg-referenced fields) and never written by tools.
 * Travel curation is keyed by code with `servesPlace`, notes and optional coordinate pins, and
 * supports endpoints absent from OurAirports (NYP). An endpoint is valid if either layer resolves
 * it or a leg already uses it, and everything must work with an empty reference layer. Closed
 * airports (SXF, MJV) stay valid through curation or a historical leg. `servesPlace` names the real
 * destination (BNK serves Byron Bay). Distances use pinned coordinates and must not drift on
 * refresh. `travel_airport_update` is the only airport write; there is no airport create, merge,
 * delete or request tool.
 */
import { importTravelRows } from '../../application/travel-import.service';
import { listTravelCountries } from '../../application/travel-presence.service';
import {
  getTravelJourney,
  getTravelPlace,
  getTravelSegment,
  getTravelWishlist,
  listTravelIdeas,
  listTravelJourneys,
  listTravelPlaces,
  listTravelSegments,
  listTravelStays,
  listTravelTransport,
  lookupTravelBooking,
} from '../../application/travel-read.service';
import { listTripHistory } from '../../application/travel.service';
import {
  travelImportInputSchema,
  nativeTravelRows,
  travelImportOutputSchema,
} from '../../schemas/travel-import.schema';
import {
  travelAirportGetInputSchema,
  travelAirportListInputSchema,
  travelAirportListOutputSchema,
  travelBookingLookupInputSchema,
  travelBookingLookupOutputSchema,
  travelCountriesInputSchema,
  travelCountriesOutputSchema,
  travelEntityOutputSchema,
  travelIdeaListInputSchema,
  travelIdeaListOutputSchema,
  travelJourneyGetInputSchema,
  travelJourneyListInputSchema,
  travelJourneyListOutputSchema,
  travelPlaceGetInputSchema,
  travelPlaceListInputSchema,
  travelPlaceListOutputSchema,
  travelSegmentGetInputSchema,
  travelSegmentListInputSchema,
  travelSegmentListOutputSchema,
  travelStayListInputSchema,
  travelStayListOutputSchema,
  travelTransportListInputSchema,
  travelTransportListOutputSchema,
  travelWishlistInputSchema,
  travelWishlistOutputSchema,
} from '../../schemas/travel-read.schema';
import { tripHistoryInputSchema, tripHistoryOutputSchema } from '../../schemas/travel.schema';
import { registerTool } from '../tool-registry';

registerTool(
  {
    name: 'trip_history',
    title: 'Trip history',
    description: 'Lists past and upcoming trips, newest first, with attendee names.',
    inputSchema: tripHistoryInputSchema,
    outputSchema: tripHistoryOutputSchema,
    readOnly: true,
    scopes: ['travel:read'],
    resultCap: 50,
    guidance: {
      whenToUse: 'The user asks about past or upcoming trips, destinations, dates, or attendees.',
      whenNotToUse:
        'Do not use for restaurant or venue visits without a travel question. This covers legacy calendar trips and can be empty: for where the user travelled, also check travel_journey_list.',
      produces: ['trip ids', 'trip dates', 'trip destinations', 'attendee names'],
    },
  },
  (ownerUserId, input) => listTripHistory(ownerUserId, input),
);
const readTool = {
  readOnly: true,
  scopes: ['travel:read'],
  resultCap: 200,
} as const;

registerTool(
  {
    ...readTool,
    name: 'travel_journey_list',
    title: 'List travel journeys',
    description:
      'Lists journeys with derived stop summaries and filters. Mode: read-only. Use when: the user asks for trips, journeys, or a date range. Do not use when: the user asks only for legacy calendar trips; use trip_history. Prerequisites: none. Produces: journey UUIDs.',
    inputSchema: travelJourneyListInputSchema,
    outputSchema: travelJourneyListOutputSchema,
  },
  (owner, input) => listTravelJourneys(owner, input),
);
registerTool(
  {
    ...readTool,
    name: 'travel_journey_get',
    title: 'Get travel journey',
    description:
      'Returns a complete journey dossier with stops, legs, resolved airports, distances, and stays. Mode: read-only. Use when: the user asks about one journey. Do not use when: a list or aggregate answers the question. Prerequisites: identify by UUID. Produces: journey, segment, transport, airport, and stay ids.',
    inputSchema: travelJourneyGetInputSchema,
    outputSchema: travelEntityOutputSchema,
  },
  (owner, input) => getTravelJourney(owner, input),
);
registerTool(
  {
    ...readTool,
    name: 'travel_segment_list',
    title: 'List travel segments',
    description:
      'Lists journey stops with optional journey, place, and date filters. Mode: read-only. Use when: the user asks which places a journey includes or when a stop occurred. Do not use when: the full journey dossier is needed. Prerequisites: none. Produces: segment and journey ids.',
    inputSchema: travelSegmentListInputSchema,
    outputSchema: travelSegmentListOutputSchema,
  },
  (owner, input) => listTravelSegments(owner, input),
);
registerTool(
  {
    ...readTool,
    name: 'travel_segment_get',
    title: 'Get travel segment',
    description:
      'Returns one stop with its journey, arrival and departure legs, and stays. Mode: read-only. Use when: the user asks about a particular stop. Do not use when: they mean a restaurant or venue visit. Prerequisites: identify by UUID. Produces: segment, journey, leg, and stay ids.',
    inputSchema: travelSegmentGetInputSchema,
    outputSchema: travelEntityOutputSchema,
  },
  (owner, input) => getTravelSegment(owner, input),
);
registerTool(
  {
    ...readTool,
    name: 'travel_place_list',
    title: 'List travel places',
    description:
      'Lists canonical travel places with derived visit and residence relationships. Mode: read-only. Use when: the user asks about destinations, countries, or visited and wanted places. Do not use when: they ask about venues or restaurants; use place_visit_history. Prerequisites: none. Produces: travel place UUIDs.',
    inputSchema: travelPlaceListInputSchema,
    outputSchema: travelPlaceListOutputSchema,
  },
  (owner, input) => listTravelPlaces(owner, input),
);
registerTool(
  {
    ...readTool,
    name: 'travel_place_get',
    title: 'Get travel place',
    description:
      'Returns one travel place with visit history, residence periods, and derived relationships. Mode: read-only. Use when: the user asks if or when they visited or lived in a destination. Do not use when: they ask about a restaurant, venue, or address visit. Prerequisites: identify by UUID. Produces: place, journey, segment, and residence ids.',
    inputSchema: travelPlaceGetInputSchema,
    outputSchema: travelEntityOutputSchema,
  },
  (owner, input) => getTravelPlace(owner, input),
);
registerTool(
  {
    ...readTool,
    name: 'travel_countries',
    title: 'List travel presence evidence by country',
    description:
      'Returns places grouped by country with all recorded presence evidence: itinerary stops, connected-flight layovers, visits, and residence periods. A place can have multiple evidence types. Mode: read-only. Use when: the user asks where they have been, lived, stopped, or had a layover, or asks for country totals. Do not treat a layover as a destination stop or collapse multiple evidence types. Prerequisites: none. Produces: country identities, places, evidence types, dates, and source record IDs.',
    inputSchema: travelCountriesInputSchema,
    outputSchema: travelCountriesOutputSchema,
  },
  (owner) => listTravelCountries(owner),
);
registerTool(
  {
    ...readTool,
    name: 'travel_transport_list',
    title: 'List travel transport',
    description:
      'Lists flights and rail legs with airport and served-place resolution. Mode: read-only. Use when: the user asks about flights, trains, carriers, routes, dates, or bookings. Do not use when: they ask about lodging. Prerequisites: none. Produces: transport, journey, and airport codes.',
    inputSchema: travelTransportListInputSchema,
    outputSchema: travelTransportListOutputSchema,
  },
  (owner, input) => listTravelTransport(owner, input),
);
registerTool(
  {
    ...readTool,
    name: 'travel_airport_list',
    title: 'Search airport catalogue',
    description:
      'Searches the working set by default, or the shared OurAirports reference data by code, name, city, or country when a query is supplied. Scheduled-service airports rank first, with smaller fields searchable. Mode: read-only. Use when: the user needs to select an airport or inspect a used endpoint. Prerequisites: none. Produces: reference provenance, curation, and endpoint codes.',
    inputSchema: travelAirportListInputSchema,
    outputSchema: travelAirportListOutputSchema,
  },
  (owner, input) => listTravelAirports(owner, input),
);
registerTool(
  {
    ...readTool,
    name: 'travel_airport_get',
    title: 'Get travel airport',
    description:
      'Gets the resolved airport or station by code, including OurAirports and travel curation provenance. Mode: read-only. Use when: the user asks what an endpoint code resolves to. Do not use when: they ask about venues. Prerequisites: provide a code. Produces: reference and curation state for that code.',
    inputSchema: travelAirportGetInputSchema,
    outputSchema: travelEntityOutputSchema,
  },
  (owner, input) => getTravelAirport(owner, input.code),
);
registerTool(
  {
    ...readTool,
    name: 'travel_stay_list',
    title: 'List travel stays',
    description:
      'Lists lodging records with optional city, journey, segment, and evidence filters. Mode: read-only. Use when: the user asks where they stayed or about lodging plans. Do not use when: they ask about flight or rail bookings. Prerequisites: none. Produces: stay, journey, and segment ids.',
    inputSchema: travelStayListInputSchema,
    outputSchema: travelStayListOutputSchema,
  },
  (owner, input) => listTravelStays(owner, input),
);
registerTool(
  {
    ...readTool,
    name: 'travel_booking_lookup',
    title: 'Look up travel booking',
    description:
      'Searches transport and lodging bookings by exact or partial booking reference. Mode: read-only. Use when: the user provides a travel booking reference. Do not use when: they ask for all legs or stays. Prerequisites: booking reference. Produces: matching transport and stay ids.',
    inputSchema: travelBookingLookupInputSchema,
    outputSchema: travelBookingLookupOutputSchema,
  },
  (owner, input) => lookupTravelBooking(owner, input),
);
registerTool(
  {
    ...readTool,
    name: 'travel_wishlist',
    title: 'Show travel wishlist',
    description:
      'Returns wanted places, unlinked wishlist stays, and open experience ideas in separate sections. Mode: read-only. Use when: the user asks what travel plans or ideas are on their wish list. Do not use when: they ask for completed visits. Prerequisites: none. Produces: place, stay, and idea ids.',
    inputSchema: travelWishlistInputSchema,
    outputSchema: travelWishlistOutputSchema,
  },
  (owner, input) => getTravelWishlist(owner, input),
);
registerTool(
  {
    ...readTool,
    name: 'travel_idea_list',
    title: 'List travel ideas',
    description:
      'Lists travel ideas by status and type. Mode: read-only. Use when: the user asks about recorded travel ideas. Do not use when: they ask for the full travel wish list. Prerequisites: none. Produces: idea UUIDs.',
    inputSchema: travelIdeaListInputSchema,
    outputSchema: travelIdeaListOutputSchema,
  },
  (owner, input) => listTravelIdeas(owner, input),
);

registerTool(
  {
    readOnly: false,
    scopes: ['travel:write'],
    destructive: true,
    idempotent: true,
    standaloneWrite: true,
    requiresConfirmation: true,
    name: 'travel_import',
    title: 'Travel Import',
    description:
      'Batch upsert the seven travel entities from sheet-shaped rows. Append is idempotent; replace clears this user’s travel records first and requires explicit confirmation. dryRun validates and projects counts without writing.',
    inputSchema: travelImportInputSchema,
    outputSchema: travelImportOutputSchema,
    resultCap: 1000,
    guidance: {
      whenToUse: 'Import or reconcile a batch of travel records.',
      whenNotToUse: 'Do not use replace without explicit confirmation or bypass row rejections.',
    },
    preview: async (_ownerUserId, input) => {
      const parsed = travelImportInputSchema.safeParse(input);
      if (!parsed.success) return null;
      const { mode, dryRun, iUnderstand } = parsed.data;
      const rows = parsed.data.entities ? nativeTravelRows(parsed.data.entities) : parsed.data.rows;
      if (mode !== 'replace' || dryRun || iUnderstand) return null;
      const count = Object.values(rows).reduce(
        (total, entityRows) => total + (Array.isArray(entityRows) ? entityRows.length : 0),
        0,
      );
      return { mode: 'replace', count };
    },
  },
  (ownerUserId, input) => importTravelRows(ownerUserId, input),
);
