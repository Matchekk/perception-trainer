import { ArrowDownRight, ArrowUpRight, CalendarDays, CircleHelp, Gauge, Target } from 'lucide-react';
import type { SessionRecord } from '../domain';
import { buildAnalytics } from '../analytics';

export function DevelopmentView({ sessions }: { sessions: readonly SessionRecord[] }) {
  const { attempts, summary, profile } = buildAnalytics(sessions);
  const percent = (value: number | null) => value == null ? null : Math.round(value * 100);
  const metric = (value: number | null) => value == null ? null : Math.round(value);
  const accuracy = percent(summary.accuracy);
  const median = summary.correctDecisionTimeMs.median == null ? null : Math.round(summary.correctDecisionTimeMs.median);
  const scan = metric(profile.scanning.coverage.score);
  const dimensions = [
    ['Scanning', scan, 'Relevante Abdeckung'],
    ['Antizipation', metric(profile.anticipation.score), 'Passende Handlungen'],
    ['Situationsgedächtnis', metric(profile.situationMemory.score), 'Situativ richtige Aktionen'],
    ['Entscheidungsqualität', metric(profile.decisionQuality.score), 'Gewichtete Qualität'],
    ['Druckresistenz', metric(profile.pressureResilience.score), profile.pressureResilience.score == null ? 'Noch nicht genug gepaarte Daten' : 'Kosten gegen passende Baseline'],
  ] as const;

  return (
    <div className="page">
      <header className="page-heading compact-heading">
        <div><span className="eyebrow">ENTWICKLUNG</span><h1>Kein Brain Score.<br />Ein klares Spielprofil.</h1><p>Wir trennen Training, ungesehene Situationen und Behalten — damit Verbesserung mehr bedeutet als Auswendiglernen.</p></div>
        <span className="position-badge"><span>ZEITRAUM</span><strong>Gesamt</strong></span>
      </header>

      <section className="metric-strip">
        <article><span>ENTSCHEIDUNGSQUALITÄT</span><strong>{accuracy ?? '—'}{attempts.length ? '%' : ''}</strong><small>{attempts.length ? `${attempts.length} Situationen` : 'Noch keine Daten'}</small></article>
        <article><span>ENTSCHEIDUNGSZEIT</span><strong>{median ?? '—'}{median ? ' ms' : ''}</strong><small>Nur passende Aktionen</small></article>
        <article><span>SCAN-ABDECKUNG</span><strong>{scan ?? '—'}{scan != null ? '%' : ''}</strong><small>Kopfpose als Näherung</small></article>
        <article><span>UNGESEHENE SZENEN</span><strong>{metric(profile.transfer.score) ?? '—'}{profile.transfer.score != null ? '%' : ''}</strong><small>Near Transfer in der App</small></article>
      </section>

      <section className="development-grid">
        <article className="profile-panel">
          <div className="panel-heading"><div><span className="eyebrow">PERCEPTION PROFILE</span><h2>Deine Dimensionen</h2></div><Gauge size={22} /></div>
          <div className="dimension-list">
            {dimensions.map(([label, value, detail]) => (
              <div className="dimension-row" key={label}>
                <div><strong>{label}</strong><span>{detail}</span></div>
                <div className="dimension-value"><span className="dimension-track"><i style={{ width: `${value ?? 0}%` }} /></span><strong>{value ?? '—'}{value != null ? '%' : ''}</strong></div>
              </div>
            ))}
          </div>
        </article>
        <article className="evidence-panel">
          <div className="panel-heading"><div><span className="eyebrow">MESSQUALITÄT</span><h2>{attempts.length >= 24 ? 'Stabile Tendenz' : 'Profil im Aufbau'}</h2></div><CircleHelp size={21} /></div>
          <p>{attempts.length >= 24 ? 'Die Stichprobe reicht für eine belastbare Tendenz innerhalb dieser App.' : `Noch ${Math.max(0, 24 - attempts.length)} Situationen bis zur ersten stabilen Tendenz.`}</p>
          <div className="evidence-stack">
            <div><span>Trainingseffekt</span><strong>{attempts.length ? 'wird gemessen' : 'offen'}</strong><ArrowUpRight size={17} /></div>
            <div><span>Neue App-Situationen</span><strong>{profile.transfer.sampleSize ? 'erste Daten' : 'offen'}</strong><Target size={17} /></div>
            <div><span>Transfer aufs Feld</span><strong>nicht behauptet</strong><ArrowDownRight size={17} /></div>
          </div>
          <small><CalendarDays size={14} /> Retention-Tests werden nach Trainingspausen freigeschaltet.</small>
        </article>
      </section>
    </div>
  );
}
