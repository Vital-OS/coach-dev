const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
const laptop = 'https://ideapad.tail7a15d6.ts.net:8443/coach/'
for (const link of document.querySelectorAll('a[data-runtime]')) {
  if (!local) {
    link.href = new URL(link.dataset.runtime, laptop).href
    link.querySelector('span')?.append(' · Laptop erforderlich')
  }
}
