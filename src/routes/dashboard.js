import { Router } from 'express'
import { supabaseAdmin } from '../supabase.js'
import { todayYmd } from '../utils/horarios.js'

const router = Router()

router.get('/', async (_req, res) => {
  const hoje = todayYmd()

  const [{ data: agendamentosHoje, error: agErr }, { count: totalPacientes, error: pacErr }] = await Promise.all([
    supabaseAdmin.from('agendamentos').select('*').eq('data', hoje).neq('status', 'cancelado').order('hora'),
    supabaseAdmin.from('pacientes').select('*', { count: 'exact', head: true }).eq('ativo', true),
  ])
  if (agErr || pacErr) return res.status(500).json({ error: (agErr || pacErr).message })

  const confirmados = agendamentosHoje.filter((a) => a.status === 'confirmado').length
  const concluidos = agendamentosHoje.filter((a) => a.status === 'concluido').length

  const { data: cancelamentosHoje } = await supabaseAdmin
    .from('agendamentos')
    .select('id')
    .eq('data', hoje)
    .eq('status', 'cancelado')

  res.json({
    data: hoje,
    total_pacientes: totalPacientes || 0,
    agendamentos_hoje: agendamentosHoje.length,
    confirmados_hoje: confirmados,
    concluidos_hoje: concluidos,
    cancelados_hoje: cancelamentosHoje?.length || 0,
    agenda_hoje: agendamentosHoje,
  })
})

export default router
