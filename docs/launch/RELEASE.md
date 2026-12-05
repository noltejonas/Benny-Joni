# Release mit Fastlane

## Update 1.7.0 (iOS und Android): Chat, Gewicht, Challenge deaktivieren

Stand 5. Dezember 2026: **iOS 1.7.0 (43) und Android 1.7.0 (Code 9) sind in
Prüfung.** Beide gehen nach der Freigabe automatisch live.

- Inhalt: Chat pro Challenge (PR #30–#32), Modul „Gewicht“ und „Challenge
  für dich deaktivieren“; Release-Stand PR #33.
- **Backend** (vorher live): `20261204120000_challenge_chat.sql` eingespielt
  und registriert, `notify-set` mit Chat-Pushes deployt, Datenschutzerklärung
  (Abschnitt 2.14) und Nutzungsbedingungen veröffentlicht.
- **Apple 1.7.0 (43):** Build 43 per `submit-update-170.rb
  --select-build-only` gewählt, Altersfreigabe `messagingAndChat` auf Ja
  (`age-rating.rb --set-chat`, Ergebnis weiter 16+), App Privacy um
  „Gesundheit“ und „E-Mails oder Textnachrichten“ ergänzt und veröffentlicht
  (siehe [STORE_PRIVACY_ANSWERS.md](STORE_PRIVACY_ANSWERS.md)). Dann
  `--submit`, Release-Typ `AFTER_APPROVAL`. Eingereicht am
  `2026-12-05T08:27:56Z` (Submission `2d5ba0e6-342b-4cb2-9720-996f5167b7f2`),
  Version `WAITING_FOR_REVIEW`, Readback `ready: true` (Neuerungen,
  Screenshots, Review-Notizen, Login).
  IPA-SHA-256 `4d16963c3419a569124cda1d5fbdf8e241e47c3b410c746afa529a4f28913dfd`.
- **Google Play 1.7.0 (Code 9):** Datensicherheit (Gesundheitsdaten, Andere
  In-App-Mitteilungen) und IARC-Fragebogen in der Console neu gespeichert,
  dann `submit-production.rb` erst `validate`, dann `submit`. Produktion
  „1.7.0 – Chat, Gewicht & Pause“, `RELEASE_LIFECYCLE_STATE_IN_REVIEW`;
  1.6.1 (Code 8) bleibt bis zur Freigabe live. „Veröffentlichungen –
  Übersicht“ zeigt Produktion, Einstufung und Datensicherheit in Prüfung;
  verwaltete Veröffentlichung ist aus. AAB-SHA-256
  `12ab394c09aca852bce4536ed79a32f04d23917ff013c852155324c6cb7df76a`.
- Neuerungen: `metadata/*/release_notes.txt` und `play-metadata/*/changelogs/9.txt`.
- Belege: `.local/release/update-20261205/apple/` (v170, `age-rating.rb`),
  `.local/release/update-20261205/android/` (`validate`/`submit.private.log`,
  `readback.rb`, `readback.txt`).

## Update 1.6.2 (iOS) und 1.6.1 (Android): Kacheln sortieren, AMRAP-Teilübungen

Stand 26. November 2026: **iOS 1.6.2 (38) ist live, Android 1.6.1 (Code 8) in Prüfung.**

- Inhalt (PR #27): Reihenfolge auf „Heute“ selbst sortieren (Challenges und
  Übungen, pro Gerät), 20-Min-AMRAP zählt in Klimmzüge, Liegestütze und
  Kniebeugen (ein Satz pro Runde), Feed bündelt die Runden pro Übung.
  Dazu PR #26 (Leg Curls, Release-Stand 1.6.0/1.6.1).
- **Backend:** `20261125120000_workout_parts.sql`,
  `20261125200000_workout_parts_rounds.sql` und
  `20261125210000_workout_parts_blocks.sql` eingespielt und registriert. Die
  Teilsätze entstehen per Trigger in der Datenbank, wirken also auch für alte
  App-Versionen. Nachtrag KW 48 (Bennys 20 Runden) ohne Pushes.
- **Apple 1.6.2 (38):** `tools/fastlane.sh ios release screenshots:false`
  (Build-Nummer automatisch 38), dann `submit-update-162.rb`
  `--select-build-only` und `--submit`, Release-Typ `AFTER_APPROVAL`.
  Eingereicht am `2026-11-25T21:10:58Z` (Submission
  `0f4fa015-2e19-4535-80cb-c24493642c0f`), Prüfung `COMPLETE`, Version
  `READY_FOR_SALE` (Readback 26.11.). Das Skript meldete danach
  `SUBMISSION_HELPER_FAILED` („not in submittable state“): ein zweiter
  Absende-Versuch auf die schon eingereichte Version, ohne Folgen.
  IPA-SHA-256 `7d3920f1eb823328de365d00df2df7a1f7b54a8117a8fdd27ab1b0b2d592d4b3`.
- **Google Play 1.6.1 (Code 8):** AAB mit `tools/android.sh --no-daemon
  bundleRelease` (Signatur aus `.local/release/android/signing.env`),
  `submit-production.rb` erst `validate`, dann `submit`. Produktion
  „1.6.1 – Kacheln sortieren & AMRAP-Teilübungen“,
  `RELEASE_LIFECYCLE_STATE_IN_REVIEW`; 1.6.0 (Code 7) bleibt bis zur
  Freigabe live. AAB-SHA-256
  `083e8032d3d0c7d05cb28df0be45de644a11f6d5ad617bc4dd409097c9f4a297`.
- Neuerungen: `metadata/*/release_notes.txt` und `play-metadata/*/changelogs/8.txt`.
- Prüfungen: `npm test` 355 bestanden, `check-store.cjs` iOS und Android
  bestanden, Signatur des AAB verifiziert.
- Belege: `.local/release/update-20261125/apple/` (v162),
  `.local/release/update-20261125/android/` (`validate`/`submit.private.log`,
  `readback.txt`).

## Update 1.6.1 (iOS) und 1.6.0 (Android): Leg Curls

Stand 18. November 2026, 21:18 Uhr MEZ: **beide Stores in Prüfung.**

- **Apple 1.6.1 (37):** Version und ReviewSubmission `WAITING_FOR_REVIEW`,
  eingereicht am `2026-11-18T20:16:40Z`, Submission-ID
  `6e720953-f308-4aab-9145-42b233d1dbf0`, ein Item. Release-Typ
  `AFTER_APPROVAL`. Neuerungen nennen nur die Leg Curls; Screenshots,
  Review-Notizen, Kontakt und Login per Readback bestätigt.
  IPA-SHA-256 `d1a2179e250fabd60d34f2540a50c4168ea6df04e06c2c5452064fe63edaf811`.
  Apple hatte 1.6.0 (36) schon freigegeben (Upload von 1.6.0 (37) lehnte
  Apple mit „previously approved version [1.6.0]“ ab), deshalb 1.6.1.
- **Google Play 1.6.0 (Code 7):** Produktion „1.6.0 – Übungen, Trailer &
  Leg Curls“ mit DE-/EN-Neuerungen (`changelogs/7.txt`), Lebenszyklus
  `RELEASE_LIFECYCLE_STATE_IN_REVIEW`, Commit am `2026-11-18T20:17:40Z`.
  Vorher Validate ohne Commit bestanden. Länder und Store-Texte nicht
  angefasst. AAB-SHA-256
  `c8ab0870b0550a46c06157c3f00732d709fdef9a980ab1f76f42fefea213a0fa`.
- **Backend:** `20261118090000_leg_curls.sql` eingespielt und registriert:
  „Leg Curls“ ist die 36. gewertete Standard-Übung (135 Synonyme), eigene
  „Leg Curls“ und „Beinbeuger“ (3 Wochen, 8 Sätze) hängen daran.
- Belege: `.local/release/update-20261117/apple/v161/`,
  `.local/release/update-20261117/android/` (`submit.private.log`,
  `readback.txt`).

## Update 1.6.0: Widget, 35 Standard-Übungen und Wochen-Trailer (nur Apple)

Stand 17. November 2026: **Apple 1.6.0 (36) ist zur Prüfung eingereicht.**
Am 18. November von Apple freigegeben (siehe 1.6.1 oben).
Version und ReviewSubmission `WAITING_FOR_REVIEW`, eingereicht am
`2026-11-17T21:16:17Z` (22:16 Uhr MEZ), Submission-ID
`5a1f149f-127e-4db8-8170-267ec4f62aae` mit genau einem Item (Version 1.6.0).
Release-Typ **`AFTER_APPROVAL`** wie bei 1.5.2: Die Version geht nach Apples
Freigabe automatisch live. Google Play ist für dieses Update nicht
angefasst; dort bleibt 1.5.2.

- Inhalt: alles seit 1.5.2 aus `main` (Merge von PR #25): Homescreen-Widget,
  „Alle Challenges“, „Neue Woche starten“, Rangliste nach Reps, Einladungen
  als ein Link, 35 Standard-Übungen mit Erklärung und Figur, Wochen-Trailer
  ab drei Challenges. Die TestFlight-Builds 32–35 von 1.6.0 wurden nie
  eingereicht.
- Backend: `20261117120000_exercise_catalog.sql` war vorher schon
  eingespielt und registriert. Alte App-Versionen funktionieren damit weiter
  (lange Übungsliste ohne Gruppen).
- Ablauf: `tools/fastlane.sh release screenshots:false` aus dem Worktree
  (Build-Nummer automatisch 36), danach `submit-update.rb` mit
  `--select-build-only` und `--submit`. Neuerungen (de-DE, en-GB),
  Review-Notizen, Kontakt und Login stimmen per Readback; je vier
  Screenshots sind unverändert von 1.5.2 übernommen.
- Prüfungen: `npm test` 349 bestanden (ein vorgesehener Skip),
  `check-store.cjs --platform=ios --ready` bestanden, Werbe-Gate geprüft
  (`ads_enabled` bleibt serverseitig aus).
- IPA `ios/App/build/fastlane/BennyJoni-1.6.0-36.ipa`, SHA-256
  `d446674afcfe99a245467c9305fc812527a20673000043f3d45c10fbedd6e619`,
  enthält `exercises.js`, `exercise-ui.js`, `trailer-model.js` und
  `sounds/trailer.wav`. Apple-Verarbeitung `VALID`.
- Belege: `.local/release/update-20261117/apple/` (`submit-result.json`,
  `submit-release-policy.json`, `fastlane-release.private.log`).

## Update 1.5.2: eigene Übungen, Workout-Häufigkeit und Arschkicks

Stand 29. Oktober 2026: Backend-Rollout und Einreichungen in beiden Stores
sind abgeschlossen. Die nativen Artefakte aus Quellstand
`94e8a8406d85c73705d57deebe4ec955680762b5` (`94e8a84`) sind gebaut und
geprüft: iOS **1.5.2 (31)** und Android **1.5.2 (Version Code 6)**.
Eine Freigabe oder Veröffentlichung ist noch nicht bestätigt.

- Eigene Übung eingeben und unten „Speichern“ legt diese Übung an und verwendet
  ihre ID. Eine zuvor ausgewählte Katalogübung wird dabei nicht mehr übernommen.
- „Bring Sally Up“ und AMRAP haben eine einstellbare Zahl gespeicherter
  Durchgänge pro Person und Woche. `target_runs` ist unabhängig von
  `target_reps` (bisherige Sekunden/Runden). Bestehende Ziele bleiben bei einem
  Durchgang. Wochenplan, Vorwochen-Vorlage, Fortschritt, Statistik, Rückblicke
  und alle Strafregeln beachten die neue Häufigkeit. Zusätzliche Durchgänge
  einer Person ersetzen keinen fehlenden Anteil eines Teammitglieds.
- Teilnehmerliste: „Arschkick“ sendet einen von drei festen lustigen Sprüchen
  in der Sprache des Empfängers. `profiles.kick_enabled` lässt sich unter
  Einstellungen → App → „Arschkicks empfangen“ ausschalten. Die allgemeinen
  Push-Einstellungen und Blocklisten werden ebenfalls berücksichtigt.
- Der Server prüft Anmeldung und aktive gemeinsame Challenge. Er erlaubt
  weltweit über alle gemeinsamen Challenges einen Kick pro Personenpaar und
  Berliner Kalendertag sowie höchstens drei empfangene Kicks am Tag. Ruhezeit
  ist 22–7 Uhr Berlin. Unklare Versandfehler belegen den Tagesplatz weiter,
  um doppelte Benachrichtigungen zu verhindern. Die Zustellung nutzt wie
  bestehende Pushes APNs/iOS; Android/Web haben noch keine Push-Zustellung.
- Finnisch und Schwedisch sind in beiden App-Artefakten enthalten,
  einschließlich Sprachauswahl, Standardübungen und nativer iOS-Rückfragen.
  Die Store-Listings bleiben auf Deutsch und Englisch.

### Bestätigter Store-Stand für 1.5.2

- **Apple 1.5.2 (31):** Build-Verarbeitung `VALID`; Version und
  ReviewSubmission `WAITING_FOR_REVIEW`. Eingereicht am
  `2026-10-28T21:25:21Z`, Submission-ID
  `fe58f77f-6768-4518-a262-6e38d07d4cbb`, mit genau einem Submission-Item.
  Release-Typ **`AFTER_APPROVAL`**: Veröffentlichung nach Apples Freigabe.
  Letzter lesender Readback am 29. Oktober um **00:23:47 Uhr CET/Stockholm**
  (`2026-10-28T23:23:47Z`) bestätigt diesen Zustand erneut.
  Belege: `.local/release/update-20261028/apple/submit-result.json` und
  `submit-readiness-20261028T232347Z.json` im selben Ordner.
- **Google Play 1.5.2 (Code 6):** Produktion erfolgreich zur Prüfung
  eingereicht. Der Commit erfolgte am **29. Oktober 2026 um 00:37:23 Uhr
  CET/Stockholm** (`2026-10-28T23:37:23Z`). Der offizielle lesende
  `releases.list`-Aufruf ohne Edit bestätigt Code 6 im Produktionstrack als
  **`RELEASE_LIFECYCLE_STATE_IN_REVIEW`**. Der vorherige Validate-Lauf war
  erfolgreich. Bundle-SHA-256, DE-/EN-Neuerungen, Länder
  `AT/CH/DE/FI/SE` und interner Entwurf 6 sind unverändert geprüft;
  es wurden keine Binärdateien oder Metadaten neu hochgeladen.
  Commit-Schutz `ERROR_IF_IN_REVIEW`, kein Abbruch einer laufenden Prüfung.
  Belege: `.local/release/update-20261028/android/fastlane-production-submit-20261028T233714Z-29683.json`
  und `fastlane-production-validate-20261028T233658Z-29533.json` im selben Ordner.

**Aufgelöste Google-Hürden:** Zuvor war nur der interne Entwurf gültig;
der Produktionsentwurf enthielt noch kein zugeordnetes Bundle und keine
Neuerungen. Das Servicekonto erhielt HTTP 403, native Eingaben waren
unzuverlässig und die Browser-Anmeldung stand aus. Der Nutzer hat danach
das Produktionsrecht für genau diese App gespeichert. Google ergänzte dabei
automatisch das abhängige App-Recht zur Verwaltung von Deeplinks; damit
sind acht statt sechs App-Rechte für genau eine App (`com.bennyjoni.terminator`)
hinterlegt. Der lesende Console-Abgleich bestätigt acht Rechte und einen
inaktiven Speichern-Button. Im Rollout wurden keine kontoweiten Rechte
geändert; ein vollständiger separater Readback aller kontoweiten Rechte
wurde nicht durchgeführt. Der bestehende Servicekonto-Zugang konnte
anschließend Validate und Submit ausführen. Diese Hürden sind abgeschlossen.
Berechtigungsbeleg: `.local/release/update-20261028/android/permissions-saved-app-scope.txt`.

### Produktiv angewendete Migrationen und Functions

Diese drei additiven Migrationen sind im Supabase-Projekt
`jczyyupxxqrdgbeifcwe` jeweils transaktional angewendet und in
`supabase_migrations.schema_migrations` registriert:

1. `supabase/migrations/20261028010000_teammate_kicks.sql`
2. `supabase/migrations/20261028210000_workout_target_runs.sql`
3. `supabase/migrations/20261028220000_workout_closure_client_guard.sql`

Der letzte Schritt schützt die lokal berechneten Wochenabschlüsse:
`week_closures.workout_targets_version` hat für vorhandene und alte Clients
Standardwert 1. Ein alter Client darf eine Woche mit `target_runs > 1`
nicht abschließen (`P0001`, `workout_update_required`). Beide Einfügepfade
des neuen Clients senden Version 2. Bestehende Abschlüsse bleiben erhalten.

Deployt und als `ACTIVE` zurückgelesen sind **`notify-set` Version 15**,
**`ranking-push` Version 9** und **`kick-teammate` Version 1**. Alle drei
verwenden wie vorgesehen `verify_jwt = false` und authentisieren im Handler.
Der Kick-Endpunkt prüft den Bearer-Token mit `auth.getUser`; seine
Reservierungs-/Zustell-RPCs sind nur für `service_role` ausführbar.
Die heruntergeladenen produktiven Quelldateien stimmen bytegenau mit dem
Deployment-Stand überein. Unauthentisierte POSTs werden mit 401 und
nicht unterstützte GETs mit 405 abgewiesen.

Die vorhandenen Secrets und übrigen Functions sind unverändert; insbesondere
bleibt `slack-agent` Version 5 erhalten. `daily-nudge` war produktiv nicht
vorhanden und wurde nicht neu eingeführt. Es wurden keine Cronjobs angelegt,
keine echten Mitteilungen versendet und keine Ranking-Jobs ausgeführt.
`ads_enabled = false`, Profil-RLS und die bestehenden Kick-RPC-Rechte sind
unverändert bestätigt. Belege:
`.local/release/update-20261028/backend/summary.json`, `source-equality.json`,
`safe-probes.json` und `closure-guard-summary.json`.

### Prüfungen und native Artefakte

Der integrierte Quellstand besteht **302 Tests**, ohne Fehler, mit einem
vorgesehenen Release-Skip. Darin bestehen alle **38 Push-Tests** einschließlich
finnischer/schwedischer Texte und der Erfüllung mehrerer Pflicht-Durchgänge.
Web-Build, native Synchronisierung und die drei Übersetzungsprüfungen sind
bestanden. Belege: `.local/release/update-20261028/integrated-tests.txt`
und `native-sync.txt`; die vorherige gezielte Funktions-QA liegt unter
`.local/qa/update-custom-workouts-kicks/`.

Die Kick- und Workout-Migrationen wurden zweimal mit 19 erfolgreichen
SQL-Prüfungen in isoliertem PostgreSQL 18.6/PGlite ausgeführt. Der
Abschluss-Guard besteht weitere 11 SQL-Prüfungen: alter Client bei einem
Durchgang erlaubt, bei drei Durchgängen abgewiesen, keine falsche Zeile
angelegt, Version 2 erlaubt sowie Trigger-Reihenfolge und Berechtigungen
geprüft. Echte parallele Datenbankverbindungen sind damit nicht geprüft.
Browser-QA bestätigt Custom-Speichern, Sally-Ziel 3 → Fortschritt 2/3,
Neustart mit erhaltenem Empfangs-Opt-out und lokalen Demo-Kick.

| Artefakt | SHA-256 |
|---|---|
| `ios/App/build/fastlane/BennyJoni-1.5.2-31.ipa` | `2fd1be37a0b5e72d83ea3f534ffa5d41fafcb111e0dca8735b4039fea8a0c449` |
| `.local/release/update-20261028/android/BennyJoni-1.5.2-6.aab` | `5c70640ae4ad993db24b9004a7a1d71ccf8c6da7c0813b8e4956f427f0f694dd` |
| `.local/release/update-20261028/android/BennyJoni-1.5.2-6.apk` | `e8ca42a84dbea9538b2ef2d74f4b5f8c15076a060dc7a3bb0a99cf01992fa14e` |

Die IPA enthält Build 31, `de/en/fi/sv` und alle vier nativen
Berechtigungstexte. Ihre Web-Dateien stimmen bytegenau mit dem Build überein.
Für Android sind Version Code 6, Paketname und Upload-Signatur bestätigt;
alle 93 gepackten Web-Dateien stimmen bytegenau mit `dist/` überein.
Belege: `.local/release/update-20261028/apple/artifact-verification.json`
und `.local/release/update-20261028/android/artifact-verification.json`.

## Ländererweiterung am 28. Oktober 2026

Die vor diesem Update veröffentlichte iOS-Version ist **1.5.1 (30)**.
Finnland und Schweden sind bei Apple zusätzlich verfügbar (abschließender
Readback: `AVAILABLE`); die getrennte Google-Play-Länderänderung wurde zur
Prüfung gesendet. Die zugehörigen Belege liegen unter
`.local/release/nordic-availability-20261028/`. Der bestätigte
Einreichungsstand von 1.5.2 steht oben. Der abschließende Google-Readback
bestätigt die fünf Produktionsländer `AT/CH/DE/FI/SE` unverändert.

## Historischer Launch-Stand vom 21. Oktober 2026

Die folgenden Angaben dokumentieren den damaligen Release 1.4.1 sowie
seine Prüf- und Gerätebelege. Sie sind keine aktuellen Statusangaben für
Version 1.5.2.

Stand 21. Oktober 2026: **Beide Stores sind zur Prüfung eingereicht.**
Google-Review läuft; keine Freigabe oder Veröffentlichung.
Der Ablauf für weitere Uploads steht in
[FASTLANE_STORES.md](FASTLANE_STORES.md).

### Bestätigter Store-Stand am 21. Oktober 2026

- Apple **1.4.1 (26)**: Verarbeitung `VALID`, Build 26 ausgewählt,
  Version und ReviewSubmission **`WAITING_FOR_REVIEW`**, Release-Typ
  **`MANUAL`**. Eingereicht am 21. Oktober 2026 um 18:15:25 CEST
  (`2026-10-21T16:15:25.406Z`), Submission-ID
  `04ba9efd-76a8-423d-911f-e3abc54178a7`.
  Beleg: `.local/release/apple/build26/submission-status.json`.
  Neue Review-Notizen, beide Sprachfassungen/URLs und Reviewkontakt/-login
  sind per API bestätigt; je vier Screenshots sind `COMPLETE`, ohne
  Verarbeitungsfehler oder Warnungen. Keine öffentliche Veröffentlichung.
- Google Play **1.4.1 (Version Code 2)**: AAB hochgeladen und interner
  Entwurf **1.4.1 – Werbefreier Start** gespeichert. Keine Verteilung an
  Tester. Produktion **2** ist mit DE-/EN-Neuerungen und DACH zur Prüfung
  gesendet: elf Änderungen, abschließender Bestätigungsdialog betätigt.
  Die Console zeigt „Änderungen, die überprüft werden“; Review läuft,
  die Console bestätigt „Deine Änderungen werden jetzt überprüft.“
  **Managed Publishing ist aktiviert und nach Neuladen bestätigt.** Damit
  bleibt auch Google nach Freigabe zurückgehalten; kein öffentlicher Release.
  Vorschau: null Fehler, zwei Warnungen (native Symbole/R8-Mapping).
  Beleg: `.local/qa/google-submission-vcode2-20261021/status.json`.

### Werbefreier Launch und geprüfte Artefakte vom 21. Oktober 2026

`public.app_release_settings.id = 1` steht produktiv auf
`ads_enabled = false`; die Migration ist angewendet und registriert.
Kein UMP-Dialog, kein Werbe-SDK-Start, keine Anzeigen oder Testanzeigen.
Start, Vordergrundwechsel und Online-Rückkehr lesen die Freigabe frisch;
Fehler/Offline bleiben aus. Später ohne weiteres App-Update aktivierbar,
erst nach Zahlungsprofil, Google-Freigabe und Werbe-QA. Ohne Zahlungsdaten
gibt es keine AdMob-Anzeigen und keinen Aufbau von Werbeguthaben.
Werbe-Datenangaben und `Contains ads` bleiben erhalten. Ausschalten
deinitialisiert kein zuvor gestartetes SDK. [Ablauf und Schalter](ADMOB.md)

| Artefakt | SHA-256 |
|---|---|
| `ios/App/build/fastlane/BennyJoni-1.4.1-26.ipa` | `0202bd05663c5ebbcd34473d3acd748072d563e1fc8706ffbb8fc1871e392b41` |
| `android/app/build/outputs/bundle/release/app-release.aab`, Code 2 | `4773dcdf4f60d254acf7fbc5caccc375ffbe5184b527b708417e74af319a38da` |
| `android/app/build/outputs/apk/debug/app-debug.apk`, Code 2 | `e33a219fa79f3d86904481f13d95c31e4b3b75cc91d3d1398ec02aaaf49ef81c` |

iOS Archive/Export und Android `assembleDebug`/`bundleRelease` sind bestanden.
Der Gate-Quellstand besteht 234 Tests und einen erwarteten Release-Skip;
beide produktiven ID-Prüfungen bestehen je 34 Tests. Beide strikten
Store-Bereitschaftschecks einschließlich Screenshots sind bestanden.

### Tatsächliche Geräte- und Werbetests vom 21. Oktober 2026

- Originales Android-Paket **Code 2**: authentisierter Kaltstart,
  Heute/Feed/Stats, Hintergrund/Vordergrund und Einstellungen bestanden.
  Null AdMob-/AdPrivacy-Aufrufe; keine FATAL-Exception, ANR oder ungefangenen
  JavaScript-Fehler. Nach den getrennten UMP-Tests ist das Originalpaket
  wiederhergestellt, APK-Hash exakt bestätigt und derselbe Smoke-Test erneut
  mit null Werbeaufrufen/Fehlern bestanden. Beleg:
  `.local/qa/android-final-vcode2-gate-off/restored/summary.json`.
- Android-Funktionstest im isolierten Wegwerfkonto bestanden: Satz 10
  anlegen, auf 15 ändern, Kaltstart zeigt weiterhin 15, Satz löschen;
  Feed und Stats zeigen danach null. Lokale Demo-Moderationskontrollen
  bestanden: Melden öffnet den E-Mail-Handler ohne Versand; Blockieren zeigt
  den richtigen Bestätigungsdialog und lässt sich abbrechen. Ein temporäres
  DNS-Problem nach Standortwechsel ist durch einen verlustfreien
  Emulatorneustart behoben. Nach ausdrücklicher Nutzerfreigabe wurde das
  eigene QA-Konto über den letzten App-Dialog gelöscht; die App zeigt
  anschließend den normalen Anmeldestart. Unabhängiger lesender
  Backend-Nachweis: Authuser, Profil, Mitgliedschaften, vorher gesicherte
  eigene Challenge, Sätze und Challenge-Wochenziele vollständig entfernt
  (alle geprüften Zähler null). Werbeschalter weiterhin aus. Beleg:
  `.local/qa/device-functional-20261021/android-deletion-readback-20261021T174841Z.private.json`.
  Keine Reviewfixture verändert und keine API-Ersatzlöschung.
- Echtes iPhone 11/iOS 26.2.1, getrenntes QA-Bundle: Review-Login,
  Heute, Feed/Scroll, Stats, Hintergrund/Vordergrund und Kaltstart bestanden
  (XCTest 61 Sekunden). Die 35-sekündige Kaltstartkonsole enthält 39 normale
  Preferences-/App-/Push-Berechtigungsaufrufe, null AdMob-/AdPrivacy-/UMP-/
  ATT-Methoden. Im eigenen Wegwerfkonto wurden Profil, eigene Challenge,
  Wochenziel und Satz mit fünf Wiederholungen tatsächlich per UI angelegt
  und im Backend lesend bestätigt. Der anschließende Funktionstest bestand
  ebenfalls (41,6 Sekunden): Satz von 5 auf 7 bearbeiten, Stats öffnen,
  Kaltstart mit weiterhin +7 im Feed, Satz über die bestätigte UI löschen
  und Stats erneut öffnen. Keine Authentifizierungs- oder Appfehler im
  erfolgreichen Fortsetzungstest. Datenschutz, Impressum und
  Nutzungsbedingungen wurden über die App in Safari mit den richtigen
  Überschriften geöffnet. Die Demo-Meldeauswahl ist visuell geprüft, ohne
  eine Meldung zu versenden; Blockieren auf iOS bleibt ungeprüft.
  Der erste reale Kontolöschversuch zeigte nach beiden Bestätigungen einen
  Fehleralert; der damalige Backend-Readback bestätigte unveränderte Daten.
  Die Ursache ist nicht gesichert. Nach genau einem gezielten Console-/
  Kaltstart-Repro bestand die erneute autorisierte UI-Löschung: beide
  Bestätigungen, anschließend Welcome/Login. Ein unabhängiger SELECT gegen
  die vorher gesicherte Fixture- und Challenge-ID bestätigt alle neun
  geprüften Zähler null: Authuser, Profil, Mitgliedschaften, eigene und
  konkrete Challenge, Sätze und Challenge-Wochenziele entfernt. Keine
  API-Ersatzlöschung, keine belegte Codekorrektur oder Netzwerkursache;
  der zwischenzeitliche Diagnoseaufruf wurde vollständig zurückgerollt.
  Der Werbeschalter bleibt aus. Beleg:
  `.local/qa/device-functional-20261021/ios-deletion-readback-20261021T180657Z.private.json`.
  System-Auto-Lock blieb unverändert; nur die getrennte QA-App hatte einen
  Wachhalteschalter und ist nach Testende beendet. Die Original-App blieb
  unberührt. Dies ist keine vollständige Abnahme der Store-IPA.
  Weitere Belege: `.local/qa/ios-device/status-summary.json`.

Beide neuen Wegwerfkonten sind damit über die App gelöscht und unabhängig
im Backend geprüft. Nach Abschluss aller UI-Eingaben sind nur ihre beiden
privaten Fixture-Passwörter genullt; IDs und Belegreferenzen bleiben mit
Dateimodus 0600 erhalten. Dauerhafte Review-, Fastlane- und SMTP-Zugänge
bleiben unverändert. Beide Store-Versionen bleiben in Prüfung mit
zurückgehaltener Veröffentlichung; für diesen Testabschluss wurde keine
Appquellen- oder Storeänderung vorgenommen.
- Separat geladene Google-Demo-Testbanner: `npa: true`, bestätigte
  Publisher-ID-Deaktivierung und Banner-Lifecycle bestanden; Heute/Overlay
  verbergen Banner, Abbruch/Rückkehr zeigen es wieder. Nur lokale QA-Kopie,
  kein Monetarisierungsnachweis.
- **EWR-Auswahl/Widerruf bleiben offen.** Auch mit Originalpaket-ID,
  produktiver AdMob-App-ID, offiziellem UMP-Testreset und Debug-EWR meldet
  UMP `NOT_REQUIRED`, ohne Formular. Die korrekte Zwei-App-Nachricht ist
  veröffentlicht; Ursache ungeklärt. Vor späterer Werbefreigabe klären.
  Belege: `.local/qa/ump-eea/gate-on-corrected/summary.json` und
  `.local/qa/ump-eea/same-package/summary.json`.

Die vier angepassten öffentlichen HTML-Seiten sind gezielt veröffentlicht:
Root-Pages-Commit `b9ba3c78f3314c7f85c226f53cb80b2706b9a357`, alle HTTP 200
und bytegleich geprüft. Beleg:
`.local/qa/ads-release-gate-20261021/pages-http-readback.json`.

Vom Repo-Root aus lokal prüfen:

```bash
npm ci
npm test
npm run build
node tools/check-store.cjs --platform=ios --screenshots
node tools/check-store.cjs --platform=android
```

Für echte Uploads muss der Bereitschaftscheck ohne offene Platzhalter
bestehen:

```bash
node tools/check-store.cjs --platform=ios --ready --screenshots
node tools/check-store.cjs --platform=android --ready --screenshots
```

Dann in `ios/App`:

```bash
bundle exec fastlane verify_auth
bundle exec fastlane beta
bundle exec fastlane store_metadata
```

`beta` erstellt einen TestFlight-Build und darf sichere Google-Testanzeigen
verwenden. `store_metadata` lädt die Texte und ausgewählten Screenshots in
die vorbereitete Store-Version. Ein kompletter App-Store-Build mit
Store-Unterlagen ist `bundle exec fastlane release`. Der Build setzt echte,
zusammenpassende AdMob-IDs voraus; diese sind für beide Plattformen eingesetzt
und geprüft. `screenshots:false` überspringt Bilder, `metadata_only:true`
überspringt den Build. Vor dem Upload werden lokale Rechts-/Support-Entwürfe
und Text-/Bilddateien geprüft.

Die iOS-Upload-Lanes lassen einen Entwurf zurück; `submit:true` ist gesperrt.
Bei Play ist die unten beschriebene API-Commit-Grenze zusätzlich zu beachten.
In App Store Connect den fertigen Build, Review-Zugang, Altersfreigabe,
Datenschutz, Länder und Preis prüfen und dort manuell einreichen. Auch die
Veröffentlichung nach einer Freigabe erfolgt manuell.

Für Play mit separatem Dienstkonto:

```bash
bundle exec fastlane android verify_auth
bundle exec fastlane android store_metadata
bundle exec fastlane android internal_draft aab:/absoluter/pfad/app-release.aab
```

In Play Console sind Datenschutz-URL, Werbung, isolierter Review-Zugang,
Zielgruppe 16–17/18+, Gesundheitsfunktionen, Kategorie/öffentlicher Kontakt
und Data safety mit allen zwölf Datentypen gespeichert; die UI hat „Saved“
bestätigt. Details stehen in
[STORE_PRIVACY_ANSWERS.md](STORE_PRIVACY_ANSWERS.md). IARC und beide
Play-Listings sind inzwischen ebenfalls vollständig gespeichert; alle elf
Einrichtungsschritte abgeschlossen, Listing „Bereit für Überprüfung“.
IARC: USK 12, ESRB Teen, PEGI Parental Guidance; Zielgruppe weiterhin 16+.
Icon, zwei lokalisierte Feature-Grafiken und acht echte Android-Screenshots
sind einschließlich KI-Kennzeichnung ihrer Avatare/Maskottchen hinterlegt.
Das neue AAB (1.4.1, Version Code 2, SHA-256 `4773dcdf…`) ist hochgeladen;
der interne Entwurf **1.4.1 – Werbefreier Start** ist gespeichert. Kein Rollout und keine Testerbenachrichtigung. Apples App Privacy
ist mit allen 15 Datentypen nach ausdrücklicher Nutzerzustimmung
veröffentlicht; der UI-Readback bestätigt 13 verknüpfte und zwei nicht
verknüpfte Datentypen, keine Tracking-Daten und die korrekte Datenschutz-URL.
Auch Altersfreigabe und Inhaltsrechte sind gespeichert: berechnet 13+,
manueller Override 16+ wegen der Nutzungsbedingungen, erforderliche Rechte
bestätigt, reguliertes Medizinprodukt Nein. Die kostenlosen Preise mit
Basisland Deutschland und die ausschließliche Verfügbarkeit in Deutschland,
Österreich und Schweiz sind zurückgelesen; alle drei Länder stehen auf
„Verfügbar bei App-Veröffentlichung“. Mac und Apple Vision bleiben nach
Neuladen ausgeschlossen. Der vorhandene Trader-Status bleibt unverändert;
eine neue DSA-Verifizierung ist nicht belegt. Version 1.4.1 mit Build 26 ist
zur Prüfung eingereicht (`WAITING_FOR_REVIEW`); die Veröffentlichung bleibt
manuell und ist nicht erfolgt.
Die aktualisierte Apple Developer Program License Agreement ist nach
ausdrücklicher kontoweiter Nutzerzustimmung akzeptiert. Neuladen bestätigt
Ausgabe 14. Oktober und Annahme 21. Oktober 2026; das Warnbanner ist entfernt.
Play-Produktionsländer: Deutschland, Österreich und Schweiz, bestätigt als
„Ausgerichtet (3)“. Produktionsversion 2 ist zur Prüfung gesendet;
Review läuft, Managed Publishing ist aktiviert. Keine Veröffentlichung.
Der separate API-Zugang im Cloudprojekt
`benny-joni-fastlane` ist eingerichtet, mit aktivierter API und auf diese App
begrenztem Servicekonto. `android verify_auth` war beim Einrichten mit dem
damaligen Code 1 erfolgreich. Der private JSON-Schlüssel bleibt im ignorierten lokalen
Release-Ordner. Nach ausdrücklicher Nutzerfreigabe ist das zusätzliche
Entwurfsrecht nur für diese App gespeichert: sechs Apprechte, keine neuen
kontoweiten Rechte. Die vollständige DE-/EN-Textvalidierung besteht jetzt.
Der folgende Speicherversuch ohne Bilder wurde beim Commit sicher
abgebrochen: Google lehnt `changesNotSentForReview` mit dem Hinweis auf
automatisches Senden zur Prüfung ab. `rescue_changes_not_sent_for_review:
false` bleibt unverändert. Es gab keinen erfolgreichen Metadaten-API-Commit.
Die längeren Titel wurden anschließend über
die Console als Entwurf gespeichert: **Benny & Joni: Fitness-Duell** (de)
und **Benny & Joni: Fitness Duel** (en). Neuladen und Sprachwechsel bestätigen
die Werte. Die spätere Produktionsversion 2 wurde getrennt über die Console
zur Prüfung gesendet; Review läuft.
Ein API-Commit kann sämtliche prüfbereiten Änderungen einschließlich der
Console-Änderungen zur Prüfung senden. Ein Draft-Release-Status ist keine
allgemeine Garantie für einen reinen Metadaten-Commit: Bei `store_metadata`
schreibt Supply keinen Track, daher greift `release_status: draft` dort
nicht als Schutz. Der unveränderte `rescue: false` verhindert den
automatischen Fallback. [Google: Commit und parallele Console-Änderungen](https://developers.google.com/android-publisher/concurrency-considerations)

Die nach dem AAB-Upload neu verlangte Werbe-ID-Erklärung ist gespeichert:
Ja, mit Analyse, Werbung/Marketing und Betrugsprävention/Sicherheit/Compliance.
Die UI bestätigte die Änderung; App-Inhalte zeigte danach **„Alles erledigt“**
ohne offene Deklarationen. Die spätere Produktion-2-Einreichung ist oben
bestätigt. Deren Vorschau zeigt keine Fehler und zwei Warnungen:
kein R8-Mapping bei `minifyEnabled=false` und fehlende native SDK-Debugsymbole.

JDK 21 und Android SDK sind auf diesem Mac eingerichtet. Die Debug-APK mit
Version 1.4.1 (Code 2, Ziel-API 36) wurde am 21. Oktober 2026 erfolgreich
gebaut und mit der lokalen Debug-Signatur geprüft. Anschließend wurden der
lokale Upload-Keystore und das signierte Release-Bundle
`android/app/build/outputs/bundle/release/app-release.aab` erstellt und geprüft.
Der Kaltstart und die Feed-Reproduktion mit Live-Updates und Abwärtswischen
im API-36-Emulator sind bestanden. Je vier echte Android-Screenshots für
Deutsch und Englisch sind exportiert und geprüft. Vor einer Einführung
fehlen das externe Schlüssel-Backup und der Abschluss der vollständigen
Funktionstests. Der originale Gate-false-Smoke ist bestanden. EWR-Dialogwahl/Widerruf und
Anzeigenauslieferung gehören zur späteren Werbeaktivierung. Artefakt-
Hashes und Details stehen in [ANDROID.md](ANDROID.md).
Gmail-SMTP ist gespeichert und bestätigt: `smtp.gmail.com:587`, Benutzer
und Absender `bennyundjoni@gmail.com`, Absendername `Benny & Joni`, Passwort
vorhanden, 30 Mails pro Stunde und 60 Sekunden Mindestabstand. Eine eigene
Testmail kam an; Recovery-Code-Verifikation und authentisierter Nutzerabruf
lieferten HTTP 200. Das temporäre Konto samt Profil und privaten Code-/
Passwortdateien wurde bereinigt; Review-Konten blieben unberührt.
Das Setzen eines neuen Passworts in der App und die Anmeldung damit sind
noch ungeprüft; siehe [SMTP.md](SMTP.md). Die konkrete Gmail-Nennung ist
in der öffentlichen Datenschutzerklärung ergänzt und bytegleich geprüft
(HTTP 200, Root-Pages-Commit `d783559a9531169b29341ef0070aea85c9cefc53`).
Die Hinweise zur serverseitig ausgeschalteten Werbung sind ebenfalls
öffentlich veröffentlicht und bytegleich geprüft (Root-Pages-Commit
`b9ba3c78f3314c7f85c226f53cb80b2706b9a357`). Die angepassten Apple-Review-
Notizen sind hochgeladen und vor Einreichung per API bestätigt.
Eventuell vorgeschriebene geschlossene Tests bleiben Kontoschritte. Der
bisherige Play-API-Speicherversuch wurde abgebrochen; darüber wurde keine
Review-Einreichung oder Veröffentlichung ausgelöst. Die Commit-Grenze oben gilt
auch für spätere Aufrufe der Play-Lanes.

Der Apple-API-Zugang ist eingerichtet, `verify_auth` erfolgreich. Die lokalen
Zugangsdaten bleiben in der ignorierten `.env`; die private `.p8` liegt mit
Rechten `0600` im ignorierten `.local/release/apple/`. Schlüsseldateien,
Dienstkonto-JSON und Upload-Keystore nicht versionieren und separat sichern.
Bei `FORBIDDEN.REQUIRED_AGREEMENTS_MISSING_OR_EXPIRED` muss der
Account Holder die offene Apple-Vereinbarung im Konto prüfen.

Die Work-Sperrmigration `20261021120000_disable_work_mode.sql` ist seit dem
21. Oktober 2026 produktiv angewendet und in der Migrationshistorie registriert.
Eine zuvor aktive Work-Flag wurde deaktiviert; Challenge, Kategorien und
Trainingssätze sind erhalten. Der Trigger verhindert erneutes Aktivieren
auch durch alte Clients.
