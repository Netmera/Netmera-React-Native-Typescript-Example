import UIKit
import React
import RNNetmera
import NetmeraNotification
import Firebase

@main
class AppDelegate: UIResponder, UIApplicationDelegate, UNUserNotificationCenterDelegate {
  // RNFBMessaging reads UIApplication.shared.delegate.window at launch; the scene owns the real window.
  var window: UIWindow?

  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey : Any]? = nil
  ) -> Bool {
    UNUserNotificationCenter.current().delegate = self
    
    // Call before RNNetmera.initNetmera()
    FirebaseApp.configure()
    
    initializeNetmera()
    Netmera.setPushDelegate(self)
    
    return true
  }
  // Add it if you are using Firebase.
  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
      PushHistoryRecorder.record(notification, source: .willPresent)
      if #available(iOS 14, *) {
        completionHandler([.banner, .list, .badge, .sound])
      } else {
        completionHandler([.alert, .badge, .sound])
      }
  }
  
  // Add it if you are using Firebase.
  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: @escaping () -> Void
  ) {
    PushHistoryRecorder.record(response.notification, source: .didReceiveResponse)
    completionHandler()
  }

  func application(
    _ application: UIApplication,
    didReceiveRemoteNotification userInfo: [AnyHashable: Any],
    fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
  ) {
    PushHistoryRecorder.record(userInfo: userInfo, source: .remoteNotification)
    completionHandler(.noData)
  }

  private func initializeNetmera() {
      // Netmera config from iOS Settings (Config/NetmeraConfigProvider)
      NetmeraConfigProvider.registerSettingsBundleDefaults()
      let (apiKey, baseUrl) = NetmeraConfigProvider.configFromSettings()
      
      let netmeraParams = NetmeraParams(apiKey: apiKey, baseUrl: baseUrl, appGroupName: "group.com.netmera.demo.reactnative")
      RNNetmera.initialize(params: netmeraParams)
  }
}

extension AppDelegate: NetmeraPushDelegate {
    func urlOpeningDecision(for url: URL, push: NetmeraBasePush) -> PushDelegateDecision {
      .sdkHandles
    }
    
    func openURL(_ url: URL, for push: NetmeraBasePush) {
      RNNetmeraRCTEventEmitter.openURL(url, forPushObject: push)
    }
}
