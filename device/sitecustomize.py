# Installed into the HA venv's site-packages (loaded automatically at Python start-up).
#
# Why: on this Samsung SM-X210 kernel (5.4, X210XXU6DYD9) creating an AF_BLUETOOTH socket
# from the Debian chroot hits a BUG() in bt_sock_create -> kernel panic -> watchdog reboot
# (seen 2026-12-02 02:19, upload_cause "Oops - BUG PC = bt_sock_create+0x170/0x174").
# Android's own Bluetooth stack owns the controller, so Linux BT sockets are never usable here.
# This makes every attempt fail with a normal OSError, which HA's bluetooth code handles.
import socket as _socket

_AF_BT = getattr(_socket, "AF_BLUETOOTH", 31)
_orig_init = _socket.socket.__init__


def _guarded_init(self, family=-1, type=-1, proto=-1, fileno=None):
    if fileno is None and family == _AF_BT:
        raise OSError(97, "AF_BLUETOOTH disabled on this device (kernel BUG in bt_sock_create)")
    _orig_init(self, family, type, proto, fileno)


_socket.socket.__init__ = _guarded_init
