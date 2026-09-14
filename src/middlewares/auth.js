import { supabaseAdmin } from '../supabase.js'

// Protege as rotas do painel admin: exige um JWT válido do Supabase Auth.
export const requireAuth = async (req, res, next) => {
  const authHeader = req.headers.authorization
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Token não fornecido' })
  }

  const token = authHeader.split(' ')[1]
  const { data: { user }, error } = await supabaseAdmin.auth.getUser(token)

  if (error || !user) {
    return res.status(401).json({ error: 'Token inválido' })
  }

  req.user = user
  next()
}
