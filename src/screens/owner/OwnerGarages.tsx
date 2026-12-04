import React, { useRef, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { Alert, View } from 'react-native';
import { money } from '../../domain/model';
import type { Garage } from '../../domain/types';
import { restoreGaragePhotoBackup, saveGaragePhotoBackup } from '../../services/remoteGaragePhotos';
import { createSharedGarage, retrySharedGaragePublication } from '../../services/sharedGarages';
import { publishSharedGaragePhotos } from '../../services/sharedGaragePhotos';
import { resolvePendingGarageChange, retryPendingGarageChange, submitSharedGarageEditSnapshot, submitSharedGarageStatus } from '../../services/sharedGarageChangeFlow';
import { readSharedGarageStatus } from '../../services/sharedGarageStatus';
import { compareSharedGarage } from '../../services/sharedGarageComparison';
import { loadPendingPublication } from '../../state/accountStorage';
import { useReadyApp } from '../../state/AppProvider';
import { getRemoteUserId } from '../../state/remoteState';
import { Button, Card, common, Empty, Header, Icon, Notice, Pill, Row, Screen, Txt } from '../../ui/components';
import { colors } from '../../ui/theme';
import { GarageCover, ownerStyles } from './OwnerShared';
import { nextAvailability } from './ownerAnalytics';
import { useGarageActivation } from './useGarageActivation';
import { SharedPublicationControls } from './SharedPublicationControls';
import { SharedGarageStatusControls } from './SharedGarageStatusControls';
import { SharedGarageEditControls } from './SharedGarageEditControls';

export function OwnerGarages({ onEdit, onGarage, onBooking }: { onEdit: (id?: string) => void; onGarage?: (id: string) => void; onBooking?: (id: string) => void }) {
  const { state, dispatch } = useReadyApp();
  const [filter, setFilter] = useState<'all' | 'active' | 'paused'>('all');
  const [photoFeedback, setPhotoFeedback] = useState('');
  const [publicationFeedback, setPublicationFeedback] = useState('');
  const [retrying, setRetrying] = useState(false);
  const [retryingChange, setRetryingChange] = useState(false);
  const resolvingChange = useRef(false);
  const sharedEnabled = process.env.EXPO_PUBLIC_SHARED_CATALOG_ENABLED === 'true';
  const [photoPending, setPhotoPending] = useState<string | null>(null);
  const photoOperation = useRef(false);
  const { toggle, feedback, pending } = useGarageActivation();
  const all = state.garages.filter(garage => garage.ownerId === 'local');
  const garages = all.filter(garage => filter === 'all' || garage.active === (filter === 'active'));
  const backupPhotos = async (garage: Garage) => {
    if (photoOperation.current) return;
    photoOperation.current = true; setPhotoPending(garage.id); setPhotoFeedback('');
    try {
      const account = await getRemoteUserId();
      await saveGaragePhotoBackup(garage, account, dispatch);
      setPhotoFeedback('Fotos enviadas em privado. A associação foi salva neste aparelho; aguarde a sincronização da conta antes de trocar de aparelho.');
    } catch (error) { setPhotoFeedback(error instanceof Error ? error.message : 'Não foi possível guardar as fotos. Tente novamente.'); }
    finally { photoOperation.current = false; setPhotoPending(null); }
  };
  const restorePhotos = (garage: Garage) => {
    Alert.alert('Recuperar fotos?', 'As fotos da cópia privada serão usadas nesta vaga. Os arquivos anteriores não serão apagados do aparelho.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Recuperar', onPress: () => { void (async () => {
        if (photoOperation.current) return;
        photoOperation.current = true; setPhotoPending(garage.id); setPhotoFeedback('');
        try {
          const account = await getRemoteUserId();
          await restoreGaragePhotoBackup(garage, account, dispatch);
          setPhotoFeedback('Fotos recuperadas neste aparelho. Aguarde a sincronização da conta antes de trocar de aparelho.');
        } catch (error) { setPhotoFeedback(error instanceof Error ? error.message : 'Não foi possível recuperar as fotos. Tente novamente.'); }
        finally { photoOperation.current = false; setPhotoPending(null); }
      })(); } },
    ]);
  };
  const retryPublication = async () => {
    if (retrying) return;
    setRetrying(true); setPublicationFeedback('');
    try {
      const account = await getRemoteUserId();
      const pendingRequest = await loadPendingPublication(account);
      if (!pendingRequest) { setPublicationFeedback('Não há publicação pendente nesta conta.'); return; }
      const result = await retrySharedGaragePublication(account);
      setPublicationFeedback(result.pendingCleared ? 'Publicação pendente confirmada.' : 'Publicação confirmada, mas a tentativa continua salva neste aparelho.');
    } catch (error) { setPublicationFeedback(error instanceof Error ? error.message : 'Não foi possível confirmar a publicação.'); }
    finally { setRetrying(false); }
  };
  const retryChange = async () => {
    if (retryingChange) return;
    setRetryingChange(true); setPublicationFeedback('');
    try {
      const result = await retryPendingGarageChange(await getRemoteUserId());
      setPublicationFeedback(result.pendingCleared ? 'Alteração pendente confirmada. Consulte o anúncio compartilhado para verificar a situação atual.' : 'Alteração confirmada, mas a tentativa continua salva neste aparelho.');
    } catch (error) { setPublicationFeedback(error instanceof Error ? error.message : 'Não foi possível confirmar a alteração.'); }
    finally { setRetryingChange(false); }
  };
  const resolveChange = () => Alert.alert('Resolver alteração pendente?', 'Se a alteração ainda não foi aplicada, ela será cancelada. Se já foi aplicada, permanecerá no anúncio compartilhado. Os dados locais não serão apagados.', [
    { text: 'Voltar', style: 'cancel' },
    { text: 'Resolver alteração', onPress: () => { void (async () => {
      if (resolvingChange.current) return;
      resolvingChange.current = true; setRetryingChange(true); setPublicationFeedback('');
      try {
        const result = await resolvePendingGarageChange(await getRemoteUserId());
        const outcome = result.status === 'applied' ? 'A alteração já havia sido aplicada.' : 'A alteração que ainda não havia sido aplicada foi cancelada.';
        setPublicationFeedback(`${outcome} ${result.pendingCleared ? 'Consulte o anúncio compartilhado para verificar a situação atual.' : 'A tentativa continua salva neste aparelho; repita a consulta.'}`);
      } catch (error) { setPublicationFeedback(error instanceof Error ? error.message : 'Não foi possível resolver a alteração.'); }
      finally { resolvingChange.current = false; setRetryingChange(false); }
    })(); } },
  ]);
  const sharePhotos = (garage: Garage) => Alert.alert('Compartilhar fotos?', 'As fotos atuais da cópia privada serão exibidas a outras contas quando a vaga estiver disponível. Alterar as fotos pode reiniciar os votos.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Compartilhar', onPress: () => { void (async () => {
      if (photoOperation.current) return;
      photoOperation.current = true; setPhotoPending(garage.id); setPhotoFeedback('');
      try { const account = await getRemoteUserId(); await publishSharedGaragePhotos(account, garage); setPhotoFeedback('Compartilhamento das fotos confirmado.'); }
      catch (error) { setPhotoFeedback(error instanceof Error ? error.message : 'Não foi possível compartilhar as fotos.'); }
      finally { photoOperation.current = false; setPhotoPending(null); }
    })(); } },
  ]);

  return <Screen testID="owner-garages">
    <Header title="Minhas vagas" subtitle="Seus espaços, no seu ritmo." />
    <Button title="Cadastrar vaga" icon="plus" onPress={() => onEdit()} testID="add-garage" />
    {sharedEnabled && <Button title={retrying ? 'Consultando publicação…' : 'Retomar publicação pendente'} variant="secondary" disabled={retrying} onPress={retryPublication} />}
    {sharedEnabled && <Button title={retryingChange ? 'Consultando alteração…' : 'Retomar alteração pendente'} variant="secondary" disabled={retryingChange} onPress={retryChange} />}
    {sharedEnabled && <Button title="Resolver ou cancelar alteração pendente" variant="secondary" disabled={retryingChange} onPress={resolveChange} />}
    <View style={common.wrap}><Pill title={`Todas (${all.length})`} selected={filter === 'all'} onPress={() => setFilter('all')} /><Pill title="Ativas" selected={filter === 'active'} onPress={() => setFilter('active')} /><Pill title="Pausadas" selected={filter === 'paused'} onPress={() => setFilter('paused')} /></View>
    {feedback ? <Notice>{feedback}</Notice> : null}
    {photoFeedback ? <Notice>{photoFeedback}</Notice> : null}
    {publicationFeedback ? <Notice>{publicationFeedback}</Notice> : null}
    {!garages.length ? <Card><Empty icon="home" title={all.length ? 'Nenhuma vaga neste filtro' : 'Seu primeiro espaço'} description={all.length ? 'Escolha outro status para ver seus anúncios.' : 'Cadastre uma vaga privada, escolha os horários e acompanhe suas reservas por aqui.'} /></Card> : garages.map(garage => {
      const bookings = state.bookings.filter(booking => booking.garageId === garage.id);
      const next = bookings.filter(booking => ['confirmed', 'active'].includes(booking.status) && Date.parse(booking.endAt) > Date.now()).sort((a, b) => a.startAt.localeCompare(b.startAt))[0];
      return <Card key={garage.id}>
        <GarageCover garage={garage} />
        <View style={common.between}><Txt variant="heading" style={{ flex: 1 }}>{garage.name}</Txt><View style={[ownerStyles.badge, { backgroundColor: garage.active ? colors.primaryLight : colors.sand }]}><Icon name={garage.active ? 'check-circle' : 'pause-circle'} size={14} color={colors.primary} /><Txt variant="small">{garage.active ? 'Ativa' : 'Pausada'}</Txt></View></View>
        <Row><Icon name="map-pin" color={colors.muted} size={15} /><Txt variant="small" color={colors.muted}>{garage.neighborhood}</Txt></Row>
        <Row><Txt variant="heading" color={colors.primary}>{money(garage.pricePerHour)}</Txt><Txt variant="small" color={colors.muted}>/ hora</Txt></Row>
        {garage.pricePerDay !== null && <Txt variant="small" color={colors.muted}>{money(garage.pricePerDay)} / diária</Txt>}
        <Txt variant="small">{garage.capacity} {garage.capacity === 1 ? 'vaga' : 'vagas'} · {bookings.length} {bookings.length === 1 ? 'reserva recebida' : 'reservas recebidas'}</Txt>
        <Row><Icon name="clock" size={15} color={colors.primary} /><Txt variant="small" color={colors.primary} style={{ flex: 1 }}>{nextAvailability(garage, state.bookings)}</Txt></Row>
        <View style={ownerStyles.actions}><View style={ownerStyles.action}><Button title="Editar" icon="edit-2" variant="secondary" onPress={() => onEdit(garage.id)} /></View>{onGarage && <View style={ownerStyles.action}><Button title="Visualizar" icon="eye" variant="secondary" onPress={() => onGarage(garage.id)} /></View>}</View>
        <Button title={garage.active ? 'Pausar anúncio' : 'Ativar anúncio'} icon={garage.active ? 'pause' : 'play'} variant="secondary" disabled={pending === garage.id} onPress={() => toggle(garage)} />
        {sharedEnabled && <SharedPublicationControls garageName={garage.name} active={garage.active} onPublish={async () => createSharedGarage(await getRemoteUserId(), garage, true)} />}
        {sharedEnabled && <SharedGarageStatusControls read={async () => { const account = await getRemoteUserId(); return { account, status: await readSharedGarageStatus(account, garage.id) }; }} change={(snapshot, active) => submitSharedGarageStatus(snapshot.account, garage.id, snapshot.status.revision, active, randomUUID())} />}
        {sharedEnabled && <SharedGarageEditControls localVersion={JSON.stringify(garage)} compare={async () => compareSharedGarage(await getRemoteUserId(), garage)} apply={snapshot => submitSharedGarageEditSnapshot(snapshot.account, snapshot.garageId, snapshot.payload, snapshot.revision, randomUUID(), true)} />}
        <Txt variant="small" color={colors.muted}>{garage.photoBackup ? 'Existe uma cópia privada anterior das fotos desta vaga.' : 'Guarde uma cópia privada das fotos na sua conta. Ela não publica a vaga para outras pessoas.'}</Txt>
        <Button title={photoPending === garage.id ? 'Processando fotos…' : 'Guardar fotos na conta'} icon="upload" variant="secondary" disabled={photoPending !== null || garage.photos.length < 3 || garage.photos.length > 5} onPress={() => backupPhotos(garage)} />
        {garage.photoBackup && <Button title="Recuperar fotos da conta" icon="download" variant="secondary" disabled={photoPending !== null} onPress={() => restorePhotos(garage)} />}
        {sharedEnabled && garage.photoBackup && <Button title="Compartilhar fotos da vaga" icon="image" variant="secondary" disabled={photoPending !== null} onPress={() => sharePhotos(garage)} />}
        {next && onBooking && <Button title="Abrir próxima reserva" variant="secondary" icon="calendar" onPress={() => onBooking(next.id)} />}
      </Card>;
    })}
  </Screen>;
}
