import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as FileSystem from 'expo-file-system/legacy';
import { getRemoteUserId } from '../state/remoteState';
import { createInitialState } from '../domain/model';
import type { Action } from '../domain/types';
import { getOwnerPhotoUrls, restoreGaragePhotoBackup, saveGaragePhotoBackup, uploadGaragePhotos } from './remoteGaragePhotos';
import { removeGaragePhotos } from './photos';

const mockUpload = jest.fn<() => Promise<{ error: { message: string } | null }>>();
const mockRemove = jest.fn<(paths: string[]) => Promise<{ error: { message: string } | null }>>();
const mockSigned = jest.fn<() => Promise<{ data: { path: string; signedUrl: string }[] | null; error: { message: string } | null }>>();
jest.mock('../state/remoteState', () => ({ getRemoteUserId: jest.fn() }));
jest.mock('../lib/supabase', () => ({ supabase: { storage: { from: () => ({ upload: mockUpload, remove: mockRemove, createSignedUrls: mockSigned }) } } }));
jest.mock('./photos', () => ({ removeGaragePhotos: jest.fn() }));
jest.mock('expo-file-system/legacy', () => ({
  documentDirectory: 'file:///app/', EncodingType: { Base64: 'base64' }, getInfoAsync: jest.fn(), readAsStringAsync: jest.fn(), makeDirectoryAsync: jest.fn(), downloadAsync: jest.fn(),
}));
const user = '11111111-1111-4111-8111-111111111111';
const originalSupabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const photos = ['file:///app/garagem-pe-photos/a.jpg', 'file:///app/garagem-pe-photos/b.png', 'file:///app/garagem-pe-photos/c.webp'] as const;

beforeEach(() => {
  jest.clearAllMocks();
  process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://projeto.supabase.co';
  jest.mocked(getRemoteUserId).mockResolvedValue(user);
  jest.mocked(FileSystem.getInfoAsync).mockResolvedValue({ exists: true, size: 3 } as never);
  jest.mocked(FileSystem.readAsStringAsync).mockResolvedValue('AQID');
  jest.mocked(FileSystem.makeDirectoryAsync).mockResolvedValue(undefined);
  jest.mocked(FileSystem.downloadAsync).mockImplementation(async (_url, destination) => ({ status: 200, uri: destination } as never));
  jest.mocked(removeGaragePhotos).mockResolvedValue(undefined);
  mockUpload.mockResolvedValue({ error: null });
  mockRemove.mockResolvedValue({ error: null });
});
afterEach(() => { if (originalSupabaseUrl === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL; else process.env.EXPO_PUBLIC_SUPABASE_URL = originalSupabaseUrl; });

describe('recuperação de fotos da própria conta', () => {
  it('respeita a ordem das fotos, mesmo se o serviço devolver outra ordem', async () => {
    const paths = [`${user}/vaga-1/a.jpg`, `${user}/vaga-1/b.png`] as const;
    mockSigned.mockResolvedValueOnce({ data: [
      { path: paths[1], signedUrl: `https://projeto.supabase.co/storage/v1/object/sign/garage-photos/${paths[1]}?token=teste` },
      { path: paths[0], signedUrl: `https://projeto.supabase.co/storage/v1/object/sign/garage-photos/${paths[0]}?token=teste` },
    ], error: null });
    await expect(getOwnerPhotoUrls(user, 'vaga-1', paths)).resolves.toEqual(paths.map(path => `https://projeto.supabase.co/storage/v1/object/sign/garage-photos/${path}?token=teste`));
  });
  it('recusa caminhos de outra conta e respostas incompletas', async () => {
    await expect(getOwnerPhotoUrls(user, 'vaga-1', ['outra/vaga-1/a.jpg'])).rejects.toThrow('inválidas');
    mockSigned.mockResolvedValueOnce({ data: [{ path: `${user}/vaga-1/a.jpg`, signedUrl: '' }], error: null });
    await expect(getOwnerPhotoUrls(user, 'vaga-1', [`${user}/vaga-1/a.jpg`])).rejects.toThrow('todas as fotos');
  });
  it('descarta as URLs quando a conta muda durante a consulta', async () => {
    jest.mocked(getRemoteUserId).mockResolvedValueOnce(user).mockResolvedValueOnce('outra-conta');
    mockSigned.mockResolvedValueOnce({ data: [{ path: `${user}/vaga-1/a.jpg`, signedUrl: 'https://example.test/a' }], error: null });
    await expect(getOwnerPhotoUrls(user, 'vaga-1', [`${user}/vaga-1/a.jpg`])).rejects.toThrow('conta mudou');
  });
  it('recusa link que não pertence ao projeto configurado', async () => {
    mockSigned.mockResolvedValueOnce({ data: [{ path: `${user}/vaga-1/a.jpg`, signedUrl: 'https://outro.exemplo/storage/v1/object/sign/garage-photos/a' }], error: null });
    await expect(getOwnerPhotoUrls(user, 'vaga-1', [`${user}/vaga-1/a.jpg`])).rejects.toThrow('todas as fotos');
  });
  it('recusa link para outra foto mesmo no mesmo bucket', async () => {
    const path = `${user}/vaga-1/a.jpg`;
    mockSigned.mockResolvedValueOnce({ data: [{ path, signedUrl: `https://projeto.supabase.co/storage/v1/object/sign/garage-photos/${user}/outra-vaga/a.jpg?token=teste` }], error: null });
    await expect(getOwnerPhotoUrls(user, 'vaga-1', [path])).rejects.toThrow('todas as fotos');
  });
});

describe('associação da cópia de fotos', () => {
  it('associa somente após os três envios terminarem', async () => {
    const garage = createInitialState().garages.find(item => item.ownerId === 'local');
    if (!garage) throw new Error('Vaga de teste ausente.');
    const dispatch = jest.fn<(action: Action) => Promise<void>>().mockResolvedValue(undefined);
    await saveGaragePhotoBackup({ ...garage, photos: [...photos] }, user, dispatch);
    expect(mockUpload).toHaveBeenCalledTimes(3);
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'backupGaragePhotos', accountId: user, garageId: garage.id, localUris: photos }));
  });
  it('remove apenas os novos envios se a associação falhar', async () => {
    const garage = createInitialState().garages.find(item => item.ownerId === 'local');
    if (!garage) throw new Error('Vaga de teste ausente.');
    const dispatch = jest.fn<(action: Action) => Promise<void>>().mockRejectedValue(new Error('fotos alteradas'));
    await expect(saveGaragePhotoBackup({ ...garage, photos: [...photos] }, user, dispatch)).rejects.toThrow('fotos alteradas');
    expect(mockRemove).toHaveBeenCalledTimes(1);
    expect(mockRemove.mock.calls[0]?.[0]).toHaveLength(3);
  });
});

