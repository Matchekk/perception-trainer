# Validierungsplan

Stand: 14. August 2026  
Geltungsbereich: Trainingsengine, Telemetrie, In-App-Auswertung und spätere Feldvalidierung

## Ziel

Der Validierungsplan verhindert, dass Aufgabengewinne als Fußballtransfer missverstanden werden. Jede Wirksamkeitsaussage muss genau einer Ebene zugeordnet werden:

1. **Trainingseffekt:** Verbesserung in geübten Aufgaben;
2. **Near Transfer:** Verbesserung in unbekannten, strukturell verwandten App-Szenarien;
3. **Retention:** Erhalt eines Trainingseffekts oder Near Transfers nach einer trainingsfreien Frist;
4. **Far Transfer:** Verbesserung in unabhängig gemessener realer Fußballleistung.

Ein Release kann technisch erfolgreich sein, ohne eine Far-Transfer-Aussage zu erlauben.

## Vorab festzulegende Hypothesen

Für jede Studie werden Population, Intervention, Vergleich, primärer Endpunkt, Auswertungsmodell, Ausschlussregeln und Messzeitpunkte vor Datenzugriff registriert. Ein sinnvolles Hypothesenset für die erste produktspezifische Studie ist:

- **H1 Training:** Die Interventionsgruppe verbessert die Entscheidungsgenauigkeit in trainierten Varianten stärker als eine zeitlich gleich belastete Kontrollgruppe.
- **H2 Near Transfer:** Die Interventionsgruppe verbessert die Entscheidungsgenauigkeit in vollständig gesperrten Varianten verwandter Szenariofamilien stärker als die Kontrolle.
- **H3 Retention:** Ein vorab definierter Anteil des Near-Transfer-Effekts ist nach drei bis vier Wochen ohne Training noch messbar.
- **H4 Far Transfer:** In einer späteren, ausreichend gepowerten Studie verbessert die Interventionsgruppe ein einziges vorab definiertes, unabhängig codiertes Small-Sided-Game-Primärmaß stärker als die Kontrolle.

H4 ist **nicht** durch H1 bis H3 bewiesen.

## Validierungsleiter und Entscheidungstore

| Phase | Zweck | Primäre Evidenz | Freigabe danach |
| --- | --- | --- | --- |
| **0. Messsystem** | Zeitmessung, Szenenreproduzierbarkeit und Head-Pose-Signal prüfen | Replay-Tests, Geräteprofile, fehlende Daten, Test-Retest-Reliabilität | Interne Metriken verwendbar |
| **1. Training & Machbarkeit** | Nutzung, Dosis, Lernkurven, Sicherheit | Trainierte Varianten, Abbruchquote, Nebenwirkungen/Unwohlsein | Aussage nur über In-App-Training |
| **2. Near Transfer** | Auswendiglernen von Regel-Lernen trennen | gesperrte, unbekannte Varianten und Familien | Aussage über neue verwandte App-Szenarien |
| **3. Retention** | Dauerhaftigkeit prüfen | Wiederholung nach 1 und vorzugsweise 3–4 Wochen ohne Training | zeitlich begrenzte Retentionsaussage |
| **4. Far Transfer** | reale Fußballrelevanz prüfen | verblindet codierte Small-Sided Games oder validierte Feldtests | populations- und outcome-spezifische Transferaussage |
| **5. Replikation** | Robustheit und Generalisierbarkeit | unabhängiges Team/Leistungsniveau/Standort | vorsichtig breitere Aussage |

## Szenario-Splits ohne Informationsleck

Jedes Szenario gehört zu einer **Familie** mit einer taktischen Regel, nicht nur zu einer visuellen Szene. Beispiel: „Spieler erhält im linken Halbraum den Ball; Druck kommt von der blinden Schulter; eine sichere Rückpass- und eine progressive Drehoption existieren.“

Vor Studienbeginn werden unveränderliche Splits erzeugt:

```text
scenario family
├── train: wiederholt spielbare Varianten
├── validation: nur für Produktkalibrierung, nie für Nutzertraining
├── near-transfer test: bis zum Messzeitpunkt vollständig gesperrt
└── far-transfer mapping: externe, nicht in der App gezeigte Spielsituationen
```

