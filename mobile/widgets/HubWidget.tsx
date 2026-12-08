import { HStack, Image, Link, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { background, clipShape, containerBackground, font, foregroundStyle, frame, lineLimit, minimumScaleFactor, padding, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

/*
 * The iOS home-screen widget: the prost! Hub's five areas, each opening prost://hub/<area> (the same
 * links as the Android widget and shortcuts, read by src/links.ts). Small: one tap opens the Hub.
 * It shows nothing personal and fetches nothing: the only data is the language, which the app sets
 * (widgetLang.ts). Everything must live inside the function: the widget runs it on its own, without
 * the app's code (see expo-widgets, "The 'widget' directive").
 */
export type HubWidgetProps = { lang: 'en' | 'de' };

const HubWidget = (props: HubWidgetProps, environment: WidgetEnvironment) => {
  'widget';
  const de = props.lang === 'de';
  // The Hub's areas, colours and icons (src/hub/areas.ts; the glyphs as SF Symbols).
  const areas = [
    { id: 'discover', name: de ? 'Entdecken' : 'Discover', symbol: 'star.fill', color: '#ffc83d' },
    { id: 'profile', name: de ? 'Profil' : 'Profile', symbol: 'person.fill', color: '#6b95ff' },
    { id: 'friends', name: de ? 'Freunde' : 'Friends', symbol: 'person.2.fill', color: '#3ddc97' },
    { id: 'game-nights', name: de ? 'Spieleabende' : 'Game Nights', symbol: 'calendar', color: '#ff8a3d' },
    { id: 'collection', name: de ? 'Sammlung' : 'Collection', symbol: 'rectangle.stack.fill', color: '#b49cff' },
  ] as const;
  const dark = environment.colorScheme === 'dark';
  // Tinted and Lock Screen modes draw everything in one colour: no coloured tiles there.
  const color = environment.widgetRenderingMode === 'fullColor';
  // The app's own ground (app.config.ts: DARK / LIGHT) and ink.
  const ground = dark ? '#20211c' : '#f1ede3';
  const ink = dark ? '#f1ede3' : '#20211c';

  const tile = (a: (typeof areas)[number], size: number) => (
    <VStack spacing={4}>
      <Image
        systemName={a.symbol}
        size={size * 0.45}
        color={color ? '#ffffff' : ink}
        modifiers={[frame({ width: size, height: size }), background(color ? a.color : { type: 'hierarchical', style: 'quaternary' }), clipShape('roundedRectangle', size * 0.26)]}
      />
      <Text modifiers={[font({ size: 11, weight: 'medium' }), foregroundStyle(ink), lineLimit(1), minimumScaleFactor(0.7)]}>{a.name}</Text>
    </VStack>
  );

  if (environment.widgetFamily === 'systemSmall') {
    return (
      <VStack alignment="leading" spacing={6} modifiers={[containerBackground(ground, 'widget'), widgetURL('prost://hub')]}>
        <Text modifiers={[font({ size: 22, weight: 'heavy' }), foregroundStyle(ink)]}>prost!</Text>
        <Text modifiers={[font({ size: 13, weight: 'medium' }), foregroundStyle({ type: 'hierarchical', style: 'secondary' })]}>{de ? 'Dein Hub' : 'Your Hub'}</Text>
        <Spacer />
        <HStack spacing={6}>{areas.slice(0, 3).map((a) => tile(a, 32))}</HStack>
      </VStack>
    );
  }

  return (
    <VStack alignment="leading" spacing={10} modifiers={[containerBackground(ground, 'widget'), widgetURL('prost://hub'), padding({ top: 2 })]}>
      <Text modifiers={[font({ size: 17, weight: 'heavy' }), foregroundStyle(ink)]}>prost! Hub</Text>
      <HStack spacing={8}>
        {areas.map((a) => (
          <Link key={a.id} destination={`prost://hub/${a.id}`}>
            {tile(a, 44)}
          </Link>
        ))}
      </HStack>
    </VStack>
  );
};

export default createWidget<HubWidgetProps>('HubWidget', HubWidget, { lang: 'en' });
