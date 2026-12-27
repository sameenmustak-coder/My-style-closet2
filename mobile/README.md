# My Style Closet — Android App (`mobile/`)

Expo (SDK 54, React Native 0.81) Android application reusing the exact `/api/v1` REST backend (`02_Technical_Specification.md` §§ 1, 5, 9; `01_PRD.md` §1.5).

## Google Play Requirements
- **compileSdkVersion:** 36
- **targetSdkVersion:** 36 (meets Google Play target API 36+)
- **minSdkVersion:** 24 (Android 7.0+)
- **Build plugin:** `expo-build-properties` in `app.json`

## Screens
- **Browse (`src/screens/BrowseScreen.tsx`)** — catalogue search & product listing
- **Cart & Checkout (`src/screens/CartCheckoutScreen.tsx`)** — cart summary & order placement
- **Order Tracking (`src/screens/OrderTrackingScreen.tsx`)** — live status list
- **Custom Stitching (`src/screens/StitchingScreen.tsx`)** — stitching requests & quotation flow
- **Seller Basics (`src/screens/SellerBasicsScreen.tsx`)** — gross sales, 0.1% TDS u/s 194-O, net earnings, low-stock count

## Local Run & Build Commands
```bash
cd mobile
npm install
npx expo start --android
npm run build:android:preview      # Internal APK via EAS
npm run build:android:production   # Play Store AAB via EAS
```
