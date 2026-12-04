import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';
import { createPasswordRecovery } from './passwordRecovery';
import { prepareExpoPkceCrypto } from './pkceCrypto';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error('As variáveis do Supabase não foram configuradas.');

// O verificador PKCE e a sessão temporária nunca compartilham chave com o login.
const client = createClient(url, key, {
  auth: {
    storage: AsyncStorage,
    storageKey: 'garagem-pe-password-recovery-v1',
    flowType: 'pkce',
    autoRefreshToken: false,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

export const passwordRecovery = createPasswordRecovery(client.auth, prepareExpoPkceCrypto, () => {
  // Expo Go não registra o esquema garagempe://; o link abriria outro app ou falharia.
  if (Constants.appOwnership === 'expo') throw new Error('Para recuperar a senha, use o aplicativo Garagem PE instalado no celular. O Expo Go não recebe esse link.');
});
