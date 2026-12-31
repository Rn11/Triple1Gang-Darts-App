import { set, useDb } from '../store';
import { Seg, Toggle, go } from './bits';
import { Pad } from './Pad';
import { SizeSteppers } from './Sizes';

/** Einstellungen für Spielansicht und Eingabefeld. Stehen in den Optionen und in der Layout-Vorschau. */
export function LayoutOptions({ preview }: { preview?: boolean }) {
  const { settings: s } = useDb();
  return (
    <>
      <section><h2>Punkteanzeige</h2>
        <h3>Anordnung der Spieler</h3>
        <div class="widekeys"><Seg label="Anordnung der Spieler" value={s.arrange} options={[['auto', 'Automatisch'], ['grid', 'Blöcke'], ['two', 'Zweierreihen'], ['list', 'Untereinander']]} onChange={(arrange) => set({ arrange })} /></div>
        <p class="hint">{{ auto: 'Wählt die Aufteilung, bei der die Zahlen am größten werden.', grid: 'So viele Reihen wie Spalten, bei 9 Spielern also 3x3.', two: 'Immer zwei Spieler nebeneinander.', list: 'Ein Spieler je Zeile.' }[s.arrange]}</p>
        <h3>Aktuelle Aufnahme</h3>
        <Seg label="Aktuelle Aufnahme" value={s.turnAt} options={[['pad', 'Über der Eingabe'], ['tile', 'Beim Spieler'], ['both', 'An beiden Stellen']]} onChange={(turnAt) => set({ turnAt })} />
        {s.turnAt !== 'tile' && <Toggle label="Aufnahme stehen lassen" hint="Nach dem dritten Dart bleibt sie über der Eingabe zu sehen, bis der Nächste wirft. So lässt sie sich in Ruhe prüfen." value={s.keepTurn} onChange={(keepTurn) => set({ keepTurn })} />}
        <Toggle label="Vorige Aufnahme" hint="Die letzten drei Darts und ihre Punkte" value={s.showLast} onChange={(showLast) => set({ showLast })} />
        <Toggle label="Average im Leg" value={s.showAvg} onChange={(showAvg) => set({ showAvg })} />
        <Toggle label="Geworfene Darts im Leg" value={s.showDarts} onChange={(showDarts) => set({ showDarts })} />
        <p class="hint">Reicht der Platz nicht für alles, entfallen erst Average und Darts, dann die vorige Aufnahme. Cricket zeigt immer seine Tabelle.</p>
      </section>
      <section><h2>Größen</h2>
        {preview ? <SizeSteppers /> : <>
          <p class="hint">Rest, Aufnahme, Average und mehr einzeln größer oder kleiner machen, mit Vorschau für diesen Bildschirm.</p>
          <div class="actions"><button onClick={() => go('sizes')}>Größen einstellen</button></div>
        </>}
      </section>
      <section><h2>Eingabefeld</h2>
        <Seg label="Anordnung" value={s.pad} options={[['rows', 'Zahlenreihe'], ['ring', 'Wie die Scheibe'], ['board', 'Scheibe antippen']]} onChange={(pad) => set({ pad })} />
        {s.pad === 'rows' && <Seg label="Zahlen pro Reihe" value={s.perRow} options={[[5, '5 Zahlen pro Reihe'], [4, '4 Zahlen pro Reihe']]} onChange={(perRow) => set({ perRow: perRow as 4 | 5 })} />}
        {s.pad === 'ring' && <Toggle label="0, Spezial und Zurück unter die Zahlen" hint="Macht die Tasten in der Mitte größer" value={s.under} onChange={(under) => set({ under })} />}
        {!preview && <div class="padview" aria-hidden="true" inert><Pad layout={s.pad} under={s.under} perRow={s.perRow} onDart={() => undefined} onSpecial={() => undefined} onUndo={() => undefined} /></div>}
        <p class="hint">Mit Tastatur: D oder T, dann die Zahl und Enter. T, 0 und Enter trägt drei Fehlwürfe ein. Rücktaste nimmt zurück.</p>
      </section>
    </>
  );
}
