import Constants from 'expo-constants';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as SplashScreen from 'expo-splash-screen';
import * as StoreReview from 'expo-store-review';
import { getAppIconName, setAlternateAppIcon, supportsAlternateIcons } from 'expo-alternate-app-icons';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, BackHandler, KeyboardAvoidingView, Linking, Platform, Share, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
import html from './web/html';
import { adBreak, privacyChoices, showRewarded, startAds, type AdsState } from './src/ads';
import { beforeLoadScript, isOwnPage, parseMessage, toPageScript, withScript, type ToPage } from './src/bridge';
import { WEB_URL } from './src/config';
import { playPattern } from './src/haptics';
import { adFree, isUserId, notConfigured, revenueCatKey, type Purchases } from './src/purchases';
import { linkRoute } from './src/links';
import { syncHubWidget } from './src/hubWidget';
import { manageTarget } from './src/manage';
import { availableSignIn, nativeSignIn } from './src/nativeSignIn';
import { isNonce, isProvider } from './src/signIn';
import { playWeb, reviewTarget } from './src/review';
import { revenueCat } from './src/revenuecat';
import { flush, loadSaved, replaceAll, setItem } from './src/storage';

// The splash (a still picture of the page's start-up die) stays until that die is drawn and turning
// (`boot-shown`, index.html): no white flash, and no big still die before the small turning one.
void SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ fade: true, duration: 250 });

/**
 * What the page says about its edges (`bars` message, themeColor.ts): until it does, the start-up
 * screen's dark (index.html, dark in every look) with the clock in light.
 */
const BOOT_BARS = { dark: true, ground: '#20211c' };

// react-native-webview 14 types its class as WebView<P = undefined>, whose props then come out as
// `never`: fix P to "no extra props".
const Page = WebView<object>;
type PageRef = InstanceType<typeof Page>;

/** The bundled page, shown as if it came from the website (same origin, so its links point there). */
const SOURCE = { html, baseUrl: WEB_URL };

// quickAction: the iOS Quick Action that cold-started the app (plugins/withHubLinks.js).
export default function App({ quickAction }: { quickAction?: string }) {
  return (
    <SafeAreaProvider>
      <Shell quickAction={quickAction} />
    </SafeAreaProvider>
  );
}

