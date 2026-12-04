import React, { useRef, useState } from 'react';
import { Alert, View } from 'react-native';
import { Button, Notice, Txt } from '../../ui/components';
import { colors } from '../../ui/theme';

type Props = {
  garageName: string;
  active: boolean;
  onPublish: () => Promise<{ pendingCleared: boolean }>;
};

/** Controle experimental; só deve ser exibido quando o serviço for implantado e validado. */
export function SharedPublicationControls({ garageName, active, onPublish }: Props) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const running = useRef(false);
  const confirm = () => Alert.alert('Publicar esta vaga?', `Você confirma que tem autorização para anunciar ${garageName}? A vaga poderá aparecer para outras contas; fotos não serão compartilhadas nesta etapa.`, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Confirmar publicação', onPress: () => { void (async () => {
      if (running.current) return;
      running.current = true; setBusy(true); setMessage('');
      try {
        const result = await onPublish();
        setMessage(result.pendingCleared ? 'Publicação confirmada. A disponibilidade para reserva depende das regras de verificação.' : 'Publicação confirmada, mas a tentativa ficou salva neste aparelho.');
      } catch (error) { setMessage(error instanceof Error ? error.message : 'Não foi possível confirmar a publicação.'); }
      finally { running.current = false; setBusy(false); }
    })(); } },
  ]);
  return <View style={{ gap: 8 }}>
    <Txt variant="small" color={colors.muted}>A publicação compartilhada é separada da cópia privada das fotos.</Txt>
    <Button title={busy ? 'Publicando…' : 'Publicar para outras contas'} variant="secondary" disabled={busy || !active} onPress={confirm} />
    {!!message && <Notice>{message}</Notice>}
  </View>;
}
