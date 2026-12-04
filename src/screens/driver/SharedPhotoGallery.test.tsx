import React from 'react';
import { beforeEach, expect, it, jest } from '@jest/globals';
import { act, fireEvent, render } from '@testing-library/react-native';
import { readSharedGaragePhotoUrls } from '../../services/sharedGaragePhotos';
import { SharedPhotoGallery } from './SharedPhotoGallery';

jest.mock('../../services/sharedGaragePhotos', () => ({ readSharedGaragePhotoUrls: jest.fn() }));
beforeEach(() => { jest.clearAllMocks(); });

it('carrega fotos somente a pedido e permite renovar depois do prazo', async () => {
  jest.useFakeTimers();
  try {
    jest.mocked(readSharedGaragePhotoUrls).mockResolvedValue(['https://example.test/1', 'https://example.test/2', 'https://example.test/3']);
    const screen = render(<SharedPhotoGallery account="conta" owner="dono" garage="vaga" />);
    expect(readSharedGaragePhotoUrls).not.toHaveBeenCalled();
    await act(async () => { fireEvent.press(screen.getByText('Ver fotos da vaga')); });
    expect(screen.getByLabelText('Foto 1 da vaga')).toBeTruthy();
    act(() => { jest.advanceTimersByTime(55000); });
    expect(screen.queryByLabelText('Foto 1 da vaga')).toBeNull();
    expect(screen.getByText(/fotos expiraram/)).toBeTruthy();
  } finally { jest.useRealTimers(); }
});
