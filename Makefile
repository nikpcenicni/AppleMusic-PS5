# SPDX-License-Identifier: GPL-3.0-or-later
#   make            the phase 0 payloads in dist/
#   make test       host tests (needs node)
#   make send-hello PS5_HOST=<ip>    send a payload to the ELF loader (port 9021)
#   make send-probe PS5_HOST=<ip>
SDK := $(abspath .deps/payload-sdk-v0.50)
SDK_READY := $(SDK)/bin/prospero-clang
SHIM_LDFLAGS := -Wl,--wrap=__kernel_init -Wl,--wrap=__crt_syscall
PS5_HOST ?=
PS5_PORT ?= 9021

.PHONY: all test clean probe send-hello send-probe
all: dist/amps5-hello.elf probe

$(SDK_READY):
	@bash tools/setup-payload-sdk.sh

dist/amps5-hello.elf: probe/hello/main.c helper/kernel_1423_shim.c | $(SDK_READY)
	@mkdir -p dist
	PS5_PAYLOAD_SDK=$(SDK) $(SDK_READY) -O2 -Wall -Wextra -Werror $(SHIM_LDFLAGS) -o $@ $^

probe: | $(SDK_READY)
	@$(MAKE) --no-print-directory -C probe/player PS5_PAYLOAD_SDK=$(SDK)
	@mkdir -p dist && cp probe/player/dist/amps5-probe.elf dist/

test:
	node probe/player/tests/test_probe.mjs

send-hello: dist/amps5-hello.elf
send-probe: probe
send-hello send-probe: send-%:
	@test -n "$(PS5_HOST)" || { echo "set PS5_HOST=<console IP>" >&2; exit 1; }
	python3 tools/send.py $(PS5_HOST) $(PS5_PORT) dist/amps5-$*.elf

clean:
	rm -rf build dist probe/player/build probe/player/dist
