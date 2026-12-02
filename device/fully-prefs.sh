#!/system/bin/sh
# Apply kiosk preferences to Fully Kiosk Browser (free features only). Run as root.
P=/data/data/de.ozerov.fully/shared_prefs/de.ozerov.fully_preferences.xml
am force-stop de.ozerov.fully
CTX=$(ls -Z $P | cut -d' ' -f1)   # sed -i drops the MLS categories: restore them at the end
OWN=$(stat -c %u:%g $P)
[ -f /data/adb/ha/fully_preferences.xml.orig ] || cp -p $P /data/adb/ha/fully_preferences.xml.orig
setb() { sed -i "s|<boolean name=\"$1\" value=\"[a-z]*\" />|<boolean name=\"$1\" value=\"$2\" />|" $P; }
sets() { sed -i "s|<string name=\"$1\">[^<]*</string>|<string name=\"$1\">$2</string>|" $P; }
sets startURL 'http://localhost:8123/dashboard-panel/home'
setb launchOnBoot true
setb kioskMode false        # Fully kiosk mode (and its HOME launcher) is a PLUS feature -> watermark
sets forceScreenOrientation 2
setb keepScreenOn true
setb showStatusBar false
setb showNavigationBar false
setb showActionBar false
setb forceImmersive true
setb reloadOnInternet false   # HA is on localhost; reloading on every internet blip just blanks the panel (2026-12-02)
sets reloadPageFailure 15
setb waitInternetOnReload false
setb enablePullToRefresh false
setb enableZoom false
setb webviewLongTap false
setb disableContextMenu true
setb webviewOverscroll false
setb swipeNavigation false
setb showMenuHint false
setb deleteWebstorageOnReload false
setb deleteCookiesOnReload false
chown $OWN $P; chmod 660 $P; chcon "$CTX" $P
ls -lZ $P
