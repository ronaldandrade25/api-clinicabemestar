import { Router } from 'express'

// Fábrica de rotas REST CRUD genéricas sobre uma tabela do Supabase
// (GET /, GET /:id, POST /, PUT /:id, DELETE /:id), usando o cliente
// service_role — ignora RLS, por isso estas rotas só devem ser montadas
// atrás do middleware requireAuth.
export function makeCrudRouter(supabase, table, opts = {}) {
  const { orderBy, ascending = true } = opts
  const router = Router()

  router.get('/', async (_req, res) => {
    let q = supabase.from(table).select('*')
    if (orderBy) q = q.order(orderBy, { ascending })
    const { data, error } = await q
    if (error) return res.status(500).json({ error: error.message })
    res.json(data)
  })

  router.get('/:id', async (req, res) => {
    const { data, error } = await supabase.from(table).select('*').eq('id', req.params.id).maybeSingle()
    if (error) return res.status(500).json({ error: error.message })
    if (!data) return res.status(404).json({ error: 'Não encontrado.' })
    res.json(data)
  })

  router.post('/', async (req, res) => {
    const { data, error } = await supabase.from(table).insert(req.body).select().single()
    if (error) return res.status(400).json({ error: error.message })
    res.status(201).json(data)
  })

  router.put('/:id', async (req, res) => {
    const { data, error } = await supabase.from(table).update(req.body).eq('id', req.params.id).select().maybeSingle()
    if (error) return res.status(400).json({ error: error.message })
    if (!data) return res.status(404).json({ error: 'Não encontrado.' })
    res.json(data)
  })

  router.delete('/:id', async (req, res) => {
    const { error } = await supabase.from(table).delete().eq('id', req.params.id)
    if (error) return res.status(400).json({ error: error.message })
    res.json({ ok: true })
  })

  return router
}
