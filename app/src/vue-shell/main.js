// The app always opens the authenticated Coach portal, including on localhost.
const url = new URL('./coach.html', window.location.href)
url.search = window.location.search
url.hash = window.location.hash
window.location.replace(url.href)
