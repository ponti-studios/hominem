export type ChatClientTransportRequest = {
  url: string;
  init: RequestInit;
  signal?: AbortSignal;
};

export type ChatClientStreamRequest = ChatClientTransportRequest & {
  onChunk: (chunk: string) => void;
};

export type ChatClientStreamResult = { ok: boolean; status: number; errorMessage?: string };

export type ChatClientTransport = {
  request: (input: ChatClientTransportRequest) => Promise<Response>;
  stream: (input: ChatClientStreamRequest) => Promise<ChatClientStreamResult>;
};
