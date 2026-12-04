import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';
import { AddressPicker, type AddressCandidate, type ResolvedAddress } from './AddressPicker';

jest.mock('./AddressPinSelector', () => ({ AddressPinSelector: 'NativePinSelector' }));

describe('seleção de endereço', () => {
  it('exige escolher um resultado antes de pedir confirmação no mapa', async () => {
    const candidate = { id: 'place-1', label: 'Rua de teste, Recife' };
    const address: ResolvedAddress = { address: candidate.label, neighborhood: 'Centro', point: { latitude: -8.06, longitude: -34.9 }, provider: 'openstreetmap' };
    const search = jest.fn<(query: string) => Promise<AddressCandidate[]>>().mockResolvedValue([candidate]);
    const resolve = jest.fn<(candidate: AddressCandidate) => Promise<ResolvedAddress>>().mockResolvedValue(address);
    const confirm = jest.fn();
    render(<AddressPicker search={search} resolve={resolve} attribution="Dados OpenStreetMap" onConfirm={confirm} onCancel={jest.fn()} />);
    fireEvent.changeText(screen.getByTestId('address-search-input'), 'Rua de teste');
    fireEvent.press(screen.getByTestId('address-search-button'));
    await screen.findByText(candidate.label);
    expect(confirm).not.toHaveBeenCalled();
    fireEvent.press(screen.getByLabelText(`Selecionar ${candidate.label}`));
    await waitFor(() => expect(resolve).toHaveBeenCalledWith(candidate));
    const pin = screen.UNSAFE_getByType('NativePinSelector' as never);
    expect(pin.props.initialPoint).toEqual(address.point);
    expect(confirm).not.toHaveBeenCalled();
    fireEvent(pin, 'confirm', { latitude: -8.07, longitude: -34.91 });
    expect(confirm).toHaveBeenCalledWith({ ...address, point: { latitude: -8.07, longitude: -34.91 } });
  });

  it('descarta resultados antigos quando a pessoa altera a busca', async () => {
    let finish: (value: AddressCandidate[]) => void = () => undefined;
    const search = jest.fn<(query: string) => Promise<AddressCandidate[]>>().mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    const resolveAddress = jest.fn<(candidate: AddressCandidate) => Promise<ResolvedAddress>>();
    render(<AddressPicker search={search} resolve={resolveAddress} attribution="Fonte" onConfirm={jest.fn()} onCancel={jest.fn()} />);
    fireEvent.changeText(screen.getByTestId('address-search-input'), 'Rua antiga');
    fireEvent.press(screen.getByTestId('address-search-button'));
    fireEvent.changeText(screen.getByTestId('address-search-input'), 'Rua nova');
    await act(async () => { finish([{ id: 'old', label: 'Resultado antigo' }]); });
    expect(screen.queryByText('Resultado antigo')).toBeNull();
  });
});
