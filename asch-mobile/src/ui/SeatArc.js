import React, { useEffect, useRef } from 'react';
import { Animated, Image } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { seatPaths, VIEW_BOX, YOU } from '../seats';
import { useTheme } from '../useTheme';
import { VERDICTS } from '../words';

const RATIO = 56.5 / 90;

const LOGOS = {
  dark: require('../../assets/logo.png'),
  light: require('../../assets/logo-light.png'),
};

/** The logo. */
export function BrandMark({ size = 120 }) {
  const { mode } = useTheme();
  return (
    <Image
      source={LOGOS[mode]}
      accessibilityLabel="Asch"
      style={{ alignSelf: 'center', width: size * 0.833, height: size }}
    />
  );
}

function NextSeat({ path, size }) {
  const { colors } = useTheme();
  const light = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const step = (toValue) =>
      Animated.timing(light, { toValue, duration: 700, useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([step(1), step(0)]));
    loop.start();
    return () => loop.stop();
  }, [light]);
  return (
    <Animated.View style={{ position: 'absolute', opacity: light }}>
      <Svg viewBox={VIEW_BOX} width={size} height={size * RATIO}>
        <Path d={path} fill={colors.empty} />
      </Svg>
    </Animated.View>
  );
}

/** The judge panel around you. Seats get a colour when their judge voted. */
export default function SeatArc({ session, size = 300 }) {
  const { colors } = useTheme();
  const { judges = [], votes = [], verdict } = session || {};
  const seats = seatPaths(judges.length || 7);
  const next = session && !verdict && seats[votes.length];
  return (
    <Animated.View
      accessible
      accessibilityLabel={`${votes.length} of ${seats.length} judges voted`}
      style={{ alignSelf: 'center', width: size, height: size * RATIO }}
    >
      {next && <NextSeat path={next} size={size} />}
      <Svg viewBox={VIEW_BOX} width={size} height={size * RATIO}>
        {seats.map((path, i) => {
          const vote = votes.find((v) => v.agent === judges[i]);
          const color = colors[VERDICTS[vote?.verdict]?.color];
          return (
            <Path
              key={path}
              d={path}
              fill={color || 'transparent'}
              stroke={color ? 'none' : colors.empty}
              strokeWidth={0.5}
            />
          );
        })}
        <Circle
          {...YOU}
          fill={verdict ? colors.gold : 'transparent'}
          stroke={colors.gold}
          strokeWidth={0.6}
        />
      </Svg>
    </Animated.View>
  );
}
