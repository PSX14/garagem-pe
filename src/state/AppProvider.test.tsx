import React, { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { createInitialState } from '../domain/model';
import { AppProvider, useApp } from './AppProvider';
import { backupBeforeRemoteRestore, loadLatestReconciliationBackup } from './persistence';
import { loadAccountState, loadLegacyCandidate, persistAccountState, resetAccountState } from './accountStorage';
import { getRemoteUserId, loadRemoteState, saveRemoteState } from './remoteState';

jest.mock('./persistence', () => ({ backupBeforeRemoteRestore: jest.fn(), loadLatestReconciliationBackup: jest.fn() }));
jest.mock('./accountStorage', () => ({ loadAccountState: jest.fn(), loadLegacyCandidate: jest.fn(), persistAccountState: jest.fn(), resetAccountState: jest.fn() }));
jest.mock('./remoteState', () => ({ getRemoteUserId: jest.fn(), loadRemoteState: jest.fn(), saveRemoteState: jest.fn() }));
const mockedLoad = jest.mocked(loadAccountState);
const mockedPersist = jest.mocked(persistAccountState);
let app: ReturnType<typeof useApp>;
function Observer() {
  const value = useApp();
  useEffect(() => { app = value; }, [value]);
  return <><Text testID="role">{value.state?.role ?? 'loading'}</Text><Text testID="name">{value.state?.ownerProfile.name}</Text><Text testID="error">{value.error ?? ''}</Text><Text testID="sync-warning">{value.syncWarning ?? ''}</Text><Pressable accessibilityLabel="Recarregar" onPress={value.reload} /></>;
}
async function setup() {
  render(<AppProvider userId="account-1"><Observer /></AppProvider>);
  await waitFor(() => expect(screen.getByTestId('role')).toHaveTextContent('driver'));
}
beforeEach(() => {
  jest.clearAllMocks();
  mockedLoad.mockResolvedValue({ ...createInitialState(), onboarded: true });
  jest.mocked(loadLegacyCandidate).mockResolvedValue(null);
  mockedPersist.mockResolvedValue(undefined);
  jest.mocked(resetAccountState).mockResolvedValue(undefined);
  jest.mocked(backupBeforeRemoteRestore).mockResolvedValue(undefined);
  jest.mocked(loadLatestReconciliationBackup).mockResolvedValue(null);
  jest.mocked(getRemoteUserId).mockResolvedValue('account-1');
  jest.mocked(loadRemoteState).mockResolvedValue(null);
  jest.mocked(saveRemoteState).mockResolvedValue('2030-01-01T00:00:00.000Z');
});
describe('Transações do estado local', () => {
  it('mantém a sincronização quando o banco devolve as mesmas informações em outra ordem', async () => {
    const local = { ...createInitialState(), onboarded: true };
    const remote = Object.fromEntries(Object.entries(local).reverse()) as typeof local;
    mockedLoad.mockResolvedValue(local);
    jest.mocked(loadRemoteState).mockResolvedValue({ state: remote, revision: '2030-01-01T00:00:00.000Z' });
    await setup();
    expect(screen.getByTestId('sync-warning')).toHaveTextContent('');
    await act(async () => { await app.dispatch({ type: 'role', role: 'owner' }); });
    await waitFor(() => expect(saveRemoteState).toHaveBeenCalledWith(expect.anything(), 'account-1', '2030-01-01T00:00:00.000Z'));
  });
  it('não usa nem sincroniza dados da conta anterior após a troca de sessão', async () => {
    const old = { ...createInitialState(), onboarded: true };
    old.ownerProfile.name = 'Conta antiga';
    const current = { ...createInitialState(), onboarded: true };
    current.ownerProfile.name = 'Conta atual';
    let finishOld: (value: typeof old) => void = () => undefined;
    mockedLoad.mockImplementation(userId => userId === 'account-1'
      ? new Promise(resolve => { finishOld = resolve; })
      : Promise.resolve(current));
    const view = render(<View><AppProvider key="account-1" userId="account-1"><Observer /></AppProvider></View>);
    await waitFor(() => expect(mockedLoad).toHaveBeenCalledWith('account-1'));
    view.rerender(<View><AppProvider key="account-2" userId="account-2"><Observer /></AppProvider></View>);
    await waitFor(() => expect(screen.getByTestId('name')).toHaveTextContent('Conta atual'));
    await act(async () => { finishOld(old); await Promise.resolve(); });
    expect(screen.getByTestId('name')).toHaveTextContent('Conta atual');
    expect(loadRemoteState).not.toHaveBeenCalledWith('account-1');
    expect(mockedPersist).not.toHaveBeenCalledWith('account-2', old);
  });
  it('não cria cópia remota quando a sessão muda durante a leitura remota', async () => {
    const state = { ...createInitialState(), onboarded: true };
    let finishOld: (value: null) => void = () => undefined;
    mockedLoad.mockResolvedValue(state);
    jest.mocked(loadRemoteState).mockImplementation(userId => userId === 'account-1'
      ? new Promise(resolve => { finishOld = resolve; })
      : Promise.resolve(null));
    const view = render(<View><AppProvider key="account-1" userId="account-1"><Observer /></AppProvider></View>);
    await waitFor(() => expect(loadRemoteState).toHaveBeenCalledWith('account-1'));
    view.rerender(<View><AppProvider key="account-2" userId="account-2"><Observer /></AppProvider></View>);
    await waitFor(() => expect(loadRemoteState).toHaveBeenCalledWith('account-2'));
    await waitFor(() => expect(saveRemoteState).toHaveBeenCalledWith(state, 'account-2', null));
    await act(async () => { finishOld(null); await Promise.resolve(); });
    expect(saveRemoteState).not.toHaveBeenCalledWith(expect.anything(), 'account-1', expect.anything());
  });
  it('importa dados antigos só por ação explícita e mantém uma cópia do estado da conta', async () => {
    const old = { ...createInitialState(), onboarded: true };
    old.ownerProfile.name = 'Dado antigo';
    jest.mocked(loadLegacyCandidate).mockResolvedValue(old);
    await setup();
    expect(loadLegacyCandidate).not.toHaveBeenCalled();
    jest.mocked(saveRemoteState).mockClear();
    await act(async () => { await app.importOldLocalData(); });
    expect(backupBeforeRemoteRestore).toHaveBeenCalledWith(expect.anything(), 'account-1');
    expect(mockedPersist).toHaveBeenCalledWith('account-1', old);
    expect(screen.getByTestId('name')).toHaveTextContent('Dado antigo');
    expect(saveRemoteState).not.toHaveBeenCalled();
  });
  it('carrega backup da conta quando este aparelho ainda não tem dados para ela', async () => {
    const remote = { ...createInitialState(), onboarded: true };
    remote.ownerProfile.name = 'Conta remota';
    mockedLoad.mockResolvedValueOnce(null);
    jest.mocked(loadRemoteState).mockResolvedValueOnce({ state: remote, revision: '2030-01-01T00:00:00.000Z' });
    await setup();
    expect(mockedLoad).toHaveBeenCalledWith('account-1');
    expect(mockedPersist).toHaveBeenCalledWith('account-1', remote);
    expect(screen.getByTestId('name')).toHaveTextContent('Conta remota');
  });
  it('não importa dados de outra conta ao iniciar conta nova', async () => {
    mockedLoad.mockResolvedValueOnce(null);
    await setup();
    expect(mockedPersist.mock.calls[0]?.[0]).toBe('account-1');
    expect(mockedPersist.mock.calls[0]?.[1].onboarded).toBe(true);
  });
  it('ao restaurar a demonstração preserva a cópia remota', async () => {
    await setup();
    jest.mocked(saveRemoteState).mockClear();
    await act(async () => { await app.restore(); });
    expect(resetAccountState).toHaveBeenCalledWith('account-1', expect.anything());
    expect(saveRemoteState).not.toHaveBeenCalled();
    await act(async () => { await app.dispatch({ type: 'role', role: 'owner' }); });
    expect(saveRemoteState).not.toHaveBeenCalled();
  });
  it('recupera backup da conta preservando o estado atual e sem enviar ao servidor', async () => {
    const backup = createInitialState();
    backup.ownerProfile.name = 'Backup local';
    jest.mocked(loadLatestReconciliationBackup).mockResolvedValue(backup);
    await setup();
    jest.mocked(saveRemoteState).mockClear();
    await act(async () => { await app.restoreLocalBackup(); });
    expect(loadLatestReconciliationBackup).toHaveBeenCalledWith('account-1');
    expect(backupBeforeRemoteRestore).toHaveBeenCalledWith(expect.anything(), 'account-1');
    expect(mockedPersist).toHaveBeenCalledWith('account-1', backup);
    expect(screen.getByTestId('name')).toHaveTextContent('Backup local');
    expect(saveRemoteState).not.toHaveBeenCalled();
  });
  it('não lê nem grava backup em outra conta após mudança de sessão', async () => {
    await setup();
    jest.mocked(getRemoteUserId).mockResolvedValueOnce('account-2');
    await act(async () => { await expect(app.restoreLocalBackup()).rejects.toThrow('A conta mudou'); });
    expect(loadLatestReconciliationBackup).not.toHaveBeenCalled();
    expect(backupBeforeRemoteRestore).not.toHaveBeenCalled();
    expect(mockedPersist).not.toHaveBeenCalled();
  });
  it('preserva a cópia local e pausa envios quando a cópia remota diverge', async () => {
    const remote = { ...createInitialState(), onboarded: true };
    remote.ownerProfile.name = 'Nome remoto';
    jest.mocked(loadRemoteState).mockResolvedValueOnce({ state: remote, revision: '2030-01-01T00:00:00.000Z' });
    await setup();
    expect(screen.getByTestId('name')).not.toHaveTextContent('Nome remoto');
    expect(screen.getByTestId('sync-warning')).toHaveTextContent(/sincronização foi pausada/i);
    await act(async () => { await app.dispatch({ type: 'role', role: 'owner' }); });
    expect(saveRemoteState).not.toHaveBeenCalled();
  });
  it('guarda a cópia local antes de usar a cópia remota confirmada', async () => {
    const remote = { ...createInitialState(), onboarded: true };
    remote.ownerProfile.name = 'Nome remoto';
    jest.mocked(loadRemoteState).mockResolvedValue({ state: remote, revision: '2030-01-01T00:00:00.000Z' });
    await setup();
    await act(async () => { await app.restoreRemoteCopy(); });
    expect(backupBeforeRemoteRestore).toHaveBeenCalledTimes(1);
    expect(mockedPersist).toHaveBeenCalledWith('account-1', remote);
    expect(screen.getByTestId('name')).toHaveTextContent('Nome remoto');
    expect(screen.getByTestId('sync-warning')).toHaveTextContent('');
  });
  it('guarda a cópia da conta e envia a cópia local somente com a revisão observada', async () => {
    const remote = { ...createInitialState(), onboarded: true };
    remote.ownerProfile.name = 'Dados remotos';
    const revision = '2030-01-01T00:00:00.000Z';
    jest.mocked(loadRemoteState).mockResolvedValue({ state: remote, revision });
    await setup();
    await act(async () => { await app.uploadLocalCopy(); });
    expect(backupBeforeRemoteRestore).toHaveBeenCalledWith(remote, 'account-1');
    expect(saveRemoteState).toHaveBeenCalledWith(expect.anything(), 'account-1', revision);
    expect(screen.getByTestId('sync-warning')).toHaveTextContent('');
  });
  it('não substitui a conta se ocorrer nova alteração durante a escolha', async () => {
    const remote = { ...createInitialState(), onboarded: true };
    remote.ownerProfile.name = 'Dados remotos';
    jest.mocked(loadRemoteState).mockResolvedValue({ state: remote, revision: '2030-01-01T00:00:00.000Z' });
    jest.mocked(saveRemoteState).mockResolvedValueOnce(null);
    await setup();
    await act(async () => { await expect(app.uploadLocalCopy()).rejects.toThrow('mudou durante o envio'); });
    expect(backupBeforeRemoteRestore).toHaveBeenCalledWith(remote, 'account-1');
    expect(screen.getByTestId('sync-warning')).toHaveTextContent(/sincronização foi pausada/i);
  });
  it('não envia dados locais quando não consegue guardar a cópia da conta', async () => {
    const remote = { ...createInitialState(), onboarded: true };
    remote.ownerProfile.name = 'Dados remotos';
    jest.mocked(loadRemoteState).mockResolvedValue({ state: remote, revision: '2030-01-01T00:00:00.000Z' });
    jest.mocked(backupBeforeRemoteRestore).mockRejectedValueOnce(new Error('Armazenamento cheio'));
    await setup();
    await act(async () => { await expect(app.uploadLocalCopy()).rejects.toThrow('Armazenamento cheio'); });
    expect(saveRemoteState).not.toHaveBeenCalled();
  });
  it('não substitui a cópia local se o backup falhar', async () => {
    const remote = { ...createInitialState(), onboarded: true };
    remote.ownerProfile.name = 'Nome remoto';
    jest.mocked(loadRemoteState).mockResolvedValue({ state: remote, revision: '2030-01-01T00:00:00.000Z' });
    jest.mocked(backupBeforeRemoteRestore).mockRejectedValueOnce(new Error('Armazenamento cheio'));
    await setup();
    await act(async () => { await expect(app.restoreRemoteCopy()).rejects.toThrow('Armazenamento cheio'); });
    expect(mockedPersist).not.toHaveBeenCalled();
    expect(screen.getByTestId('name')).not.toHaveTextContent('Nome remoto');
  });
  it('não substitui dados se a cópia remota tiver mudado após o aviso', async () => {
    const first = { ...createInitialState(), onboarded: true };
    first.ownerProfile.name = 'Nome remoto';
    const newer = { ...first, ownerProfile: { ...first.ownerProfile, name: 'Nome atualizado' } };
    jest.mocked(loadRemoteState).mockResolvedValueOnce({ state: first, revision: '2030-01-01T00:00:00.000Z' }).mockResolvedValueOnce({ state: newer, revision: '2030-01-02T00:00:00.000Z' });
    await setup();
    await act(async () => { await expect(app.restoreRemoteCopy()).rejects.toThrow('cópia da conta mudou'); });
    expect(backupBeforeRemoteRestore).not.toHaveBeenCalled();
    expect(mockedPersist).not.toHaveBeenCalled();
  });
  it('preserva a cópia remota quando a leitura falha, mesmo após ações locais', async () => {
    jest.mocked(loadRemoteState).mockRejectedValueOnce(new Error('Sem conexão'));
    await setup();
    await act(async () => { await app.dispatch({ type: 'role', role: 'owner' }); });
    expect(screen.getByTestId('role')).toHaveTextContent('owner');
    expect(saveRemoteState).not.toHaveBeenCalled();
  });
  it('aguarda uma gravação remota antes de iniciar a próxima', async () => {
    await setup();
    const save = jest.mocked(saveRemoteState);
    save.mockClear();
    let release: (value: string | null) => void = () => undefined;
    save.mockImplementationOnce(() => new Promise<string | null>(resolve => { release = resolve; }));
    await act(async () => {
      await app.dispatch({ type: 'role', role: 'owner' });
      await app.dispatch({ type: 'role', role: 'driver' });
    });
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]?.[0].role).toBe('owner');
    await act(async () => { release('2030-01-01T00:00:01.000Z'); await Promise.resolve(); });
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save.mock.calls[1]?.[0].role).toBe('driver');
  });
  it('interrompe gravações remotas futuras após uma falha de envio', async () => {
    await setup();
    const save = jest.mocked(saveRemoteState);
    save.mockClear();
    save.mockRejectedValueOnce(new Error('Sem conexão'));
    await act(async () => {
      await app.dispatch({ type: 'role', role: 'owner' });
      await app.dispatch({ type: 'role', role: 'driver' });
    });
    await waitFor(() => expect(screen.getByTestId('role')).toHaveTextContent('driver'));
    expect(save).toHaveBeenCalledTimes(1);
  });
  it('mantém a alteração local e pausa envios quando outra sessão mudou a revisão', async () => {
    await setup();
    const save = jest.mocked(saveRemoteState);
    save.mockClear();
    save.mockResolvedValueOnce(null);
    await act(async () => { await app.dispatch({ type: 'role', role: 'owner' }); });
    await waitFor(() => expect(screen.getByTestId('sync-warning')).toHaveTextContent(/outro aparelho/i));
    await act(async () => { await app.dispatch({ type: 'role', role: 'driver' }); });
    expect(save).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('role')).toHaveTextContent('driver');
  });
  it('não confirma a mudança na interface quando a gravação falha', async () => {
    await setup();
    mockedPersist.mockRejectedValueOnce(new Error('Armazenamento cheio'));
    await act(async () => { await expect(app.dispatch({ type: 'role', role: 'owner' })).rejects.toThrow('Armazenamento cheio'); });
    expect(screen.getByTestId('role')).toHaveTextContent('driver');
    await act(async () => { await app.dispatch({ type: 'role', role: 'owner' }); });
    expect(screen.getByTestId('role')).toHaveTextContent('owner');
  });
  it('serializa gravações concorrentes e aplica a segunda ação sobre o estado confirmado', async () => {
    await setup();
    let release: () => void = () => undefined;
    mockedPersist.mockImplementationOnce(() => new Promise<void>(resolve => { release = resolve; }));
    let first: Promise<void>; let second: Promise<void>;
    await act(async () => {
      first = app.dispatch({ type: 'role', role: 'owner' });
      second = app.dispatch({ type: 'profile', profile: { name: 'Anfitrião de teste', email: '', phone: '', plate: '', vehicle: '' } });
      await Promise.resolve();
    });
    expect(mockedPersist).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('role')).toHaveTextContent('driver');
    await act(async () => { release(); await first; await second; });
    expect(mockedPersist).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('name')).toHaveTextContent('Anfitrião de teste');
  });
  it('permite tentar novamente após falha de leitura', async () => {
    mockedLoad.mockRejectedValueOnce(new Error('Falha de leitura'));
    render(<AppProvider userId="account-1"><Observer /></AppProvider>);
    await waitFor(() => expect(screen.getByTestId('error')).toHaveTextContent('Falha de leitura'));
    fireEvent.press(screen.getByLabelText('Recarregar'));
    await waitFor(() => expect(screen.getByTestId('role')).toHaveTextContent('driver'));
    expect(screen.getByTestId('error')).toHaveTextContent('');
  });
});




