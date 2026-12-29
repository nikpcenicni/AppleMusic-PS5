# Phase 0: can Apple's player be our engine?

Tests for a 14.42 console signed out of PSN. Plan: [PLAN.md](../PLAN.md), section 8. The payloads build and
their host tests pass; **they have not run on a console yet**.

## Before you start

- Save and close your games. Tests 0.2 and 0.5 change the running home screen; if it freezes, hold the
  power button until the second beep.
- Do not update the firmware, and turn off automatic app updates.
- Avoid rest mode while testing. Problems with it are reported on 14.42.
- Restart the console, run the jailbreak again and load only what a test names. A mix of payloads makes
  failures hard to read.
- Needed: an ELF loader on port 9021, FTP, and a computer on the same network.

Build with `make`, or use the two `.elf` files you were given.

## 0.1 Our payload starts

```sh
make send-hello PS5_HOST=<console IP>      # or: python3 tools/send.py <console IP> 9021 amps5-hello.elf
```

**Pass:** a notification names firmware 14.42, and `/data/amps5/logs/hello.log` says `kernel read: ok`.
**Stop here if it fails.** Do not go on to 0.5, which depends on the same thing.

## 0.2 Baseline: Spot5 (needs Spotify Premium; optional)

Install [Spot5](https://github.com/abhi245y/spot5) by its README, turn on Background play, start a song, then
a game. **Pass:** the music goes on. If you have no Premium: check only that the app opens.

## 0.3 The official app plays

Follow the [ps5apple 14.xx guide](https://github.com/Andrew-dll/ps5apple/blob/main/docs/CONSOLE_GUIDE_14_00_PLUS.md)
with app **01.000.035**. That fork's authors have not run it on 14.x, so failures there are news to them too.
**Pass:** a whole song plays. If the app refuses to start, note the error code (`CE-100096-6` is the one to
expect) and stop: we do not work around a licence check.

## 0.4 It plays in games

With a playlist playing, start a PS5 game, then another game. **Pass:** 30 minutes of music without a
break, and it moves on to the next song by itself. Note whether the Control Center shows the song.

## 0.5 What the console says about the player

What it does: loads code into the home screen (SceShellUI), hooks three of its functions, and restarts the
Control Center with a small script. The script asks two questions every 5 seconds for 30 minutes: which
music service is active, and what it plays. It **sends the player nothing**. The hooks stay, passing
everything through, until the console restarts.

1. Fresh jailbreak, ps5apple loaded, a song **playing** in the official app. No game open, no Spot5.
2. `make send-probe PS5_HOST=<console IP>`
3. Open the Control Center (PS button) and leave it open for half a minute.
4. Pause, resume, and skip a song, waiting 10 seconds after each.
5. Start a game and wait a minute. Open the Control Center once more.
6. Fetch `/data/amps5/logs/probe-loader.log` and `probe-worker.log` over FTP.

**Pass:** the log has `service:` with a number above 0, and `info changed:` lines with the song.
Account names, tokens and address parameters are hidden, but song titles are not: look before you share.

After two loads that did not finish, the loader refuses until `/data/amps5/probe/loads.bin` is deleted.
Send the logs before you do that.

## 0.6 to 0.8

Written after 0.5, from what its log shows. 0.6 observes messages; 0.7 is the first test that sends any.

## Results

| Test | Date | Result | Notes |
|---|---|---|---|
| 0.1 | | | |
| 0.2 | | | |
| 0.3 | | | |
| 0.4 | | | |
| 0.5 | | | |
