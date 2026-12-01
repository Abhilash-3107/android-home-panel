/*
 * bt-guard: run a command with a seccomp filter that makes socket(AF_BLUETOOTH, ...)
 * fail with EAFNOSUPPORT instead of reaching the kernel.
 *
 * Why: on the SM-X210 kernel (5.4, X210XXU6DYD9) creating a Bluetooth socket from the
 * Debian chroot hits BUG() in bt_sock_create -> kernel panic -> reboot (2026-12-02 02:19).
 * Home Assistant's bluetooth libraries call libc socket() via ctypes, so only a
 * syscall-level filter is reliable. The filter is inherited by all threads/children.
 *
 * Build (inside the chroot):  gcc -O2 -o /usr/local/bin/bt-guard bt-guard.c
 * Test build blocking IPv6:   gcc -O2 -DBLOCK_FAMILY=10 -o /tmp/bt-guard-test bt-guard.c
 * Usage: bt-guard <command> [args...]
 */
#include <errno.h>
#include <stddef.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>
#include <sys/prctl.h>
#include <sys/syscall.h>
#include <linux/audit.h>
#include <linux/filter.h>
#include <linux/seccomp.h>

#ifndef BLOCK_FAMILY
#define BLOCK_FAMILY 31 /* AF_BLUETOOTH */
#endif

int main(int argc, char **argv) {
    if (argc < 2) {
        fprintf(stderr, "usage: %s <command> [args...]\n", argv[0]);
        return 2;
    }
    struct sock_filter filter[] = {
        /* 0 */ BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, arch)),
        /* 1 */ BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, AUDIT_ARCH_AARCH64, 1, 0),
        /* 2 */ BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW),
        /* 3 */ BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, nr)),
        /* 4 */ BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, __NR_socket, 0, 3),
        /* 5 */ BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, args[0])),
        /* 6 */ BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, BLOCK_FAMILY, 0, 1),
        /* 7 */ BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ERRNO | (EAFNOSUPPORT & SECCOMP_RET_DATA)),
        /* 8 */ BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW),
    };
    struct sock_fprog prog = {
        .len = (unsigned short)(sizeof(filter) / sizeof(filter[0])),
        .filter = filter,
    };
    if (prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) != 0) {
        perror("bt-guard: PR_SET_NO_NEW_PRIVS");
        return 1;
    }
    if (prctl(PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &prog) != 0) {
        perror("bt-guard: PR_SET_SECCOMP");
        return 1; /* refuse to run unguarded */
    }
    execvp(argv[1], argv + 1);
    fprintf(stderr, "bt-guard: exec %s: %s\n", argv[1], strerror(errno));
    return 127;
}
