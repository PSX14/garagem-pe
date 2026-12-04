import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import MapView, { Marker, type MapPressEvent, type MarkerDragStartEndEvent } from 'react-native-maps';
import { Button, Notice, Txt } from '../../ui/components';
import { colors } from '../../ui/theme';

export interface AddressPoint { latitude: number; longitude: number }
interface Props { initialPoint: AddressPoint; onConfirm: (point: AddressPoint) => void; onCancel: () => void }

/** O ponto exato é privado; não deve ser usado como marcador no mapa público. */
export function AddressPinSelector({ initialPoint, onConfirm, onCancel }: Props) {
  const [point, setPoint] = useState(initialPoint);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (loaded || failed) return;
    const timer = setTimeout(() => setFailed(true), 12000);
    return () => clearTimeout(timer);
  }, [loaded, failed, attempt]);
  const selectPoint = (coordinate: AddressPoint) => {
    if (Number.isFinite(coordinate.latitude) && Math.abs(coordinate.latitude) <= 90
      && Number.isFinite(coordinate.longitude) && Math.abs(coordinate.longitude) <= 180) setPoint(coordinate);
  };
  return <View style={{ gap: 12 }}>
    <Txt variant="heading">Confirme a localização</Txt>
    <Txt color={colors.muted}>Toque no mapa ou arraste o marcador até a entrada da vaga. O ponto exato será privado.</Txt>
    {failed ? <Notice>Não foi possível carregar o mapa. Verifique sua conexão e tente novamente.</Notice> :
      <View style={styles.frame}>
        <MapView key={attempt} testID="address-pin-map" accessibilityLabel="Mapa para confirmar o endereço" style={StyleSheet.absoluteFill}
          initialRegion={{ ...initialPoint, latitudeDelta: 0.008, longitudeDelta: 0.008 }}
          onMapLoaded={() => setLoaded(true)} onPress={(event: MapPressEvent) => selectPoint(event.nativeEvent.coordinate)}>
          <Marker coordinate={point} draggable onDragEnd={(event: MarkerDragStartEndEvent) => selectPoint(event.nativeEvent.coordinate)} />
        </MapView>
        {!loaded && <View style={styles.loading}><ActivityIndicator color={colors.primary} /><Txt variant="small">Carregando mapa…</Txt></View>}
      </View>}
    {failed && <Button title="Tentar carregar o mapa" variant="secondary" onPress={() => { setFailed(false); setLoaded(false); setAttempt(value => value + 1); }} />}
    <Button title="Confirmar ponto" disabled={!loaded || failed} onPress={() => onConfirm(point)} testID="confirm-address-pin" />
    <Button title="Voltar ao endereço" variant="secondary" onPress={onCancel} />
  </View>;
}

const styles = StyleSheet.create({
  frame: { height: 300, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.background },
  loading: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.background },
});
