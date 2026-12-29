import { useCallback, useMemo, useState } from 'preact/hooks';
import { matchesFilter, type Filter } from '../engine/stats';
import { MODE_NAMES, OUT_NAMES, type Match, type Mode, type OutMode } from '../engine/types';

const parseDay = (s: string, plus = 0) => {
  if (!s) return;
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d + plus).getTime();
};

/** Filter für Statistik und Vergleich. `match` prüft ein Match, der Rest geht an <Filters>. */
export function useFilters() {
  const [f, setF] = useState<Filter>({});
  const [span, setSpan] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const range = useMemo(() => span === 'own' ? { from: parseDay(from), to: parseDay(to, 1) }
    : span === 'all' ? {} : { from: Date.now() - Number(span) * 864e5 }, [span, from, to]);
  const match = useCallback((m: Match) => matchesFilter(m, { ...f, ...range }), [f, range]);
  return { match, f, setF, span, setSpan, from, setFrom, to, setTo };
}

export function Filters({ f, setF, span, setSpan, from, setFrom, to, setTo }: Omit<ReturnType<typeof useFilters>, 'match'>) {
  return (
    <div class="filters">
      <label>Modus<select value={f.mode ?? ''} onChange={(e) => setF({ ...f, mode: (e.currentTarget.value || undefined) as Mode, out: undefined })}><option value="">Alle außer DartPG</option>{Object.entries(MODE_NAMES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
      {f.mode === 'x01' && <label>Check-out<select value={f.out ?? ''} onChange={(e) => setF({ ...f, out: (e.currentTarget.value || undefined) as OutMode })}><option value="">Alle</option>{Object.entries(OUT_NAMES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>}
      <label>Art<select value={f.tour ?? ''} onChange={(e) => setF({ ...f, tour: (e.currentTarget.value || undefined) as Filter['tour'] })}><option value="">Alle Spiele</option><option value="only">Nur Turniere</option><option value="none">Ohne Turniere</option></select></label>
      <label>Zeitraum<select value={span} onChange={(e) => setSpan(e.currentTarget.value)}><option value="all">Insgesamt</option><option value="7">7 Tage</option><option value="30">30 Tage</option><option value="365">1 Jahr</option><option value="own">Eigener</option></select></label>
      {span === 'own' && <><label>Von<input type="date" value={from} onChange={(e) => setFrom(e.currentTarget.value)} /></label><label>Bis<input type="date" value={to} onChange={(e) => setTo(e.currentTarget.value)} /></label></>}
    </div>
  );
}
