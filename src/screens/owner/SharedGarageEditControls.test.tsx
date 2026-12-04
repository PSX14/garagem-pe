import React from 'react';
import { afterEach, expect, it, jest } from '@jest/globals';
import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { createInitialState } from '../../domain/model';
import { sharedGaragePayload } from '../../services/sharedGarages';
import { SharedGarageEditControls } from './SharedGarageEditControls';

afterEach(() => { jest.restoreAllMocks(); });
function fixture() {
  const source = createInitialState().garages[0];
  if (!source) throw new Error('Vaga ausente');
  const garage = { ...source, ownerId: 'local', photos: ['file:///a.jpg', 'file:///b.jpg', 'file:///c.jpg'] };
  return { account: 'conta', garageId: garage.id, revision: 3, payload: sharedGaragePayload(garage, { allowPaused: true }), differences: ['nome', 'endereço privado'], changes: [{ field: 'nome', before: 'Nome antigo', after: 'Nome novo' }, { field: 'endereço privado', before: 'Endereço anterior', after: 'Novo endereço' }] };
}
it('mostra os campos e exige confirmação antes de enviar os dados comparados', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const snapshot = fixture();
  const compare = jest.fn(async () => snapshot);
  const apply = jest.fn(async (_snapshot: typeof snapshot) => ({ pendingCleared: true }));
  const screen = render(<SharedGarageEditControls localVersion="a" compare={compare} apply={apply} />);
  fireEvent.press(screen.getByText('Comparar dados do anúncio'));
  await waitFor(() => expect(screen.getByText(/Campos diferentes: nome, endereço privado/)).toBeTruthy());
  expect(screen.getByText('No anúncio compartilhado: Nome antigo')).toBeTruthy();
  expect(screen.getByText('Neste aparelho: Nome novo')).toBeTruthy();
  fireEvent.press(screen.getByText('Atualizar dados compartilhados'));
  expect(apply).not.toHaveBeenCalled();
  expect(alert.mock.calls[0]?.[1]).toContain('autorização');
  const action = alert.mock.calls[0]?.[2]?.find(item => item.text === 'Confirmar atualização');
  await act(async () => { action?.onPress?.(); });
  await waitFor(() => expect(apply).toHaveBeenCalledWith(snapshot));
  await act(async () => { action?.onPress?.(); });
  expect(apply).toHaveBeenCalledTimes(1);
});
it('não envia uma comparação que ficou desatualizada após mudança local', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const snapshot = fixture();
  const compare = jest.fn(async () => snapshot);
  const apply = jest.fn(async (_snapshot: typeof snapshot) => ({ pendingCleared: true }));
  const screen = render(<SharedGarageEditControls localVersion="a" compare={compare} apply={apply} />);
  fireEvent.press(screen.getByText('Comparar dados do anúncio'));
  await waitFor(() => expect(screen.getByText('Atualizar dados compartilhados')).toBeTruthy());
  fireEvent.press(screen.getByText('Atualizar dados compartilhados'));
  screen.rerender(<SharedGarageEditControls localVersion="b" compare={compare} apply={apply} />);
  await act(async () => { alert.mock.calls[0]?.[2]?.find(item => item.text === 'Confirmar atualização')?.onPress?.(); });
  expect(apply).not.toHaveBeenCalled();
  expect(screen.getByText('A vaga local mudou. Compare novamente.')).toBeTruthy();
});
