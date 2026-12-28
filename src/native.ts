import { db } from './store';

/** Von der Android-Hülle bereitgestellt, siehe MainActivity.java */
interface Bridge {
  save(name: string, data: string): void;
  android(): string;
  say(text: string, after: boolean): void;
}
declare global {
  interface Window {
    T1G?: Bridge;
    t1gBack?: () => boolean;
    t1gSaved?: (ok: boolean) => void;
  }
}

/** Neuere Browser bekommen weiche Übergänge und mehr Effekte, das Spiel selbst ist überall gleich. */
export const modern = 'startViewTransition' in document;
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
  if (ios) {
    // Downloads führen in Apps vom Home-Bildschirm in eine Vorschau ohne Zurück
    const file = new File([data], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return 'Sicherung übergeben.';
      } catch (e) {
        if ((e as Error).name === 'AbortError') return 'Die Sicherung wurde nicht gespeichert.';
      }
    }
  }
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return `${name} wurde an die Downloads übergeben.`;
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
