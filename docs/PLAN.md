# Apple Music client for jailbroken PS5: project plan

Status: accepted, 2026-12-29; phase 0 has started ([runbook and results](research/phase-0.md)). Nothing here
has been run on a console yet.
Reference: [Spot5](https://github.com/abhi245y/spot5) at `20f58d3` (GPL-3.0-or-later).

## 1. Summary

**Goal.** A native, controller-driven Apple Music app with a Control Center card, whose music keeps
playing in games, on firmware up to 14.42, using the owner's own paid subscription.

**What carries over from Spot5.** Nearly everything except the music engine: app shell, renderer, UI
kit, the background "core" payload, the SceShellUI worker, the Control Center card, the 14.xx start-up
shim, packaging and deploy.

**What does not.** Spot5 plays through cspot, an open Spotify Connect engine that hands it decoded
audio. We found no equivalent for Apple Music: full songs are DRM-protected and are meant to be
played by Apple's own player. This plan does not extract keys or decrypt streams.

**Approach.** Our app is the UI and the queue; **Apple's own PS5 player makes the sound**. It ships in
the official app and already supports playing during games. If it cannot be driven from outside, the
fallback is an AirPlay receiver, which does fit Spot5's audio path.

**The decision that matters.** Whether we can drive Apple's player is unproven. Phase 0 tests exactly
that, before any UI work. Do not skip it.

## 2. What we know

| Finding | Evidence | Confidence |
|---|---|---|
| Spot5 runs on 14.42, with background play | Its README: "Tested on 13.00 and 14.42" | Reported by its author |
| 14.42 has a public jailbreak (ElNino) that starts an ELF loader | [ElNino README](https://github.com/BreadJS/elnino) | Reported; days old |
| Payload SDK `main` handles 14.23, 14.40 and 14.42; release v0.50 needs Spot5's shim | `crt/kernel.c` in the [SDK](https://github.com/ps5-payload-dev/sdk); Spot5 `helper/kernel_1423_shim.c` | Read in source |
| A payload can open an audio port, but nobody hears it | [Mirage](https://github.com/holdmysocks/ps5-mirage) `NOTES.md`, four tone tests on 13.42 | Tested by its author |
| Sound from a thread inside SceShellUI *is* heard in games | Spot5 `shell/README.md`, `shell/src/worker.cpp` | Shipping in Spot5 |
| The official app plays during games and has a Music card | [Sony support](https://www.playstation.com/en-us/support/subscriptions/set-up-apple-music/) | Official |
| The official app can sign in and play without PSN | [ps5apple](https://github.com/voidfnc/ps5apple), on 12.00 with app 01.000.035 | Tested on 12.00 only |
| Same on 14.00 to 14.42 | [Andrew-dll fork](https://github.com/Andrew-dll/ps5apple) | **Built only, not run on hardware** |
| Apple's Music card runs in `CustomMusicCore` (NPXS40186) with its own *unpatched* frontend, and says "Sign In" without PSN | ps5apple patch file, `known_quirks` | Reported on 12.00 |
| Spotify's player in `CustomMusicCore` can be driven from SceShellUI | [ps5-spotify-card](https://github.com/Maksio2019/ps5-spotify-card) `js/spcard.js` | Works on 9.20 and 13.60, **for Spotify** |
| The open PS5 browser has no DRM module | [ProsperoWeb](https://github.com/kvaps/ProsperoWeb) README | Stated by design |

### Open questions, in order of importance

1. Does the official app (01.000.035) start and play on 14.42? Reports describe a licence check for
   media apps since 12.60 (`CE-100096-6`). Apple Music is not named, and nobody has confirmed either way.
2. Without PSN, does its music continue when a game starts?
3. Can we send Apple's player "play this song", and what does the message look like?
4. Does it report position, end of track and errors back?

## 3. Playback options

| | A. Drive Apple's player | B. AirPlay receiver | C. Own page in Sony's music service |
|---|---|---|---|
| Sound made by | Official app / `CustomMusicCore` | Our core, through Spot5's SceShellUI worker | MusicKit JS with the console's DRM module |
| Works without a phone | Yes | **No**, an iPhone, iPad or Mac plays | Yes |
| Browse and choose songs on the TV | Yes | Display only; choosing happens on the phone | Yes |
| Plays in games | Built in; to be confirmed without PSN | Yes, by joining two proven halves | Unknown |
| Needs the official app | Yes, 01.000.035 | No | No |
| Main risk | Unknown message format; Sony or Apple changes | Protocol work; AirPlay handshake licensing | No evidence that DRM is available to such a page |
| Role | **Primary** | **Fallback** | Time-boxed look in phase 0 only |

Why B is realistic: Mirage already receives AirPlay music, but needs its app in front to be heard;
Spot5's worker removes exactly that limit. The combination itself is new.

Why C is only a look: [YTMS](https://github.com/MounirHero/ytms-music) shows the service can run a
third-party page, but YouTube's player there does not tell us whether Apple's DRM would work.

**Out of scope:** ripping, saving or decrypting songs, extracting DRM keys, and use without a paid
subscription. ps5apple contains an edit that makes the app always report an active subscription
(`subscription-gate`). Its author calls it a reliability workaround, as Apple's servers still check. We
test without it first and carry it only if a paying account demonstrably fails otherwise.

## 4. Architecture (option A)

```
┌─ Our app (title) ────────────┐   127.0.0.1    ┌─ Core payload (via ELF loader, 9021) ─┐
│ screens, controller, artwork │ ─────────────▶ │ queue, playback state, tokens,        │
│ Apple Music API browsing     │ ◀───────────── │ API client, idle shutdown             │
└──────────────────────────────┘ commands/state └──────────────┬────────────────────────┘
      suspended during games                      127.0.0.1    │  survives games
                                                 ┌─────────────▼────────────────────────┐
                                                 │ Worker in SceShellUI                 │
                                                 │ Control Center card + player bridge  │
                                                 └─────────────┬────────────────────────┘
                                          native music module  │
                                                 ┌─────────────▼────────────────────────┐
                                                 │ Apple's own player → TV, in games    │
                                                 └──────────────────────────────────────┘
```

Same three processes as Spot5, for the same reason: a game suspends the app, so nothing that must keep
going may live there. The difference is that **no audio crosses our links**, only commands and state.
With option B, the core decodes AirPlay audio and sends PCM to the worker, as Spot5 does today.

### Engine interface

Keep Spot5's `Engine` split (`src/service/engine.hpp`), with Spotify types removed:

```cpp
class Engine {
  public:
    virtual ~Engine() = default;
    virtual void pump(int wait_ms) = 0;
    virtual Health health() const = 0;
    virtual Capabilities capabilities() const = 0;   // can_browse_play, can_seek, can_set_volume
    virtual NowPlaying now_playing() const = 0;
    virtual bool play(const PlayList& list, std::size_t start) = 0;
    virtual void set_paused(bool paused) = 0;
    virtual void next() = 0;
    virtual void previous() = 0;
    virtual void seek(std::uint32_t ms) = 0;
};
```

Implementations: `NativePlayerEngine` (A), `FakeEngine` (host tests and previews), `RemoteEngine` (the
app's side of the core link). `AirPlayEngine` (B) is written only if gate G0 selects it.

**Queue owner.** Start with the core owning the queue and starting each song. If phase 0 shows audible
gaps, or no end-of-track event, hand whole playlists or albums to Apple's player and mirror its queue.

### Rules for the player bridge

`spcard.js` documents a hazard worth designing around: `SendMessageSync` **blocks for good** when the
core name or source is wrong, which would freeze the console's menus.

- Never send unless the player is running, its source id is valid and its title id is Apple Music's.
- One request in flight; time out waiting for replies; stop after repeated failures.
- If the bridge fails, the card and app show "player unavailable". Never retry in a loop.
- Unknown app version (by hash) or firmware: do not install the bridge.

## 5. Reuse from Spot5

| Spot5 part | Action |
|---|---|
| `src/gfx`, `src/ui`, `src/platform`, `src/core`, `host/`, `tools/`, `tooling/` | Take over; rebrand |
| `helper/core.cpp`, `service/core_protocol.hpp`, `service/elf_loader.hpp` | Take over; new commands and state |
| `helper/kernel_1423_shim.c` | Take over; delete once an SDK release after v0.50 covers 14.42 |
| `shell/` (injector, lock, card, log rotation) | Take over; add player bridge; **rename everything** (below) |
| `src/audio/`, `helper/shell_sink.cpp` | UI sounds only; music sink returns with option B |
| `src/screens/` | Adapt: Home, Library, Search, playlist, album, artist, Now Playing, Settings |
| `src/service/lyrics.cpp` (LRCLIB) | Take over, off by default. Apple's lyrics are not in the public API docs we read |
| `service/browser`, `home`, `library`, `code_login`, `session` | Replace with the Apple Music API client |
| `third_party/cspot` | Remove cspot; keep only bell's HTTP/TLS code if separable, with mbedTLS |
| Pairing (`mdns_helper.c`), Canvas | Drop. mDNS returns with option B |

**Coexistence.** Spot5 uses ports 7864 to 7867, `/data/spot5`, `__spot5` globals and title `PPSA99061`.
We need our own ports, `/data/<name>`, globals, process names and an unused title id. Keep the shared
`/data/shellui-coord/pt.lock` protocol exactly, so Spot5, Dcord and we do not inject at once.

**Licence.** Reusing Spot5 and ps5apple code makes this project **GPL-3.0-or-later**, with their notices
kept. Avoid Apple's name and logo in the final title and icon ("for Apple Music" in the description).

## 6. Accounts and data

### Tokens

| Token | Purpose | Source | Storage |
|---|---|---|---|
| Developer token | Every Apple Music API call | JWT signed with a MusicKit key; needs an Apple Developer Program membership; lasts at most 6 months ([Apple](https://developer.apple.com/documentation/applemusicapi/generating-developer-tokens)) | Signed off-console. **The private key never goes in the repo, app or console** |
| Music User Token | Library and personal requests | The user signs in on Apple's page through MusicKit on the Web | Console, mode 0600 |
| Official app's sign-in | Lets Apple's player play | ps5apple's flow, or the app's normal sign-in with PSN | Owned by that app / ps5apple |

Expect **two sign-ins** at first (ours and the official app's); merging them is a later improvement.

The developer token must be renewed for every user. Start with "bring your own token" in a config file
for development. Before a public release choose between that and a small token service, which means
hosting costs and Apple's programme terms applying to whoever runs it. Do not reuse Apple's web token.

FTP servers on jailbroken consoles often have no password, so stored tokens can be copied by others on
the network. Say so in the README, never log tokens, and offer "Forget this login".

### API use

| Feature | Endpoint family |
|---|---|
| Search, albums, artists, playlists, charts | `/v1/catalog/{storefront}/…` |
| Library, playlists | `/v1/me/library/…` |
| Home | `/v1/me/recommendations`, `/v1/me/recent/played` |
| Add tracks to a playlist | `POST /v1/me/library/playlists/{id}/tracks` (adds at the end only) |

Follow `next` for paging, back off on HTTP 429, treat 401 as a developer token problem and 403 as a user
token problem, take the storefront from the account, and cache artwork at the size displayed.

## 7. Firmware 14.42

- **Payloads:** SDK v0.50 plus the shim, or a pinned later release. The app itself uses Spot5's separate,
  older pinned SDK. Keep both pins with SHA-256 checks.
- **Launch:** needs kstuff for the fake-signed app, a launcher that registers `/data/homebrew` titles,
  and an ELF loader on port 9021. [kstuff-ng](https://github.com/EchoStretch/kstuff-ng) declares
  1.00 to 14.42 but says 14.00 and 14.10 have had the most testing.
- **No fixed SceShellUI addresses.** Resolve functions by name, as Spot5 does; if one is missing, skip the
  card and keep the rest running.
- **Every reboot** needs the jailbreak again. The app must detect a missing loader and say what to do.
- **Rest mode** has open reports of trouble on 14.42, including one factory reset with a long payload
  chain. Test it last, on a console with backups, and call it unsupported until it passes.
- **Never tell users to update** to reach 14.42: firmware cannot be downgraded.

| Firmware | Tier |
|---|---|
| 14.42 | Primary; every release is tested here |
| 13.00 to 13.60 | Second; tested if a tester is available |
| 14.00 to 14.40 | Expected to work; labelled untested |
| 12.00 to 12.70 | Best effort (lowest firmware for app 01.000.035) |
| Below 12.00 | Not supported |

## 8. Phases

Sizes are relative (S/M/L). The bottleneck is time on a real console, not code.

### Phase 0: prove playback (M). No UI work before this passes

| # | Test on 14.42 | Pass when |
|---|---|---|
| 0.1 | Load a hello-world payload with SDK v0.50 + shim | It logs the firmware as 14.42 |
| 0.2 | Install Spot5 1.2.0 unmodified; background play in a game | Launch, card and loader chain work. (Sound needs Spotify Premium) |
| 0.3 | Official app 01.000.035 with the ps5apple 14.xx fork | A full song plays |
| 0.4 | Same, then start two different games | Music goes on for 30 minutes |
| 0.5 | From SceShellUI, **read only**: list Apple's service type, source id and play info while it plays | Ids and song state are visible |
| 0.6 | Observe the messages between the official app's own frontend and the player | "Play this song", pause and state events understood |
| 0.7 | Send pause, resume, then play for a chosen song | All three work 20 times in a row, no menu freeze |
| 0.8 | Option C look: ask for DRM support from a test page in the music service. One session at most | Yes or no, written down |

Work in 0.5 to 0.7 covers control messages only, not DRM or key exchange. Keep notes in
`docs/research/`, without Apple code or tokens.

**Gate G0**

- 0.3, 0.4 and 0.7 pass → **option A**, phases 1 to 5 as written.
- 0.3 and 0.4 pass, 0.7 fails → the official app with ps5apple already gives background play. Choose
  between stopping there, adding only pause/skip to the card, or option B.
- 0.3 or 0.4 fails → **option B**. This is a different product: phone required, no song choice on the TV.
  Confirm that is wanted before building it.

### Phase 1: skeleton (M)

Import Spot5's app shell with cspot removed; rename ids, ports and paths; `Engine` with `FakeEngine`;
host preview and tests in CI; `make deploy`.
**Done when** the app starts on 14.42 beside an installed Spot5, and CI builds from a clean checkout.

### Phase 2: background playback (L)

Core with queue and state; worker with player bridge; app link; watchdog; logs without tokens.
**Done when** a hard-coded playlist plays through, advances in a game, and survives closing the app,
killing the core and restarting the home screen.

### Phase 3: account and browsing (L)

Sign-in page and token hand-over; API client; Home, Library, Search, album, playlist and artist pages;
Now Playing with queue and seeking.
**Done when** a new user gets from install to a playing library playlist using only the README.

### Phase 4: Control Center card (M)

Cover, title, play/pause, next, previous, stop; volume if the player allows it.
**Done when** it works in a game, coexists with Spot5 and Dcord, and a failed card leaves music playing.

### Phase 5: hardening and 1.0 (M)

Test matrix, 8-hour soak, network loss, expired tokens, other scripts, error messages, install guide.
**Done when** all of section 9 passes on 14.42.

**After 1.0:** add to playlist, lyrics, single sign-in, app 01.000.039, option B as an extra.

### If G0 selects option B

Replace phases 2 to 4 with: AirPlay audio receiver in the core (start from Mirage and
[UxPlay](https://github.com/FDH2/UxPlay), both GPL-3.0; compare
[Shairport Sync](https://github.com/mikebrady/shairport-sync)) → 48 kHz resampling → Spot5's
`shell_sink` → card with metadata, and pause/skip sent back to the phone. UxPlay's handshake includes
reverse-engineered FairPlay code (`playfair`); decide whether that is acceptable before using it.

## 9. Test plan

**On a PC, every commit:** API parsing from recorded and scrubbed replies, paging and error handling,
queue logic, core and worker framing (including broken input), bridge state machine against a fake
player that never answers, token redaction in logs, screen previews.

**On the console, every release:**

| Area | Check |
|---|---|
| Games | Music through start, play, suspend and close of 3 PS5 games and 1 PS4 game |
| Stability | 8 hours of playback; no menu freeze; steady core memory |
| Recovery | App closed, core killed, home screen restarted, loader missing, network cut for 60 s |
| Neighbours | Spot5 and Dcord loaded before and after us |
| Account | Expired user token, expired developer token, no subscription: a clear message for each |
| Updates | New app with an old core or worker still loaded: detected by build id |

## 10. Risks

| Risk | Likelihood | Effect | Response |
|---|---|---|---|
| Apple's player cannot be driven from outside | Medium | Ends option A | Phase 0 before anything else; option B |
| Official app refuses to start on 14.42 without PSN | Medium | Ends option A | Test 0.3; do not work around a licence check |
| Bridge freezes the menus | Medium | Lost game progress | Section 4 rules; warn users to save first |
| 14.42 jailbreak chain unstable | High for now | Slow testing, misleading failures | Run 0.2 as a baseline; pin payload versions |
| App or firmware update changes the player | High over time | Playback stops | Hash gate; one supported app version; updates off |
| Apple objects or revokes the developer token | Medium | Browsing stops | No Apple code or branding; bring-your-own token |

Apple's developer agreement limits MusicKit playback to its own interfaces, going by developers who
quote it; we have not reviewed the text. Patching the official app is against Apple's and Sony's terms,
as ps5apple itself says. A jailbroken console can also be banned from PSN. This is not legal advice;
read the terms before a public release.

## 11. Repository layout

```
src/app  src/core  src/gfx  src/ui  src/platform     from Spot5
src/service/      engine, API client, core link
src/screens/      Apple Music screens
helper/           core payload, 14.xx shim
shell/            SceShellUI worker, card, player bridge
host/  tests/     PC previews and tests
auth/             sign-in page (static)
tools/  tooling/  build, deploy, SDK pins
docs/research/    phase 0 notes
```

## 12. Decisions (2026-12-29)

1. **Test console:** a 14.42 PS5, signed out of PSN, is available.
2. **Developer token:** an Apple Developer Program membership is available. Needed from phase 3; the
   private key stays off the console and out of this repo.
3. **Fallback:** if option A fails at G0, build option B, the phone-driven AirPlay receiver.
4. **Licence:** GPL-3.0-or-later.

## 13. Next steps

1. Done: licence, SDK pin, hello payload (0.1) and read-only player probe (0.5).
2. On the console: run 0.1 to 0.5 in order, following the [runbook](research/phase-0.md).
3. Write tests 0.6 and 0.7 from the probe's log, then decide G0. No UI work before that.
