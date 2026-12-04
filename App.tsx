import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Linking, Pressable, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Role } from './src/domain/types';
import { AppProvider, useApp, useReadyApp } from './src/state/AppProvider';
import { BookingDetail, BookingForm, BookingsScreen, ExploreScreen, GarageDetail } from './src/screens/DriverScreens';
import { EarningsScreen, GarageEditor, OwnerBookings, OwnerDashboard, OwnerGarages } from './src/screens/OwnerScreens';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { WelcomeScreen } from './src/screens/WelcomeScreen';
import { TutorialScreen } from './src/screens/TutorialScreen';
import { PasswordRecoveryScreen } from './src/screens/PasswordRecoveryScreen';
import { PasswordRecoveryOtpScreen } from './src/screens/PasswordRecoveryOtpScreen';
import { passwordRecovery } from './src/lib/passwordRecoveryClient';
import { otpPasswordRecovery } from './src/lib/passwordRecoveryOtpClient';
import { hasSeenTutorial, markTutorialSeen } from './src/state/accountStorage';
import { Button, Empty, Icon, Screen, Txt } from './src/ui/components';
import { colors } from './src/ui/theme';
import { supabase } from './src/lib/supabase';
import type { User } from '@supabase/supabase-js';

type Tab = 'home' | 'bookings' | 'favorites' | 'profile' | 'garages' | 'earnings';
type Route = { name: 'garage'; id: string } | { name: 'reserve'; id: string } | { name: 'booking'; id: string; justBooked?: boolean } | { name: 'edit'; id?: string };
const driverTabs: { id: Tab; title: string; icon: React.ComponentProps<typeof Icon>['name'] }[] = [{ id: 'home', title: 'Explorar', icon: 'search' }, { id: 'bookings', title: 'Reservas', icon: 'calendar' }, { id: 'favorites', title: 'Favoritos', icon: 'heart' }, { id: 'profile', title: 'Perfil', icon: 'user' }];
const ownerTabs: typeof driverTabs = [{ id: 'home', title: 'Painel', icon: 'grid' }, { id: 'garages', title: 'Vagas', icon: 'home' }, { id: 'bookings', title: 'Reservas', icon: 'calendar' }, { id: 'earnings', title: 'Ganhos', icon: 'bar-chart-2' }, { id: 'profile', title: 'Perfil', icon: 'user' }];

