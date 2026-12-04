import React from 'react';
import { beforeEach, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { createInitialState } from '../../domain/model';
import { useReadyApp } from '../../state/AppProvider';
import { getRemoteUserId } from '../../state/remoteState';
import { ensureSharedVehicle } from '../../services/sharedVehicles';
import { submitSharedReservation } from '../../services/sharedReservationFlow';
import { SharedBookingForm } from './SharedBookingForm';

jest.mock('../../state/AppProvider', () => ({ useReadyApp: jest.fn() }));
jest.mock('../../state/remoteState', () => ({ getRemoteUserId: jest.fn() }));
jest.mock('../../services/sharedVehicles', () => ({ ensureSharedVehicle: jest.fn() }));
jest.mock('../../services/sharedReservationFlow', () => ({ submitSharedReservation: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: () => '44444444-4444-4444-8444-444444444444' }));
jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');
const account = '11111111-1111-4111-8111-111111111111';
const remoteVehicle = { id: '22222222-2222-4222-8222-222222222222', label: 'Teste', plate: 'ABC1D23', type: 'car' as const };
const entry = { id: 'vaga-1', ownerId: 'dono', name: 'Vaga teste', neighborhood: 'Centro', pricePerHour: 1000, pricePerDay: null, capacity: 1, amenities: [], vehicleTypes: ['car' as const], days: [0, 1, 2, 3, 4, 5, 6], opensMinute: 0, closesMinute: 1440, verificationVotes: 3 };
beforeEach(() => {
  jest.clearAllMocks();
  const state = createInitialState();
  state.vehicles = [{ ...remoteVehicle, id: 'local' }];
  jest.mocked(useReadyApp).mockReturnValue({ state } as never);
  jest.mocked(getRemoteUserId).mockResolvedValue(account);
  jest.mocked(ensureSharedVehicle).mockResolvedValue(remoteVehicle);
  jest.mocked(submitSharedReservation).mockResolvedValue({ booking: { code: 'ABC123' }, pendingCleared: true } as never);
});

it('exige aceite e só então envia reserva com veículo remoto', async () => {
  const screen = render(<SharedBookingForm entry={entry} onBack={jest.fn()} />);
  await act(async () => { fireEvent.press(screen.getByText('Confirmar reserva simulada')); });
  expect(ensureSharedVehicle).not.toHaveBeenCalled();
  expect(screen.getByText(/Leia e aceite/)).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Aceito os termos do aplicativo'));
  fireEvent.press(screen.getByLabelText('Aceito as condições da reserva'));
  await act(async () => { fireEvent.press(screen.getByText('Confirmar reserva simulada')); });
  await waitFor(() => expect(submitSharedReservation).toHaveBeenCalledTimes(1));
  expect(submitSharedReservation).toHaveBeenCalledWith(account, expect.objectContaining({ garageId: 'vaga-1', vehicleId: remoteVehicle.id, agreementVersion: 'academico-1' }));
  expect(await screen.findByText(/Reserva simulada confirmada/)).toBeTruthy();
});

it('permite diária quando disponível, calcula o total e envia a modalidade escolhida', async () => {
  const screen = render(<SharedBookingForm entry={{ ...entry, pricePerDay: 5000 }} onBack={jest.fn()} />);
  fireEvent.press(screen.getByText(/Por diária/));
  expect(screen.getByText(/Cada diária cobre até 24 horas/)).toBeTruthy();
  expect(screen.getByText(/Total estimado: R\$\s*50,00/)).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Aceito os termos do aplicativo'));
  fireEvent.press(screen.getByLabelText('Aceito as condições da reserva'));
  await act(async () => { fireEvent.press(screen.getByText('Confirmar reserva simulada')); });
  await waitFor(() => expect(submitSharedReservation).toHaveBeenCalledWith(account, expect.objectContaining({ billingMode: 'day' })));
});
it('não oferece diária quando a vaga não tem preço diário', () => {
  const screen = render(<SharedBookingForm entry={entry} onBack={jest.fn()} />);
  expect(screen.queryByText(/Por diária/)).toBeNull();
});
