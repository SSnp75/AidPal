# AidPal mobile app (Capacitor)

The Android and iOS apps are thin native shells. Each one opens the live AidPal website (`https://aidpal.org` by default) in a full-screen WebView. Nothing from `src/` is bundled into the app, so website updates reach app users without a store release. Store releases are needed only when the shell itself changes.

What the shell does:

- Loads the site from `server.url` in `capacitor.config.ts`. Set `AIDPAL_SITE_URL` to point a build at another host.
- Shows `mobile/www/offline.html` (an offline or error screen with a retry button and a privacy notice link) when the site cannot be reached.
- Android back button: goes back in the web view when it can, otherwise closes the app (`android/app/src/main/java/org/aidpal/app/MainActivity.java`).
- Android release builds are signed with a keystore you create (see below).

App identifiers: app name `AidPal`, bundle/application ID `org.aidpal.app`.

## Platform status

| Platform | Native project | Notes |
| --- | --- | --- |
| Android | Generated in `android/` | Build on Windows with Android Studio. |
| iOS | **Not generated** | Capacitor needs macOS to create the Xcode project. On Windows, `npx cap add ios` fails while it creates a symlink (`EPERM`). Generate `ios/` on a Mac or in a cloud build (step 7). Do not commit a hand-made `ios/` folder. |

## Commands

Run these from the repository root.

| Command | What it does |
| --- | --- |
| `npm run mobile:sync` | Copies `mobile/www` and the Capacitor config into the native projects (`npx cap sync`). Run after changing `capacitor.config.ts` or `mobile/www`. |
| `npm run mobile:android` | Opens the `android/` project in Android Studio (`npx cap open android`). |
| `npm run mobile:ios` | Opens the `ios/` project in Xcode. Works only on a Mac after `ios/` exists. |

Use a different site for testing:

```powershell
$env:AIDPAL_SITE_URL = "https://staging.example.org"; npm run mobile:sync
```

Store builds must use `https://aidpal.org`. Run `npm run mobile:sync` without the variable, or set it to `https://aidpal.org`, before each store build.

## 1. Disk space

Android Studio, the Android SDK, the emulator and the Gradle cache need about **10 GB** of free space. Check free space on the drive that holds the Android SDK before you install. Open Android Studio's SDK settings if you need to move the SDK to another drive.

## 2. Google Play developer account

1. Go to <https://play.google.com/console/signup>. Sign in with the Google account that will own the app.
2. Pay the one-time registration fee (USD 25 at the time of writing; check the current price in the Play Console).
3. Choose an account type. A personal account needs identity verification. An organization account needs a D-U-N-S number and a business verification.
4. Finish identity verification. Google can take several days.
5. Google requires new personal developer accounts to run a closed test with at least 12 testers for 14 continuous days before production release. Plan for this. Check the current rule in the Play Console before you plan the launch date.

## 3. Apple Developer account

