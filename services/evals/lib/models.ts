export type Score = { passed: number; total: number };

export type ModelResult = {
  id: string;
  name: string;
  reply: Score;
  tools: Score;
  followUps: Score;
  actions: Score;
  toolP50Ms: number | null;
  usdPer1kToolTurns: number;
  errors: number;
};

export type Question = {
  name: string;
  input: string;
  criteria: string[];
  answers: Array<{ model: string; text: string; pass: boolean; reason: string }>;
};

export type ModelsData = {
  judgeModel: string;
  trials: number;
  results: ModelResult[];
  questions: Question[];
};
