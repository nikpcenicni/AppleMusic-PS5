#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Send a payload to the console's ELF loader and print what it answers (for at most 90 s)."""
import socket
import sys
import time

host, port, path = sys.argv[1], int(sys.argv[2]), sys.argv[3]
with open(path, "rb") as f:
    payload = f.read()
with socket.create_connection((host, port), timeout=10) as s:
    s.sendall(payload)
    s.shutdown(socket.SHUT_WR)  # the loader starts it at end of file
    until = time.monotonic() + 90
    try:
        while (left := until - time.monotonic()) > 0:
            s.settimeout(left)
            data = s.recv(4096)
            if not data:
                break
            sys.stdout.write(data.decode("utf-8", "replace"))
            sys.stdout.flush()
    except (TimeoutError, ConnectionResetError):
        pass
print("sent", len(payload), "bytes")
