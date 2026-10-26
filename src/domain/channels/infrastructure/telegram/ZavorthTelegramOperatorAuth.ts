import {
  isChannelOperator,
  canChannelActorWriteLearning,
  isChannelHostMutationCommand,
} from '../domain/security/ChannelOperatorAuth.js';

export function isZavorthTelegramOperator(userId: string | number | null | undefined): boolean {
  return isChannelOperator(userId);
}

export function canTelegramActorWriteLearning(userId: string | number | null | undefined): boolean {
  return canChannelActorWriteLearning(userId);
}

export function isTelegramHostMutationCommand(text: string): boolean {
  return isChannelHostMutationCommand(text);
}
