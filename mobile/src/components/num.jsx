import { Platform, Text } from 'react-native';

import { tabular, useTheme } from '@/theme';

// Keeping a figure on one line. On a phone that is numberOfLines, and the figure shrinks a
// little if the line is too short for it; in a browser that prop also caps the text at its
// parent's width and cuts the number short, so wrapping is switched off in the style instead.
const ONE_LINE = Platform.OS === 'web' ? {} : { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.6 };
const NO_WRAP = Platform.OS === 'web' ? { whiteSpace: 'nowrap' } : null;

// A figure in the plain system font (San Francisco on an iPhone) at regular weight, with
// tabular digits. No font family is set, which is what selects the system font.
export function Num({ value, size = 17, color, label, style }) {
  const t = useTheme();
  return (
    <Text
      {...ONE_LINE}
      accessibilityLabel={label}
      style={[{ fontSize: size, fontWeight: '400', color: color ?? t.text }, tabular, NO_WRAP, style]}>
      {value}
    </Text>
  );
}
