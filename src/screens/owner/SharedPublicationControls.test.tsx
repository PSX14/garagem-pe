import React from 'react';
import { afterEach, expect, it, jest } from '@jest/globals';
import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SharedPublicationControls } from './SharedPublicationControls';

afterEach(() => { jest.restoreAllMocks(); });

it('solicita declaração antes de publicar e informa confirmação', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const publish = jest.fn(async () => ({ pendingCleared: true }));
  const screen = render(<SharedPublicationControls garageName="Vaga teste" active onPublish={publish} />);
  fireEvent.press(screen.getByText('Publicar para outras contas'));
  expect(publish).not.toHaveBeenCalled();
  expect(alert).toHaveBeenCalledWith('Publicar esta vaga?', expect.stringContaining('autorização'), expect.any(Array));
  const actions = alert.mock.calls[0]?.[2];
  await act(async () => { actions?.find(action => action.text === 'Confirmar publicação')?.onPress?.(); });
  await waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
  expect(screen.getByText(/Publicação confirmada/)).toBeTruthy();
});
