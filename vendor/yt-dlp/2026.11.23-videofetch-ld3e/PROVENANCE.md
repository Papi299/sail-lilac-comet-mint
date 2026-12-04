# yt-dlp 2026.11.23, VideoFetch LD-3e variant (`2026.11.23+videofetch.ld3e1`)

This directory holds everything the Worker image needs, besides the upstream release asset, to build its yt-dlp
runtime. The image does not install the upstream executable as-is: it installs the upstream executable with exactly
two archive members replaced by the files here. `PATCH-MANIFEST.json` lists every digest named below.

It is the forward port of the LD-3e variant of yt-dlp 2026.08.19 (`vendor/yt-dlp/2026.08.19-videofetch-ld3e/`,
`2026.08.19+videofetch.ld3e1`, SHA-256 `2dfa21ec04eebb61612e3e6eb5d24f13527264275a0a34d6ef7e5d33a9260259`). That
directory is kept unchanged as the reviewed record of the runtime it built; no build reads it.

## Upstream

| | |
|---|---|
| Project | yt-dlp, <https://github.com/yt-dlp/yt-dlp> |
| Release | `2026.11.23`; tag commit `6f73a8d1664a58cdef8c25f01ffb5ab9cf730408` ("Release 2026.11.23"), whose parent is `696c0673e9e06bf50514a11e6796644771ce330e`, the `RELEASE_GIT_HEAD` recorded inside the artifact |
| Asset | `yt-dlp`, the platform-independent Unix zipimport executable: 3,073,120 bytes, SHA-256 `e8665ed64d6b9172773e812f891fb707a0cb1ee8d9ef4fc1acb00cabee4c5256`, as published in the release's `SHA2-256SUMS` |
| Archive | a 23-byte `#!/usr/bin/env python3` line, then a ZIP archive of 1,050 members |

The two members this variant replaces are byte-identical, in the upstream asset, to the release tag's sources:
`yt_dlp/downloader/http.py` is git blob `6dcf7e7b6981156b8a59cf9ca065836d4d64882d` and `yt_dlp/version.py` is git blob
`78c41e999501d7b5dd117fa316fe0e9a569e2f9c`.

## Why the chunk correction is still needed

Upstream did not change `yt_dlp/downloader/http.py` between 2026.08.19 and 2026.11.23: the member is the same git blob
in both releases. The behavioural contract `ytdlp-chunk-integrity-contract.server.test.ts`, run against the UNMODIFIED
2026.11.23 asset (and against the 2026.12.03.232933 nightly), fails the same clauses it fails against the unmodified
2026.08.19 asset, so none of the ten LD-3e corrections is provided upstream. The forward-ported build passes the whole
contract. The record is in the evidence of VIDEOFETCH-YTDLP-CONTROLLED-RUNTIME-UPGRADE-AND-COMPATIBILITY-ASSESSMENT-001.

## The two replacement members

**`yt_dlp/downloader/http.py`** (SHA-256 `657dae31370ae3b93c3071e80399195087dc3898fe41ce79e5c0b68720d0c75a`) is the
LD-3e chunk correction, carried over UNCHANGED from the 2026.08.19 variant, because the upstream member it replaces is
unchanged. It is byte-identical to the laboratory source accepted by independent review
(`evidence/I-candidate-patch/candidate-v1.http.py` in the review archive of
VIDEOFETCH-LD3E-PINNED-YTDLP-CHUNK-DEPENDENCY-REMEDIATION-DESIGN-002, archive SHA-256
`237279332c05d1a6653c3a19ed059c095997182a4e88bf82d6075981e659c873`). That source was derived from the upstream member
by asserted text edits at eight sites of `HttpFD.real_download`:

- a ranged piece may continue without spending a retry attempt only when it started where requested, covered the
  request (or reached the end of the file), kept the total of the pieces before it, and was delivered in full;
- a partial answer for another range is never written: it spends an attempt of the existing `--retries` budget;
- the output file is closed before any rewrite, so a whole-file answer can never be appended to earlier pieces;
- a read never goes past the range the answer declared;
- the 100-byte "already downloaded" allowance after HTTP 416 applies only when this run's own total agrees.

No new number, limit or retry policy is introduced. The upstream HTTP 416 recovery, which re-sends the same `Range`,
is unchanged; it is a documented limitation that fails closed.

