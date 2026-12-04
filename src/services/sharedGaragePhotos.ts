import { supabase } from '../lib/supabase';
import { getRemoteUserId } from '../state/remoteState';
import type { Garage } from '../domain/types';

const bucket = 'garage-photos';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const identifier = /^[a-zA-Z0-9_-]{1,128}$/;
const filename = /^[a-zA-Z0-9_-]+\.(jpe?g|png|webp|heic|heif)$/i;

/** Publica somente uma cópia privada que corresponde às fotos atuais da vaga. */
export async function publishSharedGaragePhotos(account: string, garage: Garage): Promise<void> {
  const backup = garage.photoBackup;
  if (!uuid.test(account) || !identifier.test(garage.id) || garage.ownerId !== 'local' || !backup || backup.accountId !== account) throw new Error('Guarde primeiro as fotos desta vaga na sua conta.');
  if (backup.paths.length < 3 || backup.paths.length > 5 || backup.paths.length !== garage.photos.length
    || backup.localUris.length !== garage.photos.length || backup.localUris.some((uri, index) => uri !== garage.photos[index])) {
    throw new Error('As fotos atuais não correspondem à cópia privada. Guarde uma nova cópia antes de compartilhar.');
  }
  const prefix = `${account}/${garage.id}/`;
  if (new Set(backup.paths).size !== backup.paths.length || backup.paths.some(path => !path.startsWith(prefix) || !filename.test(path.slice(prefix.length)))) throw new Error('A cópia das fotos é inválida.');
  if (await getRemoteUserId() !== account) throw new Error('A conta mudou. Atualize a vaga.');
  try {
    const { error } = await supabase.rpc('set_shared_garage_photos', { p_id: garage.id, p_paths: [...backup.paths] });
    if (error) throw error;
  } catch { throw new Error('Não foi possível confirmar o compartilhamento das fotos. Consulte a vaga antes de tentar novamente.'); }
  if (await getRemoteUserId() !== account) throw new Error('A conta mudou. Consulte a vaga ao entrar novamente.');
}

/** Retorna URLs temporárias apenas para caminhos publicados pelo proprietário. */
export async function readSharedGaragePhotoUrls(account: string, owner: string, garage: string): Promise<string[]> {
  if (!uuid.test(account) || !uuid.test(owner) || !identifier.test(garage) || await getRemoteUserId() !== account) throw new Error('Não foi possível identificar a conta ou a vaga.');
  const { data, error } = await supabase.from('shared_garage_photos').select('garage_id,path,position').eq('garage_id', garage).order('position', { ascending: true });
  if (error || !Array.isArray(data)) throw new Error('Não foi possível carregar as fotos da vaga.');
  if (await getRemoteUserId() !== account) throw new Error('A conta mudou. Atualize a vaga.');
  if (data.length < 3 || data.length > 5) throw new Error('As fotos da vaga estão indisponíveis.');
  const prefix = `${owner}/${garage}/`;
  const paths: string[] = [];
  for (const [index, item] of data.entries()) {
    if (!item || typeof item !== 'object' || item.garage_id !== garage || item.position !== index || typeof item.path !== 'string'
      || !item.path.startsWith(prefix) || !filename.test(item.path.slice(prefix.length))) throw new Error('As fotos da vaga são inválidas.');
    paths.push(item.path);
  }
  if (new Set(paths).size !== paths.length) throw new Error('As fotos da vaga são inválidas.');
  const { data: signed, error: signError } = await supabase.storage.from(bucket).createSignedUrls(paths, 60);
  if (signError || !Array.isArray(signed) || signed.length !== paths.length) throw new Error('Não foi possível carregar as fotos da vaga.');
  if (await getRemoteUserId() !== account) throw new Error('A conta mudou. Atualize a vaga.');
  let origin: string;
  try {
    const project = new URL(process.env.EXPO_PUBLIC_SUPABASE_URL ?? '');
    if (project.protocol !== 'https:') throw new Error();
    origin = project.origin;
  } catch { throw new Error('A configuração das fotos é inválida.'); }
  const byPath = new Map(signed.map(item => [item.path, item.signedUrl]));
  return paths.map(path => {
    const url = byPath.get(path);
    try {
      if (typeof url !== 'string') throw new Error();
      const parsed = new URL(url);
      if (parsed.origin !== origin || parsed.pathname !== `/storage/v1/object/sign/${bucket}/${path}`) throw new Error();
      return url;
    } catch { throw new Error('Não foi possível carregar todas as fotos da vaga.'); }
  });
}
