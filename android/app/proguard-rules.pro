# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Add any project specific keep options here:

-keep class com.netmera.demo.reactnative.BuildConfig { *; }

# react-native-date-picker uses time4j, which creates AndroidResourceLoader through its no-arg constructor by
# reflection. time4j's own rule keeps only the class, so R8's strict full mode (default since AGP 9, React Native
# 0.87+) removes the constructor and the date-picker module fails to load: the app crashes at launch with
# "react-native-date-picker is not installed correctly".
-keep class net.time4j.android.spi.AndroidResourceLoader { <init>(); }
