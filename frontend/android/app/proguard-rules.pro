# Capacitor bridge + plugins
-keep public class * extends com.getcapacitor.Plugin { *; }
-keep public class * extends com.getcapacitor.BridgeActivity { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod *;
}

# Capacitor Firebase (Capawesome)
-keep class io.capawesome.capacitorjs.plugins.firebase.** { *; }

# WebView / JS interface
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Google Play Billing (native-purchases)
-keep class com.android.billingclient.** { *; }
-keep class ee.forgr.nativepurchases.** { *; }

# Firebase (Auth, Messaging, Installations)
-keep class com.google.firebase.** { *; }
-keep class com.google.android.gms.** { *; }
-keep class androidx.credentials.** { *; }
-dontwarn com.google.android.gms.**

# Firebase Authentication (Google / Apple OAuth no Android)
-keep class com.google.firebase.auth.** { *; }
-keep class com.google.android.gms.auth.** { *; }

# Firebase Authentication (providers opcionais — Facebook não usado)
-dontwarn com.facebook.**
-dontwarn com.facebook.CallbackManager$Factory
-dontwarn com.facebook.CallbackManager
-dontwarn com.facebook.FacebookCallback
-dontwarn com.facebook.login.LoginManager
-dontwarn com.facebook.login.widget.LoginButton

# Stack traces legíveis no Play Console (com mapping.txt)
-keepattributes SourceFile,LineNumberTable,Exceptions,InnerClasses,Signature
-renamesourcefileattribute SourceFile
