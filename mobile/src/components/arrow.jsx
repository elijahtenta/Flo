import { View } from 'react-native';

import { useTheme } from '@/theme';

// Direction marker: up in the buy colour, down in the sell colour, a dash for level.
// It sits beside a number so the number itself can stay in the text colour.
export function Arrow({ sign, size = 10 }) {
  const t = useTheme();
  if (!sign) return <View style={{ width: size, height: 2, backgroundColor: t.axis }} />;
  const side = { borderLeftWidth: size / 2, borderRightWidth: size / 2, borderLeftColor: 'transparent', borderRightColor: 'transparent' };
  return sign > 0
    ? <View style={[side, { borderBottomWidth: size * 0.8, borderBottomColor: t.buy }]} />
    : <View style={[side, { borderTopWidth: size * 0.8, borderTopColor: t.sell }]} />;
}
