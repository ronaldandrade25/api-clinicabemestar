// E-mails autorizados a logar no painel admin (crie os usuários manualmente
// em Authentication → Users no Supabase, com esses mesmos e-mails).
export const ALLOWED_EMAILS = (process.env.ALLOWED_EMAILS || '')
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean)
