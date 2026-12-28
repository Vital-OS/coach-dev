# Coach-Workspace

`coach-dev/` ist der gesamte Entwicklungs- und Arbeitsbereich. Die zentrale
API liegt in `src/api/server.py`; Fitness/Fuel/Relax werden über
`modules/backend/` beziehungsweise die geladene Unit-Config eingebunden. Es
wird kein zweites Backend eingeführt.

| Pfad | Zweck | Build |
| --- | --- | --- |
| `src/app/` | Firebase Coach-Portal | `pnpm run build:firebase:coach` → `dist-coach/` |
| `workspace-ui/` | Hub, Praxis, lokale Planung, C-Suite-Oberflächen | `pnpm run build:workspace` → `dist-workspace/` |
| `workspaces/` | Git-Quellen der Rollen, Prompts und Dashboards | Nur Browserressourcen gehen in den Workspace-Build |
| `resources/public/` | Historische Website-Dateien, APKs und Downloads | Kein Bestandteil des App-Builds |
| `supabase/` | Praxis-Schema und Zugriffsmodell | Siehe README dort |
| `src/api/server.py`, `modules/backend/` | Eine lokale Coach-API auf :9150 | eine API; Fuel/Relax können als Worker laufen |

Die lokale API serviert die bisherigen `/coach/`-Workspace-URLs aus
`dist-workspace/`; das Portal bleibt unter `/coach/coach.html`. Durch
`COACH_WORKSPACE_UI_DIR` lässt sich ein anderer Workspace-Build auswählen.
App- und Workspace-Assets werden unter den bestehenden URLs aufgelöst.

Vercel baut ausschließlich Hub und Supabase-Praxis (`pnpm run build:workspace:cloud`,
`dist-workspace-cloud/`, `vercel.json`), ohne Plan-/Fitness-Checkout.
Die übrigen Hub-Links führen im Cloud-Build zum vorhandenen Tailnet-Laptop. Firebase publiziert
keine Workspace-Seiten mehr. Die lokale Planung bleibt von :9150 abhängig.
Die Supabase-Praxis liest Notizen/Pläne und schreibt Dokumente direkt in die
Cloud, ohne Laptop-Brücke. Eine vollständige Cloud-Ausführung der bestehenden
Python-Workflows oder ein Cloud-Planeditor wird damit nicht vorgetäuscht.

VitalOS bleibt eigenständig. Der historische Gitlink wird durch diesen Umbau
nicht verändert. Ein funktionaler Zusammenhang verlangt kein verschachteltes
Git-Repository.
