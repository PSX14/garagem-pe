import type { Garage } from '../domain/types';
import { clearResolvedPendingGarageChange, loadPendingGarageChange, savePendingGarageChange } from '../state/accountStorage';
import type { PendingGarageChange } from '../state/accountStorage';
import { getRemoteUserId } from '../state/remoteState';
import { sharedGaragePayload } from './sharedGarages';
import type { SharedGaragePublication } from './sharedGarages';
import { changeSharedGarageStatus, resolveSharedGarageChange, sendSharedGarageEdit } from './sharedGarageStatus';

async function assertAccount(account: string) {
  if (await getRemoteUserId() !== account) throw new Error('A conta mudou. Atualize suas vagas.');
}
async function send(account: string, request: PendingGarageChange): Promise<{ revision: number; pendingCleared: boolean }> {
  await assertAccount(account);
  const revision = request.kind === 'status'
    ? (await changeSharedGarageStatus(account, request.garageId, request.expectedRevision, request.active, request.requestId)).revision
    : await sendSharedGarageEdit(account, request.garageId, request.payload, request.expectedRevision, request.requestId);
  await assertAccount(account);
  try { await clearResolvedPendingGarageChange(account, request); return { revision, pendingCleared: true }; }
  catch { return { revision, pendingCleared: false }; }
}

/** Persiste antes de chamar o servidor; falhas deixam a tentativa disponível. */
export async function submitSharedGarageStatus(account: string, garageId: string, expectedRevision: number, active: boolean, requestId: string) {
  const request: PendingGarageChange = { kind: 'status', garageId, expectedRevision, active, requestId };
  await assertAccount(account);
  await savePendingGarageChange(account, request);
  return send(account, request);
}
export async function submitSharedGarageEdit(account: string, garage: Garage, expectedRevision: number, requestId: string, declared: boolean) {
  if (!declared) throw new Error('Confirme que você tem autorização para anunciar a vaga.');
  return submitSharedGarageEditSnapshot(account, garage.id, sharedGaragePayload(garage, { allowPaused: true }), expectedRevision, requestId, declared);
}
/** Recebe a mesma cópia apresentada ao proprietário na comparação. */
export async function submitSharedGarageEditSnapshot(account: string, garageId: string, payload: SharedGaragePublication['payload'], expectedRevision: number, requestId: string, declared: boolean) {
  if (!declared) throw new Error('Confirme que você tem autorização para anunciar a vaga.');
  const request: PendingGarageChange = { kind: 'edit', garageId, expectedRevision, requestId, payload };
  await assertAccount(account);
  await savePendingGarageChange(account, request);
  return send(account, request);
}
/** Retenta somente a operação persistida, com o mesmo identificador e conteúdo. */
export async function retryPendingGarageChange(account: string) {
  await assertAccount(account);
  const request = await loadPendingGarageChange(account);
  if (!request) throw new Error('Não há alteração pendente nesta conta.');
  return send(account, request);
}

/** Exige confirmação explícita na interface: uma alteração não aplicada será cancelada. */
export async function resolvePendingGarageChange(account: string) {
  await assertAccount(account);
  const request = await loadPendingGarageChange(account);
  if (!request) throw new Error('Não há alteração pendente nesta conta.');
  const result = await resolveSharedGarageChange(account, request);
  await assertAccount(account);
  try { await clearResolvedPendingGarageChange(account, request); return { ...result, pendingCleared: true }; }
  catch { return { ...result, pendingCleared: false }; }
}
