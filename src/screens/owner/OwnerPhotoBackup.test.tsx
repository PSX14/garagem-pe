import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { beforeEach, expect, it, jest } from '@jest/globals';
import { createInitialState } from '../../domain/model';
import { restoreGaragePhotoBackup, saveGaragePhotoBackup } from '../../services/remoteGaragePhotos';
import { publishSharedGaragePhotos } from '../../services/sharedGaragePhotos';
import { useReadyApp } from '../../state/AppProvider';
import { getRemoteUserId } from '../../state/remoteState';
import { OwnerGarages } from './OwnerGarages';

jest.mock('../../state/AppProvider', () => ({ useReadyApp: jest.fn() }));
jest.mock('../../state/remoteState', () => ({ getRemoteUserId: jest.fn() }));
jest.mock('../../services/remoteGaragePhotos', () => ({ saveGaragePhotoBackup: jest.fn(), restoreGaragePhotoBackup: jest.fn() }));
jest.mock('../../services/sharedGaragePhotos', () => ({ publishSharedGaragePhotos: jest.fn() }));

const account = '11111111-1111-4111-8111-111111111111';
beforeEach(() => {
  jest.clearAllMocks();
  const state = createInitialState(); state.role = 'owner';
  const garage = state.garages.find(item => item.ownerId === 'local');
  if (!garage) throw new Error('Vaga de teste ausente.');
  garage.photos = ['file:///a.jpg', 'file:///b.jpg', 'file:///c.jpg'];
  jest.mocked(useReadyApp).mockReturnValue({ state, dispatch: jest.fn<() => Promise<void>>(), loading: false, error: null, syncWarning: null, restoreRemoteCopy: jest.fn<() => Promise<void>>(), uploadLocalCopy: jest.fn<() => Promise<void>>(), restoreLocalBackup: jest.fn<() => Promise<void>>(), importOldLocalData: jest.fn<() => Promise<void>>(), reload: jest.fn(), restore: jest.fn<() => Promise<void>>() });
  jest.mocked(getRemoteUserId).mockResolvedValue(account);
  jest.mocked(saveGaragePhotoBackup).mockResolvedValue(undefined);
  jest.mocked(restoreGaragePhotoBackup).mockResolvedValue(undefined);
});

it('pede confirmação antes de recuperar fotos da cópia privada', async () => {
  const state = createInitialState(); state.role = 'owner';
  const garage = state.garages.find(item => item.ownerId === 'local');
  if (!garage) throw new Error('Vaga de teste ausente.');
  garage.photos = ['file:///a.jpg', 'file:///b.jpg', 'file:///c.jpg'];
  garage.photoBackup = { accountId: account, paths: ['a', 'b', 'c'], localUris: [...garage.photos], savedAt: new Date().toISOString() };
  const existing = useReadyApp();
  jest.mocked(useReadyApp).mockReturnValue({ ...existing, state });
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  render(<OwnerGarages onEdit={jest.fn()} />);
  fireEvent.press(screen.getByLabelText('Recuperar fotos da conta'));
  expect(restoreGaragePhotoBackup).not.toHaveBeenCalled();
  const buttons = alert.mock.calls[0]?.[2];
  expect(buttons?.[0]?.style).toBe('cancel');
  buttons?.[1]?.onPress?.();
  await waitFor(() => expect(restoreGaragePhotoBackup).toHaveBeenCalledWith(garage, account, expect.any(Function)));
  expect(await screen.findByText(/Fotos recuperadas neste aparelho/)).toBeTruthy();
  alert.mockRestore();
});

it('envia fotos somente após o proprietário pedir e explica a sincronização', async () => {
  render(<OwnerGarages onEdit={jest.fn()} />);
  expect(saveGaragePhotoBackup).not.toHaveBeenCalled();
  fireEvent.press(screen.getByLabelText('Guardar fotos na conta'));
  await waitFor(() => expect(saveGaragePhotoBackup).toHaveBeenCalledWith(expect.objectContaining({ id: 'boa-viagem' }), account, expect.any(Function)));
  expect(await screen.findByText(/aguarde a sincronização/)).toBeTruthy();
});

it('mostra erro de envio sem afirmar que a cópia foi feita', async () => {
  jest.mocked(saveGaragePhotoBackup).mockRejectedValueOnce(new Error('Falha de teste'));
  render(<OwnerGarages onEdit={jest.fn()} />);
  fireEvent.press(screen.getByLabelText('Guardar fotos na conta'));
  expect(await screen.findByText('Falha de teste')).toBeTruthy();
  expect(screen.queryByText(/Fotos enviadas em privado/)).toBeNull();
});

it('pede autorização antes de compartilhar a cópia de fotos', async () => {
  const previous = process.env.EXPO_PUBLIC_SHARED_CATALOG_ENABLED;
  process.env.EXPO_PUBLIC_SHARED_CATALOG_ENABLED = 'true';
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  try {
    const existing = useReadyApp();
    const state = existing.state;
    const garage = state.garages.find(item => item.ownerId === 'local');
    if (!garage) throw new Error('Vaga de teste ausente.');
    garage.photoBackup = { accountId: account, paths: ['a', 'b', 'c'], localUris: [...garage.photos], savedAt: '2030-01-01T00:00:00Z' };
    jest.mocked(useReadyApp).mockReturnValue({ ...existing, state });
    jest.mocked(publishSharedGaragePhotos).mockResolvedValue(undefined);
    render(<OwnerGarages onEdit={jest.fn()} />);
    fireEvent.press(screen.getByLabelText('Compartilhar fotos da vaga'));
    expect(publishSharedGaragePhotos).not.toHaveBeenCalled();
    const actions = alert.mock.calls[0]?.[2];
    actions?.find(action => action.text === 'Compartilhar')?.onPress?.();
    await waitFor(() => expect(publishSharedGaragePhotos).toHaveBeenCalledWith(account, garage));
  } finally { if (previous === undefined) delete process.env.EXPO_PUBLIC_SHARED_CATALOG_ENABLED; else process.env.EXPO_PUBLIC_SHARED_CATALOG_ENABLED = previous; alert.mockRestore(); }
});
