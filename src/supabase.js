import { createClient } from '@supabase/supabase-js'
import 'dotenv/config'

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('[supabase] SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY precisam estar definidos no .env')
}

// Cliente com service_role: ignora RLS, uso exclusivo do backend.
export const supabaseAdmin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
)

// Cliente anon: usado apenas para validar o token JWT de login do painel admin.
export const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
)
