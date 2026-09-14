import multer from 'multer'
import { makeCrudRouter } from '../utils/crud.js'
import { supabaseAdmin } from '../supabase.js'

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } })

const router = makeCrudRouter(supabaseAdmin, 'profissionais', { orderBy: 'nome' })

router.post('/:id/foto', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Nenhum arquivo enviado.' })

  const ext = (req.file.originalname.split('.').pop() || 'jpg').toLowerCase()
  const path = `profissionais/${req.params.id}.${ext}`

  const { error: upErr } = await supabaseAdmin.storage.from('clinica').upload(path, req.file.buffer, {
    contentType: req.file.mimetype,
    upsert: true,
  })
  if (upErr) return res.status(400).json({ error: upErr.message })

  const { data: pub } = supabaseAdmin.storage.from('clinica').getPublicUrl(path)
  const fotoUrl = `${pub.publicUrl}?v=${Date.now()}`

  const { data, error } = await supabaseAdmin
    .from('profissionais')
    .update({ foto_url: fotoUrl })
    .eq('id', req.params.id)
    .select()
    .maybeSingle()
  if (error) return res.status(400).json({ error: error.message })
  if (!data) return res.status(404).json({ error: 'Profissional não encontrado.' })

  res.json(data)
})

// GET /api/profissionais/:id/servicos — serviços vinculados a esse profissional
// (usado no admin pra filtrar o combo de serviço ao agendar).
router.get('/:id/servicos', async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('servico_profissionais')
    .select('servico_id, servicos(id, nome, especialidade, valor, tempo_min)')
    .eq('profissional_id', req.params.id)
  if (error) return res.status(500).json({ error: error.message })
  res.json(data.map((d) => d.servicos).filter(Boolean))
})

router.get('/:id/excecoes', async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('profissional_excecoes')
    .select('*')
    .eq('profissional_id', req.params.id)
    .order('data')
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

router.post('/:id/excecoes', async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('profissional_excecoes')
    .upsert({ ...req.body, profissional_id: req.params.id }, { onConflict: 'profissional_id,data' })
    .select()
    .single()
  if (error) return res.status(400).json({ error: error.message })
  res.status(201).json(data)
})

router.delete('/:id/excecoes/:excecaoId', async (req, res) => {
  const { error } = await supabaseAdmin.from('profissional_excecoes').delete().eq('id', req.params.excecaoId)
  if (error) return res.status(400).json({ error: error.message })
  res.json({ ok: true })
})

// ============================================================================
// Acesso ao portal do profissional — criado/gerenciado só pela recepção/admin.
// ============================================================================

// POST /api/profissionais/:id/login  { email, password }
router.post('/:id/login', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  const password = String(req.body?.password || '')
  if (!email || password.length < 6) {
    return res.status(400).json({ error: 'Informe um e-mail válido e senha com pelo menos 6 caracteres.' })
  }

  const { data: profissional, error: findErr } = await supabaseAdmin
    .from('profissionais')
    .select('id, auth_user_id')
    .eq('id', req.params.id)
    .maybeSingle()
  if (findErr) return res.status(500).json({ error: findErr.message })
  if (!profissional) return res.status(404).json({ error: 'Profissional não encontrado.' })
  if (profissional.auth_user_id) return res.status(409).json({ error: 'Este profissional já tem acesso criado.' })

  const { data: usuario, error: criarErr } = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  })
  if (criarErr) return res.status(400).json({ error: criarErr.message })

  const { data, error } = await supabaseAdmin
    .from('profissionais')
    .update({ auth_user_id: usuario.user.id })
    .eq('id', req.params.id)
    .select()
    .single()
  if (error) return res.status(400).json({ error: error.message })

  res.status(201).json(data)
})

// PUT /api/profissionais/:id/login  { password }
router.put('/:id/login', async (req, res) => {
  const password = String(req.body?.password || '')
  if (password.length < 6) return res.status(400).json({ error: 'Senha deve ter pelo menos 6 caracteres.' })

  const { data: profissional, error: findErr } = await supabaseAdmin
    .from('profissionais')
    .select('auth_user_id')
    .eq('id', req.params.id)
    .maybeSingle()
  if (findErr) return res.status(500).json({ error: findErr.message })
  if (!profissional?.auth_user_id) return res.status(404).json({ error: 'Este profissional ainda não tem acesso criado.' })

  const { error } = await supabaseAdmin.auth.admin.updateUserById(profissional.auth_user_id, { password })
  if (error) return res.status(400).json({ error: error.message })

  res.json({ ok: true })
})

// DELETE /api/profissionais/:id/login — revoga o acesso ao portal
router.delete('/:id/login', async (req, res) => {
  const { data: profissional, error: findErr } = await supabaseAdmin
    .from('profissionais')
    .select('auth_user_id')
    .eq('id', req.params.id)
    .maybeSingle()
  if (findErr) return res.status(500).json({ error: findErr.message })
  if (!profissional?.auth_user_id) return res.json({ ok: true })

  await supabaseAdmin.auth.admin.deleteUser(profissional.auth_user_id).catch(() => {})
  const { error } = await supabaseAdmin.from('profissionais').update({ auth_user_id: null }).eq('id', req.params.id)
  if (error) return res.status(400).json({ error: error.message })

  res.json({ ok: true })
})

export default router
