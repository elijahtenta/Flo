import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme';

// Stand-in for the system segmented control where there is none (Android, web).
// `options` is a list of { label }; `index` is the chosen one.
export function Segmented({ options, index, onChange, label }) {
  const t = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.track, { backgroundColor: t.wash, borderColor: t.border }]}>
      {options.map((option, i) => {
        const selected = i === index;
        return (
          <Pressable
            key={option.label}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(i)}
            style={[styles.segment, selected && { backgroundColor: t.raised, borderColor: t.rim }]}>
            <Text style={[styles.label, { color: selected ? t.text : t.text2 }]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', borderRadius: 14, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, padding: 3, alignSelf: 'stretch' },
  segment: {
    flex: 1, height: 36, borderRadius: 11, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'transparent',
  },
  label: { fontSize: 13, fontWeight: '500' },
});
