import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/** Speichert im Browser als Download, in der Android-App über „Teilen“. Gibt eine Meldung zurück. */
export async function shareFile(name: string, data: string): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    try {
      const { uri } = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache, encoding: Encoding.UTF8 });
      await Share.share({ title: name, files: [uri] });
      return 'Sicherung erstellt.';
    } catch {
      return 'Die Sicherung wurde nicht geteilt.';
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

/** Android-Zurück: offenes Fenster schließen, sonst eine Seite zurück, im Menü beenden. */
export function setupNative(back: () => void) {
  if (!Capacitor.isNativePlatform()) {
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => undefined);
    return;
  }
  void App.addListener('backButton', () => {
    const open = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')].pop();
    if (open) open.dispatchEvent(new Event('cancel', { cancelable: true }));
    else if (/^#?(home)?$/.test(location.hash)) void App.minimizeApp();
    else back();
  });
}
