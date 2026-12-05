#!/system/bin/sh
# Build + sign the overlay APK on the tablet (Debian chroot: apt install aapt zipalign apksigner). Run as root:
#   su -mm -c 'sh /data/adb/ha/noedgeswipe/build.sh'
# Input: /data/adb/ha/noedgeswipe/overlay-src. Output: .../PanelNoEdgeSwipe.apk. The signing key lives
# only on the tablet (/data/adb/ha/noedgeswipe/key.p12; any key works for a preinstalled overlay).
set -e
D=/data/adb/ha/noedgeswipe; W=/data/debian/tmp/noedgeswipe
rm -rf $W; mkdir -p $W; cp -r $D/overlay-src $W/src; cp -r $D/android-stub $W/stub
C="/data/adb/ha/ha-chroot.sh run sh -c"
[ -f $D/key.p12 ] || { $C "keytool -genkeypair -keystore /tmp/noedgeswipe/key.p12 -storetype PKCS12 -storepass panelkey -keypass panelkey -alias panel -keyalg RSA -keysize 2048 -validity 36500 -dname CN=panel-overlay >/dev/null 2>&1"; cp $W/key.p12 $D/key.p12; chmod 600 $D/key.p12; }
cp $D/key.p12 $W/key.p12
$C "cd /tmp/noedgeswipe && aapt package -f -x -M stub/AndroidManifest.xml -S stub/res -F fw.apk && aapt package -f -M src/AndroidManifest.xml -S src/res -I fw.apk -F u.apk && zipalign -f -p 4 u.apk a.apk && apksigner sign --ks key.p12 --ks-pass pass:panelkey --key-pass pass:panelkey --out PanelNoEdgeSwipe.apk a.apk && aapt dump resources PanelNoEdgeSwipe.apk | grep -A1 system_gestures && aapt d xmltree PanelNoEdgeSwipe.apk AndroidManifest.xml"
cp $W/PanelNoEdgeSwipe.apk $D/PanelNoEdgeSwipe.apk; rm -rf $W
ls -l $D/PanelNoEdgeSwipe.apk
