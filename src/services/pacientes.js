import { supabaseAdmin } from '../supabase.js'

export function limparTelefone(telefone) {
  return String(telefone || '').replace(/\D/g, '')
}

// Busca um paciente ativo pelo telefone ou cria um novo com o nome informado.
export async function encontrarOuCriarPaciente({ telefone, nome }) {
  const telefoneLimpo = limparTelefone(telefone)
  if (!telefoneLimpo) throw Object.assign(new Error('Telefone inválido.'), { code: 'INVALID_PHONE' })

  const { data: existente, error: buscaErr } = await supabaseAdmin
    .from('pacientes')
    .select('*')
    .eq('telefone', telefoneLimpo)
    .eq('ativo', true)
    .maybeSingle()
  if (buscaErr) throw buscaErr
  if (existente) return existente

  const { data: novo, error: criaErr } = await supabaseAdmin
    .from('pacientes')
    .insert({ telefone: telefoneLimpo, nome: (nome || 'Paciente').trim() })
    .select()
    .single()
  if (criaErr) throw criaErr
  return novo
}
