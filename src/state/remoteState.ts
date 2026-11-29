import type { AppState } from '../domain/types';
import { supabase } from '../lib/supabase';
import { isAppState } from './persistence';

const STATE_SCHEMA_VERSION = 2;
type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

/**
 * The device remains the immediate source of truth, so the app works after a
 * restart and when temporarily offline. Signed-in users additionally get a
 * private, RLS-protected copy tied to their Supabase account.
 */
export async function getRemoteUserId(): Promise<string> {
  const { data: userResult, error: userError } = await supabase.auth.getUser();
  if (userError || !userResult.user) {
    throw new Error('Não foi possível verificar a conta para sincronizar os dados.');
  }
  return userResult.user.id;
}

async function verifyAccount(expectedUserId?: string): Promise<string> {
  const userId = await getRemoteUserId();
  if (expectedUserId && expectedUserId !== userId) throw new Error('A conta mudou. Os dados remotos não foram alterados.');
  return userId;
}

export type RemoteStateSnapshot = { state: AppState; revision: string };

export async function loadRemoteState(expectedUserId?: string): Promise<RemoteStateSnapshot | null> {
  const userId = await verifyAccount(expectedUserId);

  const { data, error } = await supabase
    .from('app_states')
    .select('payload, updated_at')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw new Error(`Não foi possível sincronizar seus dados: ${error.message}`);
  if (!data) return null;
  if (!isAppState(data.payload)) throw new Error('A cópia remota está inválida. Nenhum dado remoto foi substituído.');
  if (typeof data.updated_at !== 'string' || !Number.isFinite(Date.parse(data.updated_at))) throw new Error('A revisão da cópia remota é inválida. Nenhum dado remoto foi substituído.');
  return { state: data.payload, revision: data.updated_at };
}

/** Insert or update only if the remote revision is still the one last read. */
export async function saveRemoteState(state: AppState, expectedUserId: string, expectedRevision: string | null): Promise<string | null> {
  const userId = await verifyAccount(expectedUserId);
  const previousTime = expectedRevision === null ? 0 : Date.parse(expectedRevision);
  if (!Number.isFinite(previousTime)) throw new Error('Revisão remota inválida.');
  const revision = new Date(Math.max(Date.now(), previousTime + 1)).toISOString();
  const row = { user_id: userId, schema_version: STATE_SCHEMA_VERSION, payload: state as unknown as Json, updated_at: revision };
  const result = expectedRevision === null
    ? await supabase.from('app_states').insert(row).select('updated_at').maybeSingle()
    : await supabase.from('app_states').update(row).eq('user_id', userId).eq('updated_at', expectedRevision).select('updated_at').maybeSingle();
  const { data, error } = result;
  if (error?.code === '23505') return null;
  if (error) throw new Error(`Não foi possível salvar a cópia remota: ${error.message}`);
  if (!data) return null;
  if (typeof data.updated_at !== 'string') throw new Error('O servidor não confirmou a revisão dos dados.');
  return data.updated_at;
}