Mindestregeln:

- Split auf **Familien- oder Regelmerkmalebene**, sofern die Near-Transfer-Frage über bloße Skin-Änderungen hinausgeht;
- Spiegelung, Trikotfarbe oder andere Texturen allein machen kein neues Testproblem;
- Testvarianten dürfen nicht in Tutorials, Demos, adaptiver Auswahl oder QA-Telemetrie eines Studienteilnehmers erscheinen;
- jede Variante erhält `scenarioId`, `familyId`, `split`, `schemaVersion`, `contentHash` und Zufalls-`seed`;
- ein automatischer Leakage-Check muss vor jeder Studie null Überschneidungen und null abgeleitete Duplikate bestätigen;
- Änderungen nach Split-Freeze erzeugen eine neue Version und dürfen nicht still in die laufende Studie einfließen.

## Metriken und Definitionen

### Entscheidungsqualität

**Decision Accuracy**

```text
korrekte Entscheidungen / auswertbare Versuche
```

Bei mehr als zwei Aktionsklassen zusätzlich klassenweise Sensitivität und macro-averaged balanced accuracy berichten. Fehlende Eingaben und technisch ungültige Versuche werden separat ausgewiesen, nicht automatisch als falsch oder richtig behandelt.

**Outcome Utility**

Mehrere vertretbare Fußballhandlungen erhalten vorab definierte Nutzenwerte. Rohhäufigkeiten jeder Aktion bleiben erhalten. Ein gewichteter Wert darf nur ergänzen und muss die Gewichte pro Szenario offenlegen.

**Decision Time**

```text
Zeitpunkt der ersten gültigen Handlungsabsicht − Zeitpunkt der Entscheidungsfreigabe
```

Der Freigabezeitpunkt ist ein Szenarioereignis, nicht pauschal Szenenstart. Primär werden Median und Verteilung berichtet; Mittelwert nur ergänzend. Reaktionszeiten korrekter und falscher Antworten werden getrennt, damit ein Speed-Accuracy-Trade-off sichtbar bleibt.

**Timeout Rate**

```text
Versuche ohne gültige Handlung im Fenster / auswertbare Versuche
```

### Scanning und Informationsaufnahme

Webcam-Messungen sind **Head-Pose-Schätzungen, kein Eye Tracking**.

**Scan Event**

Ein Scan gilt als erkannt, wenn Kopf-Yaw/Pitch einen szenario- und geräteabhängig kalibrierten Schwellenbereich verlässt, eine Mindestdauer erfüllt und das Tracking oberhalb einer Konfidenzschwelle liegt. Schwellen werden vor Analyse eingefroren.

**Relevant Scan Coverage**

```text
Σ Gewicht erreichter relevanter Informationszonen
──────────────────────────────────────────────
Σ Gewicht aller in diesem Versuch verfügbaren relevanten Zonen
```

„Erreicht“ bedeutet, dass die geschätzte Kopfpose die Zone mit Mindestverweildauer und ausreichender Konfidenz abdeckt. Gewichte stammen aus der Szenariodefinition, nicht aus dem späteren Nutzerergebnis.

**Scan Timing**

Zeitdifferenz zwischen Ende des letzten gültigen, informationsrelevanten Scans und einem definierten Ereignis wie Ballkontakt oder Entscheidungsfreigabe. Es wird die Verteilung berichtet. Ohne eigene Validierung gibt es kein universelles „optimales“ Zeitfenster.

**Scan Frequency**

Anzahl gültiger Scans pro auswertbarer Informationsphase bzw. pro Minute. Diese Metrik ist sekundär; höhere Frequenz ist nicht automatisch besser.

**Tracking Quality**

- Anteil Frames mit verwertbarer Pose;
- mediane/untere Quantile der Konfidenz;
- Kalibrierstatus und Drift;
- Kamera-FPS und Frame-Lücken;
- Anteil Versuche, deren Scanmetriken wegen Signalqualität nicht interpretierbar sind.

### Antizipation und Gedächtnis

**Prediction Accuracy** wird nur für vorab definierte, zum Occlusion-Zeitpunkt prinzipiell unterscheidbare Outcomes verwendet. Occlusion-Zeitpunkt und verfügbare Cues werden protokolliert.

