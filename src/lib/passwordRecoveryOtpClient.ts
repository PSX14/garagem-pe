import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { createOtpPasswordRecovery } from './passwordRecoveryOtp';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error('As variáveis do Supabase não foram configuradas.');

const recoveryClient = createClient(url, key, {
  auth: {
    storage: AsyncStorage,
    storageKey: 'garagem-pe-recovery-otp-v1',
    flowType: 'implicit',
    autoRefreshToken: false,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
export const otpPasswordRecovery = createOtpPasswordRecovery(recoveryClient.auth);
