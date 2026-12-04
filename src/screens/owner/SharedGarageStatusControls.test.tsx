import React from 'react';
import { afterEach, expect, it, jest } from '@jest/globals';
import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SharedGarageStatusControls } from './SharedGarageStatusControls';

afterEach(() => { jest.restoreAllMocks(); });
it('consulta o estado remoto e pede confirmação antes de alterá-lo', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const read = jest.fn(async () => ({ account: 'conta', status: { revision: 4, active: true } }));
  const change = jest.fn(async (_snapshot: { account: string; status: { revision: number; active: boolean } }, _active: boolean) => ({ pendingCleared: true }));
  const screen = render(<SharedGarageStatusControls read={read} change={change} />);
  fireEvent.press(screen.getByText('Consultar anúncio compartilhado'));
  await waitFor(() => expect(screen.getByText('Anúncio compartilhado: ativo.')).toBeTruthy());
  fireEvent.press(screen.getByText('Pausar para outras contas'));
  expect(change).not.toHaveBeenCalled();
  const action = alert.mock.calls[0]?.[2]?.find(item => item.text === 'Pausar');
  await act(async () => { action?.onPress?.(); });
  await waitFor(() => expect(change).toHaveBeenCalledWith({ account: 'conta', status: { revision: 4, active: true } }, false));
  await act(async () => { action?.onPress?.(); });
  expect(change).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/Alteração compartilhada confirmada/)).toBeTruthy();
  expect(screen.queryByText('Pausar para outras contas')).toBeNull();
});
it('não oferece alteração quando a vaga não existe remotamente', async () => {
  const read = jest.fn(async () => ({ account: 'conta', status: null }));
  const change = jest.fn(async () => ({ pendingCleared: true }));
  const screen = render(<SharedGarageStatusControls read={read} change={change} />);
  fireEvent.press(screen.getByText('Consultar anúncio compartilhado'));
  await waitFor(() => expect(screen.getByText(/ainda não foi publicada/)).toBeTruthy());
  expect(change).not.toHaveBeenCalled();
});
it('exibe a falha e exige uma nova consulta antes de outra tentativa', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const read = jest.fn(async () => ({ account: 'conta', status: { revision: 2, active: false } }));
  const change = jest.fn(async () => { throw new Error('Falha de conexão'); });
  const screen = render(<SharedGarageStatusControls read={read} change={change} />);
  fireEvent.press(screen.getByText('Consultar anúncio compartilhado'));
  await waitFor(() => expect(screen.getByText('Ativar para outras contas')).toBeTruthy());
  fireEvent.press(screen.getByText('Ativar para outras contas'));
  await act(async () => { alert.mock.calls[0]?.[2]?.find(item => item.text === 'Ativar')?.onPress?.(); });
  await waitFor(() => expect(screen.getByText('Falha de conexão')).toBeTruthy());
  expect(screen.queryByText('Ativar para outras contas')).toBeNull();
});
