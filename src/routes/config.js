import { Router } from 'express'
import multer from 'multer'
import { supabaseAdmin } from '../supabase.js'

const router = Router()
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } })

router.get('/horarios', async (_req, res) => {
  const { data, error } = await supabaseAdmin.from('config_horarios').select('*').eq('id', 1).maybeSingle()
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

router.put('/horarios', async (req, res) => {
  const { data, error } = await supabaseAdmin.from('config_horarios').update(req.body).eq('id', 1).select().single()
  if (error) return res.status(400).json({ error: error.message })
  res.json(data)
})

router.get('/semana', async (_req, res) => {
  const { data, error } = await supabaseAdmin.from('config_semana').select('*').eq('id', 1).maybeSingle()
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

router.put('/semana', async (req, res) => {
  const { data, error } = await supabaseAdmin.from('config_semana').update(req.body).eq('id', 1).select().single()
  if (error) return res.status(400).json({ error: error.message })
  res.json(data)
})

router.get('/excecoes', async (_req, res) => {
  const { data, error } = await supabaseAdmin.from('config_excecoes').select('*').order('data')
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

router.post('/excecoes', async (req, res) => {
  const { data, error } = await supabaseAdmin.from('config_excecoes').upsert(req.body, { onConflict: 'data' }).select().single()
  if (error) return res.status(400).json({ error: error.message })
  res.status(201).json(data)
})

router.delete('/excecoes/:id', async (req, res) => {
  const { error } = await supabaseAdmin.from('config_excecoes').delete().eq('id', req.params.id)
  if (error) return res.status(400).json({ error: error.message })
  res.json({ ok: true })
})

router.get('/clinica', async (_req, res) => {
  const { data, error } = await supabaseAdmin.from('config_clinica').select('*').eq('id', 1).maybeSingle()
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

router.put('/clinica', async (req, res) => {
  const { data, error } = await supabaseAdmin.from('config_clinica').update(req.body).eq('id', 1).select().single()
  if (error) return res.status(400).json({ error: error.message })
  res.json(data)
})

// POST /api/config/clinica/upload?tipo=logo|banner  (multipart, campo "file")
router.post('/clinica/upload', upload.single('file'), async (req, res) => {
  const tipo = req.query.tipo === 'banner' ? 'banner' : 'logo'
  if (!req.file) return res.status(400).json({ error: 'Nenhum arquivo enviado.' })

  const ext = (req.file.originalname.split('.').pop() || 'png').toLowerCase()
  const path = `site/${tipo}.${ext}`

  const { error: upErr } = await supabaseAdmin.storage.from('clinica').upload(path, req.file.buffer, {
    contentType: req.file.mimetype,
    upsert: true,
  })
  if (upErr) return res.status(400).json({ error: upErr.message })

  const { data } = supabaseAdmin.storage.from('clinica').getPublicUrl(path)
  res.json({ url: `${data.publicUrl}?v=${Date.now()}` })
})

export default router
