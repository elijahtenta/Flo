import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { useTheme } from '@/theme';

// The page behind the glass: a wash of purple into green with a few soft glowing patches. It
// stays put while the panes scroll over it, which is what makes them read as glass.
export function Backdrop() {
  const t = useTheme();
  const { width, height } = useWindowDimensions();
  const unit = Math.min(width, 560); // patches stay phone-sized on a tablet or a browser window
  return (
    <View style={[StyleSheet.absoluteFill, styles.untouchable]}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="backdropWash" x1="0" y1="0" x2="1" y2="1">
            {t.backdrop.map((color, i) => (
              <Stop key={color} offset={i / (t.backdrop.length - 1)} stopColor={color} />
            ))}
          </LinearGradient>
          {t.orbs.map((orb, i) => (
            <RadialGradient key={i} id={'backdropOrb' + i} cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={orb.color} stopOpacity={orb.opacity} />
              <Stop offset="1" stopColor={orb.color} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        <Rect x={0} y={0} width={width} height={height} fill="url(#backdropWash)" />
        {t.orbs.map((orb, i) => (
          <Circle key={i} cx={orb.x * width} cy={orb.y * height} r={orb.r * unit} fill={'url(#backdropOrb' + i + ')'} />
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  untouchable: { pointerEvents: 'none' },
});
