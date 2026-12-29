# The phase 0 player probe: dist/amps5-probe.elf. From Spot5's shell/Makefile.
# SPDX-License-Identifier: GPL-3.0-or-later
PS5_PAYLOAD_SDK ?= ../../.deps/payload-sdk-v0.50
SDK := $(abspath $(PS5_PAYLOAD_SDK))
CXX_PS5 := PS5_PAYLOAD_SDK=$(SDK) $(SDK)/bin/prospero-clang++
CC_PS5 := PS5_PAYLOAD_SDK=$(SDK) $(SDK)/bin/prospero-clang

VENDOR := vendor/shellui-loader
HARDEN := -fstack-protector-strong -Wformat -Wformat-security
FLAGS := -O2 -march=znver2 -fPIC -std=c++20 -fno-exceptions -fno-rtti -fno-threadsafe-statics -Wall -Wextra -Werror $(HARDEN) -fno-omit-frame-pointer -Isrc -I$(VENDOR)
WORKER_FLAGS := $(filter-out -fstack-protector-strong,$(FLAGS))
LOADER_LDFLAGS := -Wl,--wrap=__kernel_init -Wl,--wrap=__crt_syscall
HEADERS := $(wildcard src/*.hpp $(VENDOR)/*.h $(VENDOR)/*.hpp $(VENDOR)/*.inc)
LOADER_OBJS := $(addprefix build/,parent.o pt.o loader.o injector.o remote-call.o shim.o worker_blob.o)

.PHONY: all clean
all: dist/amps5-probe.elf

build dist:
	@mkdir -p $@
build/probe_js.c: scripts/probe.js tools/embed.py | build
	python3 tools/embed.py $< $@ amps5_probe_js --text
build/worker_blob.c: build/amps5-worker.elf tools/embed.py
	python3 tools/check_elf.py $<
	python3 tools/embed.py $< $@ amps5_worker_blob
build/%.o: build/%.c
	$(CC_PS5) -O2 -fPIC -c $< -o $@
build/worker.o: src/worker.cpp $(HEADERS) | build
	$(CXX_PS5) $(WORKER_FLAGS) -c $< -o $@
build/amps5-worker.elf: build/worker.o build/probe_js.o
	$(CXX_PS5) $(WORKER_FLAGS) -nostdlib++ -shared -Wl,-e,elf_main -Wl,-Bsymbolic -Wl,--hash-style=sysv $^ -lkernel_sys -lSceLibcInternal -o $@
build/pt.o: $(VENDOR)/pt.c $(HEADERS) | build
	$(CC_PS5) -O2 -fPIC -Wall -Wextra -Werror $(HARDEN) -I$(VENDOR) -c $< -o $@
build/loader.o: $(VENDOR)/stable_elfldr_bridge.c $(VENDOR)/elfldr.c $(HEADERS) | build
	$(CC_PS5) -O2 -fPIC $(HARDEN) -I$(VENDOR) -c $< -o $@
build/injector.o: $(VENDOR)/stable_shellui_injector.cpp $(HEADERS) | build
	$(CXX_PS5) $(FLAGS) -c $< -o $@
build/remote-call.o: $(VENDOR)/remote_call.cpp $(HEADERS) | build
	$(CXX_PS5) $(FLAGS) -c $< -o $@
build/shim.o: ../../helper/kernel_1423_shim.c | build
	$(CC_PS5) -std=gnu11 -O2 -fPIC -Wall -Wextra -Werror $(HARDEN) -c $< -o $@
build/parent.o: src/parent.cpp $(HEADERS) | build
	$(CXX_PS5) $(FLAGS) -c $< -o $@
dist/amps5-probe.elf: $(LOADER_OBJS) | dist
	$(CXX_PS5) $(FLAGS) $(LOADER_LDFLAGS) $^ -o $@
clean:
	rm -rf build dist
