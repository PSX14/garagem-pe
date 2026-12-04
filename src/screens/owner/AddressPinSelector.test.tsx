import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { describe, expect, it, jest } from '@jest/globals';
import { AddressPinSelector } from './AddressPinSelector';

jest.mock('react-native-maps', () => ({ __esModule: true, default: 'NativeAddressMap', Marker: 'NativeAddressMarker' }));

describe('confirmação do ponto no mapa', () => {
  it('só confirma após o mapa carregar e devolve o ponto selecionado', () => {
    const confirm = jest.fn();
    render(<AddressPinSelector initialPoint={{ latitude: -8.05, longitude: -34.9 }} onConfirm={confirm} onCancel={jest.fn()} />);
    fireEvent.press(screen.getByTestId('confirm-address-pin'));
    expect(confirm).not.toHaveBeenCalled();
    const map = screen.getByTestId('address-pin-map');
    fireEvent(map, 'mapLoaded');
    fireEvent(map, 'press', { nativeEvent: { coordinate: { latitude: -8.06, longitude: -34.91 } } });
    fireEvent.press(screen.getByTestId('confirm-address-pin'));
    expect(confirm).toHaveBeenCalledWith({ latitude: -8.06, longitude: -34.91 });
  });
});
