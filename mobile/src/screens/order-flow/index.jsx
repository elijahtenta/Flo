import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Arrow } from '@/components/arrow';
import { Backdrop } from '@/components/backdrop';
import { Card } from '@/components/card';
import { Num } from '@/components/num';
import { Segmented } from '@/components/segmented';
import { SIZES, WINDOWS } from '@/flow/view-model';
import { useOrderFlow } from '@/hooks/use-order-flow';
import { tabular, useTheme } from '@/theme';
import { loadSettings, saveSettings } from '@/utils/settings';

import { ChartsCard } from './charts-card';
import { NetFlowCard } from './net-flow-card';
import { TradesCard } from './trades-card';

export function OrderFlow() {
  const t = useTheme();
  const [settings, setSettings] = useState(() => loadSettings({ win: 2, size: 0 }));
  const winIndex = WINDOWS[settings.win] ? settings.win : 2;
  const sizeIndex = SIZES[settings.size] ? settings.size : 0;
  const win = WINDOWS[winIndex];
  const size = SIZES[sizeIndex];
  const view = useOrderFlow(winIndex, sizeIndex);

  const update = (patch) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveSettings(next);
  };

  const statusColor = view.status.state === 'live' ? t.good : view.status.state === 'offline' ? t.crit : t.warn;

  return (
    <View style={[styles.root, { backgroundColor: t.page }]}>
      <Backdrop />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
        <View style={styles.inner}>
          <Text accessibilityRole="header" style={[styles.heading, { color: t.text }]}>BTC order flow</Text>

          <Card>
            <View style={styles.priceHead}>
              <Text style={[styles.priceTitle, { color: t.text2 }]}>Price</Text>
              {view.price.change ? (
                <View style={styles.change}>
                  <Arrow sign={view.price.sign} />
                  <Text style={[styles.changeText, tabular, { color: t.text2 }]}>{view.price.change}</Text>
                </View>
              ) : null}
            </View>
            <View style={styles.priceRow}>
              <Num value={view.price.text} size={40} style={styles.priceValue} />
              <Text style={[styles.unit, { color: t.text2 }]}>USD</Text>
            </View>
          </Card>
          <View style={styles.status} accessible accessibilityLabel={view.status.text}>
            <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
            <Text style={[styles.statusText, tabular, { color: t.text2 }]}>{view.status.text}</Text>
          </View>

          {/* Both choices sit above everything they apply to. */}
          <Text style={[styles.fieldLabel, { color: t.text2 }]}>Window</Text>
          <Segmented label="Time window" options={WINDOWS} index={winIndex} onChange={(i) => update({ win: i })} />
          <Text style={[styles.fieldLabel, { color: t.text2 }]}>Trade size (BTC)</Text>
          <Segmented label="Smallest trade to count, in BTC" options={SIZES} index={sizeIndex} onChange={(i) => update({ size: i })} />

          {view.note ? <Text style={[styles.note, { color: t.text2 }]}>{view.note}</Text> : null}

          <NetFlowCard net={view.net} sum={view.sum} />
          <ChartsCard cols={view.cols} win={win} resetKey={winIndex + '-' + sizeIndex} />
          <TradesCard tape={view.tape} filtered={!!size.long} />

          <Text style={[styles.foot, { color: t.text2 }]}>
            Trades come from the public BTC-USD feeds of Coinbase (CB) and Bitstamp (BS). Robinhood does not publish
            its own trades; Bitstamp is owned by Robinhood. An exchange is counted only once its trades for the whole
            window are loaded, and the line under the price names the ones counted.
          </Text>
          <Text style={[styles.foot, { color: t.text2 }]}>
            A buy is an order that took the price on offer; a sell is one that took the bid. The pieces of one order
            are shown as one trade. Net flow is BTC bought minus BTC sold.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32 },
  inner: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  heading: { fontSize: 32, fontWeight: '700', letterSpacing: 0.2, marginBottom: 14 },
  priceHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 10 },
  priceTitle: { fontSize: 13, fontWeight: '500' },
  change: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  changeText: { fontSize: 13 },
  priceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10, marginTop: 6 },
  priceValue: { flexShrink: 1 },
  unit: { fontSize: 12, fontWeight: '600', letterSpacing: 0.5 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, paddingHorizontal: 4 },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontSize: 13 },
  fieldLabel: { fontSize: 13, marginTop: 14, marginBottom: 6, paddingHorizontal: 4 },
  note: { fontSize: 13, marginTop: 12, lineHeight: 18, paddingHorizontal: 4 },
  foot: { fontSize: 12, lineHeight: 17, marginTop: 14, paddingHorizontal: 4 },
});
