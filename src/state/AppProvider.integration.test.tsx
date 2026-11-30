import React, { useEffect } from 'react';
import { Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render, screen, waitFor } from '@testing-library/react-native';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AppProvider, useApp } from './AppProvider';
import { loadRemoteState } from './remoteState';

jest.mock('./remoteState', () => ({
  getRemoteUserId: jest.fn(),
  loadRemoteState: jest.fn(),
  saveRemoteState: jest.fn(),
}));

let current: ReturnType<typeof useApp>;
function Observer() {
  const app = useApp();
  useEffect(() => { current = app; }, [app]);
  return <View><Text testID="role">{app.state?.role ?? 'loading'}</Text><Text testID="name">{app.state?.ownerProfile.name ?? 'loading'}</Text></View>;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  jest.mocked(loadRemoteState).mockRejectedValue(new Error('Sem conexão'));
});

describe('Persistência local integrada por conta', () => {
  it('publica uma vaga autorizada, reserva no modo motorista e mantém ambos após reabertura', async () => {
    const view = render(<AppProvider userId="user-a"><Observer /></AppProvider>);
    await waitFor(() => expect(screen.getByTestId('role')).toHaveTextContent('driver'));
    const template = current.state!.garages[0]!;
    const photos = ['file:///teste/foto1.jpg', 'file:///teste/foto2.jpg', 'file:///teste/foto3.jpg'];
    const now = new Date();
    const startAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
    await act(async () => {
      await current.dispatch({ type: 'role', role: 'owner' });
      await current.dispatch({ type: 'saveGarage', id: 'integration-garage', input: { ...template, name: 'Vaga de teste', photos, authorized: true } });
      await current.dispatch({ type: 'role', role: 'driver' });
      await current.dispatch({ type: 'book', id: 'integration-new-booking', now: now.toISOString(), input: { garageId: 'integration-garage', startAt, hours: 2, plate: 'GPE1A23', vehicle: 'Carro de teste' } });
      await current.dispatch({ type: 'role', role: 'owner' });
    });
    expect(current.state?.garages.find(garage => garage.id === 'integration-garage')?.photos).toEqual(photos);
    expect(current.state?.bookings.some(booking => booking.id === 'integration-new-booking' && booking.garageId === 'integration-garage')).toBe(true);
    view.unmount();
    render(<AppProvider userId="user-a"><Observer /></AppProvider>);
    await waitFor(() => expect(screen.getByTestId('role')).toHaveTextContent('owner'));
    expect(current.state?.garages.find(garage => garage.id === 'integration-garage')?.photos).toEqual(photos);
    expect(current.state?.bookings.some(booking => booking.id === 'integration-new-booking')).toBe(true);
  });
  it('mantém uma reserva do motorista visível ao proprietário após reabertura', async () => {
    const view = render(<AppProvider userId="user-a"><Observer /></AppProvider>);
    await waitFor(() => expect(screen.getByTestId('role')).toHaveTextContent('driver'));
    const now = new Date();
    const startAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
    await act(async () => {
      await current.dispatch({ type: 'book', id: 'integration-booking', now: now.toISOString(), input: { garageId: 'boa-viagem', startAt, hours: 2, plate: 'GPE1A23', vehicle: 'Carro de teste' } });
      await current.dispatch({ type: 'role', role: 'owner' });
    });
    expect(current.state?.bookings.some(booking => booking.id === 'integration-booking' && booking.garageId === 'boa-viagem')).toBe(true);
    view.unmount();
    render(<AppProvider userId="user-a"><Observer /></AppProvider>);
    await waitFor(() => expect(screen.getByTestId('role')).toHaveTextContent('owner'));
    expect(current.state?.bookings.some(booking => booking.id === 'integration-booking' && booking.status === 'confirmed')).toBe(true);
  });
  it('mantém alterações após reabrir e não as apresenta para outra conta', async () => {
    const first = render(<AppProvider userId="user-a"><Observer /></AppProvider>);
    await waitFor(() => expect(screen.getByTestId('role')).toHaveTextContent('driver'));
    await act(async () => {
      await current.dispatch({ type: 'accountProfile', name: 'Gabriel Santos', email: 'gabriel@example.com' });
      await current.dispatch({ type: 'role', role: 'owner' });
    });
    expect(screen.getByTestId('name')).toHaveTextContent('Gabriel Santos');
    first.unmount();

    const reopened = render(<AppProvider userId="user-a"><Observer /></AppProvider>);
    await waitFor(() => expect(screen.getByTestId('role')).toHaveTextContent('owner'));
    expect(screen.getByTestId('name')).toHaveTextContent('Gabriel Santos');
    reopened.unmount();

    render(<AppProvider userId="user-b"><Observer /></AppProvider>);
    await waitFor(() => expect(screen.getByTestId('role')).toHaveTextContent('driver'));
    expect(screen.getByTestId('name')).not.toHaveTextContent('Gabriel Santos');
  });
});
