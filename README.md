# AppleMusic-PS5

Planned: a native Apple Music client for jailbroken PS5 consoles, with background play in games, for
firmware up to 14.42. There is no app to install yet.

- [Project plan](docs/PLAN.md)
- [Phase 0: test payloads, how to run them, results](docs/research/phase-0.md)

`make` builds the test payloads into `dist/` (Linux; needs clang and lld 18 or newer, python3, curl). `make test` runs the
host tests (needs node).

GPL-3.0-or-later. Not affiliated with Apple or Sony. See [third-party notices](THIRD_PARTY_NOTICES.md).
