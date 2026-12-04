import React, { useCallback, useEffect, useRef, useState } from 'react';
import { money } from '../../domain/model';
import { getRemoteUserId } from '../../state/remoteState';
import { readSharedCatalog, voteForSharedGarage, type SharedCatalogEntry } from '../../state/sharedCatalog';
import { Button, Card, Notice, Txt } from '../../ui/components';
import { colors } from '../../ui/theme';
import { SharedBookingForm } from './SharedBookingForm';
import { SharedPhotoGallery } from './SharedPhotoGallery';

/** Lista preparada para o catálogo remoto; não usa dados privados nem cria reservas locais. */
export function SharedCatalogPanel() {
  const [entries, setEntries] = useState<SharedCatalogEntry[]>([]);
  const [account, setAccount] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [voting, setVoting] = useState<string | null>(null);
  const [selected, setSelected] = useState<SharedCatalogEntry | null>(null);
  const generation = useRef(0);
  const voteInFlight = useRef(false);
  const load = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true); setMessage(''); setEntries([]); setAccount('');
    try {
      const userId = await getRemoteUserId();
      const result = await readSharedCatalog(userId);
      if (generation.current === current) { setAccount(userId); setEntries(result); }
    } catch (error) { if (generation.current === current) setMessage(error instanceof Error ? error.message : 'Não foi possível carregar as vagas.'); }
    finally { if (generation.current === current) setLoading(false); }
  }, []);
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => { if (active) void load(); });
    return () => { active = false; generation.current += 1; };
  }, [load]);
  const vote = async (id: string) => {
    if (voteInFlight.current || !account) return;
    const current = generation.current;
    voteInFlight.current = true; setVoting(id); setMessage('');
    try {
      const votes = await voteForSharedGarage(account, id);
      if (generation.current === current) setEntries(previous => previous.map(entry => entry.id === id ? { ...entry, verificationVotes: votes } : entry));
    } catch (error) { if (generation.current === current) setMessage(error instanceof Error ? error.message : 'Não foi possível registrar o voto.'); }
    finally { voteInFlight.current = false; if (generation.current === current) setVoting(null); }
  };
  if (selected) return <SharedBookingForm entry={selected} onBack={() => { setSelected(null); void load(); }} />;
  return <Card><Txt variant="heading">Vagas compartilhadas</Txt>
    <Txt variant="small" color={colors.muted}>Endereços completos são protegidos. Os votos são uma indicação da comunidade e não comprovam propriedade.</Txt>
    {!!message && <Notice>{message}</Notice>}
    {loading ? <Txt>Carregando vagas…</Txt> : !entries.length && !message ? <Txt>Nenhuma vaga compartilhada encontrada.</Txt> : null}
    {entries.map(entry => <Card key={entry.id}>
      <Txt variant="label">{entry.name}</Txt><Txt variant="small" color={colors.muted}>{entry.neighborhood} · {money(entry.pricePerHour)}/h</Txt>
      <SharedPhotoGallery account={account} owner={entry.ownerId} garage={entry.id} />
      <Txt variant="small">{entry.verificationVotes} {entry.verificationVotes === 1 ? 'voto' : 'votos'} · {entry.verificationVotes >= 3 ? 'mínimo de votos atingido' : 'aguardando 3 votos'}</Txt>
      {entry.ownerId !== account && <Button title={voting === entry.id ? 'Registrando…' : 'Apoiar verificação'} variant="secondary" disabled={voting !== null || loading} onPress={() => vote(entry.id)} />}
      {entry.ownerId !== account && <Button title="Reservar vaga compartilhada" disabled={entry.verificationVotes < 3 || voting !== null || loading} onPress={() => setSelected(entry)} />}
    </Card>)}
    <Button title={loading ? 'Atualizando…' : 'Atualizar vagas compartilhadas'} variant="secondary" disabled={loading || voting !== null} onPress={load} />
  </Card>;
}
