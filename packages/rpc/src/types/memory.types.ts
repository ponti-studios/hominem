export type Memory = {
  id: string;
  title: string | null;
  content: string;
  excerpt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MemoriesListOutput = {
  memories: Memory[];
  next: string | null;
  serverTime: string;
};

export type MemoryStampsOutput = {
  memories: { id: string; updatedAt: string }[];
  next: string | null;
  serverTime: string;
};

export type MemoryUpdateInput = {
  title?: string | null;
  content?: string;
};

export type MemoryUpdateOutput = Memory;
export type MemoryDeleteOutput = Memory;
