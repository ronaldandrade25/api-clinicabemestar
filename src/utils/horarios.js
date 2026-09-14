export function todayYmd(timeZone = 'America/Recife') {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

export function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

export function toHHMM(totalMinutes) {
  const h = Math.floor(totalMinutes / 60).toString().padStart(2, '0')
  const m = (totalMinutes % 60).toString().padStart(2, '0')
  return `${h}:${m}`
}

// Gera todos os horários possíveis entre inicio e fim, pulando o intervalo de almoço/pausa.
export function generateHours(inicio, fim, stepMin, breakStart, breakEnd) {
  const start = toMinutes(inicio)
  const end = toMinutes(fim)
  const bStart = breakStart ? toMinutes(breakStart) : null
  const bEnd = breakEnd ? toMinutes(breakEnd) : null

  const hours = []
  for (let t = start; t + stepMin <= end; t += stepMin) {
    if (bStart !== null && bEnd !== null && t < bEnd && t + stepMin > bStart) continue
    hours.push(toHHMM(t))
  }
  return hours
}

export function weekdayOf(dateYmd) {
  return new Date(`${dateYmd}T12:00:00Z`).getUTCDay()
}
