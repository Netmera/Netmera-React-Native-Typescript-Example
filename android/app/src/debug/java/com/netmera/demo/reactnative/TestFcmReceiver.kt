package com.netmera.demo.reactnative

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import io.invertase.firebase.messaging.ReactNativeFirebaseMessagingReceiver

/**
 * Debug builds only. Only Google Play services may send an FCM message to the Firebase Messaging
 * receiver, so e2e tests send it here (`adb shell am broadcast`) and it is passed on unchanged.
 */
class TestFcmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val message = intent.extras ?: return
        context.sendBroadcast(Intent(context, ReactNativeFirebaseMessagingReceiver::class.java).putExtras(message))
    }
}
