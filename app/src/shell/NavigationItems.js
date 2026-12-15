import { Activity, BookOpen, LayoutDashboard, LibraryBig, Mailbox, Users } from 'lucide-react'

// Coach-Bereiche — entsprechen den Sub-Tabs der Hash-Route (views/Coach/coachRoute.js).
// Geforkt aus ~/vitalos/src/shell/NavigationItems.js: gleiche Form ({ id, label, Icon }),
// damit Sidebar und Tab-Bar der Shell 1:1 weiterverwendet werden koennen.
export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', title: 'Dashboard', Icon: LayoutDashboard },
  { id: 'clients', label: 'Klienten', title: 'Klienten & Betreuung', Icon: Users },
  { id: 'inquiries', label: 'Anfragen', title: 'Klientenanfragen', Icon: Mailbox },
  { id: 'catalog', label: 'Katalog', title: 'Katalog', Icon: LibraryBig },
  { id: 'library', label: 'Bibliothek', title: 'Programm-Bibliothek', Icon: BookOpen },
  { id: 'traction', label: 'Nutzung', title: 'Fitness-Nutzung', Icon: Activity },
]

export function findNavItem(id) {
  return NAV_ITEMS.find((item) => item.id === id) || NAV_ITEMS[0]
}
