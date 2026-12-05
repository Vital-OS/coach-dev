import { listFireBlueprints, saveFireBlueprint, DEFAULT_FIRE_DAYS } from '../lib/supabase/the-fire.js'

// THE FIRE 4x4-Panel der Praxis: Plan pro Klient/Käufer ändern, freischalten,
// entziehen. Bewusst getrennt von der lokalen Planung (Plan-Editor) — der
// Zugang läuft über die dedizierten the_fire_4x4-RPCs in Supabase.

function exerciseRow(h, row) {
  const name = h('input', { value: row.name, placeholder: 'Übung', 'aria-label': 'Übung' })
  const dose = h('input', { value: row.dose, placeholder: 'Sätze/Wdh. · Gewicht · Stufe', 'aria-label': 'Dosis' })
  const note = h('input', { value: row.note, placeholder: 'Notiz', 'aria-label': 'Notiz' })
  const remove = h('button', { type: 'button' }, '✕')
  const element = h('div', { class: 'row' }, name, dose, note, remove)
  remove.addEventListener('click', () => element.remove())
  return { element, read: () => ({ name: name.value, dose: dose.value, note: note.value }) }
}

function dayBlock(h, day, index) {
  const focus = h('input', { value: day.focus, 'aria-label': `Schwerpunkt Tag ${index + 1}` })
  const rows = (day.exercises || []).map((exercise) => exerciseRow(h, exercise))
  const list = h('div', {}, ...rows.map((row) => row.element))
  const add = h('button', { type: 'button' }, 'Übung hinzufügen')
  add.addEventListener('click', () => {
    const row = exerciseRow(h, { name: '', dose: '', note: '' })
    rows.push(row)
    list.append(row.element)
    row.element.querySelector('input').focus()
  })
  const block = h('fieldset', {}, h('legend', {}, `Tag ${index + 1}`), h('label', {}, 'Schwerpunkt', focus), list, add)
  return {
    element: block,
    read: () => ({ focus: focus.value, exercises: rows.map((row) => row.read()) }),
  }
}

function blueprintEditor(h, action, message, blueprint, rerender) {
  const status = message()
  const blocks = blueprint.days.map((day, index) =>
    dayBlock(h, { focus: day?.focus ?? '', exercises: day?.exercises ?? [] }, index),
  )
  const enabled = h('input', { type: 'checkbox' })
  enabled.checked = Boolean(blueprint.enabled)
  return h(
    'details',
    {},
    h('summary', {}, `${blueprint.recipient}${blueprint.enabled ? '' : ' (entzogen)'}`),
    ...blocks.map((block) => block.element),
    h('label', {}, 'Freigeschaltet', enabled),
    action(
      'Plan speichern',
      async () => {
        await saveFireBlueprint(
          blueprint.recipient,
          blocks.map((block) => block.read()),
          enabled.checked,
        )
        status.textContent = 'In Supabase gespeichert.'
        await rerender()
      },
      status,
    ),
    status,
  )
}

export async function firePanel(h, action, message, rerender) {
  const blueprints = await listFireBlueprints()
  const status = message()
  const newEmail = h('input', { type: 'email', placeholder: 'klient@example.com', 'aria-label': 'E-Mail des Käufers' })
  const panel = h(
    'section',
    { class: 'card' },
    h('h2', {}, 'THE FIRE 4×4 Pläne'),
    h(
      'p',
      {},
      'Produkt-Logins der Käufer: Plan pro Klient ändern, freischalten oder entziehen. Gilt sofort im Blueprint-Login.',
    ),
    h(
      'details',
      {},
      h('summary', {}, 'Klient freischalten'),
      h('label', {}, 'E-Mail des Käufers', newEmail),
      action(
        'Mit 4 Standard-Schwerpunkten freischalten',
        async () => {
          if (!newEmail.reportValidity()) return
          await saveFireBlueprint(newEmail.value, DEFAULT_FIRE_DAYS, true)
          status.textContent = 'Freigeschaltet.'
          await rerender()
        },
        status,
      ),
    ),
    h('div', {}, ...blueprints.map((blueprint) => blueprintEditor(h, action, message, blueprint, rerender))),
    status,
  )
  return panel
}
