import React, { useEffect, useId, useRef } from 'react';
import { Animated, Image } from 'react-native';
import Svg, {
  ClipPath,
  Defs,
  G,
  Image as Picture,
  Polygon,
} from 'react-native-svg';
import { LAYERS, places, SEATS, VIEW_BOX } from '../seats';
import { useTheme } from '../useTheme';
import { countObjections } from '../words';

const RATIO = 954 / 800;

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

const FRAME = require('../../assets/vote-frame.png');
const HEART = require('../../assets/vote-heart.png');
const PICTURES = {
  silver: require('../../assets/vote-silver.png'),
  dipped: require('../../assets/vote-dipped.png'),
  blue: require('../../assets/vote-blue.png'),
};

const Layer = (props) => <Picture width="800" height="954" {...props} />;

/** One feather of the emblem, cut out of a picture with all seven. */
function Seat({ seat, picture, opacity }) {
  // screens stay open behind each other, so a shared id would mix them up
  const id = `seat${useId().replace(/\W/g, '')}`;
  return (
    <>
      <Defs>
        <ClipPath id={id}>
          <Polygon points={SEATS[seat]} />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${id})`} opacity={opacity}>
        <Layer href={picture} />
      </G>
    </>
  );
}

function NextSeat({ seat, width }) {
  const light = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const step = (toValue) =>
      Animated.timing(light, { toValue, duration: 800, useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([step(0.5), step(0)]));
    loop.start();
    return () => loop.stop();
  }, [light]);
  return (
    <Animated.View style={{ position: 'absolute', opacity: light }}>
      <Svg viewBox={VIEW_BOX} width={width} height={width * RATIO}>
        <Seat seat={seat} picture={PICTURES.silver} />
      </Svg>
    </Animated.View>
  );
}

/**
 * The judge panel as the Asch emblem. Silver agrees, a blue tip wants changes
 * and blue rejects. The heart turns gold when the panel is done.
 */
export default function SeatArc({ session, hidden, size = 300 }) {
  const { judges = [], votes = [], verdict } = (!hidden && session) || {};
  const seats = places(judges.length || SEATS.length);
  const next = judges.length && !verdict ? seats[votes.length] : undefined;
  const width = size * 0.75; // the emblem is higher than it is wide
  return (
    <Animated.View
      accessible
      accessibilityLabel={
        hidden
          ? 'The votes are hidden'
          : `${votes.length} of ${seats.length} judges voted, ${countObjections(votes)} object`
      }
      style={{ alignSelf: 'center', width, height: width * RATIO }}
    >
      <Svg viewBox={VIEW_BOX} width={width} height={width * RATIO}>
        <Layer href={FRAME} />
        {SEATS.map((points, seat) => {
          const judge = judges[seats.indexOf(seat)];
          const vote = judge && votes.find((v) => v.agent === judge);
          const picture = PICTURES[LAYERS[vote?.verdict]];
          const faded = vote?.verdict === 'abstain' ? 0.5 : 1;
          return (
            <Seat
              key={points}
              seat={seat}
              picture={picture || PICTURES.silver}
              opacity={picture ? faded : 0.22}
            />
          );
        })}
        {verdict && <Layer href={HEART} />}
      </Svg>
      {next !== undefined && <NextSeat seat={next} width={width} />}
    </Animated.View>
  );
}
