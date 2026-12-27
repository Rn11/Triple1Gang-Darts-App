import { useState } from 'preact/hooks';
import { Trash2 } from 'lucide-preact';
import type { Match } from '../engine/types';
import { db, remove, useDb } from '../store';
import { Avatar, Page, day, go } from './bits';
import { describe, standing } from './Game';

/** Angefangene Matches, das zuletzt gespielte zuerst. */
export const openMatches = (all: Match[]) => all.filter((m) => !m.done).sort((a, b) => (b.last ?? b.at) - (a.last ?? a.at));

const when = (t: number) => `${day(t)}, ${new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`;

export function Saved() {
  const { matches, tours } = useDb();
  const [sure, setSure] = useState<string>();
  const list = openMatches(matches);
  return (
    <Page title="Gespeicherte Spiele">
      {!list.length ? <p class="empty">Kein Spiel offen. Ein angefangenes Match wird nach jedem Dart gespeichert und steht dann hier.</p>
        : <ul class="rows">{list.map((m) => (
          <li key={m.id}>
            <button onClick={() => go('game-' + m.id)}><Avatar id={m.players[0]} />
              <span>{standing(m)}<small>{describe(m)}{m.tour && `, Turnier ${tours.find((t) => t.id === m.tour!.id)?.name ?? ''}`}</small><small>Zuletzt gespielt {when(m.last ?? m.at)}</small></span></button>
            {sure === m.id ? <button class="danger" onClick={() => remove('matches', m.id)}>Wirklich löschen?</button>
              : <button class="icon" aria-label={`Spiel löschen: ${standing(m)}`} onClick={() => setSure(m.id)}><Trash2 size={20} /></button>}
          </li>))}</ul>}
      {!db.persistent && <p class="error" role="alert">Dieses Gerät erlaubt gerade kein Speichern. Offene Spiele gehen beim Schließen verloren.</p>}
    </Page>
  );
}