function Shell({ quickAction }: { quickAction?: string }) {
  const [bars, setBars] = useState(BOOT_BARS);
  const bg = bars.ground;
  const insets = useSafeAreaInsets();
  // iPhone: the page itself reaches under the clock and the home indicator (it pads its own content
  // with env(safe-area-inset-*)), so its colours are what shows there, never a band of ours.
  // Android's page doesn't get those insets: the app keeps clear of the system bars there.
  const pad = Platform.OS === 'ios' ? { top: 0, bottom: 0 } : { top: insets.top, bottom: insets.bottom };
  const web = useRef<PageRef>(null);
  const pageReady = useRef(false);
  const [ads, setAds] = useState<AdsState>({ ready: false, privacyOptions: false });
  // Ads (and their consent form, Apple's tracking question) only once the page shows and the age
  // check is passed: nothing for anyone who said they're under age.
  const [shown, setShown] = useState(false);
  const [adult, setAdult] = useState(() => loadSaved()['prost:age-ok'] === 'true');
  // What this user owns (from the purchase provider): Premium or No Ads means no ads at all.
  const [owned, setOwned] = useState<string[]>([]);
  const ownedRef = useRef<string[]>([]);
  const noAds = adFree(owned);
  const noAdsRef = useRef(noAds);
  noAdsRef.current = noAds;
  // A new WebView after the system ended its process (memory pressure): the page starts again.
  const [webKey, setWebKey] = useState(0);
  // What the page keeps for this visit (the room it is in): sessionStorage goes with the old WebView.
  const visit = useRef<Record<string, string>>({});

  const script = useMemo(
    () =>
      beforeLoadScript(
        {
          platform: Platform.OS === 'ios' ? 'ios' : 'android',
          version: Constants.expoConfig?.version ?? '0',
          storeSafe: true,
          rewarded: true,
        },
        loadSaved(),
        visit.current,
      ),
    // The saved copy is read again for a restarted WebView.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [webKey],
  );
  // Android's WebView runs an injected script from onPageStarted (react-native-webview), which may be
  // after the page asked who it is talking to: there it is the first script of the page itself.
  const source = useMemo(() => (Platform.OS === 'android' ? { ...SOURCE, html: withScript(html, script) } : SOURCE), [script]);

  const send = useCallback((msg: ToPage) => web.current?.injectJavaScript(toPageScript(msg)), []);

  /** Where "Manage subscription" goes for this user now, if anywhere (manage.ts). */
  const manageLink = useCallback(async (active: string[]) => {
    const url = await (store.current ?? notConfigured).manageUrl().catch(() => null);
    return manageTarget(url, Platform.OS, active, Constants.expoConfig?.android?.package);
  }, []);

  /** Ask the provider what this user owns, and tell the page (and whether there's a subscription to manage). */
  const refreshOwned = useCallback(async () => {
    const purchases = store.current ?? notConfigured;
    const active = await purchases.entitlements().catch(() => null);
    // Unreachable: keep what was known (the provider's own offline copy answers when it can).
    if (!active) return null;
    setOwned(active);
    ownedRef.current = active;
    if (pageReady.current) send({ type: 'entitlements', active });
    const link = await manageLink(active);
    if (pageReady.current) send({ type: 'manage', available: link != null });
    return active;
  }, [send, manageLink]);

  // The purchase provider, set up once (RevenueCat with its key; else nothing for sale). Its own
  // updates (a renewal, an expiry, a purchase approved later) are told to the page.
  const refreshRef = useRef(refreshOwned);
  refreshRef.current = refreshOwned;
  const store = useRef<Purchases | null>(null);
  if (!store.current) {
    try {
      store.current = revenueCatKey ? revenueCat(revenueCatKey, () => void refreshRef.current()) : notConfigured;
    } catch {
      // The SDK refused to start (bad key, broken install): sell nothing rather than crash the app.
      store.current = notConfigured;
    }
  }
  const purchases = store.current;
  // A buy or restore waits for a logIn still running, and fails with it, so it lands on the right user.
  const identified = useRef<Promise<unknown>>(Promise.resolve());

  const adsAsked = useRef(false);
  useEffect(() => {
    if (!shown || !adult || adsAsked.current) return;
    adsAsked.current = true;
    void refreshOwned()
      .then(() => startAds(adFree(ownedRef.current)))
      .then((state) => {
        setAds(state);
        if (pageReady.current) send({ type: 'ads', privacyOptions: state.privacyOptions });
      });
  }, [shown, adult, send, refreshOwned]);

  // prost://… links (widgets, launcher shortcuts, a staging room's QR code): opened once the page is ready.
  const pendingRoute = useRef<string | null>(null);
  const openLink = useCallback(
    (url: string | null | undefined) => {
      const path = linkRoute(url);
      if (!path) return;
      if (pageReady.current) send({ type: 'route', path });
      else pendingRoute.current = path;
    },
    [send],
  );
  useEffect(() => {
    syncHubWidget(loadSaved());
  }, []);
  useEffect(() => {
    void Linking.getInitialURL().then((url) => openLink(url ?? quickAction), () => openLink(quickAction));
    const sub = Linking.addEventListener('url', (e) => openLink(e.url));
    return () => sub.remove();
  }, [openLink, quickAction]);

  // Android's back button: the page decides (close a sheet, the escape button, or leave the app).
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      // No page to decide (still starting, or it failed to start): the phone's own back, out of the app.
      if (!pageReady.current) return false;
      send({ type: 'back' });
      return true;
    });
    return () => sub.remove();
  }, [send]);

  // The app may be closed for good in the background: save the storage copy first.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') flush();
      // Back in front: a subscription may have lapsed or renewed meanwhile.
      else void refreshOwned();
    });
    return () => sub.remove();
  }, [refreshOwned]);

  // Never stuck behind the splash, whatever happens to the page.
  useEffect(() => {
    const timer = setTimeout(() => {
      SplashScreen.hide();
      setShown(true);
    }, 4000);
    return () => clearTimeout(timer);
  }, []);

  const restart = useCallback(() => {
    pageReady.current = false;
    // The game that kept the screen on is gone with the page.
    void deactivateKeepAwake('game').catch(() => {});
    setBars(BOOT_BARS);
    setWebKey((k) => k + 1);
  }, []);

  const onMessage = useCallback(
    (e: WebViewMessageEvent) => {
      const msg = parseMessage(e.nativeEvent.data);
      if (!msg) return;
      switch (msg.type) {
        case 'boot-shown':
          // The page's turning die is up: it shows the loading from here (the splash is its still picture).
          SplashScreen.hide();
          break;
        case 'ready':
          pageReady.current = true;
          SplashScreen.hide();
          setShown(true);
          send({ type: 'ads', privacyOptions: ads.privacyOptions });
          send({ type: 'icon', supported: supportsAlternateIcons, current: getAppIconName() });
          if (pendingRoute.current) send({ type: 'route', path: pendingRoute.current });
          pendingRoute.current = null;
          void refreshOwned();
          void availableSignIn().then((o) => send({ type: 'sign-in-options', ...o }), () => {});
          break;
        case 'sign-in':
          if (!isProvider(msg.provider)) break;
          // Only the token goes back; the page checks it with Supabase (never trusted here).
          void nativeSignIn(msg.provider, isNonce(msg.nonce) ? msg.nonce : undefined).then(send);
          break;
        case 'products':
          void purchases.products().then((items) => send({ type: 'products', items }), () => send({ type: 'products', items: null }));
          break;
        case 'buy':
          if (typeof msg.product !== 'string') break;
          void identified.current
            .then(() => purchases.buy(msg.product))
            .catch(() => 'error' as const)
            .then((result) => {
              send({ type: 'purchase', product: msg.product, result });
              return refreshOwned();
            });
          break;
        case 'restore':
          // What is owned now first, then the result: the page tells "restored" from "nothing found".
          void identified.current
            .then(() => purchases.restore())
            .catch(() => 'error' as const)
            .then(async (result) => {
              const active = await refreshOwned().catch(() => null);
              send({ type: 'purchase', product: null, result, ...(active ? { owned: active.length } : {}) });
            });
          break;
        case 'manage':
          void manageLink(ownedRef.current)
            .then((url) => {
              if (url) return Linking.openURL(url);
              send({ type: 'manage', available: false });
            })
            .catch(() => {});
          break;
        case 'identity':
          // shortcut: trusts any UUID the page sends, upgrade to a server-signed token if the page ever renders untrusted HTML.
          if (!isUserId(msg.userId)) break;
          identified.current = purchases.identify(msg.userId).then(() => {
            send({ type: 'identified' });
            return refreshOwned();
          });
          // Kept rejected for a buy or restore; the page sends the user again before the next one.
          identified.current.catch(() => {});
          break;
        case 'bars':
          if (typeof msg.dark === 'boolean') setBars({ dark: msg.dark, ground: typeof msg.ground === 'string' && /^#[0-9a-f]{6}$/i.test(msg.ground) ? msg.ground : BOOT_BARS.ground });
          break;
        case 'settings':
          void Linking.openSettings().catch(() => {});
          break;
        case 'review':
          {
            // Straight to writing a review in the store (src/review.ts); the phone's own rating sheet
            // only where the store page isn't known.
            const pkg = Constants.expoConfig?.android?.package;
            const to = reviewTarget(Platform.OS, process.env.EXPO_PUBLIC_APP_STORE_ID, pkg);
            const sheet = () =>
              StoreReview.hasAction()
                .then((can) => (can ? StoreReview.requestReview() : Linking.openURL(StoreReview.storeUrl() ?? WEB_URL)))
                .catch(() => {});
            if (!to) void sheet();
            else void Linking.openURL(to).catch(() => (Platform.OS === 'android' && pkg ? Linking.openURL(playWeb(pkg)).catch(sheet) : sheet()));
          }
          break;
        case 'icon':
          void setAlternateAppIcon(typeof msg.name === 'string' ? msg.name : null)
            .then((current) => send({ type: 'icon', supported: true, current }))
            .catch(() => {});
          break;
        case 'haptic':
          if (Array.isArray(msg.pattern)) playPattern(msg.pattern);
          break;
        case 'awake':
          if (msg.on) void activateKeepAwakeAsync('game').catch(() => {});
          else void deactivateKeepAwake('game').catch(() => {});
          break;
        case 'share':
          void Share.share(
            Platform.OS === 'ios' && msg.url
              ? { message: msg.text, url: msg.url, title: msg.title }
              : { message: msg.url ? `${msg.text}\n${msg.url}` : msg.text, title: msg.title },
          ).catch(() => {});
          break;
        case 'rewarded':
          // Only when the player asked for one. Premium and No Ads may watch too: it is their choice.
          if (!isUserId(msg.ticket) || !isUserId(msg.userId)) break;
          void showRewarded(msg.ticket, msg.userId).then((result) => send({ type: 'rewarded', ticket: msg.ticket, result }));
          break;
        case 'break':
          if (!noAdsRef.current) adBreak();
          break;
        case 'privacy':
          void privacyChoices().then((state) => {
            if (!state) return;
            setAds(state);
            send({ type: 'ads', privacyOptions: state.privacyOptions });
          });
          break;
        case 'open':
          if (/^https?:\/\//.test(msg.url)) void Linking.openURL(msg.url).catch(() => {});
          break;
        case 'exit':
          BackHandler.exitApp();
          break;
        case 'reload':
          restart();
          break;
        case 'store':
          if (typeof msg.key === 'string') setItem(msg.key, typeof msg.value === 'string' ? msg.value : null);
          if (msg.key === 'prost:age-ok' && msg.value === 'true') setAdult(true);
          if (msg.key === 'prost:settings') syncHubWidget(loadSaved());
          break;
        case 'session':
          if (typeof msg.key !== 'string') break;
          if (typeof msg.value === 'string') visit.current[msg.key] = msg.value;
          else delete visit.current[msg.key];
          break;
        case 'store-all':
          if (msg.items && typeof msg.items === 'object') {
            replaceAll(msg.items);
            if (msg.items['prost:age-ok'] === 'true') setAdult(true);
            syncHubWidget(msg.items);
          }
          break;
      }
    },
    [ads.privacyOptions, purchases, refreshOwned, restart, send],
  );

  const onShouldStart = useCallback((req: ShouldStartLoadRequest) => {
    if (isOwnPage(req.url, WEB_URL)) return true;
    if (/^(https?|mailto|tel):/.test(req.url)) void Linking.openURL(req.url).catch(() => {});
    return false;
  }, []);

  return (
    <View style={[styles.root, { backgroundColor: bg, paddingTop: pad.top, paddingBottom: pad.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
      {/* The clock reads light over a dark top, dark over a light one: as the page is, not the phone. */}
      <StatusBar style={bars.dark ? 'light' : 'dark'} />
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'android' ? 'height' : undefined}>
        <Page
          key={webKey}
          ref={web}
          style={[styles.fill, { backgroundColor: bg }]}
          source={source}
          originWhitelist={['*']}
          injectedJavaScriptBeforeContentLoaded={Platform.OS === 'ios' ? script : undefined}
          injectedJavaScriptBeforeContentLoadedForMainFrameOnly
          onMessage={onMessage}
          onShouldStartLoadWithRequest={onShouldStart}
          onContentProcessDidTerminate={restart}
          onRenderProcessGone={restart}
          setSupportMultipleWindows={false}
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
          allowsBackForwardNavigationGestures
          bounces={false}
          overScrollMode="never"
          pullToRefreshEnabled={false}
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          hideKeyboardAccessoryView
          textZoom={100}
          // iPhones only: the library turns the word into a number just there, and Android's app dies of it.
          decelerationRate={Platform.OS === 'ios' ? 'normal' : undefined}
          webviewDebuggingEnabled={__DEV__}
        />
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  fill: { flex: 1 },
});