**Situational Memory** wird vorzugsweise über die nächste fußballnahe Handlung gemessen. Falls ein expliziter Recall nötig ist, werden Objekt-/Zonen-Treffer, Fehlalarme und räumliche Abweichung getrennt berichtet.

### Druck und Ermüdung

Nur gepaarte Szenarien gleicher Regelklasse dürfen direkt verglichen werden.

**Pressure Accuracy Cost**

```text
Accuracy_baseline − Accuracy_pressure
```

Angabe in Prozentpunkten mit Unsicherheitsintervall. Positive Werte bedeuten Leistungsabfall.

**Pressure RT Cost**

```text
MedianRT_pressure − MedianRT_baseline
```

Zusätzlich Accuracy und Timeout Rate zeigen. Der Druckblock protokolliert einzeln: Zeitfenster, Versuchslimit, Score-/Konsequenzhinweis, Audio, Gegnergeschwindigkeit und Matchkontext.

**Fatigue Cost** wird analog als Differenz zwischen vorab definiertem frischen und ermüdeten Zustand geschätzt. Eine subjektive Ermüdungsskala und ein kurzer objektiver Vigilanzindikator sollen die Manipulation prüfen. Das Produkt darf aus bloßer Sitzungsdauer keine mentale Ermüdung ableiten.

### Lernen, Near Transfer und Retention

**Training Gain**

```text
Post_train − Pre_train
```

**Near-Transfer Gain**

```text
Post_unseen − Pre_unseen
```

Primär ist die Gruppen×Zeit-Differenz, nicht der Vorher-Nachher-Wert einer einzelnen Gruppe.

**Retention Change**

```text
Delayed_unseen − ImmediatePost_unseen
```

Zusätzlich Delayed minus Baseline berichten. Ein kleiner Retention Change kann ohne vorherigen Gewinn nicht als Erfolg gelten.

## Kein einzelner „Brain Score“

Das Nutzerprofil bleibt mehrdimensional:

- Scan Coverage und Timing;
- Antizipationsgenauigkeit;
- Situational Memory;
- Decision Accuracy und Decision Time;
- Pressure Accuracy/RT Cost;
- Fatigue Cost;
- Retention und Near Transfer.

Normierte 0–100-Anzeigen sind erst nach einer ausreichend großen, passenden Referenzstichprobe zulässig. Bis dahin werden verständliche Rohwerte, persönliche Veränderungen und Unsicherheit gezeigt. Keine Dimension wird als Intelligenz, Mentalität oder Talent bezeichnet.

## Adaptive Schwierigkeit validieren

Der Zielkorridor von **75–85 %** ist eine Produktheuristik, keine validierte Naturkonstante. Die Engine darf nur einen Faktor oder ein kontrolliertes Bündel je Anpassung verändern und muss jede Anpassung protokollieren.

Zu prüfen sind:

- Anteil interpretierbarer Versuche im Zielkorridor;
- Zeit bis zum stabilen Korridor;
- Oszillation der Schwierigkeit und Größe einzelner Sprünge;
- Speed-Accuracy-Trade-off;
- vergleichbare Belastung über Geräte, Positionen und Leistungsgruppen;
- ob Hilfen echte Informationsverarbeitung ermöglichen statt die richtige Antwort offenzulegen;
- ob Test- und Retentionsmessungen **ohne laufende Adaption** auf fixierten Schwierigkeitsstufen erfolgen.

Eine steigende adaptive Schwierigkeit ist ein Trainingssignal, aber kein Near-Transfer-Maß.

## Minimales Telemetrieprotokoll

Pro Versuch werden mindestens erfasst:

```text
participantPseudonym, sessionId, attemptId
scenarioId, familyId, split, schemaVersion, contentHash, seed
module, positionProfile, difficultyVector
phaseTimestamps, decisionOpenAt, actionAt, outcomeAt
action, correctness, utility, timeout
occlusionAt, relevantInformationIds
headPoseSamples or derivedScanEvents, trackingConfidence, calibrationId
pressureVector, fatigueCondition
deviceClass, inputType, viewport, refreshEstimate, droppedFrames
appVersion, engineVersion, metricVersion
technicalValidity, exclusionReason
```

