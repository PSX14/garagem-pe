import React, { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import DateTimePicker, { type DateTimePickerChangeEvent } from '@react-native-community/datetimepicker';
import { randomUUID } from 'expo-crypto';
import type { BillingMode, PaymentMethod } from '../../domain/types';
import { calculatePrice, isWithinAvailability, money } from '../../domain/model';
import { ensureSharedVehicle } from '../../services/sharedVehicles';
import { submitSharedReservation } from '../../services/sharedReservationFlow';
import { getRemoteUserId } from '../../state/remoteState';
import { useReadyApp } from '../../state/AppProvider';
import type { SharedCatalogEntry } from '../../state/sharedCatalog';
import { Button, Card, common, Notice, Pill, Row, Txt } from '../../ui/components';
import { colors } from '../../ui/theme';
import { fromRecifePickerDate, toRecifePickerDate } from './dateTime';
import { dateLabel, paymentLabels, timeLabel } from './shared';

type Picker = 'startDate' | 'startTime' | 'endDate' | 'endTime';

/** Reservas compartilhadas usam a operação remota; nunca são criadas no estado demonstrativo. */
export function SharedBookingForm({ entry, onBack }: { entry: SharedCatalogEntry; onBack: () => void }) {
  const { state } = useReadyApp();
  const [schedule, setSchedule] = useState(() => { const start = new Date(Math.ceil((Date.now() + 300000) / 900000) * 900000); return { start, end: new Date(start.getTime() + 3600000) }; });
  const [picker, setPicker] = useState<Picker | null>(null);
  const [vehicleId, setVehicleId] = useState(() => state.vehicles.find(vehicle => entry.vehicleTypes.includes(vehicle.type))?.id ?? '');
  const [payment, setPayment] = useState<PaymentMethod>('pix');
  const [billing, setBilling] = useState<BillingMode>(state.filters.billingMode === 'day' && entry.pricePerDay !== null ? 'day' : 'hour');
  const [terms, setTerms] = useState(false);
  const [agreement, setAgreement] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const running = useRef(false);
  const requestId = useRef<string | null>(null);
  const vehicle = state.vehicles.find(item => item.id === vehicleId);
  const duration = (schedule.end.getTime() - schedule.start.getTime()) / 3600000;
  const toTime = (minutes: number) => `${Math.floor(minutes / 60).toString().padStart(2, '0')}:${(minutes % 60).toString().padStart(2, '0')}`;
  const withinSchedule = isWithinAvailability({ availability: { days: entry.days, opens: toTime(entry.opensMinute), closes: toTime(entry.closesMinute) } }, schedule.start.toISOString(), schedule.end.toISOString());
  let estimate: ReturnType<typeof calculatePrice> | null = null;
  try { if (duration >= 1) estimate = calculatePrice(entry, duration, billing); } catch { /* O servidor valida o preço final. */ }
  function changeDate(_event: DateTimePickerChangeEvent, selected: Date) {
    const target = picker; setPicker(null);
    if (!target) return;
    setSchedule(current => {
      const field = target.startsWith('start') ? 'start' : 'end';
      const next = toRecifePickerDate(current[field]);
      if (target.endsWith('Date')) next.setFullYear(selected.getFullYear(), selected.getMonth(), selected.getDate());
      else next.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
      return { ...current, [field]: fromRecifePickerDate(next) };
    });
  }
  const submit = async () => {
    if (running.current || confirmed) return;
    if (!vehicle || !entry.vehicleTypes.includes(vehicle.type)) { setMessage('Selecione um veículo aceito pela vaga.'); return; }
    if (!terms || !agreement) { setMessage('Leia e aceite os dois documentos para continuar.'); return; }
    if (schedule.start.getTime() <= Date.now() || schedule.end.getTime() - schedule.start.getTime() < 3600000) { setMessage('Escolha uma entrada futura e duração mínima de uma hora.'); return; }
    if (!withinSchedule || !estimate) { setMessage('Confira o período e os horários disponíveis desta vaga.'); return; }
    if (entry.verificationVotes < 3) { setMessage('A vaga ainda precisa de três votos.'); return; }
    running.current = true; setBusy(true); setMessage('');
    try {
      const account = await getRemoteUserId();
      if (account === entry.ownerId) throw new Error('Você não pode reservar sua própria vaga.');
      const remoteVehicle = await ensureSharedVehicle(account, vehicle);
      requestId.current ??= randomUUID();
      const result = await submitSharedReservation(account, { id: requestId.current, garageId: entry.id, vehicleId: remoteVehicle.id, startAt: schedule.start.toISOString(), endAt: schedule.end.toISOString(), billingMode: billing, paymentMethod: payment, agreementVersion: 'academico-1' });
      setConfirmed(true);
      setMessage(`Reserva simulada confirmada. Código: ${result.booking.code}.${result.pendingCleared ? '' : ' A tentativa ficou salva neste aparelho para conferência.'}`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Não foi possível confirmar a reserva.'); }
    finally { running.current = false; setBusy(false); }
  };
  return <Card><Txt variant="heading">Reservar {entry.name}</Txt><Txt color={colors.muted}>{entry.neighborhood} · {money(entry.pricePerHour)}/hora</Txt>
    <Notice>Reserva acadêmica: pagamentos são simulados. O servidor confirma a disponibilidade e o preço no momento da reserva.</Notice>
    {(['start', 'end'] as const).map(field => <Row key={field} style={common.wrap}><Txt>{field === 'start' ? 'Entrada' : 'Saída'}: {dateLabel(schedule[field].toISOString())} {timeLabel(schedule[field].toISOString())}</Txt><Button title={`Data de ${field === 'start' ? 'entrada' : 'saída'}`} variant="secondary" onPress={() => setPicker(field === 'start' ? 'startDate' : 'endDate')} /><Button title={`Horário de ${field === 'start' ? 'entrada' : 'saída'}`} variant="secondary" onPress={() => setPicker(field === 'start' ? 'startTime' : 'endTime')} /></Row>)}
    {picker && <DateTimePicker value={toRecifePickerDate(picker.startsWith('start') ? schedule.start : schedule.end)} mode={picker.endsWith('Date') ? 'date' : 'time'} is24Hour display="default" onValueChange={changeDate} onDismiss={() => setPicker(null)} />}
    <Txt variant="small" color={colors.muted}>Horários de Recife. A disponibilidade é verificada pelo servidor.</Txt>
    <Txt variant="label">Tipo de reserva</Txt><View style={common.wrap}><Pill title={`Por hora · ${money(entry.pricePerHour)}`} selected={billing === 'hour'} onPress={() => setBilling('hour')} />{entry.pricePerDay !== null && <Pill title={`Por diária · ${money(entry.pricePerDay)}`} selected={billing === 'day'} onPress={() => setBilling('day')} />}</View>
    {billing === 'day' && <Txt variant="small" color={colors.muted}>Cada diária cobre até 24 horas. Os horários de funcionamento da vaga continuam valendo.</Txt>}
    {estimate && <Notice>Total estimado: {money(estimate.total)}; inclui comissão de {money(estimate.commission)}. O valor final é confirmado pelo servidor.</Notice>}
    <Txt variant="label">Veículo</Txt><View style={common.wrap}>{state.vehicles.filter(item => entry.vehicleTypes.includes(item.type)).map(item => <Pill key={item.id} title={`${item.label} · ${item.plate}`} selected={vehicleId === item.id} onPress={() => setVehicleId(item.id)} />)}</View>
    {!state.vehicles.some(item => entry.vehicleTypes.includes(item.type)) && <Notice>Cadastre um veículo aceito no seu perfil antes de continuar.</Notice>}
    <Txt variant="label">Forma de pagamento simulada</Txt><View style={common.wrap}>{(['pix', 'card', 'cash'] as const).map(item => <Pill key={item} title={paymentLabels[item]} selected={payment === item} onPress={() => setPayment(item)} />)}</View>
    <Txt variant="label">Termos do aplicativo · versão acadêmica 1</Txt><Txt>As informações e os pagamentos são demonstrativos. Nenhuma cobrança ou transferência será realizada.</Txt>
    <Pressable accessibilityRole="checkbox" accessibilityLabel="Aceito os termos do aplicativo" accessibilityState={{ checked: terms }} onPress={() => setTerms(!terms)}><Txt>{terms ? '☑' : '☐'} Li e aceito os termos</Txt></Pressable>
    <Txt variant="label">Condições da reserva · versão acadêmica 1</Txt><Txt>O motorista informa período e veículo. O proprietário declara autorização para oferecer a vaga. Valores e condições são uma simulação acadêmica, sem garantia de vaga real.</Txt>
    <Pressable accessibilityRole="checkbox" accessibilityLabel="Aceito as condições da reserva" accessibilityState={{ checked: agreement }} onPress={() => setAgreement(!agreement)}><Txt>{agreement ? '☑' : '☐'} Li e aceito as condições da reserva</Txt></Pressable>
    {!!message && <Notice>{message}</Notice>}
    <Button title={busy ? 'Confirmando…' : 'Confirmar reserva simulada'} disabled={busy || confirmed} onPress={submit} />
    <Button title="Voltar às vagas compartilhadas" variant="secondary" disabled={busy} onPress={onBack} />
  </Card>;
}
