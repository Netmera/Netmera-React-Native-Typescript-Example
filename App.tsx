/**
 * Sample React Native App
 * https://github.com/facebook/react-native
 *
 * @format
 * @flow strict-local
 */

import React, {useEffect} from 'react';
import {EmitterSubscription, Linking, StatusBar, View} from 'react-native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {createStaticNavigation, useNavigationContainerRef} from '@react-navigation/native';
import {
  createNativeStackNavigator,
  NativeStackNavigationOptions,
} from '@react-navigation/native-stack';
import Coupons from './src/screens/Coupons';
import Core from './src/screens/Core';
import Events from './src/screens/Events';
import EventList from './src/screens/EventList';
import Location from './src/screens/Location';
import Notification from './src/screens/Notification';
import Toast from 'react-native-toast-message';
import PushEventModal from './src/components/PushEventModal';
import UserCategoryPreferences from './src/screens/UserCategoryPreferences';
import CategoryChannelPreferences from './src/screens/CategoryChannelPreferences';
import CategoryChannelList from './src/screens/CategoryChannelList';
import ChannelCategories from './src/screens/ChannelCategories';
import User from './src/screens/User';
import Inbox from './src/screens/Inbox';
import InboxDetail from './src/screens/InboxDetail';
import Settings from './src/screens/Settings';
import Profile from './src/screens/Profile';
import Permissions from './src/screens/Permissions';
import InAppMessages from './src/screens/InAppMessages';
import PushHistory from './src/screens/PushHistory';
import {recordRemoteMessage} from './src/pushHistory/pushHistory';
import RemoteConfig from './src/screens/RemoteConfig';
import AutoTrackingAutomation, {
  AutoTrackingAutomationModal,
  AutoTrackingAutomationPlain,
} from './src/screens/AutoTrackingAutomation';
import AutoTrackTest from './src/screens/AutoTrackTest';
import AutoTrackFlatListTest from './src/screens/AutoTrackFlatListTest';
import StackNavTest from './src/screens/StackNavTest';
import {Netmera, NetmeraAnalyticProvider} from 'react-native-netmera';
import {isAndroid} from './src/helpers/DeviceUtils';
import {deliverTestPush} from './src/helpers/TestPush';
import MenuScreen from './src/menu/MenuScreen';
import {menus} from './src/menu/menus';
import AppColors from './src/ui/AppColors';
import { getApp } from '@react-native-firebase/app';
import { getMessaging, getToken, onMessage } from '@react-native-firebase/messaging';
import {HmsPushEvent, HmsPushInstanceId, RNRemoteMessage} from '@hmscore/react-native-hms-push';
import DeviceInfo from 'react-native-device-info';

const screenOptions: NativeStackNavigationOptions = {
  headerStyle: {backgroundColor: AppColors.surface},
  headerTintColor: AppColors.primary,
  headerTitleStyle: {color: AppColors.label},
};

const RootStack = createNativeStackNavigator({
  initialRouteName: 'Home',
  screenOptions,
  screenLayout: ({route, children}) => (
    <View testID={`screen.${route.name}`} style={{flex: 1}}>
      {children}
    </View>
  ),
  screens: {
    Home: {screen: MenuScreen, options: {title: menus.Home.title}},
    Notification: Notification,
    UserMenu: {screen: MenuScreen, options: {title: menus.UserMenu.title}},
    Core: Core,
    UserCategoryPreferences: {
      screen: UserCategoryPreferences,
      options: {title: 'Category Preferences'},
    },
    CategoryChannelPreferences: CategoryChannelPreferences,
    CategoryChannelList: {screen: CategoryChannelList, options: {title: 'Channel Preferences'}},
    ChannelCategories: ChannelCategories,
    Coupons: Coupons,
    Events: Events,
    CommerceEvents: {screen: EventList, options: {title: 'Commerce Events'}},
    MediaEvents: {screen: EventList, options: {title: 'Media Events'}},
    GeneralEvents: {screen: EventList, options: {title: 'General Events'}},
    Inbox: Inbox,
    InboxDetail: {screen: InboxDetail, options: {title: 'Message', presentation: 'modal'}},
    User: {screen: User, options: {title: 'User Identify'}},
    Profile: {screen: Profile, options: {title: 'User Update'}},
    Settings: Settings,
    Location: Location,
    Permissions: {screen: Permissions, options: {title: 'User Settings'}},
    InAppMessages: {screen: InAppMessages, options: {title: 'In-App Messages'}},
    PushHistory: {screen: PushHistory, options: {title: 'Push History'}},
    RemoteConfig: {screen: RemoteConfig, options: {title: 'Remote Config'}},
    Autotracking: {screen: MenuScreen, options: {title: menus.Autotracking.title}},
    AutoTrackingAutomation: {
      screen: AutoTrackingAutomation,
      options: {title: 'Autotracking Automation'},
    },
    AutoTrackingAutomationPlain: {
      screen: AutoTrackingAutomationPlain,
      options: {title: 'Plain Screen'},
    },
    AutoTrackingAutomationModal: {
      screen: AutoTrackingAutomationModal,
      options: {presentation: 'fullScreenModal', headerShown: false},
    },
    AutoTrackTest: AutoTrackTest,
    AutoTrackFlatListTest: AutoTrackFlatListTest,
    StackNavTest: {screen: StackNavTest, options: {headerShown: false}},
  },
});