Personenbezogene Identifikatoren werden getrennt gehalten. Rohvideo wird standardmäßig nicht gespeichert; falls es für eine explizite Forschungsvalidierung nötig ist, erfordert es eigene Einwilligung, Zweckbindung, Frist und Zugriffskontrolle.

## Messsystem vor Wirksamkeitsstudie

### Determinismus und Zeitbasis

- Gleicher Szenario-Hash und Seed müssen dieselbe Ereignisfolge erzeugen.
- Ereignisse nutzen eine monotone hochauflösende Zeitbasis.
- Eingabelatenz und visuelle Latenz werden für die wichtigsten Geräteklassen vermessen.
- Versuche mit Hintergrund-Tab, langen Frames oder verlorenem Kontext werden markiert.
- Replay-Tests rekonstruieren Entscheidung, Outcome und abgeleitete Metriken aus dem Eventlog.

### Head-Pose-Validierung

Vor Nutzung als Outcome wird die Webcam-Schätzung gegen ein geeignetes Referenzsystem oder manuell codierte, standardisierte Kopfbewegungen geprüft:

- Winkelabweichung und Bias je Richtung;
- Sensitivität/Spezifität für definierte Scanereignisse;
- Test-Retest-Reliabilität;
- Robustheit über Beleuchtung, Hauttöne, Brillen, Kamera-Position und Geräteklassen;
- Ausfallrate und mögliche systematische Gruppenunterschiede.

Bei unzureichender Qualität bleibt Head Tracking optional und darf keine Entscheidung als „falsch“ werten.

## Studiendesign

### Phase 1: Machbarkeit und Instrumentierung

- wiederholte Sessions mit kleinen heterogenen Stichproben;
- Fokus auf technische Validität, Komfort, Verständlichkeit, Dosis und Abbruch;
- keine Wirksamkeitswerbung aus Lernkurven;
- qualitative Debriefs nach Druckblöcken und Erfassung von Motion Sickness/Überforderung.

### Phase 2: Kontrollierte Near-Transfer-Studie

- randomisierte Zuweisung, wenn praktikabel;
- aktive Kontrollgruppe mit gleicher Sitzungszeit, Erwartungsmanagement und Kontakt;
- Baseline, Post und verzögertes Follow-up;
- gesperrte Testsets und automatischer Leakage-Bericht;
- Analysten nach Möglichkeit gegenüber Gruppenzuweisung verblindet;
- Nutzungsdosis und Protokolltreue erfassen.

### Phase 3: Far-Transfer-Feldstudie

- vorab standardisiertes 4v4/5v5/7v7-Format mit wiederholten Spielen, nicht nur einem kurzen Match;
- Video-Coder gegenüber Gruppe und Messzeitpunkt verblinden;
- ein primäres Feldoutcome festlegen, z. B. Anteil situationsangemessener Anschlussaktionen nach Ballannahme;
- sekundär: Scanereignisse vor Ballkontakt, Turnovers unter Druck, progressive Aktionen, Entscheidungszeit soweit reliabel codierbar;
- technische/fußballerische Leistung, Spielposition, Gegnerstärke und Ballbesitzkontext berücksichtigen;
- aktive Kontrolle und möglichst gleiche zusätzliche Trainingszeit;
- Inter-Rater-Reliabilität vor Entblindung berichten;
- keine Erfolgsaussage nur aufgrund eines signifikanten sekundären Outcomes.

## Statistischer Analyseplan

