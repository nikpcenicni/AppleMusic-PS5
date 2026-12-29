// SPDX-License-Identifier: GPL-3.0-or-later
// Phase 0, test 0.1: does a payload of ours start on this firmware, and what is there?
// Changes nothing but its own log, /data/amps5/logs/hello.log. Prints the same to the ELF loader.
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

#include <ps5/kernel.h>

// The console's own toast; the layout is the one ps5apple uses.
typedef struct {
    char head[0x2d];
    char message[1024];
    char rest[0xc30 - 0x2d - 1024];
} notification;
_Static_assert(sizeof(notification) == 0xc30, "request size");
int sceKernelSendNotificationRequest(int device, notification *request, size_t size, int blocking);

static FILE *file;

__attribute__((format(printf, 1, 2))) static void say(const char *format, ...) {
    char line[512];
    va_list arguments;
    va_start(arguments, format);
    vsnprintf(line, sizeof line, format, arguments);
    va_end(arguments);
    printf("[amps5-hello] %s\n", line);
    if (file) fprintf(file, "%s\n", line);
}

int main(void) {
    mkdir("/data/amps5", 0755);
    mkdir("/data/amps5/logs", 0700);
    file = fopen("/data/amps5/logs/hello.log", "w");

    const uint32_t firmware = kernel_get_fw_version();
    const unsigned major = firmware >> 24, minor = firmware >> 16 & 0xff;
    say("firmware %02x.%02x (0x%08x)", major, minor, (unsigned)firmware);

    // A kernel read through the SDK's offsets: nonsense here means they do not fit this firmware.
    const uint64_t authority = kernel_get_ucred_authid(getpid());
    say("kernel read: %s", authority ? "ok" : "FAILED");
    say("log file: %s", file ? "ok" : "FAILED");
    say("Apple Music (PPSA03622) installed: %s", access("/user/app/PPSA03622", F_OK) == 0 ? "yes" : "not found");
    say("Spot5 (PPSA99061) in /data/homebrew: %s", access("/data/homebrew/PPSA99061", F_OK) == 0 ? "yes" : "not found");

    notification toast;
    memset(&toast, 0, sizeof toast);
    snprintf(toast.message, sizeof toast.message, "AppleMusic-PS5: hello from firmware %02x.%02x%s", major, minor,
             authority ? "" : " (kernel read FAILED)");
    const int sent = sceKernelSendNotificationRequest(0, &toast, sizeof toast, 0);
    say("notification: 0x%08x", (unsigned)sent);
    if (file) fclose(file);
    return authority ? 0 : 1;
}
