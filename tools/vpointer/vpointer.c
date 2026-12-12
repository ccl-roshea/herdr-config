// The smoke test's pointer helper (scripts/smoke/vpointer.mjs): one virtual pointer kept alive for a whole run,
// driven by lines on stdin.
//   move <x> <y> <width> <height>   absolute position on the output
//   click                           left button press and release
// Answers "ok" per line. Connects only when WAYLAND_DISPLAY is an absolute path under argv[1] (the run's own
// runtime dir); otherwise it refuses with exit 2. Exits when stdin closes or its parent dies.
// Built by scripts/smoke/vpointer.mjs with wayland-scanner and cc into build/vpointer/.
#define _GNU_SOURCE
#include <linux/input-event-codes.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/prctl.h>
#include <time.h>
#include <wayland-client.h>
#include "wlr-virtual-pointer-unstable-v1-client-protocol.h"

static struct zwlr_virtual_pointer_manager_v1 *manager;
static struct wl_seat *seat;

static void global(void *data, struct wl_registry *r, uint32_t name, const char *iface, uint32_t version) {
  (void)data;
  if (strcmp(iface, zwlr_virtual_pointer_manager_v1_interface.name) == 0)
    manager = wl_registry_bind(r, name, &zwlr_virtual_pointer_manager_v1_interface, 1);
  else if (strcmp(iface, wl_seat_interface.name) == 0 && !seat)
    seat = wl_registry_bind(r, name, &wl_seat_interface, version < 7 ? version : 7);
}
static void global_remove(void *data, struct wl_registry *r, uint32_t name) { (void)data; (void)r; (void)name; }
static const struct wl_registry_listener listener = {global, global_remove};

static uint32_t now_ms(void) {
  struct timespec t;
  clock_gettime(CLOCK_MONOTONIC, &t);
  return (uint32_t)(t.tv_sec * 1000 + t.tv_nsec / 1000000);
}

int main(int argc, char **argv) {
  prctl(PR_SET_PDEATHSIG, SIGTERM);
  const char *wd = getenv("WAYLAND_DISPLAY");
  if (argc != 2 || !wd || wd[0] != '/' || argv[1][0] != '/' || strncmp(wd, argv[1], strlen(argv[1])) != 0 || wd[strlen(argv[1])] != '/' || strstr(wd, "/..") || strstr(argv[1], "/..")) {
    fprintf(stderr, "vpointer: refused: WAYLAND_DISPLAY must be an absolute path under %s\n", argc == 2 ? argv[1] : "<runtime dir>");
    return 2;
  }
  struct wl_display *d = wl_display_connect(NULL);
  if (!d) { fprintf(stderr, "vpointer: cannot connect to %s\n", wd); return 1; }
  struct wl_registry *r = wl_display_get_registry(d);
  wl_registry_add_listener(r, &listener, NULL);
  wl_display_roundtrip(d);
  if (!manager) { fprintf(stderr, "vpointer: compositor has no zwlr_virtual_pointer_manager_v1\n"); return 1; }
  struct zwlr_virtual_pointer_v1 *p = zwlr_virtual_pointer_manager_v1_create_virtual_pointer(manager, seat);
  wl_display_roundtrip(d);
  char line[256];
  setvbuf(stdout, NULL, _IOLBF, 0);
  while (fgets(line, sizeof line, stdin)) {
    unsigned x, y, w, h;
    if (sscanf(line, "move %u %u %u %u", &x, &y, &w, &h) == 4) {
      zwlr_virtual_pointer_v1_motion_absolute(p, now_ms(), x, y, w, h);
      zwlr_virtual_pointer_v1_frame(p);
    } else if (strncmp(line, "click", 5) == 0) {
      zwlr_virtual_pointer_v1_button(p, now_ms(), BTN_LEFT, WL_POINTER_BUTTON_STATE_PRESSED);
      zwlr_virtual_pointer_v1_frame(p);
      wl_display_roundtrip(d);
      zwlr_virtual_pointer_v1_button(p, now_ms(), BTN_LEFT, WL_POINTER_BUTTON_STATE_RELEASED);
      zwlr_virtual_pointer_v1_frame(p);
    } else {
      printf("error unknown command\n");
      continue;
    }
    if (wl_display_roundtrip(d) < 0) { fprintf(stderr, "vpointer: connection lost\n"); return 1; }
    printf("ok\n");
  }
  zwlr_virtual_pointer_v1_destroy(p);
  wl_display_roundtrip(d);
  wl_display_disconnect(d);
  return 0;
}
