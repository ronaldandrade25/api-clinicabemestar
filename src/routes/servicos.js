import { makeCrudRouter } from '../utils/crud.js'
import { supabaseAdmin } from '../supabase.js'

const router = makeCrudRouter(supabaseAdmin, 'servicos', { orderBy: 'nome' })

router.get('/:id/profissionais', async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('servico_profissionais')
    .select('profissional_id, profissionais(id, nome, especialidade)')
    .eq('servico_id', req.params.id)
  if (error) return res.status(500).json({ error: error.message })
  res.json(data.map((d) => d.profissionais))
})

// PUT /api/servicos/:id/profissionais  { profissional_ids: [uuid, ...] }
router.put('/:id/profissionais', async (req, res) => {
  const servicoId = req.params.id
  const ids = Array.isArray(req.body?.profissional_ids) ? req.body.profissional_ids : []

  const { error: delErr } = await supabaseAdmin.from('servico_profissionais').delete().eq('servico_id', servicoId)
  if (delErr) return res.status(400).json({ error: delErr.message })

  if (ids.length) {
    const { error: insErr } = await supabaseAdmin
      .from('servico_profissionais')
      .insert(ids.map((profissional_id) => ({ servico_id: servicoId, profissional_id })))
    if (insErr) return res.status(400).json({ error: insErr.message })
  }

  res.json({ ok: true })
})

export default router
