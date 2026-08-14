import { ArrowUpRight, Clock3, FlaskConical, Layers3, LockKeyhole } from 'lucide-react';
import type { ModeId } from '../domain';
import { MODE_META } from '../domain';
import { scenariosForMode } from '../scenarios';

export function TrainingView({ onStart }: { onStart: (mode: ModeId) => void }) {
  return (
    <div className="page">
      <header className="page-heading compact-heading">
        <div><span className="eyebrow">TRAININGSBIBLIOTHEK</span><h1>Relevante Information.<br />Direkte Handlung.</h1><p>Jede Einheit bildet einen konkreten Moment des Spiels ab — nicht abstrakte Punkte auf einem Bildschirm.</p></div>
      </header>
      <div className="training-grid">
        {(Object.entries(MODE_META) as [ModeId, (typeof MODE_META)[ModeId]][]).map(([mode, meta], index) => (
          <article className={`training-card mode-${index + 1}`} key={mode}>
            <div className="training-card-top">
              <span className="module-number">0{index + 1}</span>
              <span className="module-tag">{meta.eyebrow}</span>
            </div>
            <div className="mini-pitch" aria-hidden="true">
              <span className="mini-line" />
              <span className="mini-player one" /><span className="mini-player two" /><span className="mini-player three" />
              <span className="mini-focus" />
            </div>
            <h2>{meta.title}</h2>
            <p>{meta.description}</p>
            <div className="training-facts"><span><Clock3 size={15} /> {meta.duration}</span><span><Layers3 size={15} /> {scenariosForMode(mode).filter((scenario) => scenario.split === 'train').length} Spielsituationen</span></div>
            <button className="secondary-button" onClick={() => onStart(mode)}>Training öffnen <ArrowUpRight size={17} /></button>
          </article>
        ))}
      </div>
      <article className="attention-lab">
        <div><FlaskConical size={22} /><span className="eyebrow">ATTENTION LAB · SPÄTER</span><h3>Aufmerksamkeit ergänzen, Fußballtransfer nicht behaupten.</h3><p>MOT und abstrakte Reaktionsaufgaben bleiben ein klar gekennzeichnetes Zusatzlabor — nie der Kern deines Trainings.</p></div>
        <span className="locked-chip"><LockKeyhole size={15} /> In Entwicklung</span>
      </article>
    </div>
  );
}
