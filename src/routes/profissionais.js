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

export default router
