import { makeCrudRouter } from '../utils/crud.js'
import { supabaseAdmin } from '../supabase.js'
import { limparTelefone } from '../services/pacientes.js'

const router = makeCrudRouter(supabaseAdmin, 'pacientes', { orderBy: 'nome' })

// GET /api/pacientes/buscar?q=texto  (nome ou telefone)
router.get('/buscar/:q', async (req, res) => {
  const termo = req.params.q.trim()
  const telefone = limparTelefone(termo)

  const { data, error } = await supabaseAdmin
    .from('pacientes')
    .select('*')
    .or(`nome.ilike.%${termo}%,telefone.ilike.%${telefone || termo}%`)
    .order('nome')
    .limit(20)
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

// GET /api/pacientes/:id/agendamentos
router.get('/:id/agendamentos', async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('agendamentos')
    .select('*')
    .eq('paciente_id', req.params.id)
    .order('data', { ascending: false })
    .order('hora', { ascending: false })
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

// GET /api/pacientes/:id/prontuario
router.get('/:id/prontuario', async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('prontuario_registros')
    .select('*, profissionais(nome, especialidade)')
    .eq('paciente_id', req.params.id)
    .order('data_consulta', { ascending: false })
  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
})

export default router
