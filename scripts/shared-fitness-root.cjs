// Die Coach-App ist aus fitness-dev hervorgegangen und trägt den Fitness-Quellcode selbst (src/app/src).
// FITNESS_ROOT überschreibt das nur für Sonderfälle; es gibt keinen externen Fitness-Checkout mehr.
const { resolve } = require('node:path')
function sharedFitnessRoot() {
  if (process.env.FITNESS_ROOT) return resolve(process.env.FITNESS_ROOT)
  return resolve(__dirname, '..', 'src', 'app')
}
module.exports = { sharedFitnessRoot }
