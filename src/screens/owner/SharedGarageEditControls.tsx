import React, { useLayoutEffect, useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import type { SharedGarageComparison } from '../../services/sharedGarageComparison';
import { Button, Notice, Txt } from '../../ui/components';
import { colors } from '../../ui/theme';

type Props = {
  localVersion: string;
  compare: () => Promise<SharedGarageComparison | null>;
  apply: (comparison: SharedGarageComparison) => Promise<{ pendingCleared: boolean }>;
};

/** A comparação é explícita e a revisão remota impede sobrescritas silenciosas. */
export function SharedGarageEditControls({ localVersion, compare, apply }: Props) {
  const [snapshot, setSnapshot] = useState<{ version: string; data: SharedGarageComparison } | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const dialogOpen = useRef(false);
  const latestVersion = useRef(localVersion);
  useLayoutEffect(() => { latestVersion.current = localVersion; }, [localVersion]);
  const currentSnapshot = snapshot?.version === localVersion ? snapshot.data : null;
  const inspect = async () => {
    if (running.current) return;
    const version = localVersion;
    running.current = true; setBusy(true); setMessage(''); setSnapshot(null);
    try {
      const result = await compare();
      if (latestVersion.current !== version) { setMessage('A vaga local mudou. Compare novamente.'); return; }
      if (!result) { setMessage('Esta vaga ainda não foi publicada para outras contas.'); return; }
      setSnapshot({ version, data: result });
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Não foi possível comparar a vaga.'); }
    finally { running.current = false; setBusy(false); }
  };
  const confirm = () => {
    if (!currentSnapshot || currentSnapshot.differences.length === 0 || busy || dialogOpen.current) return;
    const version = localVersion;
    const selected = currentSnapshot;
    dialogOpen.current = true;
    let accepted = false;
    Alert.alert('Atualizar anúncio compartilhado?', `Os campos ${selected.differences.join(', ')} serão substituídos pelos dados desta vaga neste aparelho. Alterar endereço ou localização pode reiniciar os votos. Confirma que possui autorização para anunciar?`, [
      { text: 'Cancelar', style: 'cancel', onPress: () => { dialogOpen.current = false; } },
      { text: 'Confirmar atualização', onPress: () => { void (async () => {
        if (accepted || running.current) return;
        accepted = true;
        if (latestVersion.current !== version) { dialogOpen.current = false; setSnapshot(null); setMessage('A vaga local mudou. Compare novamente.'); return; }
        running.current = true; setBusy(true); setMessage(''); setSnapshot(null);
        try {
          const result = await apply(selected);
          setMessage(result.pendingCleared ? 'Atualização compartilhada confirmada. Compare novamente para verificar a situação atual.' : 'Atualização confirmada, mas a tentativa continua salva neste aparelho.');
        } catch (error) { setMessage(error instanceof Error ? error.message : 'Não foi possível confirmar a atualização.'); }
        finally { running.current = false; dialogOpen.current = false; setBusy(false); }
      })(); } },
    ], { cancelable: true, onDismiss: () => { if (!accepted) dialogOpen.current = false; } });
  };
  return <View style={{ gap: 8 }}>
    <Txt variant="small" color={colors.muted}>Compare os dados locais com o anúncio antes de atualizá-lo. Fotos são compartilhadas separadamente.</Txt>
    <Button title={busy ? 'Processando anúncio…' : 'Comparar dados do anúncio'} variant="secondary" disabled={busy} onPress={inspect} />
    {currentSnapshot && (currentSnapshot.differences.length ? <>
      <Notice>Campos diferentes: {currentSnapshot.differences.join(', ')}.</Notice>
      {currentSnapshot.changes.map(change => <View key={change.field} style={{ gap: 3 }}>
        <Txt variant="label">{change.field}</Txt>
        <Txt variant="small">No anúncio compartilhado: {change.before}</Txt>
        <Txt variant="small">Neste aparelho: {change.after}</Txt>
      </View>)}
      <Button title="Atualizar dados compartilhados" variant="secondary" disabled={busy} onPress={confirm} />
    </> : <Notice>Os dados comparados estão iguais.</Notice>)}
    {!!message && <Notice>{message}</Notice>}
  </View>;
}