**`yt_dlp/version.py`** (SHA-256 `7450dd0771c585a41f5c3293d087090a3814c65f334c548aa0a3a991d6c93bc5`, 518 bytes) gives
the variant its own identity. Relative to the upstream member (SHA-256
`9cd8058cd83da45ca6ca71417354a28d38f4cf09da8d17227a5fb4d21842a510`), `__version__` and `_pkg_version` change from
`2026.11.23` to `2026.11.23+videofetch.ld3e1` (a PEP 440 local version label), and two comment lines are added: the
same edit as the 2026.08.19 variant. `RELEASE_GIT_HEAD`, `VARIANT`, `UPDATE_HINT`, `CHANNEL` and `ORIGIN` are unchanged.
`yt-dlp --version` therefore prints `2026.11.23+videofetch.ld3e1`, which the Worker's runtime probe requires exactly.

## Build

`build_patched_ytdlp.py` (SHA-256 `3311e5451dd986df60d832aceb38ef7819f01d93494cfb0eb8c1d1246837f912`) is the
2026.08.19 variant's builder with only its pinned constants, and the release named in its text, changed. It is a
dependency-free Python script. It verifies the upstream asset's size, digest, archive structure, every member's metadata
and CRC, and the ordered member inventory (SHA-256
`0e57e82100a34c80ff90e5152e3c5baf472888ef4cc61d999fd777b85100e751`); verifies both upstream members and both
replacements against their pinned digests; copies every other member byte for byte; writes the two replacements as
STORED members with their original names, timestamps and attributes; re-verifies the result; and writes it only if
its size and SHA-256 are the pinned ones:

| Output | |
|---|---|
| Identity | `2026.11.23+videofetch.ld3e1` |
| Size | 3,088,893 bytes |
| SHA-256 | `ea1031044cb850b0b05a32de89309e0bf65de59875882e82f7afbb1c517688dd` |

`Dockerfile.worker` fetches the upstream asset by its immutable release URL with `ADD --checksum`, runs the builder in
a separate build stage with no network, checks the output's SHA-256 again with `sha256sum`, and copies only the output
into the final image, at `/usr/local/lib/videofetch/yt-dlp`, root-owned and mode 0555. At run time `probeYtdlpRuntime`
(`src/worker/runtime/ytdlp-runtime.server.ts`) hashes the installed file and refuses it unless the SHA-256 matches,
before it ever runs `--version`.

To reproduce the build locally from a copy of the upstream asset:

```sh
python3 -I -B vendor/yt-dlp/2026.11.23-videofetch-ld3e/build_patched_ytdlp.py <upstream yt-dlp> <new output path>
```

The output depends only on the two inputs: the same bytes result on any host, Python 3.9 or later, locale, working
directory or umask. The assessment reproduced it on macOS (Python 3.15.2) and in the Worker image's Debian Python 3.11.2.

## Python

yt-dlp 2026.11.23 refuses to start on Python older than 3.11 (`yt_dlp/__init__.py` raises `ImportError`; 2026.08.19
accepted 3.10). The Worker image's interpreter is Debian's Python 3.11.2. `YTDLP_RUNTIME.minPythonVersion` records the
same floor, `3.11`, and only tests assert it: the runtime probe does not read it. An older interpreter is still refused,
because yt-dlp's own `ImportError` makes `--version` exit non-zero, which the probe reports as `process_error`.

## Licence

yt-dlp is released into the public domain under the Unlicense; `LICENSE` here is the upstream file at the release tag
(git blob `68a49daad8ff7e35068f2b7a97d643aab440eaec`, unchanged since 2026.08.19). The two replacement members are
derived from upstream files under that licence. The `yt_dlp_ejs` package bundled in the upstream asset is copied
unchanged, so its terms are the same as for the unmodified asset.

## Changing this directory

Any change to a file here is a new candidate. It needs its own review and the full pinned-runtime qualification, and
the pins in the builder, in `PATCH-MANIFEST.json`, in `Dockerfile.worker` and in `YTDLP_RUNTIME` must change together;
`ytdlp-patched-runtime-policy.test.ts` and `container-policy.test.ts` fail if they do not agree. A later upstream
release gets a NEW directory, as this one did; this directory and the 2026.08.19 one stay unchanged.
