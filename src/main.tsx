import './polyfills';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './style.css';
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { ChartColumn, ChevronRight, Play, Settings, Trophy, Users } from 'lucide-preact';
import { modern, setupNative } from './native';
import { load, profile, useDb } from './store';
import { Board } from './ui/Board';
import { back, go } from './ui/bits';
import { Effects } from './ui/effects';
import { Game, describe } from './ui/Game';
import { Options } from './ui/Options';
import { Profiles } from './ui/Profiles';
import { Setup } from './ui/Setup';
import { Statistics } from './ui/Stats';
import { NewTournament, TournamentPage, Tournaments } from './ui/Tournaments';

function Home() {
  const { matches, persistent } = useDb();
  const open = matches.filter((m) => !m.done).sort((a, b) => b.at - a.at);
  return (
    <div class="home">
      <div class="art" aria-hidden="true"><Board /></div>
      <div class="menu">
        <h1>TRIPLE 1 GANG<span>Darts App</span></h1>
        {!persistent && <p class="error" role="alert">Dieses Gerät erlaubt gerade kein Speichern. Matches gehen beim Schließen verloren.</p>}
        <nav>
          <button class="primary" onClick={() => go('play')}><Play />Spielen</button>
          {open.slice(0, 3).map((m) => <button key={m.id} class="resume" onClick={() => go('game-' + m.id)}><span>Weiterspielen: {m.players.map((p) => profile(p).name).join(', ')}<small>{describe(m)}</small></span><ChevronRight /></button>)}
          <button onClick={() => go('tours')}><Trophy />Turniere</button>
          <button onClick={() => go('profiles')}><Users />Spielerprofile</button>
          <button onClick={() => go('stats')}><ChartColumn />Statistiken</button>
          <button onClick={() => go('options')}><Settings />Optionen</button>
        </nav>
      </div>
    </div>
  );
}

function App() {
  const { ready } = useDb();
  const [hash, setHash] = useState(location.hash.slice(1));
  useEffect(() => {
    const show = () => { setHash(location.hash.slice(1)); scrollTo(0, 0); };
    // Weiche Seitenwechsel gibt es nur, wo der Browser sie kann
    const f = () => {
      if (!modern || matchMedia('(prefers-reduced-motion: reduce)').matches) return show();
      document.startViewTransition(() => { show(); return new Promise((ok) => setTimeout(ok, 20)); });
    };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  if (!ready) return null;
  const [page, id] = hash.split('-');
  const view = {
    play: () => <Setup />, game: () => <Game key={id} id={id} />, profiles: () => <Profiles />, stats: () => <Statistics player={id} />,
    options: () => <Options />, tours: () => <Tournaments />, newtour: () => <NewTournament />, tour: () => <TournamentPage id={id} />,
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
setupNative(back);
void load();
render(<App />, document.getElementById('app')!);
