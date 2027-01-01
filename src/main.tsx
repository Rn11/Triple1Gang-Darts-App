import './polyfills';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './style.css';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { ChartColumn, ChevronRight, Dumbbell, FlaskConical, History, Play, Save, Settings, Trophy, Users } from 'lucide-preact';
import { device, installed, ios, setupNative } from './native';
import { quality } from './perf';
import { DEMO, startDemo } from './demo';
import { TEST, activeProfiles, db, gang, isAdmin, load, postpone, shownMatches, useDb, waiting } from './store';
import { startSync } from './sync';
import { Board } from './ui/Board';
import { back, go } from './ui/bits';
import { Effects } from './ui/effects';
import { groupName } from './ui/Group';
import { PlaceButton } from './ui/Places';
import { Game, standing } from './ui/Game';
import { Practice } from './ui/Practice';
import { Drill, Trainings } from './ui/Training';
import { Preview } from './ui/Preview';
import { Matches } from './ui/Matches';
import { Options } from './ui/Options';
import { Player } from './ui/Player';
import { Profiles } from './ui/Profiles';
import { RecordBook } from './ui/RecordBook';
import { Sizes } from './ui/Sizes';
import { Saved, openMatches } from './ui/Saved';
import { Setup } from './ui/Setup';
import { Planner } from './ui/Planner';
import { Compare } from './ui/Compare';
import { Statistics } from './ui/Stats';
import { EditTournament, NewTournament, TournamentPage, Tournaments } from './ui/Tournaments';

function Home() {
  const { matches, persistent, group, places } = useDb();
  const several = places.length > 1;
  const open = openMatches(shownMatches());
  const checks = isAdmin() ? waiting().length : 0;
  const wishes = group && isAdmin() ? activeProfiles().filter((p) => p.wish).length : 0;
  return (
    <div class={several ? 'home multi' : 'home'}>
      <div class="art" aria-hidden="true"><Board /></div>
      <div class="menu">
        <h1>TRIPLE {gang()} GANG<span>Darts App</span></h1>
        {several && <PlaceButton />}
        {group && ((group.name && !several) || isAdmin()) && <p class="hint">{[!several && groupName(group), isAdmin() && 'Admin-Mode an'].filter(Boolean).join(', ')}</p>}
        {!persistent && <p class="error" role="alert">Dieses Gerät erlaubt gerade kein Speichern. Matches gehen beim Schließen verloren.</p>}
        {ios && !installed && (
          <details class="install" open={!matches.length}>
            <summary>Als App installieren</summary>
            <ol>
              <li>In Safari auf „Teilen“ tippen, je nach Version erst auf die drei Punkte.</li>
              <li>„Zum Home-Bildschirm“ wählen und „Hinzufügen“ tippen.</li>
              <li>Ab jetzt immer über das neue Symbol starten.</li>
            </ol>
            <p class="hint">Dann läuft die App im Vollbild und ohne Internet. Installiere sie vor dem ersten Match: Was du hier im Browser spielst, wandert nicht mit und kann von Safari gelöscht werden.</p>
          </details>
        )}
        <nav>
          {open[0] && <button class="primary resume" onClick={() => go('game-' + open[0].id)}><span>Weiterspielen<small>{standing(open[0])}</small></span><ChevronRight /></button>}
          <button class={open[0] ? '' : 'primary'} onClick={() => go('play')}><Play />{open[0] ? 'Neues Spiel' : 'Spielen'}</button>
          {open.length > 1 && <button onClick={() => go('saved')}><Save />Gespeicherte Spiele ({open.length})</button>}
          {db.test && !db.test.done && <button onClick={() => go('game-' + TEST)}><FlaskConical />Testspiel fortsetzen</button>}
          <button onClick={() => go('training')}><Dumbbell />Training</button>
          <button onClick={() => go('tours')}><Trophy />Turniere</button>
          <button onClick={() => go('matches')}><History />{checks ? <span>Matches<small>{checks === 1 ? 'Ein Match wartet auf Prüfung' : `${checks} Matches warten auf Prüfung`}</small></span> : 'Matches'}</button>
          <button onClick={() => go('profiles')}><Users />{wishes ? <span>Spielerprofile<small>{wishes === 1 ? 'Ein Löschantrag wartet' : `${wishes} Löschanträge warten`}</small></span> : 'Spielerprofile'}</button>
          <button onClick={() => go('stats')}><ChartColumn />Statistiken</button>
          <button onClick={() => go('options')}><Settings />Optionen</button>
        </nav>
      </div>
    </div>
  );
}

function App() {
  const { ready, blocked } = useDb();
  const [hash, setHash] = useState(location.hash.slice(1));
  useEffect(() => {
    const show = () => { setHash(location.hash.slice(1)); scrollTo(0, 0); };
    // Weiche Seitenwechsel gibt es nur, wo der Browser sie kann
    const f = () => {
      if (quality.level < 2 || !('startViewTransition' in document) || matchMedia('(prefers-reduced-motion: reduce)').matches) return show();
      document.startViewTransition(() => { show(); return new Promise((ok) => setTimeout(ok, 20)); });
    };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  if (!ready) return blocked ? <div class="page"><main><p class="error" role="alert">Die App ist noch in einem anderen Fenster offen. Schließ es, dann geht es hier weiter.</p></main></div> : null;
  const [page, id] = hash.split('-');
  const view = {
    play: () => <Setup />, game: () => <Game key={id} id={id} />, profiles: () => <Profiles />, stats: () => <Statistics player={id} />,
    player: () => <Player id={id} />, saved: () => <Saved />, compare: () => <Compare />, matches: () => <Matches />, records: () => <RecordBook />,
    options: () => <Options />, tours: () => <Tournaments />, newtour: () => <NewTournament />, edittour: () => <EditTournament key={id} id={id} />, tour: () => <TournamentPage id={id} />, plan: () => <Planner id={id} />,
    training: () => <Trainings key={id} player={id} />, practice: () => <Practice key={id} player={id} />, drill: () => <Drill key={id} id={id} />, preview: () => <Preview />, sizes: () => <Sizes />, [DEMO]: () => <Game id={DEMO} />,
  }[page];
  return <>{view ? view() : <Home />}<Effects /></>;
}

{
  const t = document.createElement('div');
  t.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute';
  t.append(document.createElement('i'), document.createElement('i'));
  document.body.append(t);
  if (t.scrollHeight !== 1) document.documentElement.classList.add('nogap');
  t.remove();
}
addEventListener('pointerdown', postpone, true);
// In der Layout-Vorschau läuft die App in einem Rahmen mit Beispieldaten und fasst nichts Gespeichertes an
if (!startDemo()) {
  setupNative(back);
  void load().then(() => startSync(device()));
}
render(<App />, document.getElementById('app')!);
