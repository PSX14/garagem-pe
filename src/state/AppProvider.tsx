import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Action, AppState } from '../domain/types';
import { createInitialState, transition } from '../domain/model';
import { backupBeforeRemoteRestore, loadLatestReconciliationBackup } from './persistence';
import { loadAccountState, loadLegacyCandidate, persistAccountState, resetAccountState } from './accountStorage';
import { getRemoteUserId, loadRemoteState, saveRemoteState } from './remoteState';
import { sameState } from './syncDecision';

interface AppContextValue {
  state: AppState | null; loading: boolean; error: string | null;
  syncWarning: string | null;
  restoreRemoteCopy: () => Promise<void>;
  uploadLocalCopy: () => Promise<void>;
  restoreLocalBackup: () => Promise<void>;
  importOldLocalData: () => Promise<void>;
  dispatch: (action: Action) => Promise<void>; reload: () => void; restore: () => Promise<void>;
}
const Context = createContext<AppContextValue | null>(null);
export function AppProvider({ children, userId }: React.PropsWithChildren<{ userId: string | null }>) {
  const [state, setState] = useState<AppState | null>(null);
  const stateRef = useRef<AppState | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const remoteQueue = useRef<Promise<void>>(Promise.resolve());
  const remoteWritable = useRef(false);
  const remoteAccount = useRef<string | null>(null);
  const remoteRevision = useRef<string | null>(null);
  const conflictingRemote = useRef<AppState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    const initialize = async () => {
      if (!userId) return { resolved: createInitialState(), conflict: false, syncFailed: false };
      // Drain in-flight writes before comparing either copy on reload.
      await queue.current;
      await remoteQueue.current;
      const local = await loadAccountState(userId);
      if (!alive) return null;
      // Offline access must remain available; remote state is an account backup,
      // not a reason to hide the locally persisted application.
      let remote: AppState | null = null;
      remoteWritable.current = false;
      remoteAccount.current = null;
      remoteRevision.current = null;
      conflictingRemote.current = null;
      try {
        const snapshot = await loadRemoteState(userId);
        remote = snapshot?.state ?? null;
        remoteRevision.current = snapshot?.revision ?? null;
        remoteAccount.current = userId;
        remoteWritable.current = true;
      } catch {
        // An unavailable or invalid backup is not an empty backup.
      }
      if (!alive) return null;
      const conflict = remote !== null && local !== null && !sameState(remote, local);
      // Different copies may include offline changes. Never choose or overwrite
      // either copy without an explicit reconciliation flow.
      if (conflict) remoteWritable.current = false;
      if (conflict) conflictingRemote.current = remote;
      const chosen = local ?? remote ?? createInitialState();
      const resolved = chosen.onboarded ? chosen : { ...chosen, onboarded: true };
      if (!local || !chosen.onboarded) await persistAccountState(userId, resolved);
      if (!alive) return null;
      if (!remote && remoteWritable.current) {
        try {
          const revision = await saveRemoteState(resolved, userId, null);
          remoteRevision.current = revision;
          remoteWritable.current = revision !== null;
        }
        catch { remoteWritable.current = false; }
      }
      return { resolved, conflict, syncFailed: !remoteWritable.current && !conflict };
    };
    initialize().then(result => {
      if (alive && result) {
        const { resolved, conflict, syncFailed } = result;
        stateRef.current = resolved; setState(resolved); setError(null);
        setSyncWarning(conflict ? 'Os dados deste aparelho e da conta são diferentes. A sincronização foi pausada para preservar as duas cópias.' : syncFailed ? 'Não foi possível sincronizar agora. Seus dados foram salvos neste aparelho.' : null);
      }
    }).catch((reason: unknown) => {
      if (alive) setError(reason instanceof Error ? reason.message : 'Não foi possível ler seus dados.');
    }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [attempt, userId]);
  const scheduleRemoteSave = useCallback((next: AppState) => {
    const account = remoteAccount.current;
    remoteQueue.current = remoteQueue.current.then(async () => {
      if (!remoteWritable.current || !account || account !== remoteAccount.current) return;
      try {
        const revision = await saveRemoteState(next, account, remoteRevision.current);
        remoteRevision.current = revision;
        remoteWritable.current = revision !== null;
        if (!revision) setSyncWarning('A conta foi alterada em outro aparelho. Seus dados locais foram mantidos e a sincronização está pausada.');
      } catch {
        remoteWritable.current = false;
        setSyncWarning('Não foi possível sincronizar agora. Seus dados foram salvos neste aparelho.');
      }
    });
  }, []);
  const dispatch = useCallback((action: Action) => {
    const task = queue.current.then(async () => {
      if (!stateRef.current) throw new Error('Seus dados ainda estão carregando.');
      if ((action.type === 'backupGaragePhotos' || action.type === 'restoreGaragePhotos') && action.accountId !== userId) throw new Error('A conta mudou. Nenhuma cópia foi associada.');
      const next = transition(stateRef.current, action);
      if (!userId) throw new Error('Entre na sua conta para salvar dados.');
      if (action.type === 'restoreGaragePhotos') {
        if (await getRemoteUserId() !== userId) throw new Error('A conta mudou. Nenhuma foto foi substituída.');
        await backupBeforeRemoteRestore(stateRef.current, userId);
        if (await getRemoteUserId() !== userId) throw new Error('A conta mudou. Nenhuma foto foi substituída.');
      }
      await persistAccountState(userId, next);
      stateRef.current = next;
      setState(next);
      // A failed network sync never discards a successful local action.
      scheduleRemoteSave(next);
    });
    queue.current = task.catch(() => undefined);
    return task;
  }, [scheduleRemoteSave, userId]);
  const restoreRemoteCopy = useCallback(() => {
    const task = queue.current.then(async () => {
      const local = stateRef.current;
      const account = remoteAccount.current;
      const expected = conflictingRemote.current;
      if (!local || !account || !expected) throw new Error('Não há cópia remota disponível para recuperar.');
      const snapshot = await loadRemoteState(account);
      if (!snapshot || !sameState(snapshot.state, expected) || snapshot.revision !== remoteRevision.current) {
        throw new Error('A cópia da conta mudou. Recarregue os dados antes de tentar novamente.');
      }
      const current = snapshot.state;
      await backupBeforeRemoteRestore(local, account);
      if (await getRemoteUserId() !== account) throw new Error('A conta mudou. Nenhum dado foi substituído.');
      if (!userId || userId !== account) throw new Error('A conta mudou. Nenhum dado foi substituído.');
      await persistAccountState(userId, current);
      stateRef.current = current;
      setState(current);
      conflictingRemote.current = null;
      remoteWritable.current = true;
      setSyncWarning(null);
    });
    queue.current = task.catch(() => undefined);
    return task;
  }, [userId]);
  const uploadLocalCopy = useCallback(() => {
    const task = queue.current.then(async () => {
      const local = stateRef.current;
      const account = remoteAccount.current;
      const expected = conflictingRemote.current;
      const revision = remoteRevision.current;
      if (!local || !account || !expected || !revision || account !== userId) throw new Error('Não há conflito disponível para resolver.');
      const current = await loadRemoteState(account);
      if (!current || current.revision !== revision || !sameState(current.state, expected)) {
        throw new Error('A cópia da conta mudou. Recarregue os dados antes de tentar novamente.');
      }
      await backupBeforeRemoteRestore(current.state, account);
      const nextRevision = await saveRemoteState(local, account, revision);
      if (!nextRevision) throw new Error('A cópia da conta mudou durante o envio. Recarregue e compare novamente.');
      remoteRevision.current = nextRevision;
      conflictingRemote.current = null;
      remoteWritable.current = true;
      setSyncWarning(null);
    });
    queue.current = task.catch(() => undefined);
    return task;
  }, [userId]);
  const restoreLocalBackup = useCallback(() => {
    const task = queue.current.then(async () => {
      const local = stateRef.current;
      if (!local) throw new Error('Os dados ainda estão carregando.');
      remoteWritable.current = false;
      await remoteQueue.current;
      const account = await getRemoteUserId();
      if (!userId || userId !== account) throw new Error('A conta mudou. Nenhum dado foi substituído.');
      const backup = await loadLatestReconciliationBackup(account);
      if (!backup) throw new Error('Não há cópia de segurança disponível para esta conta neste aparelho.');
      await backupBeforeRemoteRestore(local, account);
      if (await getRemoteUserId() !== account) throw new Error('A conta mudou. Nenhum dado foi substituído.');
      if (!userId || userId !== account) throw new Error('A conta mudou. Nenhum dado foi substituído.');
      await persistAccountState(userId, backup);
      stateRef.current = backup;
      setState(backup);
      remoteWritable.current = false;
      conflictingRemote.current = null;
      setSyncWarning('Uma cópia local foi recuperada. A sincronização está pausada; recarregue o aplicativo para comparar com a conta.');
    });
    queue.current = task.catch(() => undefined);
    return task;
  }, [userId]);
  const importOldLocalData = useCallback(() => {
    const task = queue.current.then(async () => {
      if (!userId || !stateRef.current) throw new Error('Entre na sua conta para importar dados.');
      remoteWritable.current = false;
      await remoteQueue.current;
      const old = await loadLegacyCandidate();
      if (!old) throw new Error('Nenhum dado antigo válido foi encontrado neste aparelho.');
      if (await getRemoteUserId() !== userId) throw new Error('A conta mudou. Nenhum dado foi substituído.');
      await backupBeforeRemoteRestore(stateRef.current, userId);
      if (await getRemoteUserId() !== userId) throw new Error('A conta mudou. Nenhum dado foi substituído.');
      const imported = { ...old, onboarded: true };
      await persistAccountState(userId, imported);
      stateRef.current = imported;
      setState(imported);
      remoteWritable.current = false;
      conflictingRemote.current = null;
      setSyncWarning('Os dados antigos foram importados neste aparelho. A sincronização está pausada; recarregue o aplicativo para comparar com a conta.');
    });
    queue.current = task.catch(() => undefined);
    return task;
  }, [userId]);
  const restore = useCallback(async () => {
    const task = queue.current.then(async () => {
      const next = { ...createInitialState(), onboarded: true };
      if (!userId) throw new Error('Entre na sua conta para salvar dados.');
      remoteWritable.current = false;
      await remoteQueue.current;
      await resetAccountState(userId, next);
      stateRef.current = next;
      setState(next);
      setError(null);
      remoteWritable.current = false;
      setSyncWarning('Os dados de demonstração estão neste aparelho. A sincronização foi pausada para preservar a cópia da conta.');
    });
    queue.current = task.catch(() => undefined);
    return task;
  }, [userId]);
  return <Context.Provider value={{ state, loading, error, syncWarning, restoreRemoteCopy, uploadLocalCopy, restoreLocalBackup, importOldLocalData, dispatch, restore, reload: () => { setLoading(true); setAttempt(n => n + 1); } }}>{children}</Context.Provider>;
}
export function useApp() {
  const context = useContext(Context);
  if (!context) throw new Error('AppProvider ausente.');
  return context;
}
export function useReadyApp() {
  const app = useApp();
  if (!app.state) throw new Error('Estado indisponível.');
  return { ...app, state: app.state };
}

