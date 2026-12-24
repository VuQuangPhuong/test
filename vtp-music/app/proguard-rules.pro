# LAME JNI: tên phương thức native phải giữ nguyên.
-keepclasseswithmembernames class * { native <methods>; }
# jaudiotagger tạo khung ID3 bằng reflection.
-keep class org.jaudiotagger.** { *; }
-dontwarn org.jaudiotagger.**
-dontwarn java.awt.**
-dontwarn javax.imageio.**
-dontwarn javax.swing.**