- Stichprobengröße durch simulationsbasierte Poweranalyse anhand des **primären** Outcomes und realistischer Cluster-/Wiederholungsstruktur bestimmen; nicht nach einer bequemen Teilnehmerzahl.
- Primäranalyse nach Intention-to-Treat; Per-Protocol ergänzend.
- Genauigkeit mit geeignetem binomialem/logistischem Mixed Model analysieren.
- Reaktionszeit bei typischer Rechtsschiefe transformieren oder mit passender Verteilung modellieren; nur technisch valide Versuche und vorab definierte Regeln verwenden.
- Random Effects mindestens für Person und Szenariofamilie erwägen; Team/Standort bei Multicenter-Daten berücksichtigen.
- Gruppen×Zeit-Kontrast mit Effektgröße und 95-%-Konfidenzintervall berichten.
- Vorab einen primären Endpunkt und Messzeitpunkt wählen; sekundäre Tests bei Bedarf für Multiplizität korrigieren.
- Fehlende Daten, Abbrüche, technische Ausschlüsse und Protokollabweichungen transparent als Flow berichten.
- Subgruppen wie Elite/Breitensport, Position oder Geschlecht nur vorab hypothesengeleitet oder klar explorativ analysieren.
- Nullbefunde nicht als Gleichheit interpretieren; für Gleichwertigkeit/Nicht-Unterlegenheit eigene Margen und Designs verwenden.

## Qualitäts- und Freigabekriterien

Numerische Schwellen werden vor der jeweiligen Studie eingefroren. Mindestens müssen folgende Gates erfüllt sein:

### Instrumentation Gate

- null Split-Leaks und reproduzierbare Szenen-Replays;
- bekannte technische Fehlerrate und dokumentierte Ausschlusslogik;
- Head-Pose-Metriken nur bei vorab akzeptabler Validität/Reliabilität;
- keine systematische Ergebnisverzerrung durch Geräteklasse ohne Korrektur oder Einschränkung.

### Training Gate

- vertretbare Abbruch- und Unwohlseinsraten;
- interpretierbare Dosis und Protokolltreue;
- beobachtete Verbesserungen dürfen nur als Trainingseffekt kommuniziert werden.

### Near-Transfer Gate

- vorab definierter Gruppen×Zeit-Effekt im primären gesperrten Outcome;
- Effektgröße mit Unsicherheit, nicht nur p-Wert;
- keine relevante Split-Kontamination;
- Replikation oder Retention, bevor starke Produktkommunikation erfolgt.

### Far-Transfer Gate

- kontrollierter Vorteil im vorab registrierten primären Feldoutcome;
- ausreichende Coder-Reliabilität und robuste Sensitivitätsanalysen;
- Aussage bleibt auf Population, Dosis, Modus und Outcome der Studie begrenzt.

## Ethik, Datenschutz und Sicherheit

- Bei Minderjährigen: informierte Einwilligung der Sorgeberechtigten und altersangemessene Zustimmung der Teilnehmenden.
- Druck ist graduell, freiwillig und abbrechbar; keine Beschämung, Glücksspielmechanik oder Charakterbewertung.
- Nach intensiven Druckblöcken folgt ein kurzes Debrief.
- Pausen- und Komfortoptionen müssen verfügbar sein; Unwohlsein und Kopfschmerzen werden erfasst.
- Webcam-Verarbeitung bevorzugt lokal; Datensparsamkeit, Löschfristen und Export/Löschung müssen verständlich sein.
- Das Produkt ist Trainingssoftware, keine medizinische Diagnostik und kein Ersatz für qualifiziertes Coaching.

## Reporting-Checkliste

Jeder Ergebnisbericht nennt:

- Studienregistrierung, Version und Abweichungen;
- Population, Rekrutierung und Stichprobenfluss;
- Trainings- und Kontrollbedingung einschließlich Dosis;
- exakte Szenario-Splits und Leakage-Prüfung;
- primäre/sekundäre Outcomes und Messzeitpunkte;
- Effektgrößen, Unsicherheitsintervalle und absolute Werte;
- technische Ausschlüsse und fehlende Daten;
- Retention sowie Training/Near/Far Transfer getrennt;
- Interessenkonflikte und Rolle des Produktteams;
- negative und uneindeutige Ergebnisse ebenso sichtbar wie positive.

## Verbindung zur Evidenzbasis

Die wissenschaftliche Begründung und die Grenzen der zugrunde liegenden Literatur stehen in [evidence.md](./evidence.md). Insbesondere motivieren die ausbleibenden MOT-Transfers die strikte Split- und Transferlogik, während Scanning-, Temporal-Occlusion-, VR-, BET- und Druckbefunde die zu prüfenden Module begründen – nicht deren Wirksamkeit vorwegnehmen.

