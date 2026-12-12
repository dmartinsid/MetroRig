// The composition root: builds the audio node, the storage and the Session, then mounts the header and the screens on it
import { MetronomeNode } from './audio/MetronomeNode';
import { Session } from './app/session';
import { keepAwake } from './app/keepAwake';
import type { Dialogs, EnginePort, Preferences, ScreenLock } from './app/ports';
import { openDatabase, type Database } from './storage/database';
import { browserPreferences } from './storage/preferences';
import { mount as mountHeader } from './ui/header';
import { mount as mountEditor } from './ui/editor';
import { mount as mountStadium } from './ui/stadium';
import { mount as mountGrooves } from './ui/grooves';
import { mount as mountImprov } from './ui/improv';
import workletUrl from './audio/metronome-processor?worker&url';
import { ENGINE_WASM } from './domain/assets';

export interface BootDeps {
  engine?: EnginePort;
  database?: Database;
  prefs?: Preferences;
  dialogs?: Dialogs;
  wasmUrl?: string;
  workletUrl?: string;
  assetBase?: string;
  wakeLock?: ScreenLock | null;
}

export function bootApp(deps: BootDeps = {}): Session {
  const session = new Session({
    engine: deps.engine ?? new MetronomeNode(),
    database: deps.database ?? openDatabase(),
    prefs: deps.prefs ?? browserPreferences,
    dialogs: deps.dialogs ?? { confirm: message => confirm(message) },
    wasmUrl: deps.wasmUrl ?? ENGINE_WASM,
    workletUrl: deps.workletUrl ?? workletUrl,
    assetBase: import.meta.env.BASE_URL, // `/` on the dev server, `/MetroRig/` in the build
    ...(deps.assetBase === undefined ? {} : { assetBase: deps.assetBase }),
  });

  // The screen stays on while MetroRig sounds, where the browser has a Wake Lock API
  const lock = deps.wakeLock !== undefined
    ? deps.wakeLock
    : ('wakeLock' in navigator ? { request: () => navigator.wakeLock.request('screen') } : null);
  keepAwake(session, lock, {
    visible: () => document.visibilityState === 'visible',
    onVisible: listener => document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') listener();
    }),
  });

  mountHeader(session);
  mountEditor(session);
  mountStadium(session);
  mountGrooves(session);
  mountImprov(session);

  return session;
}

if (typeof document !== 'undefined' && document.getElementById('grid-container')) {
  bootApp();
}
