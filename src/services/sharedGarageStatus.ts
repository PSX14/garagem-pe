import { supabase } from '../lib/supabase';
import { getRemoteUserId } from '../state/remoteState';
import type { Garage } from '../domain/types';
import { sharedGaragePayload } from './sharedGarages';
import type { SharedGaragePublication } from './sharedGarages';
import type { PendingGarageChange } from '../state/accountStorage';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const identifier = /^[a-zA-Z0-9_-]{1,128}$/;
export interface SharedGarageStatus { revision: number; active: boolean }

async function assertAccount(account: string) {
  if (!uuid.test(account) || await getRemoteUserId() !== account) throw new Error('A conta mudou. Atualize suas vagas.');
}
function decode(value: unknown): SharedGarageStatus {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Situação da vaga inválida.');
  const row = value as Record<string, unknown>;
  if (typeof row.revision !== 'number' || !Number.isSafeInteger(row.revision) || row.revision < 1 || typeof row.active !== 'boolean') throw new Error('Situação da vaga inválida.');
  return { revision: row.revision, active: row.active };
}
export async function readSharedGarageStatus(account: string, garageId: string): Promise<SharedGarageStatus | null> {
  if (!identifier.test(garageId)) throw new Error('Vaga inválida.');
  await assertAccount(account);
  const { data, error } = await supabase.from('garages').select('id,owner_id,revision,active').eq('id', garageId).eq('owner_id', account).maybeSingle();
  if (error) throw new Error('Não foi possível consultar a vaga compartilhada.');
  await assertAccount(account);
  if (data === null) return null;
  if (data.id !== garageId || data.owner_id !== account) throw new Error('Situação da vaga inválida.');
  return decode(data);
}

/** Repetir apenas com os mesmos parâmetros e identificador após resposta incerta. */
export async function changeSharedGarageStatus(account: string, garageId: string, expectedRevision: number, active: boolean, requestId: string): Promise<SharedGarageStatus> {
  if (!identifier.test(garageId) || !uuid.test(requestId) || !Number.isSafeInteger(expectedRevision) || expectedRevision < 1 || expectedRevision >= Number.MAX_SAFE_INTEGER || typeof active !== 'boolean') throw new Error('Dados de alteração inválidos.');
  await assertAccount(account);
  let data: unknown;
  try {
    const result = await supabase.rpc('change_shared_garage_status', { p_id: garageId, p_expected: expectedRevision, p_active: active, p_request: requestId });
    if (result.error) throw result.error;
    data = result.data;
  } catch { throw new Error('Não foi possível confirmar a alteração. Atualize a vaga antes de tentar novamente.'); }
  await assertAccount(account);
  const rows = Array.isArray(data) ? data : [data];
  if (rows.length !== 1 || !rows[0] || typeof rows[0] !== 'object') throw new Error('Situação da vaga inválida.');
  const row = rows[0] as Record<string, unknown>;
  const result = decode({ revision: row.result_revision, active: row.result_active });
  if (result.revision !== expectedRevision + 1 || result.active !== active) throw new Error('Situação da vaga inválida.');
  return result;
}

/** A chamada precisa usar o mesmo pedido e a mesma versão em caso de resposta incerta. */
export async function editSharedGarage(account: string, garage: Garage, expectedRevision: number, requestId: string, declared: boolean): Promise<number> {
  if (!declared) throw new Error('Confirme que você tem autorização para anunciar a vaga.');
  return sendSharedGarageEdit(account, garage.id, sharedGaragePayload(garage, { allowPaused: true }), expectedRevision, requestId);
}

/** Uso interno para reenvio dos mesmos dados já validados e armazenados. */
export async function sendSharedGarageEdit(account: string, garageId: string, payload: SharedGaragePublication['payload'], expectedRevision: number, requestId: string): Promise<number> {
  if (!identifier.test(garageId)) throw new Error('Dados de alteração inválidos.');
  if (!uuid.test(requestId) || !Number.isSafeInteger(expectedRevision) || expectedRevision < 1 || expectedRevision >= Number.MAX_SAFE_INTEGER) throw new Error('Dados de alteração inválidos.');
  await assertAccount(account);
  let data: unknown;
  try {
    const result = await supabase.rpc('edit_shared_garage', { p_id: garageId, p_expected: expectedRevision, p_data: payload, p_declaration: true, p_request: requestId });
    if (result.error) throw result.error;
    data = result.data;
  } catch { throw new Error('Não foi possível confirmar a edição. Atualize a vaga antes de tentar novamente.'); }
  await assertAccount(account);
  const rows = Array.isArray(data) ? data : [data];
  if (rows.length !== 1 || !rows[0] || typeof rows[0] !== 'object') throw new Error('Revisão da vaga inválida.');
  const revision = (rows[0] as Record<string, unknown>).result_revision;
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision !== expectedRevision + 1) throw new Error('Revisão da vaga inválida.');
  return revision;
}

/** O servidor confirma que foi aplicado ou impede definitivamente o pedido atrasado. */
export async function resolveSharedGarageChange(account: string, request: PendingGarageChange): Promise<{ status: 'applied' | 'cancelled'; revision: number | null }> {
  if (!identifier.test(request.garageId) || !uuid.test(request.requestId) || !Number.isSafeInteger(request.expectedRevision)
    || request.expectedRevision < 1 || request.expectedRevision >= Number.MAX_SAFE_INTEGER) throw new Error('Dados de alteração inválidos.');
  await assertAccount(account);
  let data: unknown;
  try {
    const result = await supabase.rpc('resolve_shared_garage_change', {
      p_id: request.garageId, p_expected: request.expectedRevision, p_request: request.requestId, p_kind: request.kind,
      p_active: request.kind === 'status' ? request.active : null, p_data: request.kind === 'edit' ? request.payload : null,
    });
    if (result.error) throw result.error;
    data = result.data;
  } catch { throw new Error('Não foi possível resolver a alteração. A tentativa permanece salva neste aparelho.'); }
  await assertAccount(account);
  const rows = Array.isArray(data) ? data : [data];
  if (rows.length !== 1 || !rows[0] || typeof rows[0] !== 'object') throw new Error('Resposta de resolução inválida.');
  const row = rows[0] as Record<string, unknown>;
  if (row.result_status === 'cancelled' && row.result_revision === null) return { status: 'cancelled', revision: null };
  if (row.result_status === 'applied' && row.result_revision === request.expectedRevision + 1) return { status: 'applied', revision: row.result_revision as number };
  throw new Error('Resposta de resolução inválida.');
}
