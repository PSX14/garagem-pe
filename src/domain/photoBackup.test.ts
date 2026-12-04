import { describe, expect, it } from '@jest/globals';
import { isAppState } from '../state/persistence';
import { createInitialState, transition } from './model';
import type { Action } from './types';

const account = '11111111-1111-4111-8111-111111111111';
const photos = ['file:///a.jpg', 'file:///b.jpg', 'file:///c.jpg'];

describe('referências de cópia remota de fotos', () => {
  it('preserva uma cópia confirmada ao editar as fotos locais, sem expor para outra vaga', () => {
    const state = createInitialState();
    state.role = 'owner';
    const garage = state.garages.find(item => item.ownerId === 'local');
    if (!garage) throw new Error('Vaga de teste ausente.');
    garage.photos = [...photos];
    const action: Action = { type: 'backupGaragePhotos', garageId: garage.id, accountId: account,
      paths: photos.map((_, index) => `${account}/${garage.id}/photo-${index}.jpg`), localUris: [...photos], savedAt: '2030-01-01T00:00:00.000Z' };
    const saved = transition(state, action);
    expect(isAppState(saved)).toBe(true);
    const copy = saved.garages.find(item => item.id === garage.id)?.photoBackup;
    expect(copy?.paths).toEqual(action.paths);
    const restoredPhotos = ['file:///novo-a.jpg', 'file:///novo-b.jpg', 'file:///novo-c.jpg'];
    const restored = transition(saved, { type: 'restoreGaragePhotos', garageId: garage.id, accountId: account, expectedPaths: action.paths, expectedLocalUris: photos, restoredUris: restoredPhotos });
    expect(restored.garages.find(item => item.id === garage.id)?.photos).toEqual(restoredPhotos);
    expect(restored.garages.find(item => item.id === garage.id)?.photoBackup?.localUris).toEqual(restoredPhotos);
    expect(isAppState(restored)).toBe(true);
    const edited = transition(saved, { type: 'saveGarage', id: garage.id, input: { ...garage, photos: ['file:///d.jpg', 'file:///e.jpg', 'file:///f.jpg'] } });
    expect(edited.garages.find(item => item.id === garage.id)?.photoBackup).toEqual(copy);
    const replacement = transition(edited, { ...action, paths: ['d', 'e', 'f'].map(name => `${account}/${garage.id}/${name}.jpg`), localUris: ['file:///d.jpg', 'file:///e.jpg', 'file:///f.jpg'] });
    expect(replacement.garages.find(item => item.id === garage.id)?.photoBackupHistory).toEqual([copy]);
    expect(isAppState(replacement)).toBe(true);
    expect(() => transition(edited, { type: 'restoreGaragePhotos', garageId: garage.id, accountId: account, expectedPaths: action.paths, expectedLocalUris: photos, restoredUris: restoredPhotos })).toThrow('alteradas');
    expect(edited.garages.find(item => item.id !== garage.id)?.photoBackup).toBeUndefined();
    expect(() => transition(state, { ...action, localUris: ['file:///different.jpg', ...photos.slice(1)] })).toThrow('alteradas');
    expect(() => transition(state, { ...action, paths: [`outro/${garage.id}/a.jpg`, ...action.paths.slice(1)] })).toThrow('inválidas');
  });
});
