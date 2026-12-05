# Hinweise für die App-Prüfung

Anbieter sind Jonas Nolte und Benjamin Frey, beide unter Furtbachstraße 16A,
70178 Stuttgart, Deutschland. Support und Review-Ansprechpartner: Jonas Nolte,
`bennyundjoni@gmail.com`, `+491781479821`. Die Support-Adresse ist in der App
hinterlegt. Ein funktionierendes Review-Setup ist vorbereitet; Login und
Einladungscode sind ausschließlich privat konfiguriert.

Die englischen Notizen zwischen den Markierungen werden von Fastlane
übernommen. Der Einladungscode wird ausschließlich aus `REVIEW_CODE` in der
ignorierten `.env` eingesetzt. Die tatsächlichen Kontaktdaten und der echte
Login kommen aus `REVIEW_FIRST_NAME`, `REVIEW_LAST_NAME`, `REVIEW_EMAIL`,
`REVIEW_PHONE`, `REVIEW_USER` und `REVIEW_PASSWORD`.

Die kontrollierten Profile „Benny Demo“ und „Joni Demo“ gehören zu einer eigenen
Demo-Challenge mit aktuellen Wochenzielen, synthetischen Sätzen und Reaktionen.
Beide Logins wurden geprüft; die Profile haben normale Nutzerrechte und die
globale Ranglistenteilnahme ist deaktiviert. Die Challenge lässt zusätzliche
Prüfer per Einladung zu. Der zweite Zugang liegt geschützt unter
`.local/review/rival.env`; er gehört nicht in öffentliche Notizen. Ein Reservekonto
erleichtert spätere Prüfungen, falls Apple die Kontolöschung am ersten Konto
testet. Teile der schreibenden Gerätefunktionstests sind bestanden, weitere
Prüfungen bleiben offen; Details stehen in [RELEASE.md](RELEASE.md).
Für den Launch ist die Werbefunktion zentral ausgeschaltet; weder Werbung
noch UMP-Dialog sollen erscheinen. Die folgenden Notizen wurden am 28. Oktober 2026 für das Update mit
Finnisch/Schwedisch, eigenen Übungen, Workout-Häufigkeit und Arschkicks
überarbeitet. Den aktuellen Upload- und Einreichungsstand dokumentiert
[RELEASE.md](RELEASE.md); ältere Review-Angaben aus dem Launch gelten dafür
nicht als Bestätigung.

<!-- review-notes:start -->
Benny & Joni is a fitness challenge app. Friends agree on weekly goals, log sets and follow their group's progress in a private challenge feed. An app-wide leaderboard is optional.

LANGUAGE AND ACCESS
German, English, Finnish and Swedish are available under Settings > App > Language. Sign in with the production review account in App Review Information; it belongs to a prepared challenge with sample activity. The welcome screen's "Try the demo" uses local sample data without an account.

THIS UPDATE
1. Challenge chat: every challenge with at least two members has a text chat (chat button next to the avatar on Today). Only active members who joined via invitation can read or write; new members see messages from their join date. No direct messages, not reachable from the leaderboard. Long-press a message to copy, delete (own messages; the challenge creator can delete any message in the challenge), report it to support or block its author. Blocked authors' messages are collapsed and no chat notifications are exchanged. Each chat can be muted.
2. Weight (optional module per challenge): members can log their body weight once a day after explicit consent; values are visible only to members of challenges with the module enabled and can be deleted at any time.
3. Turn off a challenge just for yourself: Settings > Challenge > Turn off for me. It moves to the end and no longer appears on Today.

HOW TO REVIEW
1. Log a set, then review Feed and Stats.
2. Tap the chat button next to the avatar, send a message, then long-press a message to see copy, delete, report and block.
3. Settings > Participants: "Kick" sends a fixed, playful training reminder to another active member. The recipient can disable these under Settings > App > Receive kicks. Push delivery requires a registered iOS device and enabled notifications; Android does not yet receive pushes. Kicks respect block lists, one per sender/recipient per day, a maximum of three received per day, and quiet hours (22:00-07:00 Berlin time). In the local demo the action is simulated and sends nothing.
4. To test joining, register another account and enter invite code: [BITTE AUSFÜLLEN: Einladungscode].

LEADERBOARD, CHAT AND MODERATION
Leaderboard opt-in shows display name, photo and ranked results to other users; reversible in Settings. Feed entries, chat messages and leaderboard profiles can be reported or their author blocked. Settings contains the blocked list. Leaderboard reports enter a moderation queue; challenge and chat reports and general issues go to support, which reviews them within 24 hours and removes objectionable content. Terms (zero tolerance for objectionable content): https://noltejonas.github.io/Benny-Joni/nutzungsbedingungen.html

PENALTY POT AND ACCOUNT DELETION
The optional penalty pot records amounts privately agreed by a group. The app does not process, hold or transfer money, award cash prizes or offer in-app purchases. For deletion, open the avatar > Settings > Delete account and confirm. Please use a spare account so the supplied review login remains available.

ADS
The embedded AdMob feature remains centrally disabled. No ads, test ads, UMP consent dialog or advertising SDK initialization occur while the server switch is off. Startup and foreground checks fail closed. It may be enabled later after AdMob setup and Google's approval.
If enabled, only non-personalised banners appear in Feed and Stats after onboarding; no interstitial, rewarded or app-open ads. Google's UMP obtains consent where required. No ATT; no training, account or challenge data goes to AdMob. Ad disclosures remain because the feature can be enabled remotely.

OTHER
Email/password login; optional user-chosen profile photos. Legal/support pages open externally. Support: Jonas Nolte, bennyundjoni@gmail.com, +49 178 1479821.
<!-- review-notes:end -->

Die Notizen beschreiben den vorgesehenen Release mit produktiven AdMob-IDs
und ausgeschalteter serverseitiger Freigabe.
`check_ads_live!` prüft die tatsächlich eingetragenen IDs und verhindert einen
App-Store-Build mit Testanzeigen. Vor dem Einreichen müssen die Angaben zu
Werbung und SDK-Daten mit dem tatsächlich hochgeladenen Build übereinstimmen.
Die Metadaten-Lane reicht nicht automatisch ein. Einreichungen erfolgen
getrennt für den ausdrücklich freigegebenen Update-Build und werden in
[RELEASE.md](RELEASE.md) mit dem zurückgelesenen Store-Status bestätigt.
