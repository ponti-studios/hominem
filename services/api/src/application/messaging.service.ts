import { db } from '@hominem/db/core';
import { MessagingRepository } from '@hominem/db/messaging';

/** Application boundary for Telegram identity linking and inbound bookkeeping. */

export function getActiveTelegramForOwner(ownerUserId: string) {
  return MessagingRepository.getActiveForOwner(db, ownerUserId);
}

export function getActiveTelegramForUser(externalUserId: string) {
  return MessagingRepository.getActiveForTelegramUser(db, externalUserId);
}

export function createTelegramLinkCode(input: { ownerUserId: string; codeHash: string }) {
  return MessagingRepository.createLinkCode(db, input);
}

export function consumeTelegramLinkCode(input: {
  codeHash: string;
  externalUserId: string;
  externalChatId: string;
  expectedOwnerUserId: string;
}) {
  return MessagingRepository.consumeLinkCode(input);
}

export function markTelegramInbound(identityId: string) {
  return MessagingRepository.markInbound(db, identityId);
}

export function revokeTelegramForOwner(ownerUserId: string) {
  return MessagingRepository.revokeForOwner(db, ownerUserId);
}
