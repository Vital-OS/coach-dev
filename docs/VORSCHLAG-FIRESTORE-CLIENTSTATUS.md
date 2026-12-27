# Vorschlag: `clientStatus` nur für den Coach schreibbar (nicht deployed)

Stand 2026-12-23. Problem: `match /fitness/{uid}/{document=**}` erlaubt `owner(uid)` auch Schreiben.
Damit kann ein Nutzer in `fitness/{uid}/profile/metadata` sein eigenes `clientStatus` auf `client` setzen.

Firestore wertet überlappende `match`-Blöcke mit ODER aus. Ein zusätzlicher engerer Block würde die
breite Schreibregel also nicht einschränken. Die Einschränkung muss in der breiten Regel selbst stehen.

## Änderung in `firestore.rules` (und gleich in `vitalos/firestore.rules`, falls dort deployt wird)

Hilfsfunktion neben `isCoach()`:

```
// true, wenn ein Schreibzugriff clientStatus anlegt oder ändert.
function touchesClientStatus() {
  return request.resource != null && (
    resource == null
      ? request.resource.data.keys().hasAny(['clientStatus'])
      : request.resource.data.diff(resource.data).affectedKeys().hasAny(['clientStatus'])
  );
}
```

Breite Regel (coach-dev, Zeile ~56):

```
match /fitness/{uid}/{document=**} {
  allow read: if owner(uid) || isCoach();
  allow write: if isCoach() || (owner(uid) && !touchesClientStatus());
}
```

In `vitalos/firestore.rules` (Zeile ~212) dieselbe Bedingung zur bestehenden ergänzen:
`(owner(uid) && !string(request.path).matches('.*/macrocycles/.*') && !touchesClientStatus())`.

## Folgen und Prüfung

- Der Coach (`isCoach()`) setzt `clientStatus` wie bisher im Klienten-Panel.
- Klienten-Apps dürfen sonst unverändert schreiben (Sessions, Journal, Profil ohne `clientStatus`).
- Ein Klient, der heute `clientStatus` mitschreibt, bekommt einen Fehler. Vorher prüfen, ob eine
  App das Feld im eigenen Profil mitschickt (`grep -rn clientStatus` in den Klienten-Apps).
- Ein vollständiges `set` ohne `merge` auf `profile/metadata` durch den Nutzer, das das Feld weglässt, ist erlaubt
  und löscht den Status (Herabstufung, keine Eskalation).
- Test mit dem Firestore-Emulator: Owner setzt `clientStatus` (soll fehlschlagen), Owner schreibt anderes Feld
  (soll gehen), Coach setzt `clientStatus` (soll gehen).
