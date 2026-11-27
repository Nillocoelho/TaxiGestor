import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { Image } from 'expo-image';
import { View } from 'react-native';
import { useColors } from '@/state/AppContext';
import type { BodyType } from '@/domain/vehicles';
import { photoSource } from '@/services/files';

/** Stylised side view per body type. Not a replica of any specific model. */
const BODIES: Record<BodyType, { body: string; front: string; rear: string; wheels: [number, number] }> = {
  sedan: {
    body: 'M20,78 C20,66 28,60 42,58 L82,53 C98,37 120,25 152,23 L190,23 C213,23 231,37 247,51 L272,55 C285,58 291,66 291,76 L291,84 C291,88 288,90 284,90 L28,90 C23,90 20,87 20,82 Z',
    front: 'M94,53 C106,40 122,31 148,30 L150,53 Z',
    rear: 'M158,30 L188,30 C205,30 220,41 232,53 L158,53 Z',
    wheels: [80, 232],
  },
  hatch: {
    body: 'M24,80 C24,64 30,58 44,56 L84,52 C100,36 122,24 154,22 L222,22 C238,22 250,30 258,44 L276,54 C286,58 290,66 290,76 L290,84 C290,88 287,90 283,90 L30,90 C26,90 24,87 24,84 Z',
    front: 'M96,52 C108,38 124,30 150,29 L152,52 Z',
    rear: 'M160,29 L222,29 C234,29 242,36 248,52 L160,52 Z',
    wheels: [82, 236],
  },
  suv: {
    body: 'M18,82 C18,60 26,52 40,50 L76,46 C88,30 104,16 134,14 L232,14 C248,14 258,22 264,36 L278,48 C288,52 292,62 292,74 L292,86 C292,90 289,92 285,92 L24,92 C20,92 18,89 18,86 Z',
    front: 'M88,46 C98,32 112,22 136,21 L138,46 Z',
    rear: 'M146,21 L228,21 C240,21 248,28 254,46 L146,46 Z',
    wheels: [78, 236],
  },
  minivan: {
    body: 'M16,84 C16,62 22,52 36,48 L64,40 C76,24 92,12 124,10 L262,10 C278,10 286,20 288,36 L290,74 L290,86 C290,90 287,92 283,92 L22,92 C18,92 16,89 16,86 Z',
    front: 'M74,40 C84,28 98,18 122,17 L124,40 Z',
    rear: 'M132,17 L262,17 C272,17 278,24 280,40 L132,40 Z',
    wheels: [72, 240],
  },
  outro: {
    body: 'M20,80 C20,64 28,58 42,56 L82,52 C98,36 120,24 152,22 L200,22 C220,22 236,34 250,48 L274,54 C286,58 290,66 290,76 L290,84 C290,88 287,90 283,90 L28,90 C23,90 20,87 20,82 Z',
    front: 'M94,52 C106,39 122,30 148,29 L150,52 Z',
    rear: 'M158,29 L198,29 C214,29 228,40 238,52 L158,52 Z',
    wheels: [80, 234],
  },
};

export function CarIllustration({ color, bodyType, width = 260 }: { color: string; bodyType: BodyType; width?: number }) {
  const c = useColors();
  const b = BODIES[bodyType] ?? BODIES.sedan;
  return (
    <Svg width={width} height={(width * 110) / 300} viewBox="0 0 300 110" accessibilityLabel="Ilustração do carro">
      <Ellipse cx={155} cy={101} rx={130} ry={6} fill="#000" opacity={0.18} />
      <Path d={b.body} fill={color} stroke="#000" strokeOpacity={0.25} strokeWidth={1.5} />
      <Path d={b.front} fill={c.glass} />
      <Path d={b.rear} fill={c.glass} />
      <Rect x={268} y={62} width={16} height={6} rx={3} fill="#F4E3A0" />
      <Rect x={22} y={64} width={12} height={6} rx={3} fill="#C9473E" />
      {b.wheels.map((x) => (
        <G key={x}>
          <Circle cx={x} cy={89} r={17} fill="#1A1D1F" />
          <Circle cx={x} cy={89} r={7} fill="#9AA2A7" />
        </G>
      ))}
    </Svg>
  );
}

/** Real photo when the driver added one, otherwise the illustration. */
export function CarPicture({ photoUri, color, bodyType, width = 260 }: { photoUri: string | null; color: string; bodyType: BodyType; width?: number }) {
  if (photoUri) {
    return (
      <View style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 14, overflow: 'hidden' }}>
        <Image source={photoSource(photoUri)} style={{ flex: 1 }} contentFit="cover" accessibilityLabel="Foto do carro" />
      </View>
    );
  }
  return (
    <View style={{ alignItems: 'center' }}>
      <CarIllustration color={color} bodyType={bodyType} width={width} />
    </View>
  );
}
