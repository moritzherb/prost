// Android: launcher shortcuts (long-press the icon) and a home-screen widget, each opening a prost!
// Hub area through a prost://hub/<area> link (src/links.ts routes it into the page).
// No library: static shortcuts are a resource, the widget a small AppWidgetProvider with buttons.
// iOS widgets and Quick Actions are not here: they need a widget extension target (see
// docs/PREMIUM_RELEASE_READINESS.md, "Phase 6").
const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

// Mirrors HUB_LINKS in src/links.ts (a test checks they match).
const AREAS = [
  { id: 'discover', en: 'Discover', de: 'Entdecken' },
  { id: 'friends', en: 'Friends', de: 'Freunde' },
  { id: 'game-nights', en: 'Game Nights', de: 'Spieleabende' },
  { id: 'profile', en: 'My Profile', de: 'Mein Profil' },
];
const key = (id) => id.replace(/-/g, '_');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/'/g, "\\'");

const strings = (lang) =>
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
${AREAS.map((a) => `  <string name="prost_hub_${key(a.id)}">${esc(a[lang])}</string>`).join('\n')}
  <string name="prost_hub_widget">${lang === 'de' ? 'prost! Hub' : 'prost! Hub'}</string>
  <string name="prost_hub_widget_info">${lang === 'de' ? 'Spring direkt in einen Bereich des Hubs.' : 'Jump straight into an area of the Hub.'}</string>
</resources>
`;

const shortcuts = (pkg) =>
  `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
${AREAS.map(
  (a) => `  <shortcut android:shortcutId="hub_${key(a.id)}" android:enabled="true" android:icon="@mipmap/ic_launcher" android:shortcutShortLabel="@string/prost_hub_${key(a.id)}">
    <intent android:action="android.intent.action.VIEW" android:data="prost://hub/${a.id}" android:targetPackage="${pkg}" android:targetClass="${pkg}.MainActivity" />
  </shortcut>`,
).join('\n')}
</shortcuts>
`;

const widgetInfo = `<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
  android:minWidth="250dp"
  android:minHeight="40dp"
  android:targetCellWidth="4"
  android:targetCellHeight="1"
  android:resizeMode="horizontal"
  android:updatePeriodMillis="0"
  android:initialLayout="@layout/prost_hub_widget"
  android:description="@string/prost_hub_widget_info"
  android:widgetCategory="home_screen" />
`;

const widgetLayout = `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
  android:layout_width="match_parent"
  android:layout_height="match_parent"
  android:orientation="horizontal"
  android:padding="6dp"
  android:background="@drawable/prost_widget_bg">
${AREAS.map(
  (a) => `  <TextView
    android:id="@+id/prost_hub_${key(a.id)}"
    android:layout_width="0dp"
    android:layout_height="match_parent"
    android:layout_weight="1"
    android:gravity="center"
    android:maxLines="2"
    android:text="@string/prost_hub_${key(a.id)}"
    android:textColor="#f1ede3"
    android:textSize="13sp"
    android:textStyle="bold" />`,
).join('\n')}
</LinearLayout>
`;

const widgetBg = `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
  <solid android:color="#20211c" />
  <corners android:radius="20dp" />
</shape>
`;

const widgetKotlin = (pkg) => `package ${pkg}

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews

/** The prost! Hub widget: one button per Hub area, each opening prost://hub/<area>. */
class ProstHubWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val views = RemoteViews(context.packageName, R.layout.prost_hub_widget)
    val areas = listOf(
${AREAS.map((a) => `      R.id.prost_hub_${key(a.id)} to "${a.id}"`).join(',\n')}
    )
    areas.forEachIndexed { i, (view, area) ->
      val intent = Intent(Intent.ACTION_VIEW, Uri.parse("prost://hub/" + area)).setPackage(context.packageName)
      val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
      views.setOnClickPendingIntent(view, PendingIntent.getActivity(context, i, intent, flags))
    }
    ids.forEach { manager.updateAppWidget(it, views) }
  }
}
`;

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

const withHubLinks = (config) => {
  config = withDangerousMod(config, [
    'android',
    (c) => {
      const pkg = AndroidConfig.Package.getPackage(c);
      const res = path.join(c.modRequest.platformProjectRoot, 'app/src/main/res');
      write(path.join(res, 'values/prost_hub.xml'), strings('en'));
      write(path.join(res, 'values-de/prost_hub.xml'), strings('de'));
      write(path.join(res, 'xml/prost_shortcuts.xml'), shortcuts(pkg));
      write(path.join(res, 'xml/prost_hub_widget_info.xml'), widgetInfo);
      write(path.join(res, 'layout/prost_hub_widget.xml'), widgetLayout);
      write(path.join(res, 'drawable/prost_widget_bg.xml'), widgetBg);
      write(path.join(c.modRequest.platformProjectRoot, 'app/src/main/java', ...pkg.split('.'), 'ProstHubWidget.kt'), widgetKotlin(pkg));
      return c;
    },
  ]);
  return withAndroidManifest(config, (c) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    const main = AndroidConfig.Manifest.getMainActivityOrThrow(c.modResults);
    main['meta-data'] = (main['meta-data'] ?? []).filter((m) => m.$['android:name'] !== 'android.app.shortcuts');
    main['meta-data'].push({ $: { 'android:name': 'android.app.shortcuts', 'android:resource': '@xml/prost_shortcuts' } });
    app.receiver = (app.receiver ?? []).filter((r) => r.$['android:name'] !== '.ProstHubWidget');
    app.receiver.push({
      $: { 'android:name': '.ProstHubWidget', 'android:exported': 'false', 'android:label': '@string/prost_hub_widget' },
      'intent-filter': [{ action: [{ $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } }] }],
      'meta-data': [{ $: { 'android:name': 'android.appwidget.provider', 'android:resource': '@xml/prost_hub_widget_info' } }],
    });
    return c;
  });
};

module.exports = withHubLinks;
module.exports.AREAS = AREAS;
