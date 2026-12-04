import React, { useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import type { SharedGarageStatus } from '../../services/sharedGarageStatus';
import { Button, Notice, Txt } from '../../ui/components';
import { colors } from '../../ui/theme';

type Snapshot = { account: string; status: SharedGarageStatus | null };
type Props = {
  read: () => Promise<Snapshot>;
  change: (snapshot: Snapshot & { status: SharedGarageStatus }, active: boolean) => Promise<{ pendingCleared: boolean }>;
};

/** Controles experimentais do anúncio remoto, separados dos dados locais. */
export function SharedGarageStatusControls({ read, change }: Props) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const dialogOpen = useRef(false);
  const refresh = async () => {
    if (running.current) return;
    running.current = true; setBusy(true); setMessage(''); setSnapshot(null);
    try { setSnapshot(await read()); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Não foi possível consultar a vaga compartilhada.'); }
    finally { running.current = false; setBusy(false); }
  };
  const confirmChange = () => {
    if (!snapshot?.status || busy || dialogOpen.current) return;
    const selected = { account: snapshot.account, status: snapshot.status };
    const active = !selected.status.active;
    dialogOpen.current = true;
    let accepted = false;
    Alert.alert(active ? 'Ativar anúncio compartilhado?' : 'Pausar anúncio compartilhado?', 'Esta ação altera apenas a situação do anúncio para outras contas. As reservas existentes permanecem; a cópia neste aparelho não será alterada.', [
      { text: 'Cancelar', style: 'cancel', onPress: () => { dialogOpen.current = false; } },
      { text: active ? 'Ativar' : 'Pausar', onPress: () => { void (async () => {
        if (accepted || running.current) return;
        accepted = true;
        running.current = true; setBusy(true); setMessage(''); setSnapshot(null);
        try {
          const result = await change(selected, active);
          setMessage(result.pendingCleared ? 'Alteração compartilhada confirmada. Consulte novamente para ver a situação atual.' : 'Alteração confirmada, mas a tentativa continua salva neste aparelho.');
        } catch (error) { setMessage(error instanceof Error ? error.message : 'Não foi possível confirmar a alteração.'); }
        finally { running.current = false; dialogOpen.current = false; setBusy(false); }
      })(); } },
    ], { cancelable: true, onDismiss: () => { if (!accepted) dialogOpen.current = false; } });
  };
  return <View style={{ gap: 8 }}>
    <Txt variant="small" color={colors.muted}>A situação compartilhada é independente da situação local da vaga.</Txt>
    <Button title={busy ? 'Consultando…' : 'Consultar anúncio compartilhado'} variant="secondary" disabled={busy} onPress={refresh} />
    {snapshot && (snapshot.status ? <>
      <Txt variant="small">Anúncio compartilhado: {snapshot.status.active ? 'ativo' : 'pausado'}.</Txt>
      <Button title={snapshot.status.active ? 'Pausar para outras contas' : 'Ativar para outras contas'} variant="secondary" disabled={busy} onPress={confirmChange} />
    </> : <Notice>Esta vaga ainda não foi publicada para outras contas.</Notice>)}
    {!!message && <Notice>{message}</Notice>}
  </View>;
}