1. Go to <https://developer.apple.com/programs/enroll/> and sign in with an Apple ID that has two-factor authentication on.
2. Pay the annual fee (USD 99 at the time of writing; check the current price on the enrollment page).
3. Choose individual or organization enrollment. An organization needs a D-U-N-S number. Apple checks the identity or the legal entity, which can take days.
4. After approval, sign in to App Store Connect (<https://appstoreconnect.apple.com>) and accept the current agreements.

## 4. Install Android Studio

1. Install Android Studio from <https://developer.android.com/studio>. It includes a JDK (JetBrains Runtime). Use that JDK for Gradle.
2. Open Android Studio and finish the setup wizard. It installs the Android SDK, platform tools and an emulator.
3. In **Settings > Languages & Frameworks > Android SDK**, install the SDK platform that matches `compileSdkVersion` in `android/variables.gradle` (currently 37) and the matching build tools.
4. From the repository root, run `npm run mobile:sync`, then `npm run mobile:android`. Android Studio opens `android/`. Wait for the Gradle sync to finish.
5. Press **Run** to launch the app on an emulator or a USB-connected Android phone. Check these before you build for the store:
   - The live site loads.
   - Back goes to the previous page in the app. On the first page, back closes the app.
   - With airplane mode on, the offline screen appears. Its **Try again** button and privacy link work.

## 5. Create the signing keystore (Android)

Google Play App Signing keeps the signing key on Google's side. You still need an upload key. Create it once and keep it forever. If you lose it, you must ask Google to reset the upload key.

1. Create a keystore outside the repository, for example in `C:\Users\<you>\keys\`. In PowerShell:

   ```powershell
   keytool -genkeypair -v -keystore "C:\Users\<you>\keys\aidpal-upload.jks" -alias aidpal-upload -keyalg RSA -keysize 2048 -validity 10000
   ```

   `keytool` comes with the Android Studio JDK. Use a long random password.
2. Store the keystore file, its passwords and the alias in a password manager, and keep a second encrypted copy offline. Never commit the keystore or its passwords to git. The `.gitignore` already excludes `*.jks`, `*.keystore` and `android/keystore.properties`.
3. Create `android/keystore.properties` (not committed):

   ```properties
   storeFile=C:/Users/<you>/keys/aidpal-upload.jks
   storePassword=<store password>
   keyAlias=aidpal-upload
   keyPassword=<key password>
   ```

   `android/app/build.gradle` reads this file. Without it, release builds are unsigned and Play rejects them.
4. Before each Play upload, increase `versionCode` in `android/app/build.gradle` (it is `1` now). Set `versionName` to the version users see, for example `1.0.1`.

## 6. Build the AAB for Google Play

1. Run `npm run mobile:sync` with `AIDPAL_SITE_URL` unset or set to `https://aidpal.org`.
2. In a terminal:

   ```powershell
   cd android
   .\gradlew.bat bundleRelease
   ```

3. The signed bundle is `android/app/build/outputs/bundle/release/app-release.aab`.
4. In the Play Console, go to **Testing > Internal testing**, create a release and upload the AAB. Use the internal track first, then closed and production tracks.
5. Upload the AAB to Play. Do not upload the APK.

Status: the Gradle signing change in `android/app/build.gradle` has not been run on a machine with the Android SDK. The first `bundleRelease` run may show a Gradle or SDK error. Fix it in Android Studio before you submit.

## 7. Build the iOS app (needs a Mac, use a cloud build)

Apple's tools run only on macOS. You can use a Mac, or a cloud macOS build service. Codemagic is the recommended option for this Capacitor project. EAS Build (Expo) also works, but it is built around Expo, so it needs more setup for a plain Capacitor project.

Generate the iOS project once, on a Mac:

```bash
cd <path to this repository>
npm ci
npx cap add ios
npx cap sync ios
```

Then commit the generated `ios/` folder, but exclude `ios/App/Pods`, `ios/App/App/public` and the DerivedData folders. Check the `.gitignore` that Capacitor writes into `ios/`.

Codemagic setup (no Mac needed):

1. Sign in at <https://codemagic.io> with GitHub and add this repository.
2. In **Developer Portal > Integrations**, add an App Store Connect API key:
   - In App Store Connect, open **Users and Access > Integrations > App Store Connect API**.
   - Create a key with the **App Manager** role. Download the `.p8` file once and note the key ID and issuer ID.
   - Add the key to Codemagic. Codemagic can create the signing certificate and provisioning profile for bundle ID `org.aidpal.app`.
3. Create the app record in App Store Connect: **Apps > + > New App**, platform iOS, name `AidPal`, bundle ID `org.aidpal.app` (register it under **Identifiers** first if it does not appear), SKU for example `aidpal-ios`.
4. Create a `codemagic.yaml` workflow (or use the UI) with these steps: `npm ci`, `npx cap sync ios`, then build the archive with Xcode (`xcode-project build-ipa`) using the iOS project in `ios/App`. Set the build number (`CFBundleVersion`) higher on each upload.
5. Run the workflow. Codemagic uploads the build to TestFlight when you enable App Store Connect publishing.
6. Test the TestFlight build on a real iPhone: the live site loads, the offline screen appears in airplane mode, and the privacy link opens.

Do not claim an iOS build exists until a Codemagic (or Mac) build has produced an `.ipa` and TestFlight shows it.

## 8. Store listing requirements

Prepare these before you submit to either store.

**Common assets**

- App icon: 1024 x 1024 PNG, no transparency and no rounded corners (the stores round it).
- Screenshots of the live app on phone sizes. Take them from the emulator or a real device, not from a mock-up.
- Short description and full description. Describe AidPal as a community site for groups, events and volunteering (see `docs/privacy-notice.md`).
- Privacy policy URL: a public page that shows the privacy notice. The notice is in `docs/privacy-notice.md`, but the website has no `/privacy` route yet. Publish it at `https://aidpal.org/privacy` before submitting. Both stores check this URL.
- Support email and website.
- Test account for reviewers: AidPal needs sign-in, so give both stores a working login and any steps needed to reach the main screens.

**Google Play**

- Feature graphic: 1024 x 500 PNG or JPG.
- Phone screenshots: at least two, 16:9 or 9:16, each side 320 to 3840 px.
- **Data safety form** (Policy > App content > Data safety). Declare what the app collects and why. Based on the privacy notice, the form covers account data (email, display name), profile and location data (city/country when the user sets it), content the user posts (photos, comments, messages), and video plays. Answer for transmission (encrypted in transit) and whether users can request deletion (the settings page has account deletion).
- **Content rating** questionnaire (Policy > App content > Content rating). Answer it honestly. It covers user-generated content and chat, so answer yes to user interaction.
- **Target audience**: do not select children (under 13) unless you have a children's compliance plan. AidPal is not designed for children.
- **Ads declaration**: no ads.
- **App access**: the test account login above.
- **News apps and government apps** questions: answer as they apply.

**Apple App Store**

- App Store screenshots: at least the 6.9-inch iPhone size (1290 x 2796 or 1320 x 2868).
- Subtitle (30 characters), promotional text, keywords, category (Social Networking).
- **App Privacy** details (the privacy "nutrition label") in App Store Connect. Declare the same data as the Play data safety form, and link the privacy policy URL.
- **Age rating** questionnaire. Answer for user-generated content and unrestricted web access if they apply.
- **Account deletion**: Apple requires an in-app way to delete the account (guideline 5.1.1(v)). AidPal has it in **Settings > Delete account**. Keep it reachable in the mobile shell.
- **User-generated content**: Apple requires reporting, filtering and blocking (guideline 1.2). AidPal has content reports (`src/components/ReportButton.tsx`). Confirm that users can block other users before you submit. Without a block feature, expect a rejection.

## 9. App Store review risk: minimum functionality (guideline 4.2)

Apple can reject a web-only wrapper under guideline 4.2 (minimum functionality) when the app is only a website in a shell. The reviewer decides this, not the tooling.

The current shell has these native features:

- Remote site load through the native WebView.
- Offline and error screen (`mobile/www/offline.html`) with retry and privacy notice link.
- Native Android back-button handling.
- Native app icon and splash screen (Capacitor defaults; replace them with AidPal artwork).

These are thin. Before you submit to Apple, consider adding at least one feature that the website cannot provide on its own, for example:

- Native push notifications through `@capacitor/push-notifications`. The website has web push today (`src/app/settings/PushToggle.tsx`), but the native shell does not register for APNs or FCM yet.
- Native share sheet through `@capacitor/share` for events and groups.
- Native camera or photo picker for uploads, so users do not go through the browser file picker.

Each one changes the app, so pick them with the product owner. Do not add them only to pass review.

**Review notes to paste into App Store Connect** (edit the placeholders):

> AidPal is a community site for civic and community good. Users create groups, post events and volunteering opportunities, share photos, comment, send messages, and connect with people nearby. The app is a native iOS shell around the public website at https://aidpal.org. The shell adds an offline screen that appears when the site cannot be reached, a retry button, a link to the privacy notice, and native icon and splash screen. [Add any native features you ship, for example push notifications.]
>
> To review the app, sign in with the test account below. Test account email: [TEST_EMAIL]. Password: [TEST_PASSWORD]. The test account is in the Groups and Events sections, so you can see group and event pages after sign-in.
>
> Account deletion: Settings > Delete account. Content reporting: the report button on posts, comments and groups. Privacy notice: https://aidpal.org/privacy.

Replace the placeholders. Do not paste real personal passwords. Create a dedicated reviewer account and remove it after review.

## 10. Checklist

- [ ] Google Play developer account created and verified.
- [ ] Apple Developer Program enrollment approved.
- [ ] Android Studio installed, about 10 GB free.
- [ ] Keystore created, stored in a password manager, backed up offline.
- [ ] `android/keystore.properties` created locally (not committed).
- [ ] `versionCode` increased for this upload.
- [ ] `bundleRelease` produces `app-release.aab` without errors.
- [ ] Mac or Codemagic build produces an iOS `.ipa`; TestFlight install works.
- [ ] `https://aidpal.org/privacy` is live and matches the store data disclosures.
- [ ] Reviewer test account works; account deletion and reporting are reachable.
- [ ] Store listing assets uploaded (icons, screenshots, feature graphic, descriptions).
- [ ] Play data safety form and Apple App Privacy details filled in.
- [ ] Content rating and age rating answered.
- [ ] Review notes pasted; guideline 4.2 risk reviewed.
