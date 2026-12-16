import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/card';
import { Inset } from '@/components/inset';
import { Num } from '@/components/num';
import { columnAt, frame } from '@/flow/chart-math';
import { tabular, useTheme } from '@/theme';
import { clock, fmtAmount, fmtPrice, fmtSignedAmount } from '@/utils/format';

import { BARS_H, BarsChart, CumChart, PriceChart } from './charts';

// The readout, the three charts, and the same figures as a table.
// Touch or drag across the charts to read one time slice; the readout shows the latest otherwise.
export function ChartsCard({ cols, win, unit, resetKey }) {
  const t = useTheme();
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState(null); // { key, t0 }: the column being read
  const [tableOpen, setTableOpen] = useState(false);

  // A pick belongs to one window and size choice, and lapses once its column scrolls out.
  const found = picked && picked.key === resetKey ? cols.findIndex((c) => c.t0 === picked.t0) : -1;
  const sel = found >= 0 ? found : null;
  const last = cols.length - 1;
  const shown = cols[sel != null ? sel : last];
  const withSec = win.sec < 3600; // columns shorter than a minute need seconds

  const pick = (i) => setPicked({ key: resetKey, t0: cols[Math.max(0, Math.min(last, i))].t0 });
  const pickAt = (x) => {
    if (width > 0) pick(columnAt(x, frame(width, BARS_H, cols.length)));
  };
  const span = clock(shown.t0, withSec) + ' – ' + clock(shown.t1, withSec);

  return (
    <Card style={styles.card}>
      <Inset>
        <View style={styles.readoutHead}>
          <Text style={[styles.readoutTime, tabular, { color: t.text2 }]}>
            {span + (sel == null || sel === last ? ' · latest, still filling' : '')}
          </Text>
          {sel != null ? (
            <Pressable onPress={() => setPicked(null)} hitSlop={10} accessibilityRole="button">
              <Text style={[styles.latest, { color: t.text }]}>Back to latest</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={styles.readoutGrid}>
          <Figure value={fmtAmount(shown.buy)} label="Bought" keyColor={t.buy} />
          <Figure value={fmtAmount(shown.sell)} label="Sold" keyColor={t.sell} />
          <Figure value={fmtSignedAmount(shown.net)} label="Net" />
          <Figure value={fmtSignedAmount(shown.cum)} label="Running net" keyColor={t.text2} />
          <Figure value={shown.price == null ? '—' : fmtPrice(shown.price)} label="Price" keyColor={t.price} wide />
        </View>
      </Inset>

      <View
        style={styles.plots}
        onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => pickAt(e.nativeEvent.locationX)}
        onResponderMove={(e) => pickAt(e.nativeEvent.locationX)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Charts of net flow, running net flow and price"
        accessibilityHint="Swipe up or down to step through time slices"
        accessibilityValue={{
          text: span + ': bought ' + fmtAmount(shown.buy) + ', sold ' + fmtAmount(shown.sell) + ', running net ' +
            fmtSignedAmount(shown.cum) + (shown.price == null ? '' : ', price ' + fmtPrice(shown.price)),
        }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => pick((sel != null ? sel : last) + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}>
        {/* The drawings ignore touches, so a touch position is always measured from this box. */}
        <View pointerEvents="none">
          <Text style={[styles.title, { color: t.text2 }]}>Net flow every {win.col} ({unit})</Text>
          {width > 0 ? <BarsChart cols={cols} sel={sel} width={width} /> : <View style={{ height: BARS_H }} />}
          <Text style={[styles.title, styles.titleGap, { color: t.text2 }]}>Running net flow ({unit})</Text>
          {width > 0 ? <CumChart cols={cols} sel={sel} width={width} /> : null}
          <Text style={[styles.title, styles.titleGap, { color: t.text2 }]}>Price (USD)</Text>
          {width > 0 ? <PriceChart cols={cols} sel={sel} width={width} withSec={win.sec <= 300} /> : null}
        </View>
      </View>

      <Pressable
        onPress={() => setTableOpen(!tableOpen)}
        accessibilityRole="button"
        accessibilityState={{ expanded: tableOpen }}
        style={styles.tableToggle}>
        <Text style={[styles.chevron, { color: t.text2 }]}>{tableOpen ? '▾' : '▸'}</Text>
        <Text style={[styles.tableToggleText, { color: t.text2 }]}>{tableOpen ? 'Hide table' : 'Show as table'}</Text>
      </Pressable>
      {tableOpen ? <FlowTable cols={cols} withSec={withSec} /> : null}
    </Card>
  );
}

// The value, its label beneath with a short stroke of the series colour as its key.
function Figure({ value, label, keyColor, wide }) {
  const t = useTheme();
  return (
    <View style={[styles.figure, wide ? styles.figureWide : null]}>
      <Num value={value} size={16} style={styles.figureValue} />
      <View style={styles.figureLabelRow}>
        {keyColor ? <View style={[styles.key, { backgroundColor: keyColor }]} /> : null}
        <Text style={[styles.figureLabel, { color: t.text2 }]} numberOfLines={1}>{label}</Text>
      </View>
    </View>
  );
}

const HEADINGS = ['Time', 'Bought', 'Sold', 'Net', 'Running', 'Price'];

function FlowTable({ cols, withSec }) {
  const t = useTheme();
  const rows = cols.slice().reverse(); // newest first
  return (
    <View style={styles.table}>
      <View style={[styles.tr, { borderBottomColor: t.grid }]}>
        {HEADINGS.map((h, i) => (
          <Text key={h} style={[styles.td, CELL[i], { color: t.text2 }]}>{h}</Text>
        ))}
      </View>
      {rows.map((c) => (
        <View key={c.t0} style={[styles.tr, { borderBottomColor: t.grid }]}>
          {[
            clock(c.t0, withSec), fmtAmount(c.buy), fmtAmount(c.sell), fmtSignedAmount(c.net), fmtSignedAmount(c.cum),
            c.price == null ? '—' : fmtPrice(c.price),
          ].map((text, i) => (
            <Text key={i} style={[styles.td, tabular, CELL[i], { color: t.text }]} numberOfLines={1}>{text}</Text>
          ))}
        </View>
      ))}
    </View>
  );
}

const CELL = [
  { flex: 1.25, textAlign: 'left' }, { flex: 1 }, { flex: 1 }, { flex: 1.1 }, { flex: 1.15 }, { flex: 1.7 },
];

const styles = StyleSheet.create({
  card: { marginTop: 12 },
  readoutHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 20, gap: 8 },
  readoutTime: { fontSize: 12, flexShrink: 1 },
  latest: { fontSize: 12, fontWeight: '500', textDecorationLine: 'underline' },
  readoutGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8, marginTop: 6 },
  figure: { width: '33.33%', paddingRight: 8 },
  figureWide: { width: '66.66%' },
  figureValue: { alignSelf: 'flex-start' },
  figureLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  figureLabel: { fontSize: 11.5 },
  key: { width: 10, height: 2, borderRadius: 1 },
  plots: { marginTop: 12 },
  title: { fontSize: 13, fontWeight: '500', marginBottom: 2 },
  titleGap: { marginTop: 12 },
  tableToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 14, paddingBottom: 4 },
  chevron: { fontSize: 13, width: 12 },
  tableToggleText: { fontSize: 13 },
  table: { marginTop: 6 },
  tr: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 5 },
  td: { fontSize: 11.5, textAlign: 'right' },
});
