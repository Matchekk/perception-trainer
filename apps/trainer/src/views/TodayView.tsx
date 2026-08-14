import { ArrowRight, ChevronRight, Clock3, Eye, Focus, MoveRight, ShieldCheck, TimerReset } from 'lucide-react';
import type { ModeId, SessionRecord } from '../domain';
import { MODE_META } from '../domain';
import { buildAnalytics } from '../analytics';

interface TodayViewProps {
  sessions: readonly SessionRecord[];
  onStart: (mode: ModeId) => void;
  onOpenTraining: () => void;
}

export function TodayView({ sessions, onStart, onOpenTraining }: TodayViewProps) {
  const analytics = buildAnalytics(sessions);
  const attempts = analytics.attempts;
  const accuracy = analytics.summary.accuracy == null ? null : Math.round(analytics.summary.accuracy * 100);
  const medianDecision = analytics.summary.correctDecisionTimeMs.median == null ? null : Math.round(analytics.summary.correctDecisionTimeMs.median);
  const insight = attempts.length >= 3
    ? `Deine Entscheidungen waren zuletzt zu ${accuracy}% passend. Der nächste Hebel ist ein späterer Schulterblick.`
    : 'Nach deiner ersten Einheit zeigen wir dir, in welchen Situationen du den größten Hebel hast.';

  return (
    <div className="page today-page">
      <header className="page-heading">
        <div>
          <span className="eyebrow">{new Intl.DateTimeFormat('de-DE', { weekday: 'long' }).format(new Date()).toUpperCase()} · DEIN TRAINING</span>
          <h1>Trainiere den Moment<br />vor der Ballannahme.</h1>
          <p>Relevante Informationen früher sehen. Unter Druck klarer entscheiden.</p>
        </div>
        <div className="position-badge"><span>POSITION</span><strong>6 / 8 / 10</strong></div>
      </header>

      <section className="today-grid">
        <article className="session-hero">
          <div className="session-copy">
            <span className="eyebrow lime">HEUTIGE EINHEIT</span>
            <h2>Scan & Receive</h2>
            <p>Erkenne Druck über die Schulter und finde deine nächste Aktion, bevor der Ball ankommt.</p>
            <div className="session-meta">
              <span><Clock3 size={16} /> 6 Minuten</span>
              <span><Focus size={16} /> 3 Blöcke</span>
              <span><ShieldCheck size={16} /> Einstieg</span>
            </div>
            <div className="focus-callout">
              <Eye size={18} aria-hidden="true" />
              <div><span>HEUTIGER FOKUS</span><strong>Druck von rechts früh erkennen</strong></div>
            </div>
            <button className="primary-button large" onClick={() => onStart('scan-receive')}>
              Einheit starten <ArrowRight size={19} />
            </button>
          </div>
          <div className="tactical-preview" aria-label="Taktische Vorschau: Spieler im Zentrum, Gegner nähert sich von rechts">
            <div className="pitch-grid" />
            <span className="player-dot you" style={{ left: '48%', top: '63%' }}><i>DU</i></span>
            <span className="player-dot home" style={{ left: '23%', top: '41%' }}><i>8</i></span>
            <span className="player-dot home" style={{ left: '76%', top: '36%' }}><i>7</i></span>
            <span className="player-dot opponent" style={{ left: '68%', top: '61%' }}><i>6</i></span>
            <span className="player-dot ball" style={{ left: '49%', top: '88%' }} />
            <MoveRight className="pressure-arrow" size={72} strokeWidth={1.1} aria-hidden="true" />
            <span className="preview-caption">FIRST-PERSON · RECHTE SCHULTER</span>
          </div>
        </article>

        <aside className="insight-card">
          <div className="insight-icon"><TimerReset size={22} /></div>
          <span className="eyebrow">DEINE ERKENNTNIS</span>
          <h3>{insight}</h3>
          <p>{attempts.length ? `${attempts.length} gewertete Situationen · ${medianDecision ?? '—'} ms Median` : 'Noch keine gewerteten Situationen'}</p>
          <button className="text-button" onClick={onOpenTraining}>Alle Trainings ansehen <ChevronRight size={16} /></button>
        </aside>
      </section>

      <section className="section-block">
        <div className="section-heading">
          <div><span className="eyebrow">DEIN SYSTEM</span><h2>Vier Fähigkeiten. Eine Spielhandlung.</h2></div>
          <button className="text-button" onClick={onOpenTraining}>Trainingsbibliothek <ChevronRight size={16} /></button>
        </div>
        <div className="system-grid">
          {(Object.entries(MODE_META) as [ModeId, (typeof MODE_META)[ModeId]][]).map(([mode, meta], index) => (
            <button className="system-card" key={mode} onClick={() => onStart(mode)}>
              <span className="system-index">0{index + 1}</span>
              <span className="eyebrow">{meta.eyebrow}</span>
              <strong>{meta.title}</strong>
              <p>{meta.description}</p>
              <span className="system-foot">{meta.duration}<ChevronRight size={17} /></span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
