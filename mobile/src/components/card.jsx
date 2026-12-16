import { BlurView } from 'expo-blur';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';

// A pane of frosted glass. What lies behind it shows through, blurred, under a faint tint; it
// has a soft rim, a highlight along the top edge and a shadow that lifts it off the page.
export function Card({ children, style }) {
  const t = useTheme();
  return (
    <View style={[styles.lift, { boxShadow: t.lift }, style]}>
      <BlurView tint={t.blurTint} intensity={t.blurIntensity} style={[styles.pane, { borderColor: t.rim }]}>
        <View style={[StyleSheet.absoluteFill, styles.untouchable, { backgroundColor: t.glass }]} />
        <View style={[styles.shine, styles.untouchable, { backgroundColor: t.shine }]} />
        <View style={styles.body}>{children}</View>
      </BlurView>
    </View>
  );
}

const RADIUS = 24;

const styles = StyleSheet.create({
  lift: { borderRadius: RADIUS, borderCurve: 'continuous' },
  pane: { borderRadius: RADIUS, borderCurve: 'continuous', borderWidth: 1, overflow: 'hidden' },
  shine: { position: 'absolute', top: 0, left: RADIUS, right: RADIUS, height: 1 },
  untouchable: { pointerEvents: 'none' },
  body: { padding: 16 },
});