const Navigation = createStaticNavigation(RootStack);

const App = () => {
  const navRef = useNavigationContainerRef();

  useEffect(() => {
    Netmera.getInitialURL().then(url => {
      console.log('Netmera initial url: ', url);
      if (url) {
        Toast.show({
          type: 'success',
          text1: `Initial url: ${url}`,
        });
      }
    });

    Linking.getInitialURL().then(url => {
      console.log('Linking initial url: ', url);
      if (url) {
        Toast.show({
          type: 'success',
          text1: `Initial linking url: ${url}`,
        });
      }
    });

    Linking.addEventListener('url', event => {
      if (deliverTestPush(event.url)) {
        return;
      }
      console.log('Linking foreground url: ', event.url);
      Toast.show({
        type: 'success',
        text1: `Foreground url: ${event.url}`,
      });
    });

    Netmera.onWidgetUrlTriggered(url => {
      console.log('Netmera triggered widget url: ', url);
      Toast.show({
        type: 'success',
        text1: `Widget URL handle by app: ${url}`,
      });
    });

    //FCM methods
    const fcmMessaging = getMessaging(getApp());
    getToken(fcmMessaging)
      .then((pushToken: string) => {
        console.log('pushToken: ' + pushToken);
        Netmera.onNetmeraNewToken(pushToken);
      })
      .catch(error => console.log('FCM token error: ', error));

    const unsubscribeFcmMessages = onMessage(fcmMessaging, async remoteMessage => {
      console.log(JSON.stringify(remoteMessage));
      recordRemoteMessage(remoteMessage.data as {[key: string]: string} | undefined, 'fcm');
      if (
        Netmera.isNetmeraRemoteMessage(
          remoteMessage.data as {[key: string]: string},
        )
      ) {
        Netmera.onNetmeraFirebasePushMessageReceived(
          remoteMessage.from,
          remoteMessage.data as {[key: string]: string},
        );
      }
    });
    return unsubscribeFcmMessages;
  }, []);

  useEffect(() => {
    if (!isAndroid()) {
      return;
    }
    let mounted = true;
    let hmsMessages: EmitterSubscription | undefined;
    DeviceInfo.hasHms().then((hmsAvailable) => {
      if (!hmsAvailable || !mounted) {
        return;
      }
      //HMS methods
      HmsPushInstanceId.getToken('')
          .then((result) => {
            // @ts-ignore
            Netmera.onNetmeraNewToken(result.result);
          })
          .catch((err) => {
            console.error('[getToken] Error/Exception: ' + JSON.stringify(err));
          });

      // Typed as void, but returns the emitter subscription.
      hmsMessages = HmsPushEvent.onRemoteMessageReceived((event: any) => {
        // @ts-ignore
        const remoteMessage = new RNRemoteMessage(event.msg);
        let data = JSON.parse(remoteMessage.getData());
        recordRemoteMessage(data, 'hms');
        if (Netmera.isNetmeraRemoteMessage(data)) {
          Netmera.onNetmeraHuaweiPushMessageReceived(
              remoteMessage.getFrom(),
              data,
          );
        }
      }) as unknown as EmitterSubscription;
    });
    return () => {
      mounted = false;
      hmsMessages?.remove();
    };
  }, []);

  return (
    <GestureHandlerRootView style={{flex: 1}}>
      <SafeAreaProvider>
        <NetmeraAnalyticProvider navigationRef={navRef}>
          <StatusBar barStyle="dark-content" backgroundColor={AppColors.surface} />
          <Navigation ref={navRef} />
          <PushEventModal />
          <Toast />
        </NetmeraAnalyticProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
};

export default App;
