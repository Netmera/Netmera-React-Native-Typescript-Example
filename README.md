# Netmera React Native Typescript Example

NETMERA is a Mobile Application Engagement Platform. We offer a series of development tools and app communication features to help your mobile business ignite and soar.

This is a TypeScript example project demonstrating the integration of the [react-native-netmera](https://github.com/Netmera/netmera-sdk-react-native) SDK. It covers push notifications (FCM + HMS), in-app messaging, push inbox, analytics events, user identification, user profile attributes, permissions, coupons, geofence/location, and deeplink handling for both Android and iOS.

## Running the Example

**Install dependencies:**

```
npm install
```

**iOS pods:**

```
npm run pod-install
```

The first iOS build downloads the Netmera Swift package, which can take a few minutes.

**Start Metro:**

```
npm start
```

**Run Android:**

```
npm run android
```

**Run iOS:**

```
npm run ios
```

## Setup - Android Part

1. Create and register your app in [Firebase console](https://firebase.google.com/).

2. Download `google-services.json` file and place it into android/app/ folder.

3. In your project's `android/build.gradle`, add the Google Services and Huawei AGConnect plugins and the Huawei and Netmera repositories.

```
buildscript {
    repositories {
        google()
        mavenCentral()
        maven { url 'https://developer.huawei.com/repo/' }
    }

    dependencies {
        classpath 'com.google.gms:google-services:4.5.0'
        classpath 'com.huawei.agconnect:agcp:1.9.3.300'
    }
}

allprojects {
    repositories {
        maven { url 'https://maven.google.com' }
        maven { url 'https://developer.huawei.com/repo/' }
        maven { url "https://release.netmera.com/release/android" }
    }
}
```

4. Add the following into the top of `android/app/build.gradle`.

```
apply plugin: 'com.google.gms.google-services'
apply plugin: 'com.huawei.agconnect'
```

5. Initialize the Netmera SDK in your Application class.

```kotlin
class MainApplication : Application(), ReactApplication {

    override fun onCreate() {
        super.onCreate()
        loadReactNative(this)

        val netmeraConfiguration = RNNetmeraConfiguration.Builder()
            .firebaseSenderId(<YOUR GCM SENDER ID>)
            .huaweiSenderId(<YOUR HMS SENDER ID>)
            .apiKey(<YOUR NETMERA API KEY>)
            .logging(true) // This is for enabling Netmera logs.
            .build(this)

        RNNetmera.initNetmera(netmeraConfiguration)
    }
}
```

## Setup - iOS Part

The native Netmera iOS SDK is installed with **Swift Package Manager (SPM)**. You don't add it yourself: `pod install` adds the [Netmera swift-sdk](https://github.com/Netmera/swift-sdk) package to your Xcode project and sets up your app target to include the Netmera frameworks, including a `[RNNetmera] Netmera Swift package` build phase. No Podfile change is needed, and it works with or without `use_frameworks!`.

react-native-netmera sets the version of the Netmera package: each `pod install` sets it to the native SDK version this react-native-netmera release uses, so don't change it in Xcode. You get a newer native SDK by updating react-native-netmera.

1. Navigate to ios folder in your terminal and run the following command.

```
$ pod install
```

The first build downloads the Netmera package, which can take a few minutes. Commit the `Package.resolved` file that Xcode creates under `YourApp.xcworkspace/xcshareddata/swiftpm/`.

`pod install` prints `[SPM] WARNING!!! Pod RNNetmera is using swift package(s) ... with static linking` unless you run it with `USE_FRAMEWORKS=dynamic`. You can ignore it: react-native-netmera handles both static and dynamic pods.

With React Native 0.87 or later and no `use_frameworks!` in your Podfile, the build fails with `Umbrella for module '...' already covers this directory` if another library in your app also installs a Swift package through `spm_dependency` (for example react-native-auth0). This comes from React Native. To avoid it, add `use_frameworks! :linkage => :static` to your app target in the Podfile and run `pod install` again.

2. Enable push notifications for your project
   1. If you have not generated a valid push notification certificate yet,
      generate one and then export by following the steps explained in [Configuring Push Notifications section of App Distribution Guide](https://developer.apple.com/documentation/usernotifications/setting_up_a_remote_notification_server/establishing_a_certificate-based_connection_to_apns#2947597)
   2. Export the generated push certificate in .p12 format and upload to Netmera Dashboard.
   3. Enable Push Notifications capability for your application as explained in [Enable Push Notifications](https://developer.netmera.com/en/IOS/Quick-Start#enable-push-notifications) guide.
   4. Enable Remote notifications background mode for your application as explained in [Configuring Background Modes](https://developer.apple.com/documentation/usernotifications/setting_up_a_remote_notification_server/pushing_background_updates_to_your_app#2980038) guide.

3. Add the `Netmera-Config.plist` file to your ios/YOUR-APP directory.

```
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
    <dict>
        <key>sdk_params</key>
        <dict>
            <key>api_key</key>
            <string>YOUR-API-KEY</string>
        </dict>
    </dict>
</plist>
```

- If you are using Netmera on-premises, you must add your server URL as the base_url key inside sdk_params.

```
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
    <dict>
        <key>sdk_params</key>
        <dict>
            ...
            <key>base_url</key>
            <string>YOUR-BASE-URL</string>
        </dict>
    </dict>
</plist>
```

4. Shape your AppDelegate.swift as following.

#### AppDelegate.swift

- Add the following to the top of AppDelegate.swift file.

```
import RNNetmera
```

- Add the following line into the `didFinishLaunchingWithOptions` method.

```
RNNetmera.initNetmera()
```

5. In order to use Media Push, follow the instructions in [Netmera Product Hub](https://user.netmera.com/netmera-developer-guide/platforms/ios/new-ios-swift/push-notifications/media-push) to create your Notification Service Extension and Notification Content Extension targets. Then link the Netmera products to them. `pod install` has already added the Netmera Swift package to your project, so you don't add the package again:

   1. In Xcode, select your Notification Service Extension target → **General** → **Frameworks and Libraries** → **+**, and add `NetmeraNotificationServiceExtension`.
   2. Select your Notification Content Extension target → **General** → **Frameworks and Libraries** → **+**, and add `NetmeraNotificationContentExtension`.

   Both come from the same package as your app, so they stay on the version react-native-netmera uses when you upgrade. The `[RNNetmera] Netmera Swift package` build phase embeds these frameworks in your app, where the extensions load them from.

6. In order to use the widget URL callback, add these lines into `AppDelegate.swift` file.

```
import NetmeraNotification

...
  override func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey : Any]? = nil) -> Bool {
    ...
    Netmera.setPushDelegate(self)
    ..
  }
...

extension AppDelegate: NetmeraPushDelegate {
  func urlOpeningDecision(for url: URL, push: NetmeraNotificationCore.NetmeraBasePush) -> PushDelegateDecision {
    return .sdkHandles
  }

  func openURL(_ url: URL, for push: NetmeraNotificationCore.NetmeraBasePush) {
    RNNetmeraRCTEventEmitter.openURL(url, forPushObject: push)
  }
}
```

## Setup - React Native Part

1. Create a new `NetmeraPushHeadlessTask.ts` inside your React Native project.

```ts
import type {
  NetmeraPushObject,
  NetmeraInteractiveAction,
  NetmeraCarouselObject,
} from 'react-native-netmera';

export const onPushRegister = async (data: { pushToken: string }) => {
  console.log('onPushRegister: ', data);
};

export const onPushReceive = async (push: NetmeraPushObject) => {
  console.log('onPushReceive: ', push);
};

export const onPushOpen = async (push: NetmeraPushObject) => {
  console.log('onPushOpen: ', push);
};

// Android only: iOS does not report notification dismissals.
export const onPushDismiss = async (push: NetmeraPushObject) => {
  console.log('onPushDismiss: ', push);
};

export const onPushButtonClicked = async (
  push: NetmeraPushObject,
  action?: NetmeraInteractiveAction
) => {
  console.log('onPushButtonClicked: ', push);
  console.log('Clicked action: ', action);
};

export const onCarouselObjectSelected = async (
  push: NetmeraPushObject,
  carouselItem?: NetmeraCarouselObject
) => {
  console.log('onCarouselObjectSelected: ', push);
  console.log('Selected carousel item: ', carouselItem);
};
```

2. Register push lifecycle callbacks inside your `index.js` file.

```js
import { AppRegistry } from 'react-native';
import App from './src/App';
import { name as appName } from './app.json';
import { Netmera } from 'react-native-netmera';

import {
  onCarouselObjectSelected,
  onPushButtonClicked,
  onPushDismiss,
  onPushOpen,
  onPushReceive,
  onPushRegister,
} from './NetmeraPushHeadlessTask';

Netmera.setPushLifecycleCallbacks(
  onPushRegister,
  onPushReceive,
  onPushOpen,
  onPushDismiss,
  onPushButtonClicked,
  onCarouselObjectSelected
);

// This should be called after Netmera.setPushLifecycleCallbacks.
AppRegistry.registerComponent(appName, () => App);
```

3. If you have custom Firebase Messaging integration, please see usage below.

1- Add the following line to your `AndroidManifest.xml` file inside the `application` tag to remove Netmera's default FCM service

```
<service
    android:name="com.netmera.nmfcm.NMFirebaseService"
    tools:node="remove" />
```

2- Update `FirebaseMessaging` methods like below

```
messaging()
   .getToken(firebase.app().options.messagingSenderId)
   .then(pushToken => {
       Netmera.onNetmeraNewToken(pushToken)
});

messaging().onMessage(async remoteMessage => {
   if (Netmera.isNetmeraRemoteMessage(remoteMessage.data)) {
       Netmera.onNetmeraFirebasePushMessageReceived(remoteMessage.from, remoteMessage.data)
   }
});

messaging().setBackgroundMessageHandler(async (remoteMessage) => {
    if (Netmera.isNetmeraRemoteMessage(remoteMessage.data)) {
        Netmera.onNetmeraFirebasePushMessageReceived(remoteMessage.from, remoteMessage.data)
    }
});

```

4. If you have custom Huawei Messaging integration, please see usage below.

1- Add the following line to your `AndroidManifest.xml` file inside the `application` tag to remove Netmera's default HMS service

```
<service
   android:name="com.netmera.nmhms.NMHuaweiService"
   tools:node="remove" />
```

2- Update `HuaweiPushKit` methods like below

```
HmsPushInstanceId.getToken("")
   .then((result) => {
       Netmera.onNetmeraNewToken(result.result)
   })

HmsPushEvent.onRemoteMessageReceived((event) => {
  const remoteMessage = new RNRemoteMessage(event.msg);
  let data = JSON.parse(remoteMessage.getData());
  if (Netmera.isNetmeraRemoteMessage(data)) {
    Netmera.onNetmeraHuaweiPushMessageReceived(
      remoteMessage.getFrom(),
      data,
    );
  }
});

HmsPushMessaging.setBackgroundMessageHandler(async dataMessage => {
  const remoteMessage = new RNRemoteMessage(dataMessage);
  let data = JSON.parse(remoteMessage.getData());
  if (Netmera.isNetmeraRemoteMessage(data)) {
    Netmera.onNetmeraHuaweiPushMessageReceived(
        remoteMessage.getFrom(),
        data,
    );
  }
});
```

## Calling React Native methods

##### Identify User Example

```
const identifyUser = () => {
    const user = new NetmeraUser();
    user.userId = <userId>;
    user.email = <email>;
    user.msisdn = <msisdn>;
    user.wpNumber = <whatsappNumber>;

    // Identify user with callback
    Netmera.identifyUser(user, (success, error) => {
      if (success) {
        console.log("User identified successfully")
      } else {
        console.error(error?.message)
      }
    });

    // Identify user without callback
    Netmera.identifyUser(user);
}
```

##### Update User Profile Example

```
const sendUserProfileUpdate = () => {
  const userProfile = new NetmeraUserProfile();
  userProfile.name.set('John');
  userProfile.surname.set('Doe');
  userProfile.dateOfBirth.set(new Date().getTime());
  userProfile.gender.set(Gender.MALE);
  userProfile.externalSegments.set(['segment1', 'segment2']);

  // Update user profile with callback
  Netmera.updateUserProfile(userProfile, (success, error) => {
      if (success) {
          ...
        } else {
          ...
        }
  });

  // Update user profile without callback
  Netmera.updateUserProfile(userProfile);
};
```

##### Sending Event Examples

You can send your events as follows. For more examples, please see the [Events screen](src/screens/Events.tsx) in this example project.

```
  const sendLoginEvent = () => {
    const loginEvent = new NetmeraEventLogin();
    loginEvent.setUserId(<userId>);
    Netmera.sendEvent(loginEvent)
  }

  const sendRegisterEvent = () => {
    const registerEvent = new NetmeraEventRegister();
    registerEvent.setUserId(<userId>);
    Netmera.sendEvent(registerEvent)
  }

  const sendViewCartEvent = () => {
    const viewCartEvent = new NetmeraEventCartView();
    viewCartEvent.setSubTotal(<subTotal>);
    viewCartEvent.setItemCount(<itemCount>);
    Netmera.sendEvent(viewCartEvent)
  }
```

##### Deeplink

In order to manage your deeplinks, use the following method for iOS initial url's

```
Netmera.getInitialURL().then(url => {
   if (url) {
     console.log(url);
   }
 });
```

You can use `Linking` methods as before

##### Widget URL Callback

In order to use the widget URL callback, use `onWidgetUrlTriggered` method as follows.

```
 Netmera.onWidgetUrlTriggered(url => {
   console.log('Netmera triggered widget url: ', url);
 });
```

##### Push Notification Permissions

If you don't request notification permission at runtime, you can request it by calling the `requestPushNotificationAuthorization()` method.
Note: Notification runtime permissions are required on Android 13 (API 33) or higher.
Therefore, before calling the method, make sure your project targets an API of 33 and above.

```
  Netmera.requestPushNotificationAuthorization()
  .then((isGranted) => {
    ...
  });
```

You can call the `checkNotificationPermission()` method if you need to know the status of permissions.

```
 Netmera.checkNotificationPermission().then(status => {
   //NotificationPermissionStatus.NotDetermined
   //NotificationPermissionStatus.Blocked
   //NotificationPermissionStatus.Denied
   //NotificationPermissionStatus.Granted
 });
```

##### Netmera Inbox Examples

You can fetch the Netmera inbox as following. For more detailed usage, please see the [Inbox screen](src/screens/Inbox.tsx) in this example project.

```
 const fetchInbox = async () => {
     try {
         const netmeraInboxFilter = new NetmeraInboxFilter();
         netmeraInboxFilter.status = NMInboxStatus.STATUS_UNREAD;
         netmeraInboxFilter.pageSize = 2; // Fetch two push object
         const inbox = await Netmera.fetchInbox(netmeraInboxFilter);
         console.log("inbox", inbox);
     } catch (e) {
         console.log("error", e)
     }
 }
```

##### Netmera Inbox Status Update Examples

You can update the status of inbox messages by passing the push objects returned by `fetchInbox` or `fetchNextPage`. The status must be `STATUS_READ`, `STATUS_UNREAD` or `STATUS_DELETED`.

```
 const markAsRead = async (pushObjects: NetmeraPushObject[]) => {
     try {
         await Netmera.inboxUpdateStatusForPushObjects(pushObjects, NMInboxStatus.STATUS_READ);
     } catch (e) {
         console.log("error", e)
     }
 }
```

Each message is matched by its `pushId` and `pushInstanceId`. If any of them is no longer in the fetched inbox, the call is rejected with code `2021` and nothing is updated. A message leaves the fetched inbox when its new status is outside the fetch filter, so to update the same messages more than once (for example, mark as read and then undo), fetch the inbox with `STATUS_ALL`. The index-based `Netmera.inboxUpdateStatus(fromIndex, toIndex, status)` is deprecated.

##### Netmera Inbox Category Examples

You can fetch the Netmera category as following. For more detailed usage, please see the [Inbox screen](src/screens/Inbox.tsx) in this example project.

```
 const fetchCategory = async () => {
     try {
         const netmeraCategoryFilter = new NetmeraCategoryFilter()
         netmeraCategoryFilter.status = categoryState
         netmeraCategoryFilter.pageSize = 1 // Fetch one by one
         const categories = await Netmera.fetchCategory(netmeraCategoryFilter)
         console.log("categories", categories);
         setCategories(categories)
     } catch (e) {
         console.log("error", e)
     }
 };
```

##### Netmera Getting ExternalId (if exists before)

```
    Netmera.currentExternalId()
```

##### Netmera Popup Presentation

To enable popup presentation, you need to call the `enablePopupPresentation()` method on the page where you want to display the popup.
Note: To show popup on the app start or everywhere in the app, please add this to `index.js` file.

```
 Netmera.enablePopupPresentation();
```

##### Data Start-Stop Transfer

###### Stop Data Transfer Method

The stopDataTransfer() method is a useful feature that can help users to temporarily pause all requests sent by the SDK to the backend.
This can be useful if, for example, the user needs to temporarily halt data transfers due to network issues or other reasons.
Once the issue has been resolved, the user can then restart the data transfer using the startDataTransfer() method.

```
 Netmera.stopDataTransfer();
```

###### Start Data Transfer Method

The startDataTransfer() method is a complementary feature to the stopDataTransfer() method, which allows users to restart any stopped requests.
This can be useful when the user has temporarily paused data transfers and is now ready to resume the transfer. Once the user calls the
startDataTransfer() method, the SDK will attempt to resend any requests that were previously stopped.

```
 Netmera.startDataTransfer();
```

##### Remote Config

For reading the cached config, fetching it and listening for updates, see the [Remote Config screen](src/screens/RemoteConfig.tsx) in this example project.

Please explore the [source code](src/) of this example project for detailed information.

## Autotracking

Netmera Autotracking automatically captures screen transitions via **React Navigation** and tap interactions on **official React Native components** (`Pressable`, `TouchableOpacity`, `Switch`, etc.) without requiring manual instrumentation for each event.

### NetmeraAnalyticProvider

Wrap your app with `NetmeraAnalyticProvider` and pass a `navigationRef` so the provider can subscribe to screen changes. The provider handles both screen tracking and tap tracking based on the configuration received from the Netmera dashboard.

**Dynamic API** (React Navigation v6 / v7):

```tsx
import { useNavigationContainerRef, NavigationContainer } from '@react-navigation/native';
import { NetmeraAnalyticProvider } from 'react-native-netmera';

export default function App() {
  const navigationRef = useNavigationContainerRef();

  return (
    <NetmeraAnalyticProvider navigationRef={navigationRef}>
      <NavigationContainer ref={navigationRef}>
        {/* your navigators */}
      </NavigationContainer>
    </NetmeraAnalyticProvider>
  );
}
```

**Static API** (React Navigation v7):

```tsx
import { useNavigationContainerRef, createStaticNavigation } from '@react-navigation/native';
import { NetmeraAnalyticProvider } from 'react-native-netmera';

const Navigation = createStaticNavigation(RootStack);

export default function App() {
  const navigationRef = useNavigationContainerRef();

  return (
    <NetmeraAnalyticProvider navigationRef={navigationRef}>
      <Navigation ref={navigationRef} />
    </NetmeraAnalyticProvider>
  );
}
```

> **Note:** Use a single `NetmeraAnalyticProvider` per application. The current screen name is stored in a module-level singleton — mounting multiple providers simultaneously will cause them to overwrite each other's screen state.

### Manual action tracking with `Netmera.trackAction`

For components that do not fire standard `onPress` or `onValueChange` events (e.g. third-party dropdowns, custom pickers, gesture-only views), call `Netmera.trackAction` to record the interaction manually.

The method automatically prepends the current screen name to the provided path:

```ts
import { Netmera } from 'react-native-netmera';

Netmera.trackAction('category-selector|Electronics');
// → records: "HomeScreen|category-selector|Electronics"
```

Use the `|` separator to build structured paths (e.g. `component|value`, `list|item-name`).

### Improving tap tracking with `accessibilityLabel` and `testID`

When a tap is detected, Netmera resolves an identifier for the tapped component using the following priority order:

1. **`accessibilityLabel`** — the preferred identifier; human-readable and stable.
2. **`testID`** — used when `accessibilityLabel` is absent.
3. **`placeholder`** — for `TextInput` components with no label or testID.
4. **Child text content** — the text of the first `<Text>` descendant.

If none of the above resolves to a non-empty string the tap is not recorded.

Add `accessibilityLabel` to interactive components that would otherwise produce no identifier (icon buttons, image buttons, custom gesture views):

```tsx
// Icon button — without accessibilityLabel it would produce no identifier
<Pressable
  accessibilityLabel="add-to-cart"
  onPress={handleAddToCart}
>
  <CartIcon />
</Pressable>
```

> **Recommendation:** Prefer `accessibilityLabel` over relying on child text content. Text content can change with copy updates or localisation, causing tracking paths to shift. An explicit label stays stable across UI changes.

For hands-on examples of autotracking integration, see the [Autotracking screens](src/screens/) in this project (`AutoTrackTest.tsx`, `AutoTrackFlatListTest.tsx`, `StackNavTest.tsx`).
