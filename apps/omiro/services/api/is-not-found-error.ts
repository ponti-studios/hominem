import { isObject } from '@hominem/utils';

/** The record was deleted, here or on another device, so asking again will not help. */
export function isNotFoundError(error: unknown): boolean {
  return isObject(error) && 'status' in error && error.status === 404;
}
