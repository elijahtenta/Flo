import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { createEngine } from '@/flow/engine';
import { WINDOWS, buildView, sizesFor } from '@/flow/view-model';

// Runs the live feeds for one coin for as long as the screen is mounted and hands back what to
// draw, refreshed about twice a second while trades arrive and once a second when quiet.
// Choosing another coin stops the feeds and starts new ones with nothing carried over.
// `coin` is one coin from the list, with its size steps; keep the same object while it is shown.
export function useOrderFlow(coin, winIndex, sizeIndex) {
  const engine = useMemo(() => createEngine(coin), [coin]);
  const [view, setView] = useState(() => buildView(engine.venues, Date.now(), WINDOWS[winIndex], sizesFor(coin)[sizeIndex], coin));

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
      setView(buildView(engine.venues, last, WINDOWS[winIndex], sizesFor(coin)[sizeIndex], coin));
    };
    compute();
    const id = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      const since = Date.now() - last;
      if (since >= 1000 || (since >= 400 && engine.takeDirty())) compute();
    }, 200);
    return () => clearInterval(id);
  }, [engine, coin, winIndex, sizeIndex]);

  // For the instant after a new coin is chosen, the stored view still belongs to the old one.
  // It is never shown under the new coin's name: an empty view of the new coin is drawn instead.
  // It is drawn on the same clock as the view it replaces (the end of that view's window).
  if (view.coin === coin.id) return view;
  return buildView(engine.venues, view.sum.to - 1000, WINDOWS[winIndex], sizesFor(coin)[sizeIndex], coin);
}
