// Ambient declaration so import.meta.env stays literal without leaking into published types.
interface ImportMeta {
  readonly env?: unknown;
}
