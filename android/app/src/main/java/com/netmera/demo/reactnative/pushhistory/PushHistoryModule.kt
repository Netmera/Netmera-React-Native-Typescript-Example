/*
 * Copyright (c) 2026 Netmera Research.
 */

package com.netmera.demo.reactnative.pushhistory

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.uimanager.ViewManager

/**
 * JS side of the push history: the Push History screen reads it, and the FCM/HMS message handlers
 * (which run in JS) record through it. SDK callbacks are recorded natively by [PushHistoryPushActionCallbacks].
 */
class PushHistoryModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    private val listener: () -> Unit = {
        if (reactApplicationContext.hasActiveReactInstance()) {
            reactApplicationContext
                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit(CHANGED_EVENT, null)
        }
    }

    override fun getName() = "PushHistory"

    override fun initialize() {
        super.initialize()
        PushHistoryStore.addListener(listener)
    }

    override fun invalidate() {
        PushHistoryStore.removeListener(listener)
        super.invalidate()
    }

    @ReactMethod
    fun entries(promise: Promise) {
        promise.resolve(Arguments.makeNativeArray(PushHistoryStore.entries.map { it.toBridgeMap() }))
    }

    @ReactMethod
    fun recordRemoteMessage(data: ReadableMap, source: String) {
        val messageSource = when (source) {
            "fcm" -> PushHistoryEntry.Source.FCM
            "hms" -> PushHistoryEntry.Source.HMS
            else -> return
        }
        PushHistoryStore.recordMessage(data.toHashMap(), messageSource)
    }

    @ReactMethod
    fun remove(id: String) = PushHistoryStore.remove(id)

    @ReactMethod
    fun clear() = PushHistoryStore.clear()

    // Required by NativeEventEmitter.
    @ReactMethod
    fun addListener(@Suppress("UNUSED_PARAMETER") eventName: String) = Unit

    @ReactMethod
    fun removeListeners(@Suppress("UNUSED_PARAMETER") count: Double) = Unit

    private companion object {
        const val CHANGED_EVENT = "PushHistoryChanged"
    }
}

class PushHistoryPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(PushHistoryModule(reactContext))

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
