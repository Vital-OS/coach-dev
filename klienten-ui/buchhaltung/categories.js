// Kategorien 1:1 aus ~/.local/buchhaltung/2026.journal (hledger-Kontenplan,
// Kleinunternehmerregelung Vitaltrainer AT). Bei Änderungen dort auch hier
// synchron halten — siehe README.md "hledger-Sync".

export const INCOME_CATEGORIES = [
  { key: 'training_einzel', label: '1:1 Training', hledger: 'income:training:einzel' },
  { key: 'training_gruppen', label: 'Gruppen/Bootcamp', hledger: 'income:training:gruppen' },
  { key: 'training_online', label: 'Online-Coaching', hledger: 'income:training:online' },
  { key: 'sonstiges_income', label: 'Sonstiges', hledger: 'income:sonstiges' },
]

export const EXPENSE_CATEGORIES = [
  { key: 'ausruestung', label: 'Ausrüstung', hledger: 'expenses:ausruestung' },
  { key: 'raum_miete', label: 'Raum/Miete', hledger: 'expenses:raum_miete' },
  { key: 'fortbildung', label: 'Fortbildung', hledger: 'expenses:fortbildung' },
  { key: 'marketing', label: 'Marketing', hledger: 'expenses:marketing' },
  { key: 'versicherung', label: 'Versicherung', hledger: 'expenses:versicherung' },
  { key: 'telefon_internet', label: 'Telefon/Internet', hledger: 'expenses:telefon_internet' },
  { key: 'fahrtkosten', label: 'Fahrtkosten', hledger: 'expenses:fahrtkosten' },
  { key: 'buero', label: 'Büro/Software', hledger: 'expenses:buero' },
  { key: 'sonstiges_expense', label: 'Sonstiges', hledger: 'expenses:sonstiges' },
]

export function categoryLabel(type, key) {
  const list = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
  return list.find(c => c.key === key)?.label || key
}

export function categoryHledger(type, key) {
  const list = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
  return list.find(c => c.key === key)?.hledger || (type === 'income' ? 'income:sonstiges' : 'expenses:sonstiges')
}

export function exportToHledger(transactions) {
  return transactions
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(t => {
      const amount = t.amount.toFixed(2)
      const cat = categoryHledger(t.type, t.category)
      const desc = (t.note || categoryLabel(t.type, t.category)).replace(/\n/g, ' ')
      if (t.type === 'income') {
        return `${t.date}  ${desc}\n    ${t.account.padEnd(38)} ${amount} EUR\n    ${cat.padEnd(38)} -${amount} EUR`
      }
      return `${t.date}  ${desc}\n    ${cat.padEnd(38)} ${amount} EUR\n    ${t.account.padEnd(38)} -${amount} EUR`
    })
    .join('\n\n')
}
