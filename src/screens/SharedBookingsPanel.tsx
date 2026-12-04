import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { money, statusLabels } from '../domain/model';
import type { BookingStatus, Role } from '../domain/types';
import { changeSharedBookingStatus, listSharedBookings, readSharedBookingAccess, type BookingAccessDetails, type SharedBooking } from '../services/sharedReservations';
import { reconcilePendingReservation, retryPendingReservation } from '../services/sharedReservationFlow';
import { getRemoteUserId } from '../state/remoteState';
import { Button, Card, Notice, Txt } from '../ui/components';
import { colors } from '../ui/theme';
import { dateLabel, timeLabel, useNow } from './driver/shared';

/** Reservas remotas não são mescladas às reservas demonstrativas locais. */
export function SharedBookingsPanel({ role }: { role: Role }) {
  const [items, setItems] = useState<SharedBooking[]>([]);
  const [account, setAccount] = useState('');
  const [loading, setLoading] = useState(false);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');
  const [access, setAccess] = useState<{ id: string; details: BookingAccessDetails } | null>(null);
  const generation = useRef(0);
  const operation = useRef(false);
  const now = useNow();
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true); setMessage(''); setItems([]); setAccess(null); setAccount('');
    try {
      const userId = await getRemoteUserId();
      const result = await listSharedBookings(userId);
      if (generation.current === current) { setAccount(userId); setItems(result.filter(item => role === 'driver' ? item.driverId === userId : item.driverId !== userId)); }
    } catch (error) { if (generation.current === current) setMessage(error instanceof Error ? error.message : 'Não foi possível consultar as reservas.'); }
    finally { if (generation.current === current) setLoading(false); }
  }, [role]);
  useEffect(() => { let active = true; void Promise.resolve().then(() => { if (active) void refresh(); }); return () => { active = false; generation.current += 1; }; }, [refresh]);
  const run = async (task: () => Promise<void>) => {
    if (operation.current) return;
    operation.current = true; setWorking(true); setMessage('');
    try { await task(); } catch (error) { setAccess(null); setMessage(error instanceof Error ? error.message : 'Não foi possível continuar.'); }
    finally { operation.current = false; setWorking(false); }
  };
  const showAccess = (booking: SharedBooking) => run(async () => {
    const result = await readSharedBookingAccess(account, booking.id);
    if (!result) { setAccess(null); setMessage('Os dados de acesso não estão disponíveis para esta reserva.'); return; }
    setAccess({ id: booking.id, details: result });
  });
  const changeStatus = (booking: SharedBooking, status: BookingStatus) => run(async () => {
    const changed = await changeSharedBookingStatus(account, booking.id, status);
    setAccess(null); setItems(previous => previous.map(item => item.id === changed.id ? changed : item));
    setMessage('Situação da reserva atualizada. Nenhum pagamento foi realizado.');
  });
  const cancel = (booking: SharedBooking) => Alert.alert('Cancelar reserva?', 'A reserva será cancelada. Nenhum valor foi cobrado.', [{ text: 'Voltar', style: 'cancel' }, { text: 'Cancelar reserva', style: 'destructive', onPress: () => { void changeStatus(booking, 'cancelled'); } }]);
  const reconcile = () => run(async () => {
    const result = await reconcilePendingReservation(account);
    setMessage(result.status === 'none' ? 'Não há tentativa pendente nesta conta.' : result.status === 'unresolved' ? 'A tentativa ainda não foi confirmada. Você pode reenviar os mesmos dados.' : `Reserva confirmada: ${result.booking.code}. Atualize a lista.`);
  });
  const retry = () => run(async () => {
    const result = await retryPendingReservation(account);
    setMessage(`Reserva confirmada: ${result.booking.code}. Atualize a lista.${result.pendingCleared ? '' : ' A tentativa permanece salva no aparelho.'}`);
  });
  return <Card><Txt variant="heading">Reservas compartilhadas</Txt><Txt variant="small" color={colors.muted}>Os valores e pagamentos são simulados. As reservas abaixo são consultadas na conta.</Txt>
    {!!message && <Notice>{message}</Notice>}
    {loading ? <Txt>Carregando reservas…</Txt> : !items.length && !message ? <Txt>Nenhuma reserva compartilhada encontrada.</Txt> : null}
    {items.map(item => <Card key={item.id}>
      <Txt variant="label">{item.garageName} · {statusLabels[item.status]}</Txt>
      <Txt variant="small">{dateLabel(item.startAt)} {timeLabel(item.startAt)} até {dateLabel(item.endAt)} {timeLabel(item.endAt)}</Txt>
      <Txt variant="small">{item.vehicleLabel} · {item.plate} · {money(item.total)} · Código {item.code}</Txt>
      <Button title="Ver detalhes de acesso" variant="secondary" disabled={working || loading} onPress={() => showAccess(item)} />
      {access?.id === item.id && <Notice>{access.details.address}{access.details.complement ? `, ${access.details.complement}` : ''}{access.details.landmark ? ` · ${access.details.landmark}` : ''}{access.details.instructions ? `\n${access.details.instructions}` : ''}</Notice>}
      {item.status === 'confirmed' && now >= Date.parse(item.startAt) - 1800000 && now < Date.parse(item.endAt) && <Button title="Registrar chegada" disabled={working || loading} onPress={() => changeStatus(item, 'active')} />}
      {item.status === 'confirmed' && role === 'driver' && Date.parse(item.startAt) > now && <Button title="Cancelar reserva compartilhada" variant="danger" disabled={working || loading} onPress={() => cancel(item)} />}
      {item.status === 'active' && <Button title="Encerrar estadia" variant="secondary" disabled={working || loading} onPress={() => changeStatus(item, 'completed')} />}
    </Card>)}
    <Button title={loading ? 'Atualizando…' : 'Atualizar reservas compartilhadas'} variant="secondary" disabled={loading || working} onPress={refresh} />
    {role === 'driver' && <><Button title="Consultar tentativa pendente" variant="secondary" disabled={loading || working || !account} onPress={reconcile} /><Button title="Reenviar tentativa pendente" variant="secondary" disabled={loading || working || !account} onPress={retry} /></>}
  </Card>;
}
