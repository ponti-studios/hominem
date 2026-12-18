import { requireNativeModule } from 'expo';

export type CalendarPermissionStatus = 'authorized' | 'denied' | 'notDetermined';

export interface CalendarEventSummary {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  isAllDay: boolean;
  location: string | null;
  calendarTitle: string | null;
  isEditable: boolean;
}

export interface CalendarEvent extends CalendarEventSummary {
  notes?: string | null;
  participants?: string[];
  recurrenceDescription?: string | null;
}

export interface CalendarDraft {
  title: string;
  startDate: string;
  endDate: string;
  isAllDay: boolean;
  location: string | null;
  notes: string | null;
  recurrenceRule?: string | null;
}

export interface TaskBusyInterval {
  startDate: string;
  endDate: string;
}

export type CalendarEditorResult = 'saved' | 'deleted' | 'cancelled';

export interface CalendarOpening {
  startDate: string;
  endDate: string;
}

export type CalendarEventPatch = {
  title?: string;
  startDate?: string;
  endDate?: string;
  location?: string | null;
  notes?: string | null;
};

export type CalendarRecurrenceScope = 'thisEvent' | 'futureEvents';

type OnDeviceAIModuleType = {
  getCalendarPermissions(): Promise<CalendarPermissionStatus>;
  requestCalendarPermissions(): Promise<CalendarPermissionStatus>;
  listCalendarEventSummaries(startDate: string, endDate: string): Promise<CalendarEventSummary[]>;
  presentCalendarEvent(id: string): Promise<CalendarEditorResult>;
  presentCalendarDraft(draft: CalendarDraft): Promise<CalendarEditorResult>;
  findCalendarOpenings(
    startDate: string,
    endDate: string,
    durationMinutes: number,
    taskBusyIntervals: TaskBusyInterval[],
  ): Promise<CalendarOpening[]>;
  matchCalendarEvents(
    query: string,
    startDate: string,
    endDate: string,
  ): Promise<CalendarEventSummary[]>;
  createCalendarEvent(
    title: string,
    startDate: string,
    endDate: string,
    location: string | null,
    recurrenceRule?: string | null,
  ): Promise<CalendarEvent>;
  getCalendarEvent(id: string): Promise<CalendarEvent>;
  updateCalendarEvent(
    id: string,
    patch: CalendarEventPatch,
    recurrenceScope: CalendarRecurrenceScope,
  ): Promise<CalendarEvent>;
  deleteCalendarEvent(id: string, recurrenceScope: CalendarRecurrenceScope): Promise<void>;
  addListener(eventName: 'onCalendarStoreChanged', listener: () => void): { remove: () => void };
};

export default requireNativeModule<OnDeviceAIModuleType>('OnDeviceAI');
