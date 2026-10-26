import { config } from '../../../../shared/config/index.js';

export function isChannelOperator(
  userId: string | number | null | undefined,
  allowedUserIds: readonly (string | number)[] = config.allowedUserIds || []
): boolean {
  const id = String(userId || '').trim();
  if (!id) return false;
  const allowed = Array.isArray(allowedUserIds) ? allowedUserIds : [];
  return allowed.some((entry) => String(entry || '').trim() === id);
}

export function canChannelActorWriteLearning(
  userId: string | number | null | undefined,
  allowedUserIds: readonly (string | number)[] = config.allowedUserIds || []
): boolean {
  const id = String(userId || '').trim();
  if (!id) return false;
  const allowed = (Array.isArray(allowedUserIds) ? allowedUserIds : [])
    .map((entry) => String(entry || '').trim())
    .filter(Boolean);
  if (allowed.length === 0) return true;
  return isChannelOperator(id, allowed);
}

export function isChannelHostMutationCommand(text: string): boolean {
  const normalized = String(text || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!normalized) return false;
  return (
    normalized === '/setup skip' ||
    normalized === '/setup reset' ||
    normalized === '/learning forget' ||
    normalized === 'skip setup' ||
    normalized === 'reset setup' ||
    normalized === 'forget learning' ||
    normalized === 'pular setup' ||
    normalized === 'refazer setup' ||
    normalized === 'desfazer aprendizado pref-1' ||
    normalized.startsWith('desfazer aprendizado')
  );
}
