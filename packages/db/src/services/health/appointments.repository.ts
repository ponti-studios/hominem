import type { Selectable } from 'kysely';

import { NotFoundError, ValidationError } from '../../errors';
import type { DbHandle } from '../../transaction';
import type { AppHealthAppointments } from '../../types/database';
import {
  APPOINTMENT_STATUSES,
  type AppointmentStatus,
  type HealthAppointment,
} from './health.contracts';
import { toIso } from './values';

type AppointmentRow = Selectable<AppHealthAppointments>;

function toAppointmentStatus(value: string): AppointmentStatus {
  const status = APPOINTMENT_STATUSES.find((candidate) => candidate === value);
  if (!status) throw new ValidationError(`Invalid appointment status: ${value}`);
  return status;
}

function splitVisitAt(value: string | Date): { date: string; time: string } {
  const d = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
  };
}

function toAppointmentDto(row: AppointmentRow): HealthAppointment {
  const { date, time } = splitVisitAt(row.visitAt);
  return {
    id: row.id,
    userId: row.ownerUserid,
    doctorName: row.doctorName,
    specialty: row.specialty,
    location: row.location,
    date,
    time,
    status: toAppointmentStatus(row.status),
    notes: row.notes,
    createdAt: toIso(row.createdat),
    updatedAt: toIso(row.updatedat),
  };
}

export async function listHealthAppointments(
  handle: DbHandle,
  input: { userId: string },
): Promise<HealthAppointment[]> {
  const rows = await handle
    .selectFrom('app.healthAppointments')
    .selectAll()
    .where('ownerUserid', '=', input.userId)
    .orderBy('visitAt', 'asc')
    .execute();
  return rows.map(toAppointmentDto);
}

export async function createHealthAppointment(
  handle: DbHandle,
  input: {
    userId: string;
    doctorName: string;
    specialty?: string;
    location?: string;
    date: string;
    time: string;
    notes?: string | null;
  },
): Promise<HealthAppointment> {
  const doctorName = input.doctorName.trim();
  if (doctorName.length < 1 || doctorName.length > 200) {
    throw new ValidationError('Enter a clinician or practice name.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^\d{2}:\d{2}$/.test(input.time)) {
    throw new ValidationError('Enter a valid date and time.');
  }
  const row = await handle
    .insertInto('app.healthAppointments')
    .values({
      ownerUserid: input.userId,
      doctorName,
      specialty: input.specialty?.trim() ?? '',
      location: input.location?.trim() ?? '',
      visitAt: new Date(`${input.date}T${input.time}:00.000Z`),
      notes: input.notes ?? null,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
  return toAppointmentDto(row);
}

export async function setHealthAppointmentStatus(
  handle: DbHandle,
  input: { userId: string; id: string; status: AppointmentStatus },
): Promise<HealthAppointment> {
  const row = await handle
    .updateTable('app.healthAppointments')
    .set({ status: input.status, updatedat: new Date() })
    .where('id', '=', input.id)
    .where('ownerUserid', '=', input.userId)
    .returningAll()
    .executeTakeFirst();
  if (!row) throw new NotFoundError('Health appointment');
  return toAppointmentDto(row);
}

export async function removeHealthAppointment(
  handle: DbHandle,
  input: { userId: string; id: string },
): Promise<void> {
  const result = await handle
    .deleteFrom('app.healthAppointments')
    .where('id', '=', input.id)
    .where('ownerUserid', '=', input.userId)
    .executeTakeFirst();
  if (Number(result.numDeletedRows) === 0) throw new NotFoundError('Health appointment');
}
