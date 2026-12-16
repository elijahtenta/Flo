import { StyleSheet, Text, View } from 'react-native';

import { Arrow } from '@/components/arrow';
import { Card } from '@/components/card';
import { tabular, useTheme } from '@/theme';
import { clock, fmtPriceBare, fmtSize } from '@/utils/format';

const VENUE_CODE = { coinbase: 'CB', bitstamp: 'BS' };
const VENUE_NAME = { coinbase: 'Coinbase', bitstamp: 'Bitstamp' };

// The latest trades in the window, newest first. A trade in the coin's largest size class
// (1 BTC or more, for Bitcoin) has a tinted row. `unit` is the coin's symbol.
export function TradesCard({ tape, filtered, unit }) {
  const t = useTheme();
  return (
    <Card style={styles.card}>
      <Text style={[styles.title, { color: t.text2 }]}>Trades</Text>
      {tape.subtitle ? <Text style={[styles.subtitle, { color: t.text2 }]}>{tape.subtitle}</Text> : null}

      {tape.rows.length ? (
        <View style={styles.rows}>
          <View style={[styles.row, styles.head]}>
            <Text style={[styles.time, styles.headText, { color: t.text2 }]}>Time</Text>
            <Text style={[styles.side, styles.headText, { color: t.text2 }]}>Side</Text>
            <Text style={[styles.size, styles.headText, { color: t.text2 }]}>Size ({unit})</Text>
            <Text style={[styles.price, styles.headText, { color: t.text2 }]}>Price (USD)</Text>
            <View style={styles.venue} />
          </View>
          {tape.rows.map((p, i) => {
            const big = p.cls === 3;
            const side = p.side === 'buy' ? 'Buy' : 'Sell';
            return (
              <View
                key={p.venue + p.ts + '-' + i}
                style={[styles.row, { borderTopColor: t.grid }, big ? { backgroundColor: t.wash } : null]}
                accessible
                accessibilityLabel={
                  clock(p.ts, true) + ', ' + side + ' ' + fmtSize(p.size) + ' ' + unit + ' at ' + fmtPriceBare(p.price) + ', ' + VENUE_NAME[p.venue]
                }>
                <Text style={[styles.time, styles.cell, tabular, { color: t.text2 }]}>{clock(p.ts, true)}</Text>
                <View style={[styles.side, styles.sideCell]}>
                  <Arrow sign={p.side === 'buy' ? 1 : -1} />
                  <Text style={[styles.cell, { color: t.text }]}>{side}</Text>
                </View>
                <Text style={[styles.size, styles.cell, tabular, { color: t.text }]}>{fmtSize(p.size)}</Text>
                <Text style={[styles.price, styles.cell, tabular, { color: t.text }]}>{fmtPriceBare(p.price)}</Text>
                <Text style={[styles.venue, styles.venueText, { color: t.text2 }]}>{VENUE_CODE[p.venue]}</Text>
              </View>
            );
          })}
        </View>
      ) : (
        <Text style={[styles.empty, { color: t.text2 }]}>
          {filtered ? 'No trades of this size in the window yet.' : 'Waiting for trades…'}
        </Text>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 12 },
  title: { fontSize: 13, fontWeight: '500' },
  subtitle: { fontSize: 12, marginTop: 2 },
  rows: { marginTop: 8 },
  row: {
    flexDirection: 'row', alignItems: 'center', minHeight: 32, gap: 8, borderTopWidth: StyleSheet.hairlineWidth,
    marginHorizontal: -8, paddingHorizontal: 8,
  },
  head: { minHeight: 26, borderTopWidth: 0 },
  headText: { fontSize: 11.5 },
  cell: { fontSize: 13, fontWeight: '400' },
  time: { width: 62 },
  side: { width: 56 },
  sideCell: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  size: { flex: 1, textAlign: 'right' },
  price: { width: 88, textAlign: 'right' },
  venue: { width: 26 },
  venueText: { fontSize: 11.5, textAlign: 'right' },
  empty: { fontSize: 13, paddingTop: 14, paddingBottom: 4 },
});
