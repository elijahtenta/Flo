import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';

// A shallow recess inside a pane of glass, for a group of figures.
export function Inset({ children, style, ...rest }) {
  const t = useTheme();
  return (
    <View style={[styles.inset, { backgroundColor: t.well, borderColor: t.border }, style]} {...rest}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  inset: { borderRadius: 16, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, paddingVertical: 10, paddingHorizontal: 12 },
});
