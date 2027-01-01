import { useState } from 'preact/hooks';
import { CalendarPlus, ChevronLeft, ChevronRight } from 'lucide-preact';
import { dayKey, dayStart, fixtureOf, freeDays, monthDays, sharedDays, type Fixture } from '../engine/plan';
import { buildTournament, type Game, type Tournament } from '../engine/tournament';
import { addToCalendar } from '../native';
import { profile, remove, resultsFor, save, saveFree, set, useDb } from '../store';
import { Avatar, Page, Seg, Sheet, day, stamp } from './bits';
import { ready } from './Tournaments';

const WEEK = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const weekday = (t: number) => WEEK[(new Date(t).getDay() + 6) % 7];
const long = (key: string) => `${weekday(dayStart(key))}, ${day(dayStart(key))}`;
const when = (t: number) => `${weekday(t)}, ${stamp(t)}`;
const names = (ids: string[]) => ids.map((p) => profile(p).name).join(', ');
const versus = (f: { players: string[] }) => f.players.map((p) => profile(p).name).join(' gegen ');

export function Planner({ id }: { id: string }) {
  const { tours, plans, settings } = useDb();
  const [mode, setMode] = useState<'free' | 'days'>('free');
  const [month, setMonth] = useState(() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [open, setOpen] = useState<Game>();
  const [msg, setMsg] = useState('');
  const t = tours.find((x) => x.id === id);
  if (!t) return <Page title="Terminplaner"><p class="empty">Dieses Turnier gibt es nicht mehr.</p></Page>;

  const today = dayKey(Date.now());
  const people = t.players.filter((p) => !t.open?.[p]);
  const me = settings.me && people.includes(settings.me) ? settings.me : undefined;
  const allowed = t.days ?? [];
  const free = new Map(people.map((p) => [p, freeDays(plans, p)]));
  const whoIsFree = (d: string) => people.filter((p) => free.get(p)!.includes(d));
  const flip = (list: string[], d: string) => (list.includes(d) ? list.filter((x) => x !== d) : [...list, d]).filter((x) => x >= today).sort();
  const tap = (d: string) => {
    if (mode === 'days') save('tours', { ...t, days: flip(allowed, d) });
    else if (me) saveFree(me, flip(free.get(me)!, d));
  };
  const turn = (by: number) => setMonth(({ y, m }) => { const d = new Date(y, m + by, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const now = new Date();
  const first = month.y === now.getFullYear() && month.m === now.getMonth();
  const calendar = async (e: Parameters<typeof addToCalendar>[0]) => setMsg(await addToCalendar(e));

  const upcoming = (allowed.length ? allowed : [...new Set([...free.values()].flat())].sort()).filter((d) => d >= today);
  const games = buildTournament(t, resultsFor(t)).games.filter((g) => ready(t, g) && !g.winner)
    .map((g) => ({ g, f: fixtureOf(plans, t.id, g.id, g.a!, g.b!) }))
    .sort((a, b) => (a.f?.at ?? Infinity) - (b.f?.at ?? Infinity) || 0);

  return (
    <Page title={`Termine: ${t.name}`}>
      <section>
        <Seg label="Kalender" value={mode} options={[['free', 'Freie Tage eintragen'], ['days', 'Spieltage festlegen']]} onChange={setMode} />
        {mode === 'free' ? <>
          <p class="hint">{me ? 'Tippe die Tage an, an denen du Zeit hast.' : 'Wähle zuerst, wer du bist.'} Deine freien Tage gelten für alle Turniere.</p>
          <div class="chips who" role="radiogroup" aria-label="Wer bist du?">
            {people.map((p) => <button key={p} role="radio" aria-checked={p === me} onClick={() => set({ me: p })}><Avatar id={p} size={28} />{profile(p).name}</button>)}
          </div>
        </> : <p class="hint">Hier legt die Turnierleitung fest, an welchen Tagen gespielt werden kann. Ohne Spieltage ist jeder Tag möglich.</p>}
        <div class="month">
          <button class="icon" aria-label="Vorheriger Monat" disabled={first} onClick={() => turn(-1)}><ChevronLeft /></button>
          <h2 aria-live="polite">{MONTHS[month.m]} {month.y}</h2>
          <button class="icon" aria-label="Nächster Monat" onClick={() => turn(1)}><ChevronRight /></button>
        </div>
        <div class="days">
          {WEEK.map((w) => <small key={w} aria-hidden="true">{w}</small>)}
          {monthDays(month.y, month.m).map((d, i) => {
            if (!d) return <i key={i} />;
            const n = whoIsFree(d).length;
            const on = mode === 'days' ? allowed.includes(d) : !!me && free.get(me)!.includes(d);
            const off = d < today || (mode === 'free' && (!me || (allowed.length > 0 && !allowed.includes(d) && !on)));
            return <button key={d} aria-pressed={on} disabled={off} class={allowed.includes(d) ? 'match' : ''}
              aria-label={`${long(d)}${allowed.includes(d) ? ', Spieltag' : ''}, ${n} frei`} onClick={() => tap(d)}>{Number(d.slice(8))}<small>{n > 0 && d >= today ? `${n} frei` : ''}</small></button>;
          })}
        </div>
      </section>
      <section><h2>{allowed.length ? 'Spieltage' : 'Freie Tage'}</h2>
        {!upcoming.length && <p class="hint">Noch hat niemand einen freien Tag eingetragen.</p>}
        <ul class="rows">{upcoming.map((d) => { const who = whoIsFree(d); return (
          <li key={d}><span>{long(d)}<small>{!who.length ? 'Noch niemand eingetragen' : who.length === people.length ? 'Alle haben Zeit' : `Zeit: ${names(who)}`}</small></span>
            <button class="icon" aria-label={`${long(d)} in den Kalender`} onClick={() => void calendar({ id: `${t.id}-${d}`, title: `Darts: ${t.name}`, at: dayStart(d), allDay: true })}><CalendarPlus /></button></li>); })}
        </ul>
        {msg && <p role="status">{msg}</p>}
      </section>
      <section><h2>Anstehende Matches</h2>
        {!games.length && <p class="hint">Gerade steht keine Paarung fest.</p>}
        <ul class="rows">{games.map(({ g, f }) => (
          <li key={g.id}><button onClick={() => { setMsg(''); setOpen(g); }}><span>{versus({ players: [g.a!, g.b!] })}
            <small>{g.title}. {!f ? 'Noch kein Termin' : f.ok ? when(f.at) : `${profile(f.by).name} schlägt ${when(f.at)} vor`}</small></span></button></li>))}
        </ul>
      </section>
      {open && <FixtureSheet key={open.id} t={t} g={open} me={me} onClose={() => setOpen(undefined)} />}
    </Page>
  );
}

function FixtureSheet({ t, g, me, onClose }: { t: Tournament; g: Game; me?: string; onClose: () => void }) {
  const { plans } = useDb();
  const pair = [g.a!, g.b!];
  const f = fixtureOf(plans, t.id, g.id, pair[0], pair[1]);
  const [who, setWho] = useState(me && pair.includes(me) ? me : pair[0]);
  const start = f ? new Date(f.at) : undefined;
  const [date, setDate] = useState(start ? dayKey(start.getTime()) : '');
  const [time, setTime] = useState(start ? `${String(start.getHours()).padStart(2, '0')}:${String(start.getMinutes()).padStart(2, '0')}` : '19:00');
  const [msg, setMsg] = useState('');
  const today = dayKey(Date.now());
  const shared = sharedDays(plans, pair, t.days, today);
  const [h, min] = time.split(':').map(Number);
  const at = date && time ? new Date(dayStart(date)).setHours(h, min) : NaN;
  const put = (x: Pick<Fixture, 'at' | 'by' | 'ok'>) => save('plans', { id: f?.id ?? `${t.id}-${g.id}`, tour: t.id, game: g.id, players: pair, ...x });
  const wrongDay = !!date && !!t.days?.length && !t.days.includes(date);
  return (
    <Sheet title={versus({ players: pair })} onClose={onClose}>
      {f && <p role="status"><b>{when(f.at)}</b><br />{f.ok ? 'Beide haben zugesagt.' : `Vorschlag von ${profile(f.by).name}, die Zusage fehlt noch.`}</p>}
      <div class="labelled"><span>Wer bist du?</span><Seg label="Wer bist du?" value={who} options={pair.map((p) => [p, profile(p).name])} onChange={setWho} /></div>
      {f && !f.ok && f.by !== who && <button class="primary" onClick={() => put({ at: f.at, by: f.by, ok: true })}>Zusagen</button>}
      {f && f.ok && <button onClick={async () => setMsg(await addToCalendar({ id: f.id, title: `Darts: ${versus(f)} (${t.name})`, at: f.at }))}><CalendarPlus size={20} />In den Kalender</button>}
      {msg && <p role="status">{msg}</p>}
      <h3>{f ? 'Anderen Termin vorschlagen' : 'Termin vorschlagen'}</h3>
      {shared.length ? <div class="chips dates">{shared.slice(0, 8).map((d) => <button key={d} aria-pressed={d === date} onClick={() => setDate(d)}>{long(d)}</button>)}</div>
        : <p class="hint">Noch kein gemeinsamer freier Tag{t.days?.length ? ' unter den Spieltagen' : ''}. Ihr könnt trotzdem einen Tag wählen.</p>}
      <label class="field"><span>Tag</span><input type="date" min={today} value={date} onInput={(e) => setDate(e.currentTarget.value)} /></label>
      <label class="field"><span>Uhrzeit</span><input type="time" value={time} onInput={(e) => setTime(e.currentTarget.value)} /></label>
      {wrongDay && <p class="error">Dieser Tag ist kein Spieltag.</p>}
      <button class={f ? '' : 'primary'} disabled={!(at > Date.now()) || (f?.at === at && f.by === who)} onClick={() => put({ at, by: who, ok: false })}>Als {profile(who).name} vorschlagen</button>
      {f && <button class="quiet danger" onClick={() => { remove('plans', f.id); setDate(''); }}>Termin entfernen</button>}
    </Sheet>
  );
}
