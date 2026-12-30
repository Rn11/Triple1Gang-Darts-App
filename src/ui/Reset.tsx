import { useState } from 'preact/hooks';
import { isAdmin, nameOf, useDb } from '../store';
import { resetMatches } from '../sync';
import { Sheet } from './bits';

/** Eine Zörri-Wurst mit Soße und Piekser, selbst gezeichnet */
const Wurst = () => (
  <svg class="wurst" viewBox="0 0 200 110" role="img" aria-label="Eine Zörri-Wurst mit Soße">
    <ellipse cx="100" cy="82" rx="94" ry="22" fill="#d8cdb8" /><ellipse cx="100" cy="78" rx="80" ry="16" fill="#f3ead9" />
    <path d="M34 62Q100 92 166 56" fill="none" stroke="#7a3518" stroke-width="36" stroke-linecap="round" />
    <path d="M34 59Q100 89 166 53" fill="none" stroke="#b5562a" stroke-width="28" stroke-linecap="round" />
    <path d="M40 54Q54 72 70 62T100 68T130 60T160 48" fill="none" stroke="#d3261b" stroke-width="13" stroke-linecap="round" />
    <g fill="#f2b632"><circle cx="52" cy="60" r="2.5" /><circle cx="78" cy="65" r="2.5" /><circle cx="104" cy="66" r="2.5" /><circle cx="126" cy="62" r="2.5" /><circle cx="150" cy="53" r="2.5" /></g>
    <path d="M112 62L140 8" stroke="#e8c46a" stroke-width="4" stroke-linecap="round" />
  </svg>
);

/** Titel, Text und Knopf der Rückfragen. In der ersten und der letzten steht, was wirklich gelöscht wird. */
const STEPS: [title: string, text: string, yes: string][] = [
  ['Sind Sie sicher?', '', 'Ja'],
  ['Sind Sie wirklich sicher?', 'Das war gerade ein sehr schnelles Ja.', 'Ja, wirklich'],
  ['Sind Sie wirklich sicher, dass Sie sicher sind?', 'Sicher sein kann jeder. Sicher sein, dass man sicher ist, können nur Profis.', 'Ich bin sicher sicher'],
  ['Sind Sie sich sicher, dass Sie wirklich sicher sind?', 'Bitte lesen Sie die Frage noch einmal. Wir haben sie auch nicht verstanden.', 'Sicher ist sicher'],
  ['Dies ist eine der letzten Warnungen', 'Es folgen nur noch ein paar. Also mehrere. Viele.', 'Warnung ignorieren'],
  ['Noch eine Warnung der letzten Warnungen', 'Die vorherige letzte Warnung war leider nicht die letzte.', 'Auch ignorieren'],
  ['Denken Sie an die 180!', 'Die eine. Von damals. Niemand wird Ihnen mehr glauben.', 'Hat eh keiner gesehen'],
  ['Haben Sie Ihre Mitspieler gefragt?', 'Einer von ihnen führt gerade und wird das persönlich nehmen.', 'Genau deshalb'],
  ['Zörri-Wurst', 'Zörri für die Unterbrechung. Hier ist eine Wurst.', 'Danke für die Wurst'],
  ['Wo waren wir?', 'Ach ja. Sie wollten alles vernichten, was Ihnen lieb und teuer ist.', 'Stimmt, weiter'],
  ['Sind Sie ein Roboter?', 'Ein Mensch hätte längst aufgegeben.', 'Piep, bup'],
  ['Ihr Double-Out ist traurig', 'Es hat so selten geklappt, und jetzt soll es auch noch vergessen werden.', 'Tut mir leid, D16'],
  ['Allerletzte Warnung', 'Final. Endgültig. Version 2. Neu. Wirklich final.', 'Ja doch'],
  ['Warnung nach der allerletzten Warnung', 'Die Abteilung für letzte Warnungen bittet um Entschuldigung. Es gab noch Restbestände.', 'Weiter, bitte'],
  ['Schlechte Statistik ist auch Statistik', 'Vom Löschen wird der Average nicht besser. Vom Üben schon.', 'Üben ist keine Option'],
  ['Der Zeigefinger tut schon weh?', 'Bitte einmal ausschütteln. Einer kommt noch.', 'Ausgeschüttelt'],
  ['Game Shot! Jetzt aber wirklich', 'Ab hier ist Schluss mit lustig:', 'Ja, alle Matches löschen'],
];

export function ResetSection() {
  const { matches, group, places } = useDb();
  const [step, setStep] = useState<number>(); // offene Rückfrage
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const last = step === STEPS.length - 1;
  const count = matches.length === 1 ? 'Ein Match' : `Alle ${matches.length} Matches`;
  const reset = async () => {
    setErr('');
    setBusy(true);
    const e = await resetMatches();
    setBusy(false);
    if (e) return setErr(e);
    setStep(undefined);
    setMsg(group ? 'Alle Matches sind gelöscht. Die anderen Geräte übernehmen das, sobald sie mit Internet offen sind.' : 'Alle Matches sind gelöscht.');
  };
  return (
    <section><h2>Statistik zurücksetzen</h2>
      <p class="hint">Löscht alle Matches {group ? 'für die ganze Gruppe, also auf allen Geräten' : 'auf diesem Gerät'}. Profile und Trainings bleiben erhalten.{places.length > 1 && ` Betroffen ist nur die offene Gruppe „${nameOf()}“.`}</p>
      {!isAdmin() ? <p class="hint">In einer Gruppe geht das nur im Admin-Mode. Den schaltest du weiter oben bei eurer Gruppe ein.</p> : <div class="actions"><button class="danger" disabled={!matches.length} onClick={() => { setErr(''); setMsg(''); setStep(0); }}>Statistik zurücksetzen</button></div>}
      {msg ? <p role="status">{msg}</p> : !matches.length && <p class="hint">Es sind keine Matches gespeichert.</p>}
      {step !== undefined && <Sheet title={STEPS[step][0]} must={busy} onClose={() => setStep(undefined)}>
        <div class="stack" aria-live="polite">
          {STEPS[step][0] === 'Zörri-Wurst' && <Wurst />}
          {STEPS[step][1] && <p>{STEPS[step][1]}</p>}
          {(!step || last) && <>
            <p>{count} {matches.length === 1 ? 'wird' : 'werden'} {places.length > 1 && `aus „${nameOf()}“ `}{group ? <b>auf allen Geräten der Gruppe</b> : 'auf diesem Gerät'} gelöscht, auch angefangene Spiele. Damit sind auch Rekorde, Trophäen, Titel und Turnierergebnisse weg.</p>
            <p>Profile, Trainings, Turniere und Termine bleiben. Rückgängig machen geht nur mit einer Sicherung, die du vorher erstellt hast.</p>
          </>}
        </div>
        {err && <p class="error" role="alert">{err}</p>}
        <button class="danger" disabled={busy} onClick={() => (last ? void reset() : setStep(step + 1))}>{busy ? 'Gleicht ab und löscht …' : STEPS[step][2]}</button>
        <button class="quiet" disabled={busy} onClick={() => setStep(undefined)}>Abbrechen</button>
        <p class="hint">Rückfrage {step + 1} von {STEPS.length}</p>
      </Sheet>}
    </section>
  );
}
