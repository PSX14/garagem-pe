import React from 'react';
import { beforeEach, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SharedBookingsPanel } from './SharedBookingsPanel';
import { getRemoteUserId } from '../state/remoteState';
import { listSharedBookings, readSharedBookingAccess } from '../services/sharedReservations';

jest.mock('../state/remoteState', () => ({ getRemoteUserId: jest.fn() }));
jest.mock('../services/sharedReservations', () => ({ listSharedBookings: jest.fn(), readSharedBookingAccess: jest.fn(), changeSharedBookingStatus: jest.fn() }));
jest.mock('../services/sharedReservationFlow', () => ({ reconcilePendingReservation: jest.fn(), retryPendingReservation: jest.fn() }));
const account = '11111111-1111-4111-8111-111111111111';
const booking = { id: 'reserva-1', garageId: 'vaga-1', driverId: account, vehicleId: '22222222-2222-4222-8222-222222222222', startAt: '2035-01-01T12:00:00Z', endAt: '2035-01-01T13:00:00Z', total: 1000, commission: 150, net: 850, billingMode: 'hour' as const, paymentMethod: 'pix' as const, status: 'confirmed' as const, code: 'ABC123456789', vehicleType: 'car' as const, agreementVersion: 'academico-1', acceptedAt: '2034-01-01T12:00:00Z', garageName: 'Vaga teste', driverName: 'Pessoa teste', vehicleLabel: 'Carro teste', plate: 'ABC1D23', hourlyPrice: 1000, dailyPrice: null };
beforeEach(() => { jest.clearAllMocks(); jest.mocked(getRemoteUserId).mockResolvedValue(account); jest.mocked(listSharedBookings).mockResolvedValue([booking]); });

it('exibe endereço apenas após retorno autorizado do serviço', async () => {
  jest.mocked(readSharedBookingAccess).mockResolvedValue({ address: 'Endereço reservado', complement: '', landmark: '', instructions: 'Entrada lateral' });
  const screen = render(<SharedBookingsPanel role="driver" />);
  await waitFor(() => expect(screen.getByText(/Vaga teste/)).toBeTruthy());
  expect(screen.queryByText(/Endereço reservado/)).toBeNull();
  await act(async () => { fireEvent.press(screen.getByText('Ver detalhes de acesso')); });
  expect(readSharedBookingAccess).toHaveBeenCalledWith(account, 'reserva-1');
  expect(screen.getByText(/Endereço reservado/)).toBeTruthy();
});

it('mostra erro sem interpretar falha como lista vazia', async () => {
  jest.mocked(listSharedBookings).mockRejectedValue(new Error('Falha de conexão'));
  const screen = render(<SharedBookingsPanel role="driver" />);
  await waitFor(() => expect(screen.getByText('Falha de conexão')).toBeTruthy());
  expect(screen.queryByText('Nenhuma reserva compartilhada encontrada.')).toBeNull();
});
