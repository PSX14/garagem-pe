import React from 'react';
import { beforeEach, expect, it, jest } from '@jest/globals';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SharedCatalogPanel } from './SharedCatalogPanel';
import { getRemoteUserId } from '../../state/remoteState';
import { readSharedCatalog, voteForSharedGarage } from '../../state/sharedCatalog';

jest.mock('../../state/remoteState', () => ({ getRemoteUserId: jest.fn() }));
jest.mock('../../state/sharedCatalog', () => ({ readSharedCatalog: jest.fn(), voteForSharedGarage: jest.fn() }));
const entry = { id: 'vaga-1', ownerId: 'dono', name: 'Vaga teste', neighborhood: 'Centro', pricePerHour: 1000, pricePerDay: null, capacity: 1, amenities: [], vehicleTypes: ['car' as const], days: [1], opensMinute: 480, closesMinute: 1080, verificationVotes: 2 };
beforeEach(() => { jest.clearAllMocks(); jest.mocked(getRemoteUserId).mockResolvedValue('motorista'); jest.mocked(readSharedCatalog).mockResolvedValue([entry]); });

it('mostra dados públicos e atualiza os votos sem inventar endereço', async () => {
  jest.mocked(voteForSharedGarage).mockResolvedValue(3);
  const screen = render(<SharedCatalogPanel />);
  await waitFor(() => expect(screen.getByText('Vaga teste')).toBeTruthy());
  expect(screen.getByText(/aguardando 3 votos/)).toBeTruthy();
  fireEvent.press(screen.getByText('Apoiar verificação'));
  await waitFor(() => expect(screen.getByText(/mínimo de votos atingido/)).toBeTruthy());
  expect(voteForSharedGarage).toHaveBeenCalledWith('motorista', 'vaga-1');
});

it('mostra erro de leitura em vez de afirmar que não há vagas', async () => {
  jest.mocked(readSharedCatalog).mockRejectedValue(new Error('Falha de conexão'));
  const screen = render(<SharedCatalogPanel />);
  await waitFor(() => expect(screen.getByText('Falha de conexão')).toBeTruthy());
  expect(screen.queryByText('Nenhuma vaga compartilhada encontrada.')).toBeNull();
});
