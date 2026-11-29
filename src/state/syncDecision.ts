import type { AppState } from '../domain/types';

/** A network error is not evidence that a remote copy is absent. */
export type RemoteSnapshot =
  | { status: 'available'; state: AppState }
  | { status: 'missing' }
  | { status: 'unavailable' };

export type SyncDecision = 'empty' | 'use-local' | 'use-remote' | 'identical' | 'conflict' | 'offline';

/** JSON objects are unordered; arrays retain their order. */
function equalJson(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length
      && left.every((item, index) => equalJson(item, right[index]));
  }
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const keys = Object.keys(leftRecord);
  return keys.length === Object.keys(rightRecord).length
    && keys.every(key => Object.prototype.hasOwnProperty.call(rightRecord, key) && equalJson(leftRecord[key], rightRecord[key]));
}

export function sameState(left: AppState, right: AppState): boolean {
  return equalJson(left, right);
}

/** Never pick a winner silently when two independent copies differ. */
export function decideSync(local: AppState | null, remote: RemoteSnapshot): SyncDecision {
  if (remote.status === 'unavailable') return 'offline';
  if (remote.status === 'missing') return local ? 'use-local' : 'empty';
  if (!local) return 'use-remote';
  return sameState(local, remote.state) ? 'identical' : 'conflict';
}
