import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { createEngine } from '@/flow/engine';
import { SIZES, WINDOWS, buildView } from '@/flow/view-model';

// Runs the live feeds for as long as the screen is mounted and hands back what to draw,
// refreshed about twice a second while trades arrive and once a second when quiet.
export function useOrderFlow(winIndex, sizeIndex) {
  const [engine] = useState(createEngine);
  const [view, setView] = useState(() => buildView(engine.venues, Date.now(), WINDOWS[winIndex], SIZES[sizeIndex]));

  useEffect(() => {
    engine.start();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') engine.wake();
    });
    return () => {
      sub.remove();
      engine.stop();
    };
  }, [engine]);

  useEffect(() => {
    let last = 0;
    const compute = () => {
      last = Date.now();
      engine.takeDirty();
      setView(buildView(engine.venues, last, WINDOWS[winIndex], SIZES[sizeIndex]));
    };
    compute();
    const id = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      const since = Date.now() - last;
      if (since >= 1000 || (since >= 400 && engine.takeDirty())) compute();
    }, 200);
    return () => clearInterval(id);
  }, [engine, winIndex, sizeIndex]);

  return view;
}
