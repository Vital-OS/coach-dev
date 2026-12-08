import { mount } from './csuite-run.js'
import { mountHubCopilot } from './hub-copilot.js'

const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
const laptop = 'https://ideapad.tail7a15d6.ts.net:8443/coach/'
for (const link of document.querySelectorAll('a[data-runtime]')) {
  if (!local) {
    link.href = new URL(link.dataset.runtime, laptop).href
    link.querySelector('span')?.append(' · Laptop erforderlich')
  }
}

// Auf dem Laptop und über die Tailnet-Adresse gibt es die C-Suite-Seiten selbst;
// der Auftrag aus der Cloud nur auf der Cloud-Herkunft (Vercel).
const run = document.querySelector('[data-csuite-run]')
if (run && !local && !location.hostname.endsWith('.ts.net')) {
  run.hidden = false
  mount(run)
}

mountHubCopilot(document.body, document.querySelector('main'))
