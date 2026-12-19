import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.kladovki.app',
  appName: 'Kladovki',
  webDir: 'dist/frontend/browser',
  backgroundColor: '#edf1ea',
  plugins: {
    // The app has one light look, so the status bar icons stay dark in the phone's dark mode too.
    SystemBars: { style: 'LIGHT', initialViewportFitValueHint: 'cover' },
  },
};

export default config;
