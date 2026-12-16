import { StyleSheet, Text, View } from 'react-native';

import { Arrow } from '@/components/arrow';
import { Card } from '@/components/card';
import { Num } from '@/components/num';
import { tabular, useTheme } from '@/theme';
import { fmtAmount, fmtCount } from '@/utils/format';

// The headline: coin bought minus coin sold over the window, and how the volume splits.
// `unit` is the coin's symbol.
export function NetFlowCard({ net, sum, unit }) {
  const t = useTheme();
  const { split } = net;
  return (
    <Card style={styles.card}>
      <Text style={[styles.title, tabular, { color: t.text2 }]}>{net.title}</Text>

      <View style={styles.heroRow} accessible accessibilityLabel={net.value + ' ' + unit + '. ' + net.sub}>
        <Arrow sign={net.sign} size={16} />
        <Num value={net.value} size={46} style={styles.heroValue} />
        <Text style={[styles.unit, { color: t.text2 }]}>{unit}</Text>
      </View>
      <Text style={[styles.sub, tabular, { color: t.text }]}>{net.sub}</Text>

      {split ? (
        <View
          style={styles.split}
          accessible
          accessibilityRole="image"
          accessibilityLabel={'Bought ' + split.buyPct + '%, sold ' + split.sellPct + '%'}>
          {sum.buy > 0 ? (
            <View style={[styles.part, { flex: sum.buy, backgroundColor: t.buy }]}>
              <Text style={[styles.partLabel, tabular, { color: t.onSeries }]} numberOfLines={1}>{split.buyLabel}</Text>
            </View>
          ) : null}
          {sum.sell > 0 ? (
            <View style={[styles.part, { flex: sum.sell, backgroundColor: t.sell }]}>
              <Text style={[styles.partLabel, tabular, { color: t.onSeries }]} numberOfLines={1}>{split.sellLabel}</Text>
            </View>
          ) : null}
        </View>
      ) : (
        <View style={[styles.split, styles.part, { backgroundColor: t.wash }]} accessibilityLabel="No trades yet" />
      )}

      <View style={styles.legend}>
        <LegendRow color={t.buy} name="Bought" volume={sum.buy} count={sum.nBuy} unit={unit} />
        <LegendRow color={t.sell} name="Sold" volume={sum.sell} count={sum.nSell} unit={unit} />
      </View>
    </Card>
  );
}

function LegendRow({ color, name, volume, count, unit }) {
  const t = useTheme();
  return (
    <View style={styles.legendRow}>
      <View style={[styles.swatch, { backgroundColor: color }]} />
      <Text style={[styles.legendText, { color: t.text }]}>{name}</Text>
      <Text style={[styles.legendText, tabular, { color: t.text }]}>{fmtAmount(volume)} {unit}</Text>
      <Text style={[styles.legendText, tabular, { color: t.text2 }]}>{fmtCount(count, 'trade')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 16 },
  title: { fontSize: 13, fontWeight: '500' },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6 },
  heroValue: { flexShrink: 1 },
  unit: { fontSize: 12, fontWeight: '600', letterSpacing: 0.5, alignSelf: 'flex-end', marginBottom: 9, marginLeft: 'auto' },
  sub: { fontSize: 14, marginTop: 6 },
  split: { flexDirection: 'row', gap: 3, height: 28, marginTop: 14 },
  part: { borderRadius: 8, borderCurve: 'continuous', justifyContent: 'center', minWidth: 3 },
  partLabel: { fontSize: 13, fontWeight: '400', paddingHorizontal: 8 },
  legend: { marginTop: 10, gap: 6 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  legendText: { fontSize: 13, fontWeight: '400' },
});
