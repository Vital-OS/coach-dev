# 6Pack integration

`6pack/` is the Fitness submodule for `Vital-OS/6pack-dev`, following its
`fitness` branch. Develop the standalone app on `dev`; merge changes into
`fitness` when they are ready for the Fitness tab. Update the Fitness gitlink
to that commit to include it in the Fitness build.

The standalone 6Pack release remains independent. `fitness/catalog/kb` remains
the source of truth for Fitness exercise data; `npm run build:sixpack-data`
generates the Fitness-specific exercise data used by its integrated view.

Fitness CI checks out the nested submodule recursively. A `6pack` gitlink
change triggers both the Preview and Live workflows.

## Lokale Coach-Konsole

`python src/api/coach_sixpack.py daily --no-sync` zeigt den lokalen Überblick.
`python src/api/coach_sixpack.py stats UID` zeigt acht rollierende 7-Tage-Fenster
inklusive heute. Jeder Balken zählt unterschiedliche Trainingstage. Minuten
berücksichtigen nur Einheiten mit gültiger Start- und Endzeit. Die Klammer
zeigt gemessene von allen Einheiten. Die Streak zählt weiterhin auch abgehakte
Ruhetage. Die API liefert `training` im Digest und im JSON pro UID. Wie bei
der Streak schränkt `since` nur die Ereignisliste ein.

Der Linux-Sync sperrt pro UID und übernimmt vorhandene Archive automatisch.
Volle Sessions haben Vorrang vor Indexdaten. Dieselbe Dokument-ID zählt
einmal, auch nach Korrektur. Ein Programmtag mit neuem Datum bleibt als
weiterer Abschluss erhalten. Ob Neustart oder Datumskorrektur lässt sich
ohne Durchlauf-ID nicht unterscheiden. Fehlende Quelldaten löschen nichts.
Vor Änderungen bleibt der bisherige Stand neben dem Archiv unter
`6pack-history/<UTC-Zeitpunkt der Ablösung>.jsonl.gz` erhalten. Unveränderte
Abrufe erzeugen keine Kopie. Bei lokaler Datenlöschung auch diese unbegrenzt
aufbewahrten Versionen entfernen. Die Ablage ersetzt kein externes Backup.
