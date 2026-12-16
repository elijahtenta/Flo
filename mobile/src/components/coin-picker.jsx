import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import FC from '@/flow/flow-core';
import { useTheme } from '@/theme';

// The coin being shown, as a button. Pressing it opens the whole list with a search box:
// type a symbol or a name. The coins chosen lately sit at the top until something is typed.
export function CoinPicker({ coin, coins, recent, busy, onPick }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const found = FC.searchCoins(coins, query, recent);
  const close = () => {
    setOpen(false);
    setQuery('');
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'Coin: ' + coin.name + '. Choose another'}
        disabled={busy}
        onPress={() => setOpen(true)}
        style={[styles.button, { backgroundColor: t.raised, borderColor: t.rim }]}>
        <Text style={[styles.symbol, { color: t.text }]}>{coin.id}</Text>
        <Text style={[styles.name, { color: t.text2 }]} numberOfLines={1}>{busy ? 'Opening…' : coin.name}</Text>
        <Text style={[styles.change, { color: t.text2 }]}>Change</Text>
      </Pressable>

      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
        <View style={[styles.sheet, { backgroundColor: t.page }]}>
          <View style={styles.head}>
            <Text accessibilityRole="header" style={[styles.title, { color: t.text }]}>Choose a coin</Text>
            <Pressable accessibilityRole="button" onPress={close} hitSlop={12}>
              <Text style={[styles.done, { color: t.text }]}>Close</Text>
            </Pressable>
          </View>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search by symbol or name"
            placeholderTextColor={t.text2}
            autoCapitalize="none"
            autoCorrect={false}
            clearButtonMode="while-editing"
            accessibilityLabel="Search coins"
            style={[styles.search, { color: t.text, backgroundColor: t.wash, borderColor: t.border }]}
          />
          <Text style={[styles.count, { color: t.text2 }]}>
            {query.trim() ? found.length + ' of ' + coins.length + ' coins' : coins.length + ' coins, the ones you chose lately first'}
          </Text>
          <FlatList
            data={found}
            keyExtractor={(c) => c.id}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={20}
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: item.id === coin.id }}
                onPress={() => {
                  close();
                  onPick(item);
                }}
                style={[styles.row, { borderBottomColor: t.grid }]}>
                <Text style={[styles.rowSymbol, { color: t.text }]}>{item.id}</Text>
                <Text style={[styles.rowName, { color: t.text2 }]} numberOfLines={1}>{item.name}</Text>
                <Text style={[styles.rowWhere, { color: t.text2 }]}>{item.bitstamp ? 'Coinbase + Bitstamp' : 'Coinbase'}</Text>
              </Pressable>
            )}
            ListEmptyComponent={<Text style={[styles.count, { color: t.text2 }]}>No coin matches that.</Text>}
          />
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 14, borderRadius: 14, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth },
  symbol: { fontSize: 16, fontWeight: '600' },
  name: { fontSize: 15, flex: 1 },
  change: { fontSize: 13 },
  sheet: { flex: 1, paddingHorizontal: 16, paddingTop: 18 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  title: { fontSize: 22, fontWeight: '700' },
  done: { fontSize: 16, fontWeight: '500' },
  search: { fontSize: 16, minHeight: 44, paddingHorizontal: 12, borderRadius: 12, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth },
  count: { fontSize: 13, marginTop: 10, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, borderBottomWidth: StyleSheet.hairlineWidth },
  rowSymbol: { fontSize: 15, fontWeight: '600', width: 72 },
  rowName: { fontSize: 15, flex: 1 },
  rowWhere: { fontSize: 12 },
});
