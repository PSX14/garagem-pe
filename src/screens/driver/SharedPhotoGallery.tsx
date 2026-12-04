import React, { useEffect, useRef, useState } from 'react';
import { Image, ScrollView } from 'react-native';
import { readSharedGaragePhotoUrls } from '../../services/sharedGaragePhotos';
import { Button, Notice } from '../../ui/components';

export function SharedPhotoGallery({ account, owner, garage }: { account: string; owner: string; garage: string }) {
  const [urls, setUrls] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const generation = useRef(0);
  const expiry = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { generation.current += 1; if (expiry.current) clearTimeout(expiry.current); }, []);
  const load = async () => {
    const current = ++generation.current;
    if (expiry.current) clearTimeout(expiry.current);
    setUrls([]); setLoading(true); setMessage('');
    try {
      const result = await readSharedGaragePhotoUrls(account, owner, garage);
      if (current !== generation.current) return;
      setUrls(result);
      // URLs assinadas vencem; não manter um link expirado como imagem válida.
      expiry.current = setTimeout(() => { if (generation.current === current) { setUrls([]); setMessage('As fotos expiraram. Atualize para vê-las novamente.'); } }, 55000);
    } catch (error) { if (current === generation.current) setMessage(error instanceof Error ? error.message : 'Não foi possível carregar as fotos.'); }
    finally { if (current === generation.current) setLoading(false); }
  };
  return <>
    <Button title={loading ? 'Carregando fotos…' : urls.length ? 'Atualizar fotos' : 'Ver fotos da vaga'} variant="secondary" disabled={loading} onPress={load} />
    {!!message && <Notice>{message}</Notice>}
    {!!urls.length && <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ gap: 8 }}>{urls.map((url, index) => <Image key={`${garage}-${index}`} source={{ uri: url }} accessibilityLabel={`Foto ${index + 1} da vaga`} style={{ width: 180, height: 135, borderRadius: 12 }} onError={() => { setUrls([]); setMessage('Não foi possível exibir as fotos. Atualize para tentar novamente.'); }} />)}</ScrollView>}
  </>;
}
