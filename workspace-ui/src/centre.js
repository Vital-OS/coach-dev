import { mount } from './csuite-run.js'
import { mountCentreCopilot } from './centre-copilot.js'

// C-Suite lebt in der Zentrale (vitalos-prod), nicht unter /coach/* auf dem Laptop.
// data-runtime bleibt nur für echte Laptop-Oberflächen (Lokal, Shell, Legacy-COO-React).
const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
const laptop = 'https://ideapad.tail7a15d6.ts.net:8443/coach/'
const laptopOnly = new Set(['ceo', 'coo', 'cmo', 'cso', 'cpo', 'cto', 'cfo', 'local.html', 'shell', 'coo/react'])
for (const link of document.querySelectorAll('a[data-runtime]')) {
  const target = link.dataset.runtime || ''
  if (!local && laptopOnly.has(target)) {
    link.href = new URL(target, laptop).href
    link.querySelector('span')?.append(' · Laptop erforderlich')
  }
}

// C-Suite-Auftrag aus der Cloud-Herkunft (Vercel / Firebase Hosting) an coach-api.
const run = document.querySelector('[data-csuite-run]')
if (run && !local && !location.hostname.endsWith('.ts.net')) {
  run.hidden = false
  mount(run)
}

mountCentreCopilot(document.body, document.querySelector('main'))
