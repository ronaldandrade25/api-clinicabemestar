import { Router } from 'express'
import { supabase } from '../supabase.js'
import { requireAuth } from '../middlewares/auth.js'
import { attachProfissional } from '../middlewares/roles.js'
import { ALLOWED_EMAILS } from '../config/allowedEmails.js'

const router = Router()

function mapAuthError(message) {
  if (message === 'Invalid login credentials') return 'E-mail ou senha inválidos.'
  if (message === 'Email not confirmed') return 'E-mail ainda não confirmado.'
  if (/rate limit/i.test(message || '')) return 'Muitas tentativas. Tente mais tarde.'
  return 'Erro ao entrar. Tente novamente.'
}

router.post('/login', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  const password = String(req.body?.password || '')

  if (!email || !password) return res.status(400).json({ error: 'Informe e-mail e senha.' })
  if (ALLOWED_EMAILS.length && !ALLOWED_EMAILS.includes(email)) {
    return res.status(401).json({ error: 'E-mail não autorizado.' })
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error || !data?.session) {
    return res.status(401).json({ error: mapAuthError(error?.message) })
  }

  res.json({
    access_token: data.session.access_token,
    user: { id: data.user.id, email: data.user.email },
  })
})

router.get('/me', requireAuth, attachProfissional, (req, res) => {
  res.json({ user: { id: req.user.id, email: req.user.email }, profissional: req.profissional })
})

router.post('/logout', requireAuth, async (req, res) => {
  const token = (req.headers.authorization || '').slice(7)
  await supabase.auth.admin.signOut(token).catch(() => {})
  res.json({ ok: true })
})

export default router
