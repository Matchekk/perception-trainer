# Szenariokatalog: zwölf reguläre Spielsituationen

Stand: 14. August 2026

## Designbasis

Die Szenarien übertragen wiederkehrende Fußballprobleme in kurze Wahrnehmen-Handeln-Ketten. Sie kopieren keine Übung eins zu eins. Geometrie, Informationsfenster und Aktionen wurden so reduziert, dass eine einzelne taktische Entscheidung im First-Person-Training prüfbar bleibt.

Verwendete Primärquellen und offizielle Trainingsquellen:

- FIFA Training Centre, [Midfielders receiving on the half-turn](https://www.fifatrainingcentre.com/en/practice/talent-coach-programme/build-and-progress/passing-circuit-midfielders-receiving-on-the-half-turn.php): Schulterblick, Druckabstand, Rückpass oder Aufdrehen.
- FIFA Training Centre, [Developing central midfielders: Game-situations](https://www.fifatrainingcentre.com/en/practice/talent-coach-programme/position-specific-training/game-situations-developing-central-midfielders.php): freie Passlinien, erster Kontakt, Andribbeln und 2-gegen-1.
- FIFA Training Centre, [Playing out centrally](https://www.fifatrainingcentre.com/en/practice/elite-sessions/in-possession/playing-out-centrally.php): Deckungsschatten, Blindside-Läufe und diagonale Passwege.
- FIFA Training Centre, [Defending as a unit](https://www.fifatrainingcentre.com/en/practice/elite-sessions/out-of-possession/defending-as-a-unit.php): Pressen auf Ballflug und ersten Kontakt, Passwege schließen, Richtung des Pressings.
- FIFA Training Centre, [Defensive anticipation](https://www.fifatrainingcentre.com/en/practice/talent-coach-programme/press-and-regain/passing-circuit-defensive-anticipation.php): Timing beim Herausrücken, Beschleunigen und Abbremsen, Druck von hinten.
- FIFA Training Centre, [Combination play in the final third](https://www.fifatrainingcentre.com/en/practice/elite-sessions/in-possession/combination-play-in-the-final-third.php): dritter Spieler, Hinterlaufen, Unterlaufen und ausgelöste Anschlussbewegungen.
- Aksum et al., [Scanning activity of elite football players in 11 vs. 11 match play](https://pubmed.ncbi.nlm.nih.gov/34415909/): Ein Scan ist kurz; der Endpunkt enthält besonders viel Information.
- Jordet et al., [Scanning, contextual factors, and association with performance](https://pubmed.ncbi.nlm.nih.gov/33123039/): Scanverhalten hängt von Position, Druck und Folgeaktion ab; daraus folgt keine Garantie für Feldtransfer.

## Reguläre Trainingssituationen

### Scan & Receive

1. **Druck über die rechte Schulter** — rechten Gegner erfassen, nach links aufdrehen.
2. **Zentrum geschlossen** — beidseitigen Doppeldruck erkennen, direkt klatschen lassen.
3. **Gegner im linken Rücken** — linken Blindside-Druck erkennen, erster Kontakt nach rechts.

### Read the Play

4. **Körperstellung lesen** — offenen Passkörper und Außenlauf lesen, Linie halten.
5. **Zuspiel in die Seitenlinienfalle** — langsamen Pass und geschlossenen Empfänger als Pressingtrigger nutzen.
6. **Tiefenlauf hinter der Kette** — Hüftstellung und Blindside-Lauf erkennen, Tiefe statt Ballnähe sichern.

### Situation Memory

7. **Freien Spieler behalten** — diagonalen rechten Passweg über den Blickwechsel erhalten.
8. **Kreuzende Achter verfolgen** — Deckungsschatten nach Positionswechsel neu zuordnen.
9. **Hinterlaufen im rechten Korridor** — dritten Spieler trotz Einrücken des Flügels erinnern.

### Pressure Receive

10. **Baseline: Druck von rechts** — identische Fußballinformation ohne Matchdruck lösen.
11. **89:42 — nächste Aktion entscheidet** — dieselbe Schulterdruck-Regel bei kürzerem Zeitfenster.
12. **78:15 — Führung behaupten** — später Support links, moderater Matchdruck und klare Anschlussaktion.

## Technische Abnahme

- Jeder Modus enthält exakt drei reguläre `train`-Situationen.
- Reservierte `validation`, `test`- und `retention`-Varianten bleiben außerhalb normaler Sessions.
- Jede Situation wird gegen das gemeinsame Szenarioschema validiert und in die deterministische Engine kompiliert.
- Ein automatischer Golden-Flow durchläuft für jede reguläre Situation Briefing, Beobachtung, Scan/Okklusion, Entscheidung mit optimaler Aktion, Feedback und Abschluss.
- Ein Geometrie-Fingerprint verhindert zwölf inhaltlich identische Varianten mit bloß anderen IDs oder Seeds.
