import { supabaseAdmin } from '../supabase.js'
import { generateHours, weekdayOf } from '../utils/horarios.js'

// Retorna os horários livres para uma data, considerando: horário geral da
// clínica, dia da semana, exceções (feriados) da clínica, folga/exceção do
// profissional (se informado) e agendamentos já ocupados naquele dia.
export async function horariosDisponiveis({ data, profissionalId }) {
  const [{ data: cfgHor }, { data: cfgSemana }, { data: excecaoClinica }] = await Promise.all([
    supabaseAdmin.from('config_horarios').select('*').eq('id', 1).single(),
    supabaseAdmin.from('config_semana').select('*').eq('id', 1).single(),
    supabaseAdmin.from('config_excecoes').select('*').eq('data', data).maybeSingle(),
  ])

  if (excecaoClinica?.fechado) return []

  const weekday = weekdayOf(data)
  if (!excecaoClinica && !cfgSemana.weekdays.includes(weekday)) return []

  let inicio = excecaoClinica?.inicio || cfgHor.inicio
  let fim = excecaoClinica?.fim || cfgHor.fim

  let profissional = null
  if (profissionalId) {
    const { data: prof, error } = await supabaseAdmin
      .from('profissionais')
      .select('*')
      .eq('id', profissionalId)
      .single()
    if (error || !prof) throw Object.assign(new Error('Profissional não encontrado.'), { code: 'NOT_FOUND' })
    profissional = prof

    if (profissional.dias_folga?.includes(weekday)) return []

    // Horário fixo do próprio profissional (se definido), diferente do
    // horário geral da clínica — uma exceção pontual dele, se existir,
    // ainda tem prioridade sobre esse padrão (aplicada logo abaixo).
    if (profissional.horario_inicio) inicio = profissional.horario_inicio
    if (profissional.horario_fim) fim = profissional.horario_fim

    const { data: excecaoProf } = await supabaseAdmin
      .from('profissional_excecoes')
      .select('*')
      .eq('profissional_id', profissionalId)
      .eq('data', data)
      .maybeSingle()

    if (excecaoProf?.fechado) return []
    if (excecaoProf?.inicio) inicio = excecaoProf.inicio
    if (excecaoProf?.fim) fim = excecaoProf.fim
  }

  const allHours = generateHours(inicio, fim, cfgHor.interval_min, cfgHor.break_start, cfgHor.break_end)

  let query = supabaseAdmin
    .from('agendamentos')
    .select('hora, profissional_id')
    .eq('data', data)
    .neq('status', 'cancelado')

  if (profissionalId) query = query.eq('profissional_id', profissionalId)

  const { data: agendamentos, error: agErr } = await query
  if (agErr) throw agErr

  const ocupados = new Set((agendamentos || []).map((a) => a.hora.slice(0, 5)))
  return allHours.filter((h) => !ocupados.has(h))
}
