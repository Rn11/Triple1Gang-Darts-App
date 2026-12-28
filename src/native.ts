import { HOUR, ics, type CalendarEvent } from './engine/plan';
import { db } from './store';

/** Von der Android-Hülle bereitgestellt, siehe MainActivity.java */
interface Bridge {
  save(name: string, data: string): void;
  android(): string;
  say(text: string, after: boolean): void;
  /** false, wenn keine Kalender-App da ist */
  calendar(title: string, begin: number, end: number, allDay: boolean): boolean;
}
declare global {
  interface Window {
    T1G?: Bridge;
    t1gBack?: () => boolean;
    t1gSaved?: (ok: boolean) => void;
  }
}

export const canVibrate = 'vibrate' in navigator && matchMedia('(pointer: coarse)').matches;
/** iPads melden sich als Mac, haben aber einen Touchscreen. */
export const ios = !window.T1G && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
/** Vom Home-Bildschirm gestartet. Nur dort sind die Daten unter iOS vor dem Aufräumen durch Safari sicher. */
export const installed = matchMedia('(display-mode: standalone)').matches;
export const buzz = () => {
  if (canVibrate && db.settings.vibrate) navigator.vibrate(12);
};

export function device(): string {
  const web = /Chrome\/(\d+)/.exec(navigator.userAgent)?.[1];
  const parts = [window.T1G && `Android ${window.T1G.android()}`, web && `${window.T1G ? 'WebView' : 'Chrome'} ${web}`].filter(Boolean);
  return parts.join(', ') || (ios ? `iPhone/iPad, ${installed ? 'vom Home-Bildschirm' : 'im Browser'}` : 'Browser');
}

/** Speichert im Browser als Download, unter Android über den Speichern-Dialog, unter iOS über das Teilen-Menü. Gibt eine Meldung zurück. */
export async function shareFile(name: string, data: string): Promise<string> {
  if (window.T1G) {
    const ok = await new Promise<boolean>((done) => {
      window.t1gSaved = done;
      window.T1G!.save(name, data);
    });
    return ok ? 'Sicherung gespeichert.' : 'Die Sicherung wurde nicht gespeichert.';
  }
  return { shared: 'Sicherung übergeben.', cancelled: 'Die Sicherung wurde nicht gespeichert.', saved: `${name} wurde an die Downloads übergeben.` }[await handOver(name, data, 'application/json')];
}

async function handOver(name: string, data: string, type: string): Promise<'shared' | 'cancelled' | 'saved'> {
  if (ios) {
    // Downloads führen in Apps vom Home-Bildschirm in eine Vorschau ohne Zurück
    const file = new File([data], name, { type });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return 'shared';
      } catch (e) {
        if ((e as Error).name === 'AbortError') return 'cancelled';
      }
    }
  }
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'saved';
}

/** Öffnet unter Android den Kalender mit ausgefülltem Termin, sonst gibt es eine Kalenderdatei. Gibt eine Meldung zurück. */
export async function addToCalendar(e: CalendarEvent): Promise<string> {
  if (window.T1G) {
    // Ganztägige Termine erwartet Android in UTC
    const d = new Date(e.at);
    const begin = e.allDay ? Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) : e.at;
    return window.T1G.calendar(e.title, begin, begin + (e.allDay ? 24 : 1) * HOUR, !!e.allDay) ? '' : 'Auf diesem Gerät ist keine Kalender-App installiert.';
  }
  const how = await handOver('darts-termin.ics', ics(e), 'text/calendar');
  return how === 'saved' ? 'Die Kalenderdatei liegt in den Downloads. Öffne sie, um den Termin zu übernehmen.' : '';
}

/** Android-Zurück: offenes Fenster schließen, sonst eine Seite zurück. false = App in den Hintergrund. */
export function setupNative(back: () => void) {
  if (!window.T1G) {
    if (location.protocol === 'https:') {
      try {
        navigator.serviceWorker.register('./sw.js').catch(() => undefined);
      } catch { /* in eingebetteten Vorschauen gesperrt */ }
    }
    return;
  }
  window.t1gBack = () => {
    const open = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].pop();
    if (open) open.dispatchEvent(new Event('cancel', { cancelable: true }));
    else if (/^#?(home)?$/.test(location.hash)) return false;
    else back();
    return true;
  };
}
