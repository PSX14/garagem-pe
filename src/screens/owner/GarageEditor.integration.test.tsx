import React, { useEffect } from 'react';
import { Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { beforeEach, expect, it, jest } from '@jest/globals';
import { AppProvider, useApp } from '../../state/AppProvider';
import { loadAccountState } from '../../state/accountStorage';
import { loadRemoteState } from '../../state/remoteState';
import { pickGaragePhotos } from '../../services/photos';
import { GarageEditor } from './GarageEditor';

jest.mock('../../state/remoteState', () => ({ getRemoteUserId: jest.fn(), loadRemoteState: jest.fn(), saveRemoteState: jest.fn() }));
jest.mock('../../services/photos', () => ({ pickGaragePhotos: jest.fn<() => Promise<string[]>>(), removeGaragePhotos: jest.fn<() => Promise<void>>().mockResolvedValue(undefined) }));
jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');

let app: ReturnType<typeof useApp>;
function OwnerEditorHarness() {
  const value = useApp();
  useEffect(() => { app = value; }, [value]);
  if (!value.state) return <Text>Carregando</Text>;
  if (value.state.role !== 'owner') return <Text>Motorista</Text>;
  return <GarageEditor garageId="boa-viagem" onBack={() => undefined} />;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  jest.mocked(loadRemoteState).mockRejectedValue(new Error('Sem conexão'));
});

it('salva a edição da vaga e os caminhos das três fotos no armazenamento da conta', async () => {
  const photos = ['file:///app/foto1.jpg', 'file:///app/foto2.jpg', 'file:///app/foto3.jpg'];
  jest.mocked(pickGaragePhotos).mockResolvedValue(photos);
  render(<AppProvider userId="user-a"><OwnerEditorHarness /></AppProvider>);
  await waitFor(() => expect(screen.getByText('Motorista')).toBeTruthy());
  await act(async () => { await app.dispatch({ type: 'role', role: 'owner' }); });
  fireEvent.changeText(screen.getByTestId('garage-name'), 'Vaga integrada de teste');
  for (let step = 0; step < 2; step += 1) await act(async () => { fireEvent.press(screen.getByTestId('garage-next-step')); });
  await act(async () => { fireEvent.press(screen.getByTestId('garage-pick-photos')); });
  await waitFor(() => expect(screen.getByLabelText('Foto 3 da vaga')).toBeTruthy());
  await act(async () => { fireEvent.press(screen.getByTestId('garage-next-step')); });
  await act(async () => { fireEvent.press(screen.getByTestId('save-garage')); });
  expect(await screen.findByTestId('garage-saved')).toBeTruthy();
  expect(screen.getByText(/outras contas ainda não conseguem ver a vaga/)).toBeTruthy();
  const saved = await loadAccountState('user-a');
  const garage = saved?.garages.find(item => item.id === 'boa-viagem');
  expect(garage?.name).toBe('Vaga integrada de teste');
  expect(garage?.photos).toEqual(photos);
});
