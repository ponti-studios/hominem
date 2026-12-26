import {
  createHealthAppointment,
  listHealthAppointments,
  removeHealthAppointment,
  setHealthAppointmentStatus,
} from './appointments.repository';
import { applyKitchenEdit, getKitchenSnapshot } from './kitchen.repository';
import {
  createHealthSymptom,
  listHealthSymptoms,
  removeHealthSymptom,
  resolveHealthSymptom,
  updateHealthSymptom,
} from './symptoms.repository';

export const HealthRepository = {
  listSymptoms: listHealthSymptoms,
  createSymptom: createHealthSymptom,
  updateSymptom: updateHealthSymptom,
  resolveSymptom: resolveHealthSymptom,
  removeSymptom: removeHealthSymptom,
  listAppointments: listHealthAppointments,
  createAppointment: createHealthAppointment,
  setAppointmentStatus: setHealthAppointmentStatus,
  removeAppointment: removeHealthAppointment,
  getKitchenSnapshot,
  applyKitchenEdit,
};
