import { beforeEach, expect, it, jest } from '@jest/globals';
import { createInitialState } from '../domain/model';
import { getRemoteUserId } from '../state/remoteState';
import { publishSharedGaragePhotos, readSharedGaragePhotoUrls } from './sharedGaragePhotos';

const account = '11111111-1111-4111-8111-111111111111';
const owner = '22222222-2222-4222-8222-222222222222';
const paths = [0, 1, 2].map(i => `${owner}/vaga-1/foto-${i}.jpg`);
const rows = paths.map((path, position) => ({ garage_id: 'vaga-1', path, position }));
const mockRows = jest.fn<() => Promise<{ data: unknown; error: unknown }>>();
const mockSigned = jest.fn<() => Promise<{ data: unknown; error: unknown }>>();
const mockRpc = jest.fn<(name: string, args: unknown) => Promise<{ error: unknown }>>();
jest.mock('../state/remoteState', () => ({ getRemoteUserId: jest.fn() }));
jest.mock('../lib/supabase', () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ order: mockRows }) }) }), storage: { from: () => ({ createSignedUrls: mockSigned }) }, rpc: (...args: [string, unknown]) => mockRpc(...args) } }));
beforeEach(() => { jest.clearAllMocks(); jest.mocked(getRemoteUserId).mockResolvedValue(account); });

it('retorna somente URLs do projeto para os arquivos selecionados', async () => {
  mockRows.mockResolvedValueOnce({ data: rows, error: null });
  mockSigned.mockResolvedValueOnce({ data: paths.map(path => ({ path, signedUrl: `https://test-project.supabase.co/storage/v1/object/sign/garage-photos/${path}?token=ficticio` })), error: null });
  await expect(readSharedGaragePhotoUrls(account, owner, 'vaga-1')).resolves.toHaveLength(3);
});
it('recusa caminhos de outra vaga e URLs fora do projeto', async () => {
  mockRows.mockResolvedValueOnce({ data: [rows[0], rows[1], { ...rows[2], path: `${owner}/outra/foto.jpg` }], error: null });
  await expect(readSharedGaragePhotoUrls(account, owner, 'vaga-1')).rejects.toThrow('inválidas');
  expect(mockSigned).not.toHaveBeenCalled();
  mockRows.mockResolvedValueOnce({ data: rows, error: null });
  mockSigned.mockResolvedValueOnce({ data: paths.map(path => ({ path, signedUrl: `https://outro.exemplo/storage/v1/object/sign/garage-photos/${path}` })), error: null });
  await expect(readSharedGaragePhotoUrls(account, owner, 'vaga-1')).rejects.toThrow('todas');
});
it('recusa retorno parcial e troca de conta', async () => {
  mockRows.mockResolvedValueOnce({ data: rows.slice(0, 2), error: null });
  await expect(readSharedGaragePhotoUrls(account, owner, 'vaga-1')).rejects.toThrow('indisponíveis');
  jest.mocked(getRemoteUserId).mockResolvedValueOnce(account).mockResolvedValueOnce(owner);
  mockRows.mockResolvedValueOnce({ data: rows, error: null });
  await expect(readSharedGaragePhotoUrls(account, owner, 'vaga-1')).rejects.toThrow('conta mudou');
});
it('compartilha apenas a cópia privada correspondente às fotos atuais', async () => {
  const initial = createInitialState().garages[0];
  if (!initial) throw new Error('Vaga de teste ausente.');
  const photos = ['file:///a.jpg', 'file:///b.jpg', 'file:///c.jpg'];
  const stored = photos.map((_, index) => `${account}/${initial.id}/foto-${index}.jpg`);
  const garage = { ...initial, ownerId: 'local', photos, photoBackup: { accountId: account, paths: stored, localUris: photos, savedAt: '2030-01-01T00:00:00Z' } };
  await expect(publishSharedGaragePhotos(account, { ...garage, photos: ['file:///outra.jpg', ...photos.slice(1)] })).rejects.toThrow('não correspondem');
  expect(mockRpc).not.toHaveBeenCalled();
  mockRpc.mockResolvedValueOnce({ error: null });
  await publishSharedGaragePhotos(account, garage);
  expect(mockRpc).toHaveBeenCalledWith('set_shared_garage_photos', { p_id: garage.id, p_paths: stored });
});
