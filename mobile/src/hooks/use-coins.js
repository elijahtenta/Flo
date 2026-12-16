import { useEffect, useState } from 'react';

import FC from '@/flow/flow-core';
import { loadJson, saveJson } from '@/utils/settings';

const KEY = 'flo-coins';

async function getJson(url) {
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}
const orNull = (promise) => promise.then((value) => value, () => null);

// A coin ready to open: one from the list that has no size steps yet gets them from its price.
export async function withSteps(coin) {
  if (coin.edges) return coin;
  const ticker = await getJson(FC.coinbaseTickerUrl(coin.coinbase));
  const edges = FC.stepsForPrice(parseFloat(ticker.price));
  if (!edges) throw new Error('no price');
  return { ...coin, edges };
}

// The coins on offer. It starts from the last good list (or the built-in five on a first run),
// then asks the exchanges for theirs: every coin Coinbase trades against the dollar, with
// Bitstamp added where it trades the coin too. If the exchanges cannot be read, the list in
// hand stays.
export function useCoins() {
  const [coins, setCoins] = useState(() => {
    const saved = loadJson(KEY, null);
    return saved && Array.isArray(saved.coins) && saved.coins.length ? saved.coins : FC.COINS;
  });

  useEffect(() => {
    let current = true;
    Promise.all([
      orNull(getJson(FC.LISTS.coinbaseProducts)),
      orNull(getJson(FC.LISTS.coinbaseCurrencies)),
      orNull(getJson(FC.LISTS.bitstampPairs)),
    ]).then(([products, currencies, pairs]) => {
      const previous = loadJson(KEY, null);
      const list = FC.buildCoins(products, currencies, pairs, (previous && previous.coins) || FC.COINS);
      if (!current || !list.length) return;
      setCoins(list);
      saveJson(KEY, { coins: list });
    });
    return () => {
      current = false;
    };
  }, []);

  return coins;
}
