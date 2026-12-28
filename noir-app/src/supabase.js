// Supabase judne par asal server mode; env na ho to demo mode (sirf phone ke andar).
import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const serverMode = Boolean(url && anon);
export const supabase = serverMode ? createClient(url, anon) : null;
