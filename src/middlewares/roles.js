import { supabaseAdmin } from '../supabase.js'

// Roda depois de requireAuth: descobre se o usuário logado é um profissional
// com login vinculado (profissionais.auth_user_id) e anexa req.profissional.
// Se não houver vínculo, é uma conta de administração/recepção.
export async function attachProfissional(req, res, next) {
  const { data } = await supabaseAdmin
    .from('profissionais')
    .select('*')
    .eq('auth_user_id', req.user.id)
    .maybeSingle()
  req.profissional = data || null
  next()
}

// Bloqueia contas de profissional nas rotas exclusivas da administração
// (cadastro de profissionais/serviços, financeiro geral, prontuário livre,
// configurações da clínica etc.).
export function requireAdmin(req, res, next) {
  if (req.profissional) return res.status(403).json({ error: 'Acesso restrito à administração.' })
  next()
}

// Garante que só uma conta de profissional vinculado acesse o portal dele.
export function requireProfissional(req, res, next) {
  if (!req.profissional) return res.status(403).json({ error: 'Acesso restrito a profissionais.' })
  next()
}
