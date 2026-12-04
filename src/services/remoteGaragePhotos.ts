import { toByteArray } from 'base64-js';
import * as FileSystem from 'expo-file-system/legacy';
import { supabase } from '../lib/supabase';
import { getRemoteUserId } from '../state/remoteState';
import type { Action, Garage } from '../domain/types';
import { removeGaragePhotos } from './photos';

const BUCKET = 'garage-photos';
const MAX_BYTES = 6 * 1024 * 1024;
const contentTypes: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif',
};
const validUser = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
const validGarage = (id: string) => /^[a-zA-Z0-9_-]{1,128}$/.test(id);

/** Preparação para publicação explícita. Não apaga ou altera as fotos locais. */
export async function uploadGaragePhotos(userId: string, garageId: string, photos: readonly string[]): Promise<string[]> {
  if (!validUser(userId) || !validGarage(garageId)) throw new Error('Não foi possível identificar a conta ou a vaga.');
  if (photos.length < 3 || photos.length > 5 || new Set(photos).size !== photos.length) throw new Error('Selecione de três a cinco fotos diferentes.');
  const directory = FileSystem.documentDirectory ? `${FileSystem.documentDirectory}garagem-pe-photos/` : null;
  if (!directory) throw new Error('O armazenamento de fotos não está disponível neste aparelho.');
  const uploaded: string[] = [];
  let uncertainUpload = false;
  try {
    for (const uri of photos) {
      if (!uri.startsWith(directory) || !/^[a-zA-Z0-9_-]+\.(jpe?g|png|webp|heic|heif)$/i.test(uri.slice(directory.length))) {
        throw new Error('Uma das fotos não está disponível neste aparelho.');
      }
      const extension = uri.split('.').pop()?.toLowerCase() ?? '';
      const contentType = contentTypes[extension];
      if (!contentType) throw new Error('Uma das fotos tem formato não aceito.');
      if (await getRemoteUserId() !== userId) throw new Error('A conta mudou durante o envio.');
      const info = await FileSystem.getInfoAsync(uri);
      if (!info.exists || !('size' in info) || typeof info.size !== 'number' || info.size <= 0 || info.size > MAX_BYTES) {
        throw new Error('Cada foto deve estar disponível e ter no máximo 6 MB.');
      }
      const data = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
      const bytes = toByteArray(data);
      if (bytes.length !== info.size) throw new Error('Não foi possível ler uma das fotos integralmente.');
      const path = `${userId}/${garageId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`;
      uncertainUpload = true;
      const { error } = await supabase.storage.from(BUCKET).upload(path, new Uint8Array(bytes).buffer, { contentType, upsert: false });
      if (error) throw new Error('Não foi possível enviar uma das fotos.');
      uploaded.push(path);
      uncertainUpload = false;
    }
    if (await getRemoteUserId() !== userId) throw new Error('A conta mudou durante o envio.');
    return uploaded;
  } catch (reason) {
    if (uploaded.length) {
      try {
        if (await getRemoteUserId() !== userId) throw new Error('Conta diferente');
        const { error } = await supabase.storage.from(BUCKET).remove(uploaded);
        if (error) throw error;
      } catch {
        throw new Error('O envio foi interrompido; pode ser necessário remover arquivos remotos incompletos. As fotos locais foram mantidas.');
      }
    }
    if (uncertainUpload) throw new Error('Não foi possível enviar uma das fotos. Uma cópia remota incompleta pode permanecer; as fotos locais foram mantidas.');
    throw reason;
  }
}

/** URLs temporárias apenas para fotos já associadas à própria conta. */
export async function getOwnerPhotoUrls(userId: string, garageId: string, paths: readonly string[]): Promise<string[]> {
  if (!validUser(userId) || !validGarage(garageId)) throw new Error('Não foi possível identificar a conta ou a vaga.');
  const prefix = `${userId}/${garageId}/`;
  if (paths.length > 6 || new Set(paths).size !== paths.length || paths.some(path =>
    !path.startsWith(prefix) || !/^[a-zA-Z0-9_-]+\.(jpe?g|png|webp|heic|heif)$/i.test(path.slice(prefix.length)))) {
    throw new Error('As fotos remotas informadas são inválidas.');
  }
  if (await getRemoteUserId() !== userId) throw new Error('A conta mudou. Atualize as fotos.');
  if (!paths.length) return [];
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls([...paths], 300);
  if (error || !Array.isArray(data) || data.length !== paths.length) throw new Error('Não foi possível carregar as fotos remotas.');
  if (await getRemoteUserId() !== userId) throw new Error('A conta mudou. Atualize as fotos.');
  const byPath = new Map(data.map(item => [item.path, item.signedUrl]));
  const urls = paths.map(path => byPath.get(path));
  const configuredUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  let allowedOrigin: string;
  try {
    if (!configuredUrl) throw new Error('URL ausente');
    const parsed = new URL(configuredUrl);
    if (parsed.protocol !== 'https:') throw new Error('URL inválida');
    allowedOrigin = parsed.origin;
  } catch { throw new Error('A configuração das fotos remotas é inválida.'); }
  const isAllowedUrl = (url: unknown, path: string): boolean => {
    if (typeof url !== 'string') return false;
    try {
      const parsed = new URL(url);
      return parsed.origin === allowedOrigin && parsed.pathname === `/storage/v1/object/sign/${BUCKET}/${path}`;
    } catch { return false; }
  };
  if (urls.some((url, index) => !isAllowedUrl(url, paths[index] ?? ''))) throw new Error('Não foi possível carregar todas as fotos remotas.');
  return urls as string[];
}

