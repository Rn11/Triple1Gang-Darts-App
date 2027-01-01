import { useState } from 'preact/hooks';
import { dayKey, dayStart } from '../engine/plan';
import { isAdmin, ratedMatches, statsFrom, useDb } from '../store';
import { cutStats } from '../sync';
import { day } from './bits';

/** Ältere Matches zählen nicht zur Statistik, bleiben aber gespeichert. */
export function SinceSection() {
  const { matches, group } = useDb();
  const from = statsFrom();
  const [draft, setDraft] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const value = draft ?? (from ? dayKey(from) : '');
  const picked = value ? dayStart(value) : NaN;
  const apply = async (since?: number) => {
    setErr('');
    setBusy(true);
    setErr((await cutStats(since)) ?? '');
    setBusy(false);
    setDraft(undefined);
  };
  const done = matches.filter((m) => m.done && !m.wait).length;
  const out = done - ratedMatches().length;
  return (
    <section><h2>Ältere Matches ausschließen</h2>
      <p class="hint">Statistik, Vergleich, Rekorde, Titel und Meilensteine zählen dann erst ab dem gewählten Tag{group && ', auf allen Geräten der Gruppe'}. Gelöscht wird nichts: Die Matches bleiben im Verlauf, und du kannst das jederzeit ändern. Gewonnene Turniere zählen immer.</p>
      <p role="status">{from ? `Gezählt wird ab ${day(from)}. ${out === 1 ? 'Ein älteres Match ist' : `${out} ältere Matches sind`} ausgeschlossen, ${done - out} ${done - out === 1 ? 'zählt' : 'zählen'}.` : 'Zurzeit zählen alle Matches.'}</p>
      {!isAdmin() ? <p class="hint">In einer Gruppe ändert das nur der Admin. Den Admin-Mode schaltest du weiter oben bei eurer Gruppe ein.</p> : <div class="actions">
        <label class="field"><span>Zählen ab</span><input type="date" value={value} onInput={(e) => setDraft(e.currentTarget.value)} /></label>
        <button disabled={busy || !(picked > 0) || picked === from} onClick={() => void apply(picked)}>{picked > 0 ? `Ab ${day(picked)} zählen` : 'Tag wählen'}</button>
        <button disabled={busy} onClick={() => setDraft(dayKey(Date.now()))}>Heute auswählen</button>
        {!!from && <button disabled={busy} onClick={() => void apply()}>Wieder alle Matches zählen</button>}
      </div>}
      {err && <p class="error" role="alert">{err}</p>}
    </section>
  );
}
/** Hinweis über Zahlen, damit niemand fehlende Matches sucht */
export const sinceHint = () => { const from = statsFrom(); return from ? <p class="hint">Gezählt wird ab {day(from)}, ältere Matches sind in den Optionen ausgeschlossen.</p> : null; };
