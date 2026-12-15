// Shapes returned by the Hominem health RPC routes (services/api/src/rpc/routes/health.ts).
// Kept local so mobile never imports the DB package; the RPC types check these at call sites.

export interface HealthSymptom {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  painLevel: number | null;
  notes: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

type AppointmentStatus = 'upcoming' | 'completed' | 'cancelled';

export interface HealthAppointment {
  id: string;
  userId: string;
  doctorName: string;
  specialty: string;
  location: string;
  date: string;
  time: string;
  status: AppointmentStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export type KitchenUnit = 'g' | 'ml' | 'each' | 'packs';

export interface KitchenStock {
  id: number;
  name: string;
  unit: KitchenUnit;
  quantity: number;
}

interface KitchenMeal {
  id: string;
  label: string;
  at: string;
  undone: boolean;
  reversible: boolean;
  ingredients: string;
}

export interface KitchenSnapshot {
  stock: KitchenStock[];
  meals: KitchenMeal[];
}

export type KitchenEditRequest =
  | { kind: 'new'; name: string; unit: KitchenUnit; amount: number }
  | { kind: 'restock' | 'count'; item: string; amount: number }
  | { kind: 'meal'; name: string; ingredients: { item: string; amount: number }[] }
  | { kind: 'undo'; meal: string };

export interface HealthWeight {
  id: string;
  kg: number;
  measuredAt: string;
}

export interface HealthWorkout {
  id: string;
  activityType: string;
  startedAt: string;
  endedAt: string | null;
  durationS: number | null;
  calories: number | null;
  distanceM: number | null;
}