/** Associa a cópia só depois do envio; não remove arquivos locais nem cópias antigas. */
export async function saveGaragePhotoBackup(garage: Garage, userId: string, dispatch: (action: Action) => Promise<void>): Promise<void> {
  if (garage.ownerId !== 'local') throw new Error('Você só pode guardar fotos da sua vaga.');
  if (garage.photoBackup && (garage.photoBackupHistory?.length ?? 0) >= 50) throw new Error('O histórico de cópias está cheio. Nenhuma foto foi enviada.');
  const localUris = [...garage.photos];
  const paths = await uploadGaragePhotos(userId, garage.id, localUris);
  try {
    await dispatch({ type: 'backupGaragePhotos', garageId: garage.id, accountId: userId, paths, localUris, savedAt: new Date().toISOString() });
  } catch (reason) {
    try {
      if (await getRemoteUserId() !== userId) throw new Error('Conta diferente');
      const { error } = await supabase.storage.from(BUCKET).remove(paths);
      if (error) throw error;
    } catch {
      throw new Error('Não foi possível associar a cópia; arquivos remotos incompletos podem permanecer. As fotos locais foram mantidas.');
    }
    throw reason;
  }
}

/** Recuperação explícita; os arquivos anteriores não são apagados. */
export async function restoreGaragePhotoBackup(garage: Garage, userId: string, dispatch: (action: Action) => Promise<void>): Promise<void> {
  const backup = garage.photoBackup;
  if (garage.ownerId !== 'local' || !backup || backup.accountId !== userId) throw new Error('Não há cópia disponível para esta vaga e conta.');
  if (garage.photos.length !== backup.localUris.length || garage.photos.some((uri, index) => uri !== backup.localUris[index])) {
    throw new Error('As fotos locais foram alteradas depois desta cópia. Nenhuma foto foi substituída.');
  }
  const directory = FileSystem.documentDirectory ? `${FileSystem.documentDirectory}garagem-pe-photos/` : null;
  if (!directory) throw new Error('O armazenamento de fotos não está disponível neste aparelho.');
  const urls = await getOwnerPhotoUrls(userId, garage.id, backup.paths);
  const downloaded: string[] = [];
  try {
    await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
    for (let index = 0; index < urls.length; index += 1) {
      if (await getRemoteUserId() !== userId) throw new Error('A conta mudou durante a recuperação.');
      const url = urls[index]; const path = backup.paths[index];
      if (!url || !path) throw new Error('Cópia de fotos inválida.');
      const extension = path.split('.').pop()?.toLowerCase() ?? '';
      if (!contentTypes[extension]) throw new Error('Cópia de fotos inválida.');
      const destination = `${directory}${Date.now()}-${Math.random().toString(36).slice(2)}-${index}.${extension}`;
      downloaded.push(destination);
      const result = await FileSystem.downloadAsync(url, destination);
      if (result.status < 200 || result.status >= 300 || result.uri !== destination) throw new Error('Não foi possível baixar uma das fotos.');
      const info = await FileSystem.getInfoAsync(destination);
      if (!info.exists || !('size' in info) || typeof info.size !== 'number' || info.size <= 0 || info.size > MAX_BYTES) throw new Error('Uma das fotos recuperadas é inválida.');
    }
    if (await getRemoteUserId() !== userId) throw new Error('A conta mudou durante a recuperação.');
    await dispatch({ type: 'restoreGaragePhotos', garageId: garage.id, accountId: userId, expectedPaths: [...backup.paths], expectedLocalUris: [...backup.localUris], restoredUris: downloaded });
  } catch (reason) {
    try { await removeGaragePhotos(downloaded); }
    catch { throw new Error('Não foi possível recuperar as fotos; arquivos temporários podem permanecer no aparelho.'); }
    throw reason;
  }
}