describe('restauração da cópia no aparelho', () => {
  function backedUpGarage() {
    const garage = createInitialState().garages.find(item => item.ownerId === 'local');
    if (!garage) throw new Error('Vaga de teste ausente.');
    const paths = ['a', 'b', 'c'].map(name => `${user}/${garage.id}/${name}.jpg`);
    mockSigned.mockResolvedValue({ data: paths.map(path => ({ path, signedUrl: `https://projeto.supabase.co/storage/v1/object/sign/garage-photos/${path}?token=teste` })), error: null });
    return { ...garage, photos: [...photos], photoBackup: { accountId: user, paths, localUris: [...photos], savedAt: '2030-01-01T00:00:00Z' } };
  }
  it('baixa as fotos antes de pedir a associação, sem apagar arquivos locais anteriores', async () => {
    const garage = backedUpGarage();
    const dispatch = jest.fn<(action: Action) => Promise<void>>().mockResolvedValue(undefined);
    await restoreGaragePhotoBackup(garage, user, dispatch);
    expect(FileSystem.downloadAsync).toHaveBeenCalledTimes(3);
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: 'restoreGaragePhotos', expectedLocalUris: photos, restoredUris: expect.arrayContaining([expect.stringMatching(/^file:\/\/\/app\/garagem-pe-photos\//)]) }));
    expect(removeGaragePhotos).not.toHaveBeenCalled();
  });
  it('remove somente os downloads temporários se a associação falhar', async () => {
    const garage = backedUpGarage();
    const dispatch = jest.fn<(action: Action) => Promise<void>>().mockRejectedValue(new Error('dados alterados'));
    await expect(restoreGaragePhotoBackup(garage, user, dispatch)).rejects.toThrow('dados alterados');
    expect(removeGaragePhotos).toHaveBeenCalledTimes(1);
    expect(jest.mocked(removeGaragePhotos).mock.calls[0]?.[0]).toHaveLength(3);
  });
  it('não inicia recuperação se as fotos locais mudaram após a cópia', async () => {
    const garage = { ...backedUpGarage(), photos: ['file:///outra.jpg'] };
    await expect(restoreGaragePhotoBackup(garage, user, jest.fn<(action: Action) => Promise<void>>())).rejects.toThrow('alteradas');
    expect(FileSystem.downloadAsync).not.toHaveBeenCalled();
  });
  it('interrompe a restauração e limpa apenas os downloads tentados se a conta mudar', async () => {
    const garage = backedUpGarage();
    jest.mocked(getRemoteUserId).mockResolvedValueOnce(user).mockResolvedValueOnce(user).mockResolvedValueOnce(user).mockResolvedValueOnce('outra-conta');
    const dispatch = jest.fn<(action: Action) => Promise<void>>();
    await expect(restoreGaragePhotoBackup(garage, user, dispatch)).rejects.toThrow('conta mudou');
    expect(FileSystem.downloadAsync).toHaveBeenCalledTimes(1);
    expect(jest.mocked(removeGaragePhotos).mock.calls[0]?.[0]).toHaveLength(1);
    expect(dispatch).not.toHaveBeenCalled();
  });
  it('não associa fotos quando um download retorna erro', async () => {
    const garage = backedUpGarage();
    jest.mocked(FileSystem.downloadAsync).mockResolvedValueOnce({ status: 503, uri: 'file:///falha' } as never);
    const dispatch = jest.fn<(action: Action) => Promise<void>>();
    await expect(restoreGaragePhotoBackup(garage, user, dispatch)).rejects.toThrow('baixar');
    expect(jest.mocked(removeGaragePhotos).mock.calls[0]?.[0]).toHaveLength(1);
    expect(dispatch).not.toHaveBeenCalled();
  });
});

describe('envio de fotos da vaga', () => {
  it('envia apenas fotos locais válidas com o caminho da conta', async () => {
    const paths = await uploadGaragePhotos(user, 'vaga-1', photos);
    expect(paths).toHaveLength(3);
    expect(paths.every(path => path.startsWith(`${user}/vaga-1/`))).toBe(true);
    expect(mockUpload).toHaveBeenCalledTimes(3);
    expect(mockRemove).not.toHaveBeenCalled();
  });
  it('remove apenas os envios parciais quando um envio falha', async () => {
    mockUpload.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'offline' } });
    await expect(uploadGaragePhotos(user, 'vaga-1', photos)).rejects.toThrow('Não foi possível enviar');
    expect(mockRemove).toHaveBeenCalledTimes(1);
    const paths = jest.mocked(mockRemove).mock.calls[0]?.[0] as unknown as string[];
    expect(paths).toHaveLength(1);
    expect(paths[0]).toContain(`${user}/vaga-1/`);
  });
  it('recusa caminhos inválidos e não inicia envio com outra conta', async () => {
    await expect(uploadGaragePhotos(user, '../outra', photos)).rejects.toThrow('identificar');
    await expect(uploadGaragePhotos(user, 'vaga-1', ['file:///segredo.jpg', photos[1], photos[2]])).rejects.toThrow('não está disponível');
    jest.mocked(getRemoteUserId).mockResolvedValueOnce('outra-conta');
    await expect(uploadGaragePhotos(user, 'vaga-1', photos)).rejects.toThrow('conta mudou');
    expect(mockUpload).not.toHaveBeenCalled();
  });
  it('avisa quando não consegue remover arquivos parciais', async () => {
    mockUpload.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'offline' } });
    mockRemove.mockResolvedValueOnce({ error: { message: 'offline' } });
    await expect(uploadGaragePhotos(user, 'vaga-1', photos)).rejects.toThrow('arquivos remotos incompletos');
  });
  it('recusa foto maior que o limite antes de ler ou enviar', async () => {
    jest.mocked(FileSystem.getInfoAsync).mockResolvedValueOnce({ exists: true, size: 6 * 1024 * 1024 + 1 } as never);
    await expect(uploadGaragePhotos(user, 'vaga-1', photos)).rejects.toThrow('no máximo 6 MB');
    expect(FileSystem.readAsStringAsync).not.toHaveBeenCalled();
    expect(mockUpload).not.toHaveBeenCalled();
  });
});
