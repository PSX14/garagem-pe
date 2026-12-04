import React, { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button, Field, Notice, Txt } from '../../ui/components';
import { colors } from '../../ui/theme';
import { AddressPinSelector, type AddressPoint } from './AddressPinSelector';

export interface AddressCandidate { id: string; label: string }
export interface ResolvedAddress { address: string; neighborhood: string; point: AddressPoint; provider: 'google' | 'openstreetmap'; placeId?: string }
interface Props {
  search: (query: string) => Promise<AddressCandidate[]>;
  resolve: (candidate: AddressCandidate) => Promise<ResolvedAddress>;
  attribution: string;
  onConfirm: (address: ResolvedAddress) => void;
  onCancel: () => void;
}

/** A confirmação exige escolher uma sugestão e confirmar seu ponto no mapa. */
export function AddressPicker({ search, resolve, attribution, onConfirm, onCancel }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<AddressCandidate[]>([]);
  const [selected, setSelected] = useState<ResolvedAddress | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const request = useRef(0);
  const searchNow = async () => {
    const text = query.trim();
    if (text.length < 3) { setMessage('Digite pelo menos três caracteres para pesquisar.'); return; }
    const id = ++request.current; setBusy(true); setMessage(''); setResults([]);
    try {
      const matches = await search(text);
      if (request.current !== id) return;
      setResults(matches); if (!matches.length) setMessage('Nenhum endereço encontrado. Tente incluir rua e cidade.');
    } catch (error) {
      if (request.current === id) setMessage(error instanceof Error ? error.message : 'Não foi possível pesquisar. Tente novamente.');
    } finally { if (request.current === id) setBusy(false); }
  };
  const select = async (candidate: AddressCandidate) => {
    const id = ++request.current; setBusy(true); setMessage('');
    try { const address = await resolve(candidate); if (request.current === id) setSelected(address); }
    catch (error) { if (request.current === id) setMessage(error instanceof Error ? error.message : 'Não foi possível abrir esse endereço.'); }
    finally { if (request.current === id) setBusy(false); }
  };
  if (selected) return <AddressPinSelector initialPoint={selected.point} onCancel={() => setSelected(null)} onConfirm={point => onConfirm({ ...selected, point })} />;
  return <View style={{ gap: 12 }}>
    <Txt variant="heading">Busque o endereço da vaga</Txt>
    <Txt variant="small" color={colors.muted}>A pesquisa envia o texto digitado ao serviço de endereços para mostrar sugestões.</Txt>
    <Field label="Rua, número e cidade" value={query} onChangeText={text => { request.current += 1; setQuery(text); setResults([]); setMessage(''); setBusy(false); }}
      placeholder="Ex.: Rua da Aurora, Recife" maxLength={200} testID="address-search-input" />
    <Button title={busy ? 'Pesquisando…' : 'Buscar endereço'} disabled={busy} onPress={searchNow} testID="address-search-button" />
    {!!message && <Notice>{message}</Notice>}
    {results.map(item => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Selecionar ${item.label}`} onPress={() => { if (!busy) void select(item); }} style={{ padding: 12, borderRadius: 12, backgroundColor: colors.background }}><Txt>{item.label}</Txt></Pressable>)}
    {!!results.length && <Txt variant="small" color={colors.muted}>{attribution}</Txt>}
    <Button title="Cancelar" variant="secondary" onPress={() => { request.current += 1; onCancel(); }} />
  </View>;
}
