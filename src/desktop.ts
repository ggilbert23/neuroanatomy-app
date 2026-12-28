import { useEffect, useState } from 'react';

type InstallState = 'available' | 'installed' | 'unavailable';

/** The part of Claude's desktop app interface that this page uses. It exists only inside Claude. */
interface Desktop {
  install?: {
    state(): Promise<InstallState>;
    request(): Promise<InstallState | 'cancelled' | 'failed'>;
    open?(): Promise<string>;
  };
  app?: { dock: { setIcon(png: string): Promise<unknown> } };
}

declare global {
  interface Window {
    claude?: { use?(name: 'desktop'): Promise<Desktop | null> };
  }
}

export interface InstallButton {
  label: string;
  press(): void;
}

/** A button to install this page as a computer app, or to open that app. Null wherever neither is possible. */
export function useInstallButton(): InstallButton | null {
  const [desktop, setDesktop] = useState<Desktop | null>(null);
  const [state, setState] = useState<InstallState>('unavailable');

  useEffect(() => {
    if (!__MODELS_AS_JSON__) return;
    const connect = async () => {
      const found = (await window.claude?.use?.('desktop')) ?? null;
      setDesktop(found);
      if (found?.app) {
        const { default: icon } = await import('./app-icon.png?inline');
        await found.app.dock.setIcon(icon);
      }
      // An open app window has nothing left to install.
      if (found?.install) setState(await found.install.state());
    };
    connect().catch(console.error);
  }, []);

  const install = desktop?.install;
  if (!install) return null;
  if (state === 'available') {
    const press = () => {
      install
        .request()
        .then((answer) => {
          if (answer === 'installed' || answer === 'unavailable') setState(answer);
        })
        .catch(console.error);
    };
    return { label: 'Install as app', press };
  }
  if (state === 'installed' && install.open && !desktop.app) {
    return { label: 'Open the app', press: () => void install.open!().catch(console.error) };
  }
  return null;
}
