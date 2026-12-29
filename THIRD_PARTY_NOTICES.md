# Third-party notices

This project is licensed under GPL-3.0-or-later (see `LICENSE`). It contains:

| Part | Source | Licence |
|---|---|---|
| `probe/player/src/`, `probe/player/tools/`, `probe/player/Makefile`, `tools/setup-payload-sdk.sh` | [Spot5](https://github.com/abhi245y/spot5) at `20f58d3`, parts of it from [Dcord](https://github.com/abhi245y/dcord) by the same author; changed | GPL-3.0-or-later |
| `helper/kernel_1423_shim.c` | Spot5, unchanged | MIT, as its header says |
| `probe/player/vendor/shellui-loader/` | Spot5, unchanged; see `SOURCES.md` there for ps5-dualsense-overlay and shsrv | GPL-3.0-or-later |

Built with the [PS5 payload SDK](https://github.com/ps5-payload-dev/sdk), which is downloaded, not included.
The names of Sony's media module functions were learned from
[ps5-spotify-card](https://github.com/Maksio2019/ps5-spotify-card) (MIT); no code of it is used.
The notification request layout was learned from [ps5apple](https://github.com/voidfnc/ps5apple) (GPL-3.0).
