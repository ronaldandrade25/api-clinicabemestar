import { makeCrudRouter } from '../utils/crud.js'
import { supabaseAdmin } from '../supabase.js'

// CRUD simples de registros de prontuário. Só acessível pelo painel admin
// (requireAuth) — nunca exposto às rotas públicas ou ao agente de WhatsApp.
const router = makeCrudRouter(supabaseAdmin, 'prontuario_registros', { orderBy: 'data_consulta', ascending: false })

export default router
