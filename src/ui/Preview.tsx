import { useEffect, useRef, useState } from 'preact/hooks';
import { DEMO, type DemoSetup } from '../demo';
import { MODE_NAMES, type Mode } from '../engine/types';
import { useDb } from '../store';
import { Page, Seg, Stepper, Toggle } from './bits';
import { LayoutOptions } from './Layout';

/** Bildschirme in CSS-Pixeln, die kurze Seite zuerst */
const SCREENS: [name: string, short: number, long: number][] = [
  ['Kleines Handy', 360, 640], ['Handy', 412, 892], ['Tablet 7 Zoll', 600, 960], ['Tablet 10 Zoll', 800, 1280], ['iPad', 768, 1024], ['Laptop', 768, 1366], ['Fernseher', 1080, 1920],
];
const WIDE = 5; // ab hier immer Querformat

/** Zeigt die echte Spielansicht mit Beispieldaten in der Größe anderer Geräte. Nur im Browser, siehe demo.ts */
export function Preview() {
  const { settings: s } = useDb();
  const frame = useRef<HTMLIFrameElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [screen, setScreen] = useState('3');
  const [wide, setWide] = useState(false);
  const [players, setPlayers] = useState(4);
  const [mode, setMode] = useState<Mode>('x01');
  const [sets, setSets] = useState(false);
  const [own, setOwn] = useState({ w: innerWidth, h: innerHeight });
  const [room, setRoom] = useState(0);
  const custom = screen === 'own';
  const [, short, long] = SCREENS[custom ? 0 : Number(screen)];
  const flat = wide || Number(screen) >= WIDE;
  const [w, h] = custom ? [own.w, own.h] : flat ? [long, short] : [short, long];
  const scale = Math.min(1, room / w, (innerHeight * 0.82) / h);

  const { pad, under, perRow, arrange, turnAt, keepTurn, size, showLast, showAvg, showDarts } = s;
  const demo: DemoSetup = { players: Math.max(players, mode === 'killer' || mode === 'dartpg' ? 2 : 1), mode, sets, layout: { pad, under, perRow, arrange, turnAt, keepTurn, size, showLast, showAvg, showDarts } };
  const send = () => frame.current?.contentWindow?.postMessage({ demo }, '*');
  const latest = useRef(send);
  latest.current = send;
  useEffect(() => {
    const ready = (e: MessageEvent) => { if (e.source === frame.current?.contentWindow && e.data === 'demo-ready') latest.current(); };
    const measure = () => setRoom(box.current?.clientWidth ?? 0);
    measure();
    addEventListener('message', ready);
    addEventListener('resize', measure);
    return () => { removeEventListener('message', ready); removeEventListener('resize', measure); };
  }, []);
  useEffect(send, [JSON.stringify(demo)]);
  const measureField = (k: 'w' | 'h', text: string) => (
    <label class="field"><span>{text}</span><input inputMode="numeric" value={own[k]} onChange={(e) => setOwn({ ...own, [k]: Math.min(4000, Math.max(240, Math.round(Number(e.currentTarget.value)) || 600)) })} /></label>
  );

  return (
    <Page title="Layout-Vorschau" broad>
      <div class="preview">
        <div class="stagebox" ref={box}>
          <div class="screen" style={{ width: `${w * scale}px`, height: `${h * scale}px` }}>
            <iframe ref={frame} src={'#' + DEMO} title="Vorschau der Spielansicht" style={{ width: `${w}px`, height: `${h}px`, transform: `scale(${scale})` }} />
          </div>
          <p class="hint">{w} x {h} Pixel{scale < 1 && `, verkleinert auf ${Math.round(scale * 100)} %`}. Die Tasten funktionieren, gezählt wird nichts.</p>
        </div>
        <div class="controls">
          <section><h2>Bildschirm</h2>
            <label class="field"><span>Gerät</span><select value={screen} onChange={(e) => setScreen(e.currentTarget.value)}>
              {SCREENS.map(([name, a, b], i) => <option key={name} value={i}>{name} ({i < WIDE ? `${a} x ${b}` : `${b} x ${a}`})</option>)}<option value="own">Eigene Maße</option></select></label>
            {custom ? <>{measureField('w', 'Breite')}{measureField('h', 'Höhe')}</> : Number(screen) < WIDE && <Seg label="Ausrichtung" value={flat ? 'quer' : 'hoch'} options={[['hoch', 'Hochformat'], ['quer', 'Querformat']]} onChange={(x) => setWide(x === 'quer')} />}
            <Stepper label="Spieler" value={players} min={1} max={16} onChange={setPlayers} />
            <label class="field"><span>Modus</span><select value={mode} onChange={(e) => setMode(e.currentTarget.value as Mode)}>{(Object.entries(MODE_NAMES)).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
            <Toggle label="Mit Sätzen und Legs" value={sets} onChange={setSets} />
          </section>
          <p class="hint">Änderungen ab hier gelten sofort für die App auf diesem Gerät.</p>
          <LayoutOptions preview />
        </div>
      </div>
    </Page>
  );
}
