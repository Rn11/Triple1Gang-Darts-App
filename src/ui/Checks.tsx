import { useState } from 'preact/hooks';
import { Check, Trash2 } from 'lucide-preact';
import type { Match } from '../engine/types';
import { accept, db, isAdmin, profile, remove, useDb, waiting, winnerOf } from '../store';
import { Avatar, go, stamp } from './bits';
import { describe } from './Game';

export const NOT_MAIN = 'Dieses Gerät ist kein Hauptgerät. Matches von hier zählen erst, wenn der Admin sie geprüft hat.';

/** Gerät, auf dem ein Match gespielt wurde */
function deviceOf(m: Match): string {
  if (m.wait === db.device.id) return 'dieses Gerät';
  const d = db.group?.devices?.[m.wait!];
  return [d?.own && profile(d.own).name, d?.name].filter(Boolean).join(', ') || 'ein unbekanntes Gerät';
}

export function CheckButtons({ list, onGone }: { list: Match[]; onGone?: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <div class="checkbtns">
      <button class="primary" onClick={() => accept(list)}><Check size={20} />Werten</button>
      <button class="danger" onClick={() => { if (!sure) return setSure(true); list.forEach((m) => remove('matches', m.id)); onGone?.(); }}><Trash2 size={20} />{sure ? 'Wirklich löschen?' : 'Ablehnen'}</button>
    </div>
  );
}

/** Matches von Geräten, die keine Hauptgeräte sind. Der Admin nimmt sie in die Wertung auf oder löscht sie. */
export function Checks() {
  useDb();
  const [sure, setSure] = useState(false);
  const list = isAdmin() ? waiting().sort((a, b) => b.done! - a.done!) : [];
  if (!list.length) return null;
  return (
    <section class="checks"><h2>Zu prüfen ({list.length})</h2>
      <p class="hint">Gespielt auf Geräten, die keine Hauptgeräte sind. „Werten“ nimmt ein Match in Verlauf und Statistik der Gruppe auf, „Ablehnen“ löscht es überall. Tippe auf ein Match, um es vorher anzusehen.</p>
      <ul class="rows">{list.slice(0, 20).map((m) => (
        <li key={m.id}><button onClick={() => go('game-' + m.id)}><Avatar id={winnerOf(m) ?? ''} /><span>{profile(winnerOf(m) ?? '').name} gewinnt{m.players.length > 1 && ` gegen ${m.players.filter((p) => p !== winnerOf(m)).map((p) => profile(p).name).join(', ')}`}
          <small>{stamp(m.done!)}, {describe(m)}</small><small>Gespielt auf: {deviceOf(m)}</small></span></button>
          <CheckButtons list={[m]} /></li>))}</ul>
      {list.length > 20 && <p class="hint">{list.length - 20} weitere folgen, sobald diese geprüft sind.</p>}
      {list.length > 1 && <button onClick={() => { if (!sure) return setSure(true); accept(list); setSure(false); }}>{sure ? `Wirklich alle ${list.length} werten?` : 'Alle werten'}</button>}
    </section>
  );
}
