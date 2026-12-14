# Add project specific ProGuard rules here.
# By default, the flags in this file are appended to flags specified
# in /usr/local/Cellar/android-sdk/24.3.3/tools/proguard/proguard-android.txt
# You can edit the include path and order by changing the proguardFiles
# directive in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# react-native-reanimated
-keep class com.swmansion.reanimated.** { *; }
-keep class com.facebook.react.turbomodule.** { *; }

# Add any project specific keep options here:

# Notifee + React Native New Architecture (reflection em HeadlessTask / ReactHost)
-keep class com.voltprecision.app.MainApplication { *; }
-keep class com.facebook.react.defaults.DefaultNewArchitectureEntryPoint { *; }
-keep class com.facebook.react.ReactApplication { *; }
-keep class com.facebook.react.ReactHost { *; }
-keep class * implements com.facebook.react.ReactHost { *; }
-keep class com.facebook.react.runtime.** { *; }
-keep class com.facebook.react.ReactInstanceEventListener { *; }
-keep class io.invertase.notifee.** { *; }
-keep class app.notifee.core.** { *; }
