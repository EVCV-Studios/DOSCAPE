// Capacitor wraps the web build (dist/) as the Android and iOS apps.
// Build with `npm run app:build`, then `npm run app:android` / `npm run app:ios`.
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Permanent once the app is on Google Play / the App Store — change it before then if needed.
  appId: 'com.evcvstudios.doscape',
  appName: 'DOSCAPE',
  webDir: 'dist',
  server: { androidScheme: 'https' },
  android: { backgroundColor: '#050a06' },
  ios: {
    backgroundColor: '#050a06',
    contentInset: 'never',
    scrollEnabled: false,
    allowsLinkPreview: false,
    preferredContentMode: 'mobile',
  },
};

export default config;