function Navigation({ onTutorial }: { onTutorial: () => void }) {
  const { state, dispatch, syncWarning, restoreRemoteCopy, uploadLocalCopy, reload } = useReadyApp();
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('home');
  const [stack, setStack] = useState<Route[]>([]);
  const route = stack[stack.length - 1];
  const dark = !route && tab === 'home';
  const goBack = () => setStack(previous => previous.slice(0, -1));
  const goHome = () => { setStack([]); setTab('home'); };
  const openBooking = (id: string) => setStack(previous => [...previous, { name: 'booking', id }]);
  const openGarage = (id: string) => setStack(previous => [...previous, { name: 'garage', id }]);
  const editGarage = (id?: string) => setStack(previous => [...previous, { name: 'edit', id }]);
  const changeRole = async (role: Role) => { await dispatch({ type: 'role', role }); setStack([]); setTab('home'); };
  const confirmRemoteCopy = () => Alert.alert('Usar dados da conta?', 'Os dados atuais deste aparelho serão guardados em uma cópia de segurança local e substituídos pelos dados da conta. Fotos armazenadas em outro aparelho podem não estar disponíveis aqui.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Usar dados da conta', onPress: () => { void restoreRemoteCopy().catch((reason: unknown) => Alert.alert('Não foi possível recuperar', reason instanceof Error ? reason.message : 'Tente novamente.')); } },
  ]);
  const confirmLocalCopy = () => Alert.alert('Usar dados deste aparelho?', 'A cópia atual da conta será guardada neste aparelho e substituída pelos dados locais. Faça isso apenas se quiser usar os dados deste aparelho na conta.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Usar dados do aparelho', onPress: () => { void uploadLocalCopy().catch((reason: unknown) => Alert.alert('Não foi possível enviar', reason instanceof Error ? reason.message : 'Tente novamente.')); } },
  ]);
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length) { setStack(previous => previous.slice(0, -1)); return true; }
      if (tab !== 'home') { setTab('home'); return true; }
      return false;
    });
    return () => back.remove();
  }, [stack.length, tab]);
  let content: React.ReactNode;
  if (route?.name === 'garage') content = <GarageDetail garageId={route.id} onBack={goBack} onReserve={() => setStack(previous => [...previous, { name: 'reserve', id: route.id }])} />;
  else if (route?.name === 'reserve') content = <BookingForm garageId={route.id} onBack={goBack} onBooked={id => { setTab('bookings'); setStack([{ name: 'booking', id, justBooked: true }]); }} />;
  else if (route?.name === 'booking') content = <BookingDetail bookingId={route.id} justBooked={route.justBooked} onBack={() => { setStack([]); setTab('bookings'); }} onHome={goHome} />;
  else if (route?.name === 'edit') content = <GarageEditor garageId={route.id} onBack={() => { setStack([]); setTab('garages'); }} />;
  else if (tab === 'profile') content = <ProfileScreen key={`${state.role}-${JSON.stringify(state.role === 'owner' ? state.ownerProfile : state.profile)}`} onRole={changeRole} onTutorial={onTutorial} />;
  else if (state.role === 'owner') {
    if (tab === 'bookings') content = <OwnerBookings onBooking={openBooking} />;
    else if (tab === 'earnings') content = <EarningsScreen onBooking={openBooking} />;
    else if (tab === 'garages') content = <OwnerGarages onEdit={editGarage} onGarage={openGarage} onBooking={openBooking} />;
    else content = <OwnerDashboard onEdit={editGarage} onBooking={openBooking} onGarage={openGarage} onGarages={() => setTab('garages')} onEarnings={() => setTab('earnings')} onBookings={() => setTab('bookings')} />;
  } else if (tab === 'bookings') content = <BookingsScreen onBooking={openBooking} onExplore={goHome} />;
  else content = <ExploreScreen key={tab} favoritesOnly={tab === 'favorites'} onGarage={openGarage} />;
  return <SafeAreaView edges={route ? ['top', 'bottom', 'left', 'right'] : ['top', 'left', 'right']} style={[styles.root, { backgroundColor: dark ? colors.primary : colors.background }]}><StatusBar style={dark ? 'light' : 'dark'} />{syncWarning && <View accessibilityRole="alert" style={{ padding: 10, backgroundColor: colors.orangeLight }}><Txt variant="small" color={colors.primary}>{syncWarning}</Txt>{syncWarning.startsWith('Os dados deste aparelho') && <Pressable accessibilityRole="button" accessibilityLabel="Usar dados da conta" onPress={confirmRemoteCopy} style={{ paddingVertical: 8 }}><Txt variant="small" color={colors.primary} style={{ fontWeight: '700' }}>Usar dados da conta</Txt></Pressable>}{syncWarning.startsWith('Os dados deste aparelho') && <Pressable accessibilityRole="button" accessibilityLabel="Usar dados do aparelho" onPress={confirmLocalCopy} style={{ paddingVertical: 8 }}><Txt variant="small" color={colors.primary} style={{ fontWeight: '700' }}>Usar dados do aparelho</Txt></Pressable>}<Pressable accessibilityRole="button" accessibilityLabel="Recarregar e comparar" onPress={reload} style={{ paddingVertical: 8 }}><Txt variant="small" color={colors.primary} style={{ fontWeight: '700' }}>Recarregar e comparar</Txt></Pressable></View>}<View style={styles.flex} key={route ? `${route.name}-${route.id ?? 'new'}` : `${state.role}-${tab}`}>{content}</View>{!route && <View style={[styles.tabs, { paddingBottom: Math.max(7, insets.bottom) }]} accessibilityRole="tablist">{(state.role === 'owner' ? ownerTabs : driverTabs).map(item => <Pressable key={item.id} accessibilityRole="tab" accessibilityLabel={item.title} accessibilityState={{ selected: tab === item.id }} onPress={() => setTab(item.id)} style={styles.tab}><View style={[styles.tabIcon, tab === item.id && { backgroundColor: colors.orangeLight }]}><Icon name={item.icon} size={20} color={tab === item.id ? colors.primary : colors.muted} /></View><Txt variant="small" color={tab === item.id ? colors.primary : colors.muted} style={{ fontWeight: tab === item.id ? '700' : '500', fontSize: 11 }}>{item.title}</Txt></Pressable>)}</View>}</SafeAreaView>;
}
function TutorialGate({ userId }: { userId: string }) {
  const [visible, setVisible] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    void hasSeenTutorial(userId).then(seen => { if (alive) setVisible(!seen); }).catch(() => { if (alive) setVisible(true); });
    return () => { alive = false; };
  }, [userId]);
  const finish = async () => {
    try { await markTutorialSeen(userId); }
    catch { Alert.alert('Preferência não salva', 'O tutorial pode aparecer novamente na próxima entrada.'); }
    setVisible(false);
  };
  if (visible === null) return <View style={styles.loading}><ActivityIndicator size="large" color={colors.primary} /><Txt variant="label">Preparando sua próxima parada…</Txt></View>;
  return visible ? <SafeAreaView style={styles.root}><StatusBar style="dark" /><TutorialScreen onFinish={finish} /></SafeAreaView> : <Navigation onTutorial={() => setVisible(true)} />;
}
function Root({ user, onRecovery }: { user: User | null; onRecovery?: () => void }) {
  const { state, loading, error, reload, restore, dispatch } = useApp();
  const [profileError, setProfileError] = useState<string | null>(null);
  const [initializedUser, setInitializedUser] = useState<string | null>(null);
  useEffect(() => {
    if (!user || !state) return;
    if (initializedUser === user.id) return;
    let active = true;
    const name = typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name.trim() : '';
    const email = user.email ?? '';
    const update = name.length < 2 || (state.profile.name === name && state.profile.email === email && state.ownerProfile.name === name && state.ownerProfile.email === email)
      ? Promise.resolve()
      : dispatch({ type: 'accountProfile', name, email });
    void update
      .then(() => { if (active) setInitializedUser(user.id); })
      .catch(() => { if (active) setProfileError('Não foi possível atualizar seu perfil neste aparelho.'); });
    return () => { active = false; };
  }, [user, state, dispatch, initializedUser]);
  const needsProfileUpdate = !!user && !!state && initializedUser !== user.id;
  if (profileError) return <SafeAreaView style={styles.root}><Screen><Empty icon="alert-circle" title="Não foi possível atualizar o perfil" description={profileError} /><Button title="Tentar novamente" onPress={() => { setProfileError(null); reload(); }} /></Screen></SafeAreaView>;
  if (loading || needsProfileUpdate) return <View style={styles.loading}><ActivityIndicator size="large" color={colors.primary} /><Txt variant="label">Preparando sua próxima parada…</Txt></View>;
  if (error || !state) return <SafeAreaView style={styles.root}><Screen><Empty icon="alert-circle" title="Seus dados precisam de atenção" description={error ?? 'Não foi possível carregar a demonstração.'} /><Button title="Tentar novamente" onPress={reload} /><Button title="Restaurar demonstração" variant="danger" onPress={() => Alert.alert('Restaurar seus dados?', 'Os dados atuais serão substituídos pelos dados de demonstração. Uma cópia de dados corrompidos, quando encontrada, é preservada pelo serviço local.', [{ text: 'Manter', style: 'cancel' }, { text: 'Restaurar', style: 'destructive', onPress: () => { void restore().catch(reason => Alert.alert('Erro ao restaurar', reason.message)); } }])} /></Screen></SafeAreaView>;
  return user && state.onboarded ? <TutorialGate key={user.id} userId={user.id} /> : <SafeAreaView style={styles.root}><WelcomeScreen onRecovery={onRecovery} /></SafeAreaView>;
}
function AuthenticatedApp() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [recoveryMode, setRecoveryMode] = useState<'request' | 'loading' | 'reset' | null>(null);
  const [otpRecoveryVisible, setOtpRecoveryVisible] = useState(false);
  const lastRecoveryUrl = useRef<string | null>(null);
  // Habilitar somente após configurar redirect, criptografia S256 e testar no aparelho.
  const recoveryEnabled = process.env.EXPO_PUBLIC_PASSWORD_RECOVERY_ENABLED === 'true';
  const otpRecoveryEnabled = process.env.EXPO_PUBLIC_PASSWORD_RECOVERY_OTP_ENABLED === 'true';
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!recoveryEnabled) return;
    let active = true;
    const handle = (url: string | null | undefined) => {
      if (!url || !/^garagempe:\/\/redefinir-senha(?:[/?#]|$)/i.test(url) || lastRecoveryUrl.current === url) return;
      lastRecoveryUrl.current = url;
      setRecoveryMode('loading');
      void passwordRecovery.openCallback(url).then(() => { if (active) setRecoveryMode('reset'); }).catch(() => {
        if (active) { lastRecoveryUrl.current = null; setRecoveryMode(null); Alert.alert('Não foi possível validar o link', 'Confira sua conexão e, se necessário, solicite outro link no mesmo aparelho.'); }
      });
    };
    const subscription = Linking.addEventListener('url', event => handle(event.url));
    void Linking.getInitialURL().then(handle).catch(() => undefined);
    return () => { active = false; subscription.remove(); };
  }, [recoveryEnabled]);
  if (user === undefined) return <View style={styles.loading}><ActivityIndicator size="large" color={colors.primary} /><Txt variant="label">Preparando sua próxima parada…</Txt></View>;
  if (otpRecoveryVisible) return <SafeAreaView style={styles.root}><PasswordRecoveryOtpScreen onBack={() => { void otpPasswordRecovery.cancel().catch(() => undefined); setOtpRecoveryVisible(false); }} onRequest={otpPasswordRecovery.request} onVerify={otpPasswordRecovery.verify} onUpdate={otpPasswordRecovery.updatePassword} /></SafeAreaView>;
  if (recoveryMode === 'loading') return <View style={styles.loading}><ActivityIndicator size="large" color={colors.primary} /><Txt variant="label">Validando o link…</Txt></View>;
  if (recoveryMode) return <SafeAreaView style={styles.root}><PasswordRecoveryScreen mode={recoveryMode} onBack={() => { void passwordRecovery.cancel().catch(() => undefined); setRecoveryMode(null); }} onRequest={passwordRecovery.request} onUpdate={passwordRecovery.updatePassword} /></SafeAreaView>;
  return <AppProvider key={user?.id ?? 'guest'} userId={user?.id ?? null}><Root user={user} onRecovery={otpRecoveryEnabled ? () => setOtpRecoveryVisible(true) : recoveryEnabled ? () => setRecoveryMode('request') : undefined} /></AppProvider>;
}
export default function App() { return <SafeAreaProvider><StatusBar style="dark" /><AuthenticatedApp /></SafeAreaProvider>; }
const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: colors.background }, flex: { flex: 1 }, loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 15 }, tabs: { flexDirection: 'row', backgroundColor: colors.white, borderTopWidth: 1, borderColor: colors.line, paddingHorizontal: 6, paddingTop: 8, paddingBottom: 7 }, tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 54, gap: 3 }, tabIcon: { minWidth: 46, height: 30, borderRadius: 12, alignItems: 'center', justifyContent: 'center' } });






