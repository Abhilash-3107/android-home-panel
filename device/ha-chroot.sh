#!/system/bin/sh
# Debian chroot helper for the Home Assistant panel.
# Installed at /data/adb/ha/ha-chroot.sh, run as root in the global mount namespace (su -mm).
#   ha-chroot.sh mount            mount proc/sys/dev/tmp into the chroot (idempotent)
#   ha-chroot.sh umount           unmount everything
#   ha-chroot.sh run <cmd...>     run a command inside the chroot as root
#   ha-chroot.sh shell            interactive bash inside the chroot
R=/data/debian

is_mounted() { grep -q " $1 " /proc/mounts; }

do_mount() {
  is_mounted "$R/proc"    || mount -t proc proc "$R/proc"
  is_mounted "$R/sys"     || mount -t sysfs sysfs "$R/sys"
  is_mounted "$R/dev"     || mount -o bind /dev "$R/dev"
  is_mounted "$R/dev/pts" || mount -t devpts -o gid=5,mode=620 devpts "$R/dev/pts"
  is_mounted "$R/tmp"     || mount -t tmpfs -o size=256m,mode=1777 tmpfs "$R/tmp"
  is_mounted "$R/run"     || mount -t tmpfs -o size=32m,mode=755 tmpfs "$R/run"
  mkdir -p "$R/run/shm"; chmod 1777 "$R/run/shm"
}

do_umount() {
  for m in run tmp dev/pts dev sys proc; do
    is_mounted "$R/$m" && umount -l "$R/$m"
  done
}

ENVV="HOME=/root PATH=/root/.local/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin TERM=xterm-256color LANG=C.UTF-8 TZ=Asia/Kolkata"

case "$1" in
  mount)  do_mount ;;
  umount) do_umount ;;
  run)    shift; do_mount; exec chroot "$R" /usr/bin/env -i $ENVV "$@" ;;
  shell)  do_mount; exec chroot "$R" /usr/bin/env -i $ENVV /bin/bash -l ;;
  *) echo "usage: $0 mount|umount|run <cmd>|shell"; exit 1 ;;
esac
