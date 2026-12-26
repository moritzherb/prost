import type { ExpoConfig } from 'expo/config';
import { AREAS } from './plugins/withHubLinks';

/*
 * The store app. Everything account-specific comes from the environment (EAS → Environment
 * variables, see docs/STORE.md); without it, Google's test IDs are used, so the app builds and
 * runs before the AdMob account exists.
 */

// Google's sample AdMob app IDs (test ads only).
const TEST_APP_ID = { ios: 'ca-app-pub-3940256099942544~1458002511', android: 'ca-app-pub-3940256099942544~3347511713' };

const DARK = '#20211c';
/** The splash icon slot on Android 12+ (an icon without its own background), in dp. */
export const ANDROID_SPLASH_DP = 288;

// One id drives the app, the widget extension and their shared App Group, so they cannot drift apart.
const IOS_BUNDLE_ID = process.env.IOS_BUNDLE_ID ?? 'com.moritzherb.prost';

// Expo's dev client is only in the development build (eas.json; a build on this Mac names no profile).
const DEV_CLIENT = [undefined, 'development'].includes(process.env.EAS_BUILD_PROFILE);

const config: ExpoConfig = {
  name: 'Prost Hub',
  slug: 'prost',
  scheme: 'prost',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  backgroundColor: DARK,
  ios: {
    bundleIdentifier: IOS_BUNDLE_ID,
    buildNumber: '1',
    // iPhone only: the games are made for a phone passed around the table.
    supportsTablet: false,
    config: { usesNonExemptEncryption: false },
    // Sign in with Apple (required by App Review once Google sign-in is offered). Needs the capability on the App ID.
    usesAppleSignIn: true,
    infoPlist: {
      // The profile photo and stories: the page's file picker offers "Take Photo or Video" too. Without the
      // second text iOS ends the app as soon as a video with sound is filmed.
      NSCameraUsageDescription: 'Take a photo for your profile, or a photo or video for a story.',
      NSMicrophoneUsageDescription: 'Records the sound of a video you film for a story.',
    },
    privacyManifests: {
      NSPrivacyAccessedAPITypes: [
        // localStorage copy and settings (expo-file-system, React Native itself).
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp', NSPrivacyAccessedAPITypeReasons: ['C617.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults', NSPrivacyAccessedAPITypeReasons: ['CA92.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime', NSPrivacyAccessedAPITypeReasons: ['35F9.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace', NSPrivacyAccessedAPITypeReasons: ['E174.1'] },
      ],
    },
  },
  android: {
    package: process.env.ANDROID_PACKAGE ?? 'com.moritzherb.prost',
    versionCode: 1,
    adaptiveIcon: {
      backgroundColor: DARK,
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    // Nothing the games don't need.
    blockedPermissions: ['android.permission.RECORD_AUDIO', 'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE', 'android.permission.SYSTEM_ALERT_WINDOW'],
    predictiveBackGestureEnabled: false,
  },
  // German iOS strings (InfoPlist.strings): the permission texts, and the Quick Action titles are looked up by their English title.
  locales: {
    de: {
      ios: {
        NSCameraUsageDescription: 'Mach ein Foto für dein Profil, oder ein Foto oder Video für eine Story.',
        NSMicrophoneUsageDescription: 'Nimmt den Ton eines Videos auf, das du für eine Story filmst.',
        NSUserTrackingUsageDescription: 'Erlaube Tracking, um Werbung zu sehen, die besser zu dir passt. Die Spiele bleiben so oder so kostenlos.',
        ...Object.fromEntries(AREAS.map((a: { en: string; de: string }) => [a.en, a.de])),
      },
    },
  },
  plugins: [
    // Android launcher shortcuts and the Hub widget, iOS Quick Actions (prost://hub/<area>).
    './plugins/withHubLinks',
    // Listed before the dev client: the change of a plugin listed earlier runs later.
    ...(DEV_CLIENT ? [] : ['./plugins/withoutDevClient']),
    ['expo-dev-client', { addGeneratedScheme: DEV_CLIENT }],
    // The iOS Hub widget (widgets/HubWidget.tsx), the same links. Android keeps its own widget above.
    [
      'expo-widgets',
      {
        // Both need their own App ID / provisioning profile in the Apple account (docs/NATIVE_RELEASE_CHECKS.md).
        bundleIdentifier: `${IOS_BUNDLE_ID}.ExpoWidgetsTarget`,
        groupIdentifier: `group.${IOS_BUNDLE_ID}`,
        widgets: [
          {
            name: 'HubWidget',
            displayName: 'prost Hub',
            description: 'The Hub and its areas, one tap away.',
            ios: { supportedFamilies: ['systemSmall', 'systemMedium'], initialLayout: './widgets/HubWidget.tsx' },
            android: null,
          },
        ],
      },
    ],
    [
      'react-native-google-mobile-ads',
      {
        iosAppId: process.env.ADMOB_IOS_APP_ID ?? TEST_APP_ID.ios,
        androidAppId: process.env.ADMOB_ANDROID_APP_ID ?? TEST_APP_ID.android,
        // Measurement starts only with the SDK, after consent (see src/ads.ts).
        delayAppMeasurementInit: true,
        // Google's own SKAdNetwork ID. Add the ad networks' list from Google's page when using mediation (docs/STORE.md).
        skAdNetworkItems: ['cstr6suwn9.skadnetwork'],
      },
    ],
    [
      'expo-tracking-transparency',
      { userTrackingPermission: 'Allow tracking to see ads that fit you better. The games stay free either way.' },
    ],
    [
      'expo-splash-screen',
      {
        image: './assets/splash-icon.png',
        // The die as big as the page's turning one (index.html #boot, 64 px across its 312-wide view: 57 px;
        // the die is 758 of this picture's 1024): the still splash hands over to it in place.
        imageWidth: 78,
        resizeMode: 'contain',
        // The page's start-up screen is dark in every look (index.html #boot): the splash is too, in light mode as well.
        backgroundColor: DARK,
        dark: { image: './assets/splash-icon.png', backgroundColor: DARK },
        // Android 12+ zooms the launcher icon into the splash: its icon slot is 288 dp to the adaptive icon's
        // 108, so the same foreground at the full 288 keeps the die the size it had on the home screen.
        android: {
          image: './assets/android-icon-foreground.png',
          imageWidth: ANDROID_SPLASH_DP,
          dark: { image: './assets/android-icon-foreground.png', backgroundColor: DARK },
        },
      },
    ],
    'expo-build-properties',
    'expo-apple-authentication',
    // Google sign-in: only with the iOS URL scheme (the reversed iOS client id) set; without it Google isn't offered.
    ...(process.env.GOOGLE_IOS_URL_SCHEME ? [['@react-native-google-signin/google-signin', { iosUrlScheme: process.env.GOOGLE_IOS_URL_SCHEME }] as [string, object]] : []),
    [
      // The other app icons to pick in Settings: the same die in other colours (assets/icons).
      'expo-alternate-app-icons',
      [
        { name: 'Pink', ios: './assets/icons/pink.png', android: { foregroundImage: './assets/icons/pink-foreground.png', backgroundColor: '#24251f' } },
        { name: 'Ocean', ios: './assets/icons/ocean.png', android: { foregroundImage: './assets/icons/ocean-foreground.png', backgroundColor: '#24251f' } },
        { name: 'Gold', ios: './assets/icons/gold.png', android: { foregroundImage: './assets/icons/gold-foreground.png', backgroundColor: '#24251f' } },
        { name: 'Night', ios: './assets/icons/night.png', android: { foregroundImage: './assets/icons/night-foreground.png', backgroundColor: '#121310' } },
        { name: 'Lime', ios: './assets/icons/lime.png', android: { foregroundImage: './assets/icons/lime-foreground.png', backgroundColor: '#bfe835' } },
        // Earned with the game-count achievements (the app shows them locked until then).
        { name: 'Bronze', ios: './assets/icons/bronze.png', android: { foregroundImage: './assets/icons/bronze-foreground.png', backgroundColor: '#24251f' } },
        { name: 'Silver', ios: './assets/icons/silver.png', android: { foregroundImage: './assets/icons/silver-foreground.png', backgroundColor: '#24251f' } },
        { name: 'GoldMedal', ios: './assets/icons/medal.png', android: { foregroundImage: './assets/icons/medal-foreground.png', backgroundColor: '#24251f' } },
        { name: 'Diamond', ios: './assets/icons/diamond.png', android: { foregroundImage: './assets/icons/diamond-foreground.png', backgroundColor: '#24251f' } },
      ],
    ],
  ],

extra: {
  // Google sign-in client ids (public values; absent: Google is not offered). See docs/PHASE4_ACCOUNTS.md.
  googleWebClientId: process.env.GOOGLE_WEB_CLIENT_ID,
  googleIosClientId: process.env.GOOGLE_IOS_URL_SCHEME ? process.env.GOOGLE_IOS_CLIENT_ID : undefined,
  eas: {
    projectId: '9665591d-8f9e-4d9f-a8b6-36174522187e',
  },
},

};

export default config;
