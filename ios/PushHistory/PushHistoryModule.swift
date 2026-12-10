//
//  PushHistoryModule.swift
//  NetmeraTSExample
//
//  Copyright © 2026 Netmera Research. All rights reserved.
//

import React
import UIKit
import UserNotifications

/// App-side front door to `PushHistoryStore`.
///
/// Native hooks (willPresent, didReceive response, didReceiveRemoteNotification) record here directly;
/// the service extension writes to the store itself.
enum PushHistoryRecorder {
  static func record(_ notification: UNNotification, source: PushHistoryEntry.Source) {
    PushHistoryStore.shared.record(
      userInfo: notification.request.content.userInfo,
      source: source,
      appState: currentAppState,
      requestIdentifier: notification.request.identifier
    )
  }

  static func record(userInfo: [AnyHashable: Any], source: PushHistoryEntry.Source) {
    PushHistoryStore.shared.record(userInfo: userInfo, source: source, appState: currentAppState)
  }

  static var currentAppState: PushHistoryEntry.AppState {
    let read: () -> PushHistoryEntry.AppState = {
      switch UIApplication.shared.applicationState {
      case .active: return .active
      case .inactive: return .inactive
      case .background: return .background
      @unknown default: return .unknown
      }
    }
    return Thread.isMainThread ? read() : DispatchQueue.main.sync(execute: read)
  }
}

/// JS side of the push history: the Push History screen reads it, and the SDK's didReceive / didOpen
/// (delivered to JS by the Netmera bridge) are recorded through it.
@objc(PushHistory)
final class PushHistoryModule: RCTEventEmitter {
  private static let changedEvent = "PushHistoryChanged"

  private let store = PushHistoryStore.shared
  private var hasListeners = false
  private var observer: NSObjectProtocol?

  override init() {
    super.init()
    observer = NotificationCenter.default.addObserver(
      forName: PushHistoryStore.didChangeNotification, object: nil, queue: .main
    ) { [weak self] _ in
      guard let self, self.hasListeners else { return }
      self.sendEvent(withName: Self.changedEvent, body: nil)
    }
  }

  deinit {
    if let observer {
      NotificationCenter.default.removeObserver(observer)
    }
  }

  override static func requiresMainQueueSetup() -> Bool { false }

  override func supportedEvents() -> [String] { [Self.changedEvent] }

  // `hasListeners` is read on main by the observer.
  override func startObserving() { DispatchQueue.main.async { self.hasListeners = true } }

  override func stopObserving() { DispatchQueue.main.async { self.hasListeners = false } }

  @objc func entries(_ resolve: RCTPromiseResolveBlock, rejecter _: RCTPromiseRejectBlock) {
    resolve(store.entries().map(Self.jsValue))
  }

  @objc func recordSdkPush(
    _ payloadJSON: String,
    source: String,
    resolver resolve: RCTPromiseResolveBlock,
    rejecter reject: RCTPromiseRejectBlock
  ) {
    guard
      let source = PushHistoryEntry.Source(rawValue: source),
      source == .sdkDidReceive || source == .sdkDidOpen
    else {
      reject("bad_args", "source must be sdkDidReceive or sdkDidOpen", nil)
      return
    }
    let entry = store.record(payloadJSON: payloadJSON, source: source, appState: PushHistoryRecorder.currentAppState)
    resolve(entry.map { ["id": $0.id, "contentKey": $0.contentKey] })
  }

  @objc func remove(_ id: String) {
    store.remove(id: id)
  }

  @objc func clear() {
    store.removeAll()
  }

  private static func jsValue(_ entry: PushHistoryEntry) -> [String: Any] {
    [
      "id": entry.id,
      "contentKey": entry.contentKey,
      "requestIdentifier": entry.requestIdentifier ?? NSNull(),
      "title": entry.title ?? NSNull(),
      "body": entry.body ?? NSNull(),
      "receivedAt": entry.receivedAt.timeIntervalSince1970 * 1000,
      "receivedInForeground": entry.receivedInForeground,
      "wasOpened": entry.wasOpened,
      "savedFrom": entry.savedFrom.label,
      "savedFromShort": entry.savedFrom.shortLabel,
      "sources": entry.sources.map(\.label),
      "payloadJSON": entry.payloadJSON,
      "payloadSource": entry.payloadSource.label,
      "isRawPayload": entry.payloadSource.isRawPayload,
      "observations": entry.observations.map {
        ["time": $0.date.timeIntervalSince1970 * 1000, "source": $0.source.label, "appState": $0.appState.rawValue]
      },
    ]
  }
}
