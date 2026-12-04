# Worker Deployment Runbook (Phase 8B contract)

Provider-neutral deployment contract for the standalone VideoFetch Worker.

This document describes the invariants a Phase-8B deployment **must** satisfy.
It deliberately names **no** hosting provider, region, account id, bucket name,
hostname or credential. The host/provider decision belongs to Phase 8B and is
made by the Product Owner, because it determines persistent-volume semantics,
TLS termination, external egress enforcement, network-namespace ownership and
R2 placement/jurisdiction.

**Status — current as of 2026-10-03, recorded by
`HLS-SEPARATE-AUDIO-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`.** It is
documentation only: it started no VM, contacted no Worker or provider, deployed
nothing and mutated no provider state. Its only live inputs were read-only
GitHub reads (2026-10-03). They found `main` at `34c9567a…` (tree `cda1df8a…`,
the PR #110 merge) with no open PR, and the separate acceptance-fixture
repository `Papi299/videofetch-hls-separate-audio-acceptance-fixture` at
`b8cecc60…` (tree `2fcf7b16…`). Between the previous record and this one,
PR #109 (the separate-audio clear-HLS source) and PR #110 (its HLS-12
shared-deadline release-acceptance hardening) were merged; neither changed
deployed state (§4o). This record adds the operator-measured evidence of three
2026-10-03 tasks (§4o, §9, §11, §11h).
`HLS-SEPARATE-AUDIO-SPLIT07C-RETAINED-RC-QUALIFICATION-001` built one candidate
from exact `main` `34c9567a…` and qualified it under SPLIT-07 `-09`: PASS 67/67,
including HLS-12 `-02` 214/214 with all eight shared-deadline checks. That
build produced the same immutable image as the historical `-08` candidate,
`sha256:262f5633…`, because every Worker runtime input was byte-identical to
`b095dfa1…`; it was retained as `videofetch-worker:rc-34c9567abc12-262f5633bc38`.
`HLS-SEPARATE-AUDIO-PUBLIC-ACCEPTANCE-FIXTURE-001` published and qualified a
controlled public separate-audio fixture.
`HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001` then promoted that
exact image to `videofetch-worker:latest`, Worker-only, and accepted it end to
end. Before the promotion the fixture had no download option on the old Worker;
after it, one `preset:1080` job delivered a faststart MP4 whose audio kept the
source's +478,000 µs offset to the video exactly (Δ 0 µs), the first live
non-zero timing discriminator in Production. The generic YouTube, clear-HLS v2
and clear-HLS v1 regressions delivered bytes identical to their earlier
accepted deliveries. Verdict: **SEPARATE-AUDIO-PRODUCTION-ACCEPTED**, first
promotion, no rollback. `sha256:2efb85da…` is now the immediate Worker
rollback, `sha256:99ddf3d8…` the next deeper one and `sha256:db11b5ba…` the one
after. Vercel did not move: the rollout's read-only provider reads found
Production still `dpl_DrDdgct3…`, READY with both Production aliases, so
`dpl_8k6e59…` stays the immediate Hobby rollback target. `worker.env`, the
Worker unit, cloudflared (auto → QUIC) and every other provider are unchanged,
and the VM was returned to Stopped. The controlled fixture proves one
separate-audio shape over the real Production path, not general third-party
HLS/CMAF compatibility. yt-dlp itself still exposes no audio pairing (**HLS
AUDIO PAIRING PROVENANCE INSUFFICIENT** remains true of it); the pairing
authority is the Master Playlist that VideoFetch fetches itself (§4o).

**The previous status record was
`SPLIT-TIMESTAMP-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001` (2026-10-02).**
It was documentation only: it started no VM, contacted no Worker, deployed
nothing and mutated no provider state. Its only live inputs were read-only
GitHub and Vercel provider reads (2026-10-02). They found `main` at `8ab70200…`
(tree `79c79acf…`, the PR #107 merge) with no open PR, and Vercel Production
still `dpl_DrDdgct3…`, READY with both Production aliases, with `dpl_8k6e59…`
its rollback candidate. It records the operator-measured evidence of two
2026-10-02 tasks (§4n, §9, §11, §11h).
`SPLIT-MERGE-TIMESTAMP-SPLIT07B-RETAINED-RC-QUALIFICATION-001` built one
candidate from exact `main` `8ab70200…`, which carries PR #107's split-merge
timestamp preservation (`SPLIT-MERGE-TIMESTAMP-PRESERVATION-HARDENING-001`),
and retained it as `sha256:2efb85da…` after SPLIT-07 `-07` PASS 62/62, including
the new mandatory SYNC-01 split-merge timing child.
`SPLIT-MERGE-TIMESTAMP-PRODUCTION-PROMOTION-REACCEPTANCE-001` then promoted that
exact image to `videofetch-worker:latest`, Worker-only, and accepted it end to
end: one real `preset:1080` split job for the established YouTube source ran
video half + audio half → `merge-split` → MP4 through the complete real
Production path, and the clear-HLS v2 fixture regression delivered bytes
identical to its 2026-10-01 delivery. Verdict:
**SPLIT-TIMESTAMP-PRODUCTION-ACCEPTED**, first promotion, no rollback.
`sha256:99ddf3d8…` then became the immediate Worker rollback and
`sha256:db11b5ba…` the next deeper one. Vercel did not move, so `dpl_8k6e59…`
stayed the immediate Hobby rollback target. `worker.env`, the Worker unit,
cloudflared (auto → QUIC) and every other provider were unchanged, and the VM
was returned to Stopped. The
live source was **zero-aligned** (its video and audio halves both first
presented at 0 µs), so the live job proves the corrected image through the
complete real split path with no zero-aligned regression; it does not exercise
the original non-zero offset defect. That correction rests on the retained
SPLIT-06 offset-pair, DASH-01 and SYNC-01 qualification evidence (§4n).
Separate HLS audio then stayed **BLOCKED — HLS AUDIO PAIRING PROVENANCE
INSUFFICIENT** (still true of yt-dlp; the master-proven family was Production
accepted on 2026-10-03, above).

**Before that came
`HLS-V2-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001` (2026-10-01).** It was
documentation only: it started no VM, contacted no Worker, deployed nothing and
mutated no provider state. Its only live inputs were read-only GitHub and
Vercel provider reads (2026-10-01). They found `main` at `88f26318…` (tree `55eb5456…`, the
PR #105 merge) with no open PR, the separate acceptance-fixture repository
`Papi299/videofetch-hls-v2-acceptance-fixture` at `9c84f33b…`, and Vercel
Production still `dpl_DrDdgct3…`, READY with both Production aliases, with
`dpl_8k6e59…` its rollback candidate. It records the operator-measured
evidence of `HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002` (2026-10-01, §4m, §9,
§11, §11h): a Worker-only rollout of clear-HLS v2
(`HLS-V2-ADAPTIVE-VOD-EXPANSION-001`, PR #105). The retained candidate
`sha256:99ddf3d8…`, built from exact `main` `88f26318…`, passed SPLIT-07 `-06`
57/57, including the mandatory HLS-11 clear-HLS v2 child. It was promoted to
`videofetch-worker:latest` and accepted end to end: the generic YouTube and
clear-HLS v1 regressions delivered bytes identical to their earlier accepted
deliveries, and a `preset:1080` job for the controlled public fixture reached
`ready` through the complete real Production path. Verdict: **HLS-V2
PRODUCTION ACCEPTED — MUXED fMP4 CLEAR-HLS LIVE**, first promotion, no
rollback. `sha256:db11b5ba…` then became the immediate Worker rollback and
`sha256:6ececc01…` the next deeper one. Vercel did not move, so `dpl_8k6e59…`
stayed the immediate Hobby rollback target. `worker.env`, the Worker unit,
cloudflared (auto → QUIC) and every other provider were unchanged, and the VM
was returned to Stopped. The controlled fixture proves the supported
muxed-fMP4 clear-HLS v2 shape over the real Production network/storage/control
path; it does not establish general third-party HLS/CMAF compatibility.
Separate HLS audio stays **BLOCKED — HLS AUDIO PAIRING PROVENANCE
INSUFFICIENT**.

**Before that came
`POST-PR101-103-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001` (2026-09-30).**
It was documentation only: it started no VM, contacted no Worker and mutated no
provider state. Its only live inputs were read-only GitHub and Vercel provider
reads (2026-09-30). They found `main` at `0f8bff3a…` (tree `9c261240…`) with no
open PR or issue, and Vercel Production `dpl_DrDdgct3…`, READY with both
Production aliases, with `dpl_8k6e59…` its rollback candidate. It records the
operator-held evidence of `PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001`
(2026-09-30, §9, §11, §11h): one coordinated release of PR #101
(`MEDIA-EXECUTION-FAILURE-CLASSIFICATION-001`), PR #102
(`GENERIC-SEGMENTED-DASH-EXECUTION-001`) and PR #103
(`BROWSER-JOB-STATUS-POLL-RESILIENCE-001`) from exact `main` `0f8bff3a…`. A
Worker candidate built from that source passed SPLIT-07 `-05` 52/52, including
the mandatory DASH-01 child. Vercel Production moved to `dpl_DrDdgct3…` and was
smoked against the unchanged Worker. The candidate `sha256:db11b5ba…` was then
promoted to `videofetch-worker:latest` and accepted end to end, including the
mandatory YouTube source at 1080p and a browser-only reconnect. Verdict:
**PRODUCTION ACCEPTED — PR #101 + #102 + #103**, first attempt, no rollback.
`sha256:6ececc01…` then became the immediate Worker rollback and `dpl_8k6e59…`
the immediate Hobby rollback target. `worker.env`, the Worker unit, cloudflared
(auto → QUIC) and every other provider were unchanged, and the VM was returned
to Stopped.

**Before that came
`WORKER-LIVENESS-TOOLING-FAULT-CLASSIFICATION-001-PRODUCTION-DOCS-CLOSURE-001`
(2026-09-28).** It was documentation only: it started no VM, contacted no
Worker and mutated no provider state. Its only live inputs were read-only
GitHub and Vercel provider reads (2026-09-28). They found `main` at
`0965e04e…`, and Vercel Production
still `dpl_8k6e59…` among 11 deployments, with `dpl_YrhkEQC4…` the rollback
candidate. It records the operator-held evidence of
`WORKER-LIVENESS-TOOLING-FAULT-CLASSIFICATION-001-LIVE-REACCEPTANCE`
(2026-09-28, §8, §11): the host-side liveness probe from `main` `0965e04e…`
(PR #99) was installed on the VM and live re-accepted. It replaced only
`/usr/local/sbin/vf-worker-liveness-probe`, and it now reports health-helper
tooling faults as `config-invalid` instead of `unhealthy`. The Worker image
(`sha256:6ececc01…`), its configuration, the other liveness artefacts and
every provider were unchanged. Automatic restart-on-unhealthy stays not
selected, and the VM was returned to Stopped.

**Before that came
`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001-PRODUCTION-DOCS-CLOSURE-001`
(2026-09-28).** It was documentation only: it started no VM, contacted no
Worker and mutated no provider state. Its only live inputs were read-only
GitHub and Vercel provider reads (2026-09-28), which found `main` and Vercel
Production unchanged since the rollout. It recorded the operator-held
evidence of the `GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001` Worker rollout of
2026-09-28 (§9, §11, §11h): the release-candidate qualification of an image
built from merged `main` `53bb32b6…` (PR #97), and the Production promotion
and bounded live acceptance that moved `videofetch-worker:latest` to
`sha256:6ececc01…` with no rollback. The direct-filesize image
`sha256:629ec04b…` then became the immediate Worker rollback. That rollout
deployed nothing to Vercel.

The two records below are from earlier the same day, and neither measured the
new Worker: the restart decision re-measured no deployed state, and the Vercel
record observed `sha256:629ec04b…` as the running Worker.

**Architecture decision — 2026-09-28,
`WORKER-RESTART-ON-UNHEALTHY-DECISION-CLOSURE-001`.** Automatic
restart-on-unhealthy was reviewed by the read-only
`WORKER-RESTART-ON-UNHEALTHY-DESIGN-AUDIT-001` and is **not selected** for the
current on-demand execution plane. The external liveness probe stays an
observer only, `Restart=on-failure` still owns actual Worker process failure,
and an `active` Worker that fails `/v1/healthz` is diagnosed by the operator
through a bounded manual procedure (§8; `deploy/README.md`). This record is
documentation only: it started no VM, contacted no Worker or provider and
changed no deployed state. It adds the decision to §8, §11 and the Worker
health row below; the state of record is otherwise unchanged from the record
that follows.

**The previous status record was
`VERCEL-ROLLBACK-RUNBOOK-STATE-OF-RECORD-CLOSURE-001` (2026-09-28).** It was
documentation only: it started no VM, contacted no Worker and mutated no
provider state. Its only live inputs were read-only GitHub and Vercel provider
reads (2026-09-28), which matched the accepted topology below. It recorded the Vercel
rollback-readiness work of 2026-09-28, which culminated in
`VERCEL-KNOWN-GOOD-ROLLBACK-POINT-001` (§9, §11, §11h):

- `VERCEL-ROLLBACK-READINESS-AUDIT-001` — a read-only audit that found the
  control plane **not** rollback ready: on the Hobby plan the only Instant
  Rollback target was the known-broken `dpl_BJYRG7…`;
- `VERCEL-HOBBY-ROLLBACK-MECHANICS-PROBE-001` — a disposable, secret-free
  Vercel project on the same Hobby team that measured the provider's rollback,
  staging, promotion, redeploy, environment-snapshot and retention mechanics;
- `VERCEL-KNOWN-GOOD-ROLLBACK-POINT-001` — one Production redeploy of the
  accepted `dpl_YrhkEQC4…`, accepted live, which made `dpl_8k6e59…` current
  and left `dpl_YrhkEQC4…` as the known-good immediate Hobby rollback target.

Before that came
`DIRECT-PRESET-FILESIZE-PROVENANCE-001-DOCS-CLOSURE-001` (2026-09-27). It
recorded the operator-held evidence of the
`DIRECT-PRESET-FILESIZE-PROVENANCE-001` rollout: the Worker release-candidate
qualification, including its adjudicated in-image test-environment
preconditions, and the Production promotion and bounded live acceptance on a
controlled direct fixture, which moved `videofetch-worker:latest` to
`sha256:629ec04b…` with no rollback. It also recorded one read-only provider
observation of the then-unchanged Vercel Production deployment.

Before that came
`GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001-DOCS-CLOSURE-001`
(2026-09-27). It recorded the `GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001`
rollout:

- the Worker release-candidate qualification;
- the first Production promotion task, rolled back by its own YouTube
  equality gate, which was later adjudicated a false negative;
- the retry task, whose first transaction was rolled back by its dead-man
  safety timeout with no candidate verdict, and whose second transaction was
  accepted and moved `videofetch-worker:latest` to `sha256:fd7cdbc9…`.

Before that came `SOURCE-FILESIZE-ESTIMATE-DRIFT-001-DOCS-CLOSURE-001`
(2026-09-27). It recorded the `SOURCE-FILESIZE-ESTIMATE-DRIFT-001` rollout: the
Worker release-candidate qualification, the isolated public-X discriminator
qualification, and the Production promotion and live acceptance that moved
`videofetch-worker:latest` to `sha256:0a6e66b0…`.

Before that came `YTDLP-CURRENT-LIMIT-4GIB-LIVE-ACCEPTANCE-DOCS-CLOSURE-001`
(2026-09-27). It recorded the operator-held evidence of three earlier
2026-09-27 tasks, all in §11:

- the image-identity compatibility alias
  (`YTDLP-CURRENT-LIMIT-4GIB-IMAGE-IDENTITY-COMPATIBILITY-ALIAS-001`);
- the control-plane Access repair
  (`PRODUCTION-CONTROL-PLANE-WORKER-ACCESS-CUTOVER-001`);
- the live current-limit byte-guard acceptance
  (`YTDLP-CURRENT-LIMIT-4GIB-LIVE-ACCEPTANCE-001-RERUN`).

Before that came `WORKER-LIVENESS-STATIC-USER-PRODUCTION-CLOSURE-001`, which recorded the
operator-held evidence of `WORKER-LIVENESS-STATIC-USER-LIVE-REACCEPTANCE-001`
(2026-09-26); that closed the last open Worker health item in §10. Before it
came `WORKER-LIVENESS-STATIC-USER-CORRECTION-001` and its evidence
reconciliation. That record covered the operator-held evidence of
`WORKER-EXTERNAL-LIVENESS-TLS-HEALTH-LIVE-ACCEPTANCE-001` plus one read-only
provider observation of Vercel Production. Before it came
`HLS-10-PRODUCTION-ACCEPTANCE-DOCS-CLOSURE-001` and
`HLS-PRE-HLS10-DOCS-STATE-RECONCILIATION-001` (both 2026-09-26).

The Worker image and rollback rows are now the accepted operator-measured
`HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001` Production state
(§4o, §11h). The split-timestamp image `sha256:2efb85da…` is now the immediate
Worker rollback. The HLS-v2 image `sha256:99ddf3d8…`, the coordinated-rollout
image `sha256:db11b5ba…`, the size-integer image `sha256:6ececc01…`, the
direct-filesize image
`sha256:629ec04b…`, the ownership-hardening image `sha256:fd7cdbc9…`, the
filesize image `sha256:0a6e66b0…` and the HLS-10 image `sha256:e5b1144c…` are
deeper ones.
Between HLS-10 (2026-09-26) and the filesize promotion no task promoted an
image: the liveness re-acceptance and the three earlier 2026-09-27 tasks all
observed `sha256:e5b1144c…`. No Worker change accompanied the 2026-09-28 Vercel
work, and the 2026-09-28 Worker rollout deployed nothing to Vercel. The
2026-09-30 coordinated rollout changed both layers, Vercel first, and the
2026-10-01 HLS-v2, 2026-10-02 split-timestamp and 2026-10-03 separate-audio
rollouts each changed only the Worker. The Vercel rows name the
current Production deployment `dpl_DrDdgct3…` (since 2026-09-30 17:02Z, from
exact `main` `0f8bff3a…`) and its immediate Hobby rollback target
`dpl_8k6e59…`, which was Production from 2026-09-28 13:25:55Z (§9).
`dpl_YrhkEQC4…`, the repaired deployment that was Production from 2026-09-27
07:18Z and the known-good rollback target until 2026-09-30, is retained but no
longer Hobby-reachable.

- Phase 9 and Phase 10 are complete and accepted. Generic yt-dlp extraction is
  enabled in Production, and the execution plane runs on demand.
- The Production Worker image was promoted to the split-stream candidate on
  2026-09-13.
- The 4 GiB Product media rollout completed on 2026-09-17. The 4 GiB limit is
  live on a 10 GiB disk-backed workspace (§2a).
- The unknown-audio video-preset image was promoted on 2026-09-18 and accepted end
  to end on the original X/Twitter failure case.
- The P1 source rendition inventory (`sourceQuality`) went live on 2026-09-18,
  Vercel first. The Worker promotion was rolled back once on a false-negative gate
  and succeeded on the retry (§11h).
- The P2 source-vs-downloadable quality UI went live on Vercel on 2026-09-19 and
  was accepted in Production. The Worker did not change (§11h).
- **Clear-HLS v1 is deployed in the Production Worker and accepted — HLS-10,
  CLOSED / PASS / PRODUCTION ACCEPTED (2026-09-26).** HLS-7 activated it in
  source (2026-09-25). HLS-9B qualified and retained a release candidate built
  from merged `main` `f0b47bd5…` (2026-09-26). HLS-10 promoted that exact image,
  `sha256:e5b1144c…`, to `videofetch-worker:latest` and accepted it end to end on
  a real public HLS source. See §4j. It stayed `latest` until 2026-09-27, when
  `SOURCE-FILESIZE-ESTIMATE-DRIFT-001` promoted `sha256:0a6e66b0…`. Later that
  day `GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001` promoted
  `sha256:fd7cdbc9…`, and then `DIRECT-PRESET-FILESIZE-PROVENANCE-001` promoted
  `sha256:629ec04b…`. On 2026-09-28 `GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001`
  promoted `sha256:6ececc01…`, and on 2026-09-30
  `PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001` promoted
  `sha256:db11b5ba…`. All five images contain the same clear-HLS runtime
  source (`src/worker/hls`; PR #102 restated a protocol assertion in three of
  its test files only), and all five release qualifications included the
  clear-HLS child as a mandatory gate. On 2026-10-01
  `HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002` promoted `sha256:99ddf3d8…`,
  which keeps this MPEG-TS path and adds the clear-HLS v2 muxed-fMP4 family
  beside it (below, §4m); its `-06` qualification passed the same clear-HLS
  child, and in Production the HLS-10 source re-delivered byte-identical
  output. On 2026-10-02
  `SPLIT-MERGE-TIMESTAMP-PRODUCTION-PROMOTION-REACCEPTANCE-001` promoted
  `sha256:2efb85da…`, which leaves `src/worker/hls` and the untimed clear-HLS
  probe unchanged; its `-07` qualification passed the same clear-HLS child and
  HLS-11 again (§4n). On 2026-10-03
  `HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001` promoted
  `sha256:262f5633…`, which keeps this MPEG-TS path and adds the separate-audio
  family beside it (below, §4o); its `-09` qualification passed the same
  clear-HLS child (146/146) and HLS-11 `-02` (161/161), and in Production the
  HLS-10 source re-delivered byte-identical output at `preset:144`.
  `sha256:e5b1144c…` is now a deeper Worker rollback, behind
  `sha256:2efb85da…`, `sha256:99ddf3d8…`, `sha256:db11b5ba…`,
  `sha256:6ececc01…`, `sha256:629ec04b…`, `sha256:fd7cdbc9…` and
  `sha256:0a6e66b0…`, and the pre-HLS image `sha256:5925515f…` is deeper still.
- **Generic preset `fileSize` publishes only upstream-declared sizes —
  `SOURCE-FILESIZE-ESTIMATE-DRIFT-001`, CLOSED / DEPLOYED / PRODUCTION
  ACCEPTED (2026-09-27).**
  - **Source.** PR #88, merge `f9a8109b…`.
  - **Promotion.** The qualified candidate `sha256:0a6e66b0…` became
    `videofetch-worker:latest` at 14:02:55Z. Only the Worker unit was
    restarted, and Vercel did not change.
  - **Live proof.** On one public X post, the four approximation-only preset
    sizes became `null` and nothing else changed. A declared-size YouTube
    control still published its size. One job's durable `fileSize` equalled
    the 38,257,789 bytes it delivered.
  - **Since.** The ownership-hardening image below superseded `0a6e66b0…` later
    the same day, the direct-filesize image superseded that, on 2026-09-28
    the size-integer image superseded that in turn, on 2026-09-30 the
    coordinated-rollout image superseded that, on 2026-10-01 the HLS-v2 image
    superseded that, on 2026-10-02 the split-timestamp image superseded that,
    and on 2026-10-03 the separate-audio image superseded that. All seven keep
    these generic `fileSize` semantics; the last five apply them only to size
    fields that are positive integers (below). `0a6e66b0…` is now a deeper
    Worker rollback, behind `2efb85da…`, `99ddf3d8…`, `db11b5ba…`,
    `6ececc01…`, `629ec04b…` and `fd7cdbc9…`.
  - **Record.** §11h.
- **Generic preset ownership is own-property only —
  `GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001`, CLOSED / DEPLOYED /
  PRODUCTION ACCEPTED (2026-09-27).**
  - **Source.** PR #90, merge `8f087639…`. The execution planner's
    `claims()` changed from `id in map` to `Object.hasOwn(map, id)`: defense in
    depth against malformed or future private selection maps, not a fix for an
    observed Production exploit.
  - **Promotion.** The qualified candidate `sha256:fd7cdbc9…` became
    `videofetch-worker:latest` at 18:43:29Z, in the accepted second transaction
    of the retry task. Two earlier transactions that day were rolled back and
    verified: the first by an over-strict YouTube equality gate, later
    adjudicated a false negative, and the second by the retry's 75-minute
    dead-man safety timeout, with no candidate verdict. Only the Worker unit
    was restarted each time, and Vercel did not change.
  - **Proof.** The malformed-map behaviour was proven inside the exact
    candidate image. Live, an X post's analysis was unchanged, a declared-size
    YouTube control kept its size, and one job's durable `fileSize` equalled
    the 38,257,789 bytes it delivered.
  - **Since.** The direct-filesize image below superseded `fd7cdbc9…` at
    21:12:15Z the same day, the size-integer image superseded that on
    2026-09-28, the coordinated-rollout image on 2026-09-30, the HLS-v2 image
    on 2026-10-01, the split-timestamp image on 2026-10-02 and the
    separate-audio image on 2026-10-03. All six keep own-property ownership.
    `fd7cdbc9…` is now a deeper Worker rollback, behind `2efb85da…`,
    `99ddf3d8…`, `db11b5ba…`, `6ececc01…` and `629ec04b…`.
  - **Record.** §11h.
- **Direct preset `fileSize` follows the Worker's execution plan —
  `DIRECT-PRESET-FILESIZE-PROVENANCE-001`, CLOSED / DEPLOYED / PRODUCTION
  ACCEPTED (2026-09-27).**
  - **Source.** PR #92, merge `083cbfcc…`. Worker direct analysis keeps the
    source's HEAD `Content-Length` on a direct preset only when the Worker's
    direct plan for it is `keep-original`. A preset fulfilled by `convert`,
    `extract-m4a` or `extract-mp3` publishes `null` before download.
    `direct-original` keeps the source size.
  - **Promotion.** The qualified candidate `sha256:629ec04b…` became
    `videofetch-worker:latest` at 21:12:15Z. Only the Worker unit was
    restarted, Vercel did not change, and no rollback was needed.
  - **Live proof.** On a controlled 48,497-byte direct MP4, the only analysis
    difference was `preset:audio` `fileSize` 48,497 → `null`. A keep-original
    job delivered the fixture byte for byte, and an audio job's durable
    `fileSize` equalled the 42,277 M4A bytes it delivered.
  - **Since.** On 2026-09-28 the size-integer image below superseded
    `629ec04b…`, on 2026-09-30 the coordinated-rollout image superseded that,
    on 2026-10-01 the HLS-v2 image superseded that, on 2026-10-02 the
    split-timestamp image superseded that, and on 2026-10-03 the separate-audio
    image superseded that. All five keep these direct preset-size semantics
    unchanged; PR #101 changed only how a direct source failure is classified,
    and none of PR #105, PR #107 and PR #109 touched direct analysis.
    `629ec04b…` is now a deeper Worker rollback, behind `2efb85da…`,
    `99ddf3d8…`, `db11b5ba…` and `6ececc01…`.
  - **Record.** §11h.
- **Generic yt-dlp size metadata counts only as positive-integer bytes —
  `GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001`, CLOSED / DEPLOYED / PRODUCTION
  ACCEPTED (2026-09-28).**
  - **Source.** PR #97, merge `53bb32b6…`. Generic analysis reads yt-dlp's
    `filesize` and `filesize_approx` as byte counts only when they are positive
    integers. Any other value, including a fraction, is unavailable size
    metadata, exactly like an absent field, and is never rounded or coerced. A
    fractional declared size therefore no longer reaches the integer private
    selection schema, where it used to fail the whole analysis, and it no
    longer hides a valid integer approximation from the size-limit gates.
  - **Promotion.** The qualified candidate `sha256:6ececc01…` became
    `videofetch-worker:latest` at 17:34:09Z. Only the Worker unit was
    restarted, Vercel did not change, and no rollback was needed.
  - **Proof.** The fractional-metadata behaviour was proven inside the exact
    candidate image, with the previous image as a negative control. Live, the
    accepted public X control analyzed the same before and after, one X job's
    durable `fileSize` equalled the 38,257,789 bytes it delivered, and a
    controlled direct keep-original job delivered its fixture byte for byte.
  - **Since.** On 2026-09-30 the coordinated-rollout image below superseded
    `6ececc01…`, on 2026-10-01 the HLS-v2 image superseded that, on
    2026-10-02 the split-timestamp image superseded that, and on 2026-10-03 the
    separate-audio image superseded that; all four keep these size semantics.
    `6ececc01…` is now a deeper Worker rollback, behind `2efb85da…`,
    `99ddf3d8…` and `db11b5ba…`.
  - **Record.** §11h.
- **Media-execution failure classification —
  `MEDIA-EXECUTION-FAILURE-CLASSIFICATION-001`, CLOSED / DEPLOYED / PRODUCTION
  ACCEPTED (2026-09-30).**
  - **Source.** PR #101, merge `9de75a57…`. The control plane no longer
    forwards the Worker's `safeErrorMessage`: a failed job's browser `error` is
    the canonical message for its allowlisted code, with the Worker-restart
    pair as the one exact exception. The Worker's `failJob()` records a closed
    failure stage (`Download failed`, `Processing failed`, `Upload failed`, or
    `Worker restarted` on recovery), and a direct mid-body source failure is
    `NETWORK_ERROR`. No public error code was added (`worker-api-contract.md`,
    "Failed-job classification").
  - **Deployment.** Both halves are live: the control-plane half in Vercel
    `dpl_DrDdgct3…`, and the Worker half since 2026-09-30, first in
    `sha256:db11b5ba…`, kept unchanged by `sha256:99ddf3d8…`, by
    `sha256:2efb85da…` and by the current `sha256:262f5633…` (below).
  - **Proof.** Exact-source provenance of both layers; the served browser
    bundle carries the new canonical copy; the live missing-job and
    malformed-job status answers stayed canonical; an ordinary 1080p job
    succeeded. No failure was induced in Production, so the individual
    failure-code mappings are proven by the deterministic source tests, not
    live.
  - **Record.** §11h.
- **Segmented-DASH split halves — `GENERIC-SEGMENTED-DASH-EXECUTION-001`,
  CLOSED / DEPLOYED / RELEASE-IMAGE QUALIFIED / PRODUCTION HEALTH ACCEPTED
  (2026-09-30).**
  - **Source.** PR #102, merge `c8dfe9a9…`. yt-dlp may acquire a proven
    video-only or audio-only `http_dash_segments` half of a `merge-split` pair
    with its pinned native `DashSegmentsFD` (§4k).
  - **Qualification.** The exact promoted image passed the real-media DASH-01
    child (142/142) inside SPLIT-07 `-05`: pinned `DashSegmentsFD`, real
    fragmented media, real ffprobe, the real FFmpeg merge and output
    validation.
  - **Production.** Promoted with the image below; Production health, egress,
    workspace and broker were accepted after promotion. **A live public
    segmented-DASH source was not separately exercised**: the YouTube
    acceptance source used `https` halves. The HLS-v2 image
    `sha256:99ddf3d8…` kept this path unchanged, and its own `-06`
    qualification passed DASH-01 again (142/142). The split-timestamp image
    `sha256:2efb85da…` kept the acquisition path unchanged, and its merge
    preserves the halves' relative timing: its `-07` qualification passed
    DASH-01 `-02` (156/156) with the fixture's −83,333 µs source offset kept
    (output −83,008 µs; Δ +326 µs, tolerance 1,104 µs; §4n). The current
    separate-audio image `sha256:262f5633…` keeps both unchanged, and its `-09`
    qualification passed DASH-01 `-02` again (156/156). Real-public
    segmented-DASH compatibility was not re-proven by the HLS-v2, the
    split-timestamp or the separate-audio rollout; the deployed segmented-DASH
    scope and the candidates' DASH-01 release qualifications remain the
    evidence.
  - **Record.** §4k, §11h.
- **Browser job-status polling — `BROWSER-JOB-STATUS-POLL-RESILIENCE-001`,
  CLOSED / DEPLOYED / PRODUCTION ACCEPTED (2026-09-30).**
  - **Source.** PR #103, merge `0f8bff3a…`. Vercel/browser only. Single-flight
    status polling keeps a job through transient status failures (backoff, a
    120 s budget, **Retry status** for the same job id) instead of showing a
    terminal error (§4l).
  - **Proof.** On the live 1080p job, polling stayed single-flight, with
    exactly one download request and one durable job. **Live browser reconnect
    accepted:** only the test browser was taken offline, for about 12 s; the
    reconnect notice appeared, polling resumed on the same job id with no
    resubmission, and the job reached `ready`. This was a controlled
    browser-only interruption, not a tunnel outage.
  - **Record.** §4l, §11h.
- **The reported YouTube regression (`S_XfAWeXRFQ`) — CURRENT PRODUCTION
  ACCEPTED — HISTORICAL FAILURE NOT REPRODUCED (2026-09-30).** After the
  coordinated rollout, one normal-UI `preset:1080` job reached `ready` in about
  60 s through `https` + `https` → merge-split → mp4 and delivered 393,827,511
  bytes of validated H.264 1920×1080 video with AAC audio. The HLS-v2 rollout
  re-ran it on 2026-10-01, on 2026-10-02 it was the split-timestamp rollout's
  live split acceptance on `sha256:2efb85da…` (§4n), and on 2026-10-03 the
  separate-audio rollout re-ran it as its generic regression on
  `sha256:262f5633…` (§4o); all three deliveries were byte-identical to the
  2026-09-30 one. The historical
  "We hit a snag" stays unexplained: it is consistent with the confirmed
  status-poll defect and observed tunnel interruptions, but that causal chain
  was never directly captured (§4k).
- **Clear-HLS v2 (muxed fMP4) — `HLS-V2-ADAPTIVE-VOD-EXPANSION-001`, CLOSED /
  QUALIFIED / DEPLOYED / PRODUCTION ACCEPTED (2026-10-01).**
  - **Source.** PR #105, merge `88f26318…`. One further clear-HLS shape: a
    finite clear VOD media playlist whose one self-contained rendition carries
    proven video and audio as fMP4 fragments, with one URI-only `EXT-X-MAP`
    and a declared `EXT-X-VERSION` of at least 6, acquired map-first by
    VideoFetch and stream-copied to MP4 (§4m).
  - **Qualification.** The retained candidate `sha256:99ddf3d8…`, built from
    exact `main` `88f26318…`, passed SPLIT-07 `-06` 57/57, including the
    HLS-11 clear-HLS v2 child (159/159).
  - **Promotion.** Worker only (`HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002`):
    `videofetch-worker:latest` was retagged from the immutable id at
    22:20:05Z and only the Worker unit was restarted. No Vercel deployment,
    no rollback.
  - **Live proof.** A `preset:1080` job for the controlled public fixture
    `https://papi299.github.io/videofetch-hls-v2-acceptance-fixture/`
    (`Papi299/videofetch-hls-v2-acceptance-fixture` at `9c84f33b…`; synthetic
    acceptance material in a separate repository, not user content) reached
    durable `ready` and delivered a faststart MP4 with one H.264 1920×1080 and
    one AAC stream. The generic YouTube and clear-HLS v1 regressions delivered
    bytes identical to their earlier accepted deliveries.
  - **Since.** The split-timestamp image `sha256:2efb85da…` (2026-10-02) keeps
    clear-HLS v2 unchanged: its `-07` qualification passed HLS-11 again
    (159/159), and in Production the fixture's `preset:1080` job re-delivered
    the 2026-10-01 output byte for byte (363,260 bytes). The separate-audio
    image `sha256:262f5633…` (2026-10-03) keeps it too: its `-09`
    qualification passed HLS-11 `-02` (161/161), and in Production the
    fixture's `preset:1080` job re-delivered the same 363,260 bytes again on
    the unchanged muxed path. (That fixture has no separate-audio rendition,
    so it does not exercise rung precedence; muxed-before-separate ownership
    is a source rule, §4o.)
    `sha256:99ddf3d8…` is now a deeper Worker rollback, behind
    `sha256:2efb85da…`.
  - **Claim boundary.** The controlled fixture proves the supported
    muxed-fMP4 clear-HLS v2 shape over the real Production
    network/storage/control path; it does not establish general third-party
    HLS/CMAF compatibility. Real-public segmented-DASH compatibility was not
    re-proven by the HLS-v2 rollout. Separate HLS audio stays **BLOCKED — HLS
    AUDIO PAIRING PROVENANCE INSUFFICIENT**. (That was the 2026-10-01 state, and
    it remains true of yt-dlp. A master-proven separate-audio family, which does
    not depend on yt-dlp for the pairing, was deployed and Production accepted
    on 2026-10-03, below.)
  - **Record.** §4m, §11h.
- **Split-merge timestamp preservation —
  `SPLIT-MERGE-TIMESTAMP-PRESERVATION-HARDENING-001`, CLOSED / QUALIFIED /
  DEPLOYED / PRODUCTION ACCEPTED (2026-10-02).**
  - **Source.** PR #107, merge `8ab70200…`. The split merge used to re-base
    each half to zero on its own, erasing any legitimate relative A/V offset
    the source carried (confirmed by `SPLIT-MERGE-TIMESTAMP-PRESERVATION-AUDIT-001`).
    It now reads both inputs' start times and applies a closed synchronization
    policy: MP4 syncs to the half that starts first (`-isync`); WebM syncs the
    audio to the video, with Opus `CodecDelay` compensation (§4n).
  - **Qualification.** The retained candidate `sha256:2efb85da…`, built from
    exact `main` `8ab70200…`, passed SPLIT-07 `-07` 62/62, including the
    SPLIT-06 offset pairs, DASH-01 `-02` and the new SYNC-01 timing child
    (281/281). These are the deterministic non-zero timing evidence.
  - **Promotion.** Worker only
    (`SPLIT-MERGE-TIMESTAMP-PRODUCTION-PROMOTION-REACCEPTANCE-001`):
    `videofetch-worker:latest` was retagged from the immutable id at
    12:23:52Z and only the Worker unit was restarted. No Vercel deployment,
    no rollback.
  - **Live proof.** A normal-UI `preset:1080` job for YouTube `S_XfAWeXRFQ` ran
    as video half + audio half → `merge-split` → MP4 and delivered 393,827,511
    bytes, every packet payload-identical to its source halves. The live
    source was **zero-aligned** (both halves first presented at 0 µs), so this
    proves the corrected image through the complete real split path and shows
    no zero-aligned regression; it does **not** exercise the non-zero offset
    defect live. The clear-HLS v2 fixture regression re-delivered its
    2026-10-01 bytes.
  - **Since.** The separate-audio image `sha256:262f5633…` (2026-10-03) keeps
    this merge unchanged (`src/services/processing` is identical between
    `8ab70200…` and `34c9567a…`, *repository-verifiable*) and reuses its MP4
    synchronization for the separate-audio halves. Its `-09` qualification
    passed the SPLIT-06 offset pairs, DASH-01 `-02` and SYNC-01 (281/281)
    again. Its live separate-audio job carried a **non-zero** source offset
    through this MP4 policy in Production: +478,000 µs → +478,000 µs, Δ 0 µs
    (below, §4o). `sha256:2efb85da…` is now the immediate Worker rollback.
  - **Record.** §4n, §11h.
- **Separate-audio clear HLS — `HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001`,
  CLOSED / QUALIFIED / DEPLOYED / PRODUCTION ACCEPTED (2026-10-03).**
  - **Source.** PR #109, merge `b095dfa1…`, with PR #110's release-acceptance
    hardening merged as `34c9567a…` (no `src/` byte changed by PR #110). ONE
    further clear-HLS family: a video-only fMP4 rendition plus the single
    URI-bearing audio-only fMP4 rendition of the `AUDIO` group its variant
    names. The pair is proven only from a Master Playlist that VideoFetch
    fetches itself during analysis (one bounded request, no redirect
    followed), never from yt-dlp, whose pinned runtime still exposes no
    relationship. The halves are acquired under ONE byte budget and ONE
    acquisition deadline and merged by the shared split merge with the MP4
    synchronization above (§4o).
  - **Qualification.** A fresh build from exact `main` `34c9567a…` passed
    SPLIT-07 `-09` 67/67, including HLS-12 `-02` 214/214 with all eight
    `neg-deadline` checks. It produced `sha256:262f5633…`, the same immutable
    image as the historical `-08` candidate, because every Worker runtime
    input was byte-identical; the `-09` record, not the `-08` one, is the
    promotion authority (§4o).
  - **Promotion.** Worker only
    (`HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001`):
    `videofetch-worker:latest` was retagged from the immutable id at
    15:19:33.868Z and only the Worker unit was restarted (health downtime
    1.024 s). No Vercel deployment, no rollback.
  - **Live proof.** Against the controlled public fixture
    `https://papi299.github.io/videofetch-hls-separate-audio-acceptance-fixture/`
    (`Papi299/videofetch-hls-separate-audio-acceptance-fixture` at
    `b8cecc60…`; synthetic acceptance material in a separate repository), the
    old Worker offered no download option, and the new one offered
    `preset:best` and `preset:1080`. One `preset:1080` job reached durable
    `ready` with 363,116 bytes: a faststart MP4 whose audio kept the source's
    +478,000 µs offset to the video exactly (Δ 0 µs, tolerance 1,099 µs), with
    every video and audio packet payload-identical to the pinned public halves.
    This is the first live non-zero timing discriminator in Production. The
    generic YouTube, clear-HLS v2 and clear-HLS v1 regressions delivered bytes
    identical to their earlier accepted deliveries.
  - **Claim boundary.** The fixture proves one controlled separate-audio shape
    over the real Production path, not general third-party HLS/CMAF
    compatibility. The live sampler did not observe every media-tool start, so
    HLS-12 `-02` remains the exhaustive downloading/processing boundary proof.
    Real-public segmented-DASH compatibility was not re-proven by this rollout.
  - **Record.** §4o, §11h.
- **The Production tunnel is unchanged — auto → QUIC.** None of the
  2026-09-30, 2026-10-01, 2026-10-02 and 2026-10-03 rollouts restarted,
  reconfigured or re-protocolled cloudflared. Awake-host all-connection
  QUIC outages remain intermittent, with an unresolved origin. A controlled
  6-hour QUIC-versus-HTTP/2 comparison on 2026-09-30 captured no outage, with
  both protocols stable, so no transport change is justified.
  `CLOUDFLARED-QUIC-VS-HTTP2-EXTENDED-SOAK-001` is a **non-blocking reliability
  follow-up** (§11).
- **Worker health — both §10 items CLOSED / PASS / PRODUCTION ACCEPTED
  (2026-09-26).** `GET /v1/healthz` through the real TLS endpoint was accepted
  first. The external liveness probe's first live deployment failed at the
  systemd state query and was rolled back. The static-account correction
  (PR #84) was then deployed and accepted live, including a naturally
  scheduled timer tick that reported an intentionally stopped Worker as idle.
  Its timer is now enabled on the VM. See §8 and §10.
- **Vercel Production is `dpl_DrDdgct3EUJBBchAZvFAfwPk6LEF` since
  2026-09-30 17:02Z, and its immediate Hobby rollback target is
  `dpl_8k6e59juv1Z3Srb9NSNBmmVGh5Nb`
  (`PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001`, PRODUCTION ACCEPTED, §9,
  §11h).**
  - **How.** One CLI Production deployment from a pristine detached worktree of
    exact `main` `0f8bff3a…`, READY at 17:02:12Z. All 566 uploaded source
    files match the Git blobs at that commit (*operator-measured* against the
    provider's file metadata). It was smoked against the unchanged Worker
    before the Worker promotion and accepted live with the new one. No
    environment, alias, protection or setting changed.
  - **Unchanged on 2026-10-01.** The HLS-v2 rollout was Worker-only and
    deployed nothing to Vercel. A read-only provider read on 2026-10-01 found
    `dpl_DrDdgct3…` still READY / PROMOTED with both Production aliases.
  - **Unchanged on 2026-10-02.** The split-timestamp rollout was Worker-only
    and deployed nothing to Vercel. Read-only provider reads on 2026-10-02
    found `dpl_DrDdgct3…` still READY with both Production aliases.
  - **Unchanged on 2026-10-03.** The separate-audio rollout was Worker-only
    and deployed nothing to Vercel. Its read-only provider reads before,
    during and after the rollout found `dpl_DrDdgct3…` still READY with both
    Production aliases and no newer deployment.
  - **Rollback.** `dpl_8k6e59…` carries the P2 control-plane code and the same
    project environment generation as current Production (no environment row
    has changed since 2026-09-27). It was accepted live on 2026-09-28, and the
    provider marks it `isRollbackCandidate: true` (read-only, 2026-09-30,
    2026-10-01 and 2026-10-02).
    Rolling Vercel back returns the P2 browser and control plane, without
    PR #101's canonical failure copy and PR #103's polling, and needs no Worker
    rollback: the shared Worker contract changed in a comment only (§9).
  - **History.** `dpl_8k6e59…` was Production from 2026-09-28 13:25:55Z: one
    Production redeploy of the accepted `dpl_YrhkEQC4…`
    (`VERCEL-KNOWN-GOOD-ROLLBACK-POINT-001`), with the same uploaded source and
    environment generation, accepted live. It replaced the known-broken
    `dpl_BJYRG7…` (below) as the Hobby rollback predecessor. `dpl_YrhkEQC4…`
    was Production from 2026-09-27 07:18Z and the known-good rollback target
    until 2026-09-30. It restored control-plane → Worker connectivity
    (`PRODUCTION-CONTROL-PLANE-WORKER-ACCESS-CUTOVER-001`, §11). The previous
    Production deployment, `dpl_BJYRG7Vn2LCrhyU1qM2SmTHAJGWd`, was made on
    2026-09-26 at 20:10Z as a provider-recorded redeploy of the P2 deployment
    `dpl_BcefWQ…`. It answered login with 200, but its Worker-backed routes
    returned 503. Only the two Vercel Access variables were replaced, with a
    directly proven pair, and `dpl_BJYRG7…` was redeployed.
  - **`dpl_BJYRG7…` stays retained and broken.** It keeps its old environment
    snapshot, so it is **not** a service-restoring target, and it is no longer
    the eligible Hobby rollback target (§9).
- **The current 4 GiB actual-byte guard is LIVE ACCEPTED (2026-09-27,
  `YTDLP-CURRENT-LIMIT-4GIB-LIVE-ACCEPTANCE-001-RERUN`, §11).**
  - **Runs.** A fresh Stage A (PASS 23/0/0/0), then exactly one `byte-limit`
    case.
  - **Result.** The Worker aborted an unknown-length media GET as `TOO_LARGE`
    after 4,309,106,033 bytes, against its measured 4,294,967,296-byte limit.
    It did no processing and no upload.
  - **The only new claim is `limit.actual-byte-guard = PASS`.** The narrow
    Stage-B aggregate is overall `BLOCKED` by design. It is **not** a Stage-B
    PASS and **not** a Phase-10D rerun.
  - **Image identity.** It addressed the running image through a source-SHA
    Docker alias. That alias is addressing only, **not** provenance.

The Phase-10 rows below were recorded on 2026-09-10 by
`POST-PHASE-10-STATE-OF-RECORD-RECONCILIATION-001`. The Worker-runtime,
Worker-image, rollback, Vercel and Product media workspace rows carry the current
state.

That reconciliation *recorded* previously accepted evidence and re-measured
nothing. Each row below names its evidence class — *GitHub-verifiable*,
*repository/source-verifiable*, *accepted operator-measured Production
evidence*, *accepted provider observation* or *operator-attested* — and the full
records are in §11 and §11a–§11h.

| Layer | Current state | Evidence |
| :--- | :--- | :--- |
| Phase-8B final stack | installed and enabled on the `videofetch` Lima VM (Ubuntu 24.04 ARM64, Apple silicon) | operator-measured — §11a, §11b |
| Phase 9 — safe egress | **COMPLETE / ACCEPTED** in situ, 2026-08-30 | operator-measured — §11a |
| Production R2 + direct media | provisioned; end-to-end direct path **PROVEN** 2026-08-30 | operator-measured, provider observation — §11, §11c |
| Phase 10D — live acceptance | **COMPLETE / ACCEPTED** under `10d-remediation-03` | operator-measured — §11h |
| Phase 10E — persistent enablement | **COMPLETE / ACCEPTED** — `YTDLP_ENABLED=true` | operator-measured — §11h |
| Phase 10F — 503 disambiguation | **CLOSED / PRODUCTION ACCEPTED** — PR #43 | GitHub-verifiable + operator-measured — §1b, §11h |
| WorkerClient total-response deadline | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED** — PR #44 | GitHub-verifiable + operator-measured — §1b, §11h |
| Unknown-audio video presets | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED** — PR #61, promoted 2026-09-18, original X/Twitter failure case accepted end to end | GitHub-verifiable + operator-measured — §11d, §11h |
| Source rendition inventory (P1, `sourceQuality`) | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED** — PR #63, Vercel first, Worker promoted 2026-09-18 on the retry; live `sourceQuality` accepted through Vercel | GitHub-verifiable + operator-measured — §11h |
| Source-vs-downloadable quality UI (P2) | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED** — PR #64, browser presentation only; Vercel `dpl_BcefWQBrtw7bJuubiQrTr9h38cvq` deployed 2026-09-19; the Worker did not change | GitHub-verifiable + operator-measured — §11h |
| Clear-HLS v1 (HLS-1 … HLS-10) | **CLOSED / PASS / PRODUCTION ACCEPTED — deployed in the Production Worker since 2026-09-26.** HLS-7 (PR #77) source-activated it; HLS-8 (PR #78) and HLS-9A (PR #79) merged its deterministic and release-image acceptance tooling. HLS-9B qualified and retained a candidate from merged `main` `f0b47bd567dd978374bfec1a01e6d9768c747160`. HLS-10 promoted that exact image and accepted it on a real public HLS source, with no rollback. The HLS-v2 image kept this MPEG-TS path, and its 2026-10-01 regression re-delivered the HLS-10 output byte for byte (§4m); the split-timestamp image kept it unchanged, and its `-07` qualification passed the clear-HLS child (146/146) again (§4n); the current separate-audio image keeps it too: its `-09` qualification passed the clear-HLS child (146/146) again, and its 2026-10-03 Production regression re-delivered the HLS-10 output byte for byte (§4o) | source GitHub-verifiable; candidate and Production acceptance operator-measured — §4j |
| HLS release candidate — promoted | `sha256:e5b1144c0a7c5ceab23442cd33a6d6619899c6babd5cdca251b72ef4363c375a` as `videofetch-worker:rc-f0b47bd567dd-e5b1144c0a7c` (source `f0b47bd5…`): SPLIT-07 `-03` PASS 47/47 (HLS-9B), promoted by HLS-10 on 2026-09-26 and `videofetch-worker:latest` until 2026-09-27 — the immediate Worker rollback from then until the ownership-hardening promotion later that day, and now a **deeper Worker rollback** (below). Package drift against the previous Production image is the `libssl3`/`openssl` pair only, accepted as non-blocking before promotion; HLS-10's real-network acceptance then passed | operator-measured — §4j |
| Generic preset `fileSize` semantics (`SOURCE-FILESIZE-ESTIMATE-DRIFT-001`) | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED — 2026-09-27.** PR #88 (merge `f9a8109b…`). A generic preset `fileSize` now publishes only a positive upstream-declared `filesize`. An approximation-only source publishes `null`, while `filesize_approx` stays private for conservative size-limit admission and ranking. Since 2026-09-28 both rules apply only to size fields that are positive integers (`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001`, below). No public schema changed and no Vercel deployment was needed. Live proof: four approximation-only preset sizes on one public X post became `null` with every other field unchanged; a declared-size YouTube control still published its size; one job's durable `fileSize` equalled its delivered bytes. Its image `sha256:0a6e66b0…` was superseded later on 2026-09-27 by the ownership-hardening image, then by the direct-filesize image, and on 2026-09-28 by the size-integer image (below), all of which keep these semantics | source GitHub-verifiable; candidate, discriminator and Production acceptance operator-measured — §11, §11h |
| Filesize release candidate — promoted | `sha256:0a6e66b0eb1f356892c149f41b548922a0dfd553b6a525f35924be4ad95f81f5` as `videofetch-worker:rc-f9a8109bb130-0a6e66b0eb1f` (source `f9a8109b…`): SPLIT-07 `-03` PASS 47/47, with mp4, webm and clear-HLS children passing. The filesize suites passed 370/370 inside the image. Its runtime/package inventory is byte-identical to `sha256:e5b1144c…`. Promoted 2026-09-27 at 14:02:55Z and `videofetch-worker:latest` until the ownership-hardening promotion at 18:43:29Z the same day; then the immediate Worker rollback until the direct-filesize promotion at 21:12:15Z, and now a **deeper Worker rollback** (below) | operator-measured — §11h |
| Generic preset ownership hardening (`GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001`) | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED — 2026-09-27.** PR #90 (merge `8f087639…`). Only an own property of a private selection map establishes which family owns a requested generic preset (`Object.hasOwn(map, id)`, replacing `id in map`), so a prototype property can neither create an owner nor a false both-maps ambiguity. Ownership still invokes no accessor, and every other planner rule is unchanged. Private execution planning only: public analysis does not accept arbitrary private maps, no public schema changed and no Vercel deployment was needed. The malformed-map behaviour was proven inside the exact candidate image; the live acceptance was an ordinary-path regression (X analysis unchanged, a declared-size YouTube control, one job whose durable `fileSize` equalled its delivered bytes). Two earlier Production transactions that day were rolled back before the third was accepted (§11h). Its image `sha256:fd7cdbc9…` was superseded at 21:12:15Z the same day by the direct-filesize image, and on 2026-09-28 by the size-integer image (below), both of which keep own-property ownership | source GitHub-verifiable; candidate and Production acceptance operator-measured — §11, §11h |
| Ownership-hardening release candidate — promoted | `sha256:fd7cdbc9434a3193a797a92b3e669ad00526b79224e382662551903e1d3cf9bf` as `videofetch-worker:rc-8f087639e7e2-fd7cdbc9434a` (source `8f087639…`): SPLIT-07 `-03` PASS 47/47, with mp4, webm and clear-HLS children passing. The ownership and planning suites passed 317/317 inside the image, and a direct ownership probe passed 21/21. Its runtime/package inventory is byte-identical to `sha256:0a6e66b0…`. Promoted 2026-09-27 at 18:43:29Z and `videofetch-worker:latest` until the direct-filesize promotion at 21:12:15Z the same day; then the immediate Worker rollback until the size-integer promotion on 2026-09-28, and now a **deeper Worker rollback** (below) | operator-measured — §11h |
| Direct preset `fileSize` provenance (`DIRECT-PRESET-FILESIZE-PROVENANCE-001`) | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED — 2026-09-27.** PR #92 (merge `083cbfcc…`). `direct-original.fileSize` stays the source's HEAD `Content-Length`. A direct preset repeats it only when the Worker's direct plan for that preset is `keep-original`, so the job returns the original bytes. A preset fulfilled by `convert`, `extract-m4a` or `extract-mp3` publishes `null` before download, and nothing is estimated. A ready job's durable `fileSize` is still the measured output size. Applied in Worker direct analysis only (`probeDirectWorker()`); the planner, acquisition, byte limit and public schema did not change, and no Vercel deployment was needed. Live proof on a controlled 48,497-byte direct MP4: before → after, the only analysis change was `preset:audio` `fileSize` 48,497 → `null`; a keep-original job delivered the fixture byte-identically; an audio job delivered a 42,277-byte M4A equal to its durable `fileSize`. Its image `sha256:629ec04b…` was superseded on 2026-09-28 by the size-integer image (below), which keeps these direct semantics | source GitHub-verifiable; candidate and Production acceptance operator-measured — §11, §11h |
| Direct-filesize release candidate — promoted | `sha256:629ec04baf36a2a2ef523f3e4408174242f345d811795d9e34ce169ec9051a80` as `videofetch-worker:rc-083cbfcc14b9-629ec04baf36` (source `083cbfcc…`): SPLIT-07 `-03` PASS 47/47, with mp4, webm and clear-HLS children passing. In-image direct and boundary tests passed 287/287 once two test-environment preconditions were supplied; the first restrictive run's 5 failures reproduced identically on the Production image (§11h). An in-image discriminator against `sha256:fd7cdbc9…` changed exactly the 24 intended preset sizes. Its runtime/package inventory is byte-identical to `sha256:fd7cdbc9…`. Promoted 2026-09-27 at 21:12:15Z and `videofetch-worker:latest` until the size-integer promotion at 2026-09-28 17:34:09Z; then the immediate Worker rollback until the coordinated-rollout promotion on 2026-09-30, and now a **deeper Worker rollback** (below) | operator-measured — §11h |
| Generic size-integer hardening (`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001`) | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED — 2026-09-28.** PR #97 (merge `53bb32b6…`). Generic analysis reads yt-dlp's `filesize` and `filesize_approx` as byte counts only when they are positive integers. A fractional, zero, negative, missing or null value is unavailable size metadata, and a value is never rounded, floored, ceiled, truncated or string-coerced. A positive-integer declared size is still the public preset and private selection `fileSize`; a positive-integer approximation is still private size policy only (per-format, pair and clear-HLS admission, within-rung ranking, `size_limit_exceeded`). A malformed declared size no longer reaches the integer private selection schema, where it used to fail the whole analysis with a `ZodError`, and it no longer hides a valid integer approximation, which still refuses an over-limit format. A fractional value past the ceiling is size-unknown rather than an over-limit byte count, so an otherwise eligible format passes analysis; actual-byte enforcement during acquisition is unchanged. The raw yt-dlp schema stays broad and the execution schema stays strict; no public schema changed and no Vercel deployment was needed. The fractional behaviour was proven inside the exact candidate image; the live acceptance was an ordinary-path regression (the accepted X control unchanged, one X job whose durable `fileSize` equalled its delivered bytes, a controlled direct keep-original job byte-identical to its fixture) | source GitHub-verifiable; candidate, discriminator and Production acceptance operator-measured — §11, §11h |
| Size-integer release candidate — promoted | `sha256:6ececc018029f1d984be980c35b73c5b6e2e09f17b80408bc674ab6ff020b93b` as `videofetch-worker:rc-53bb32b64045-6ececc018029` (source `53bb32b6…`): SPLIT-07 `-03` PASS 47/47, with mp4 (141/141), webm (141/141) and clear-HLS (146/146) children passing. An in-image discriminator passed 34/34, with `sha256:629ec04b…` offline as the negative control. In-image tests passed 1275/1275 across 22 suites under recorded test-environment preconditions (§11h). Its runtime/package inventory is byte-identical to `sha256:629ec04b…`. Promoted 2026-09-28 at 17:34:09Z and `videofetch-worker:latest` until the coordinated-rollout promotion at 2026-09-30 17:06:33Z; then the immediate Worker rollback until the HLS-v2 promotion at 2026-10-01 22:20:05Z, and now a **deeper Worker rollback**, behind `sha256:2efb85da…`, `sha256:99ddf3d8…` and `sha256:db11b5ba…` (below) | operator-measured — §11h |
| Media-execution failure classification (`MEDIA-EXECUTION-FAILURE-CLASSIFICATION-001`) | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED — 2026-09-30.** PR #101 (merge `9de75a57…`). A failed job reaches the browser as its most specific allowlisted code, that code's canonical message and a closed failure stage; the control plane no longer forwards the Worker's `safeErrorMessage` (the Worker-restart pair is the one exact exception). The Worker's `failJob()` writes `Download failed` / `Processing failed` / `Upload failed` from the status it leaves, and a direct mid-body source failure is `NETWORK_ERROR`. No public error code was added. Deployed 2026-09-30: the control-plane half in `dpl_DrDdgct3…` and the Worker half in `sha256:db11b5ba…`. Now: Vercel Production is still `dpl_DrDdgct3…`, and the current Worker `sha256:262f5633…` (since 2026-10-03) keeps PR #101's Worker behaviour unchanged — PR #105 left `src/worker/state`, `src/shared` and `src/services/extractors/direct.server.ts` identical and changed `job-executor.server.ts` only in its clear-HLS dispatch, PR #107 left `src/worker/state`, `src/shared`, `src/services/extractors` and `job-executor.server.ts` identical, and PR #109 left `src/worker/state`, `src/shared` and `src/services/extractors` identical and changed `job-executor.server.ts` only to dispatch the separate-audio family and check its acquired halves (*repository-verifiable*). Live proof (2026-09-30): exact-source provenance of both layers, the new canonical copy in the served browser bundle, canonical missing-job and malformed-job status answers, and an ordinary successful 1080p job. No failure was induced in Production, then or during the 2026-10-01 HLS-v2, 2026-10-02 split-timestamp and 2026-10-03 separate-audio rollouts: the individual failure-code mappings are proven by the deterministic source tests, not live | source GitHub-verifiable; deployment provenance and Production acceptance operator-measured — `worker-api-contract.md`, §11, §11h |
| Segmented DASH (`GENERIC-SEGMENTED-DASH-EXECUTION-001`) | **CLOSED / DEPLOYED / RELEASE-IMAGE QUALIFIED / PRODUCTION HEALTH ACCEPTED — 2026-09-30 — live public DASH source not separately exercised.** PR #102 (merge `c8dfe9a9…`). A proven video-only or audio-only `http_dash_segments` half of a `merge-split` pair is acquired by yt-dlp's pinned native `DashSegmentsFD`; single-source, muxed or unknown-audio segmented renditions stay withheld. The exact promoted image passed the real-media DASH-01 child (142/142) in SPLIT-07 `-05`, and Production health, egress, workspace and broker were accepted after promotion. The mandatory YouTube source used `https` halves, so no live segmented-DASH download was exercised. The HLS-v2 image `sha256:99ddf3d8…` (2026-10-01) retained this segmented-DASH path unchanged, and its SPLIT-07 `-06` qualification passed DASH-01 again (142/142). The split-timestamp image `sha256:2efb85da…` (2026-10-02) kept the acquisition path unchanged and its merge preserves the halves' relative timing: its `-07` qualification passed DASH-01 `-02` (156/156) with the fixture's −83,333 µs source offset kept (−83,008 µs; Δ +326 µs, tolerance 1,104 µs). The current Worker `sha256:262f5633…` (since 2026-10-03) keeps both unchanged, and its `-09` qualification passed DASH-01 `-02` again (156/156). Real-public segmented-DASH compatibility was not re-proven by the HLS-v2, the split-timestamp or the separate-audio rollout | source GitHub-verifiable; DASH-01 qualification and Production health operator-measured — §4k, §4m, §4n, §4o, §11h |
| Clear-HLS v2 (`HLS-V2-ADAPTIVE-VOD-EXPANSION-001`) | **CLOSED / QUALIFIED / DEPLOYED / PRODUCTION ACCEPTED — 2026-10-01.** PR #105 (merge `88f26318…`). It adds ONE shape to clear HLS: a muxed **fMP4** media playlist with exactly one `EXT-X-MAP:URI="…"` initialization map and a declared `EXT-X-VERSION` of at least 6 (the exact no-value `EXT-X-INDEPENDENT-SEGMENTS` is admitted and discarded), acquired map-first by VideoFetch and stream-copied to MP4 after `beginProcessing()`. The retained candidate `sha256:99ddf3d8…` passed SPLIT-07 `-06` with the mandatory HLS-11 child; `HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002` promoted it Worker-only (Vercel unchanged, no rollback) and accepted a `preset:1080` job for the controlled public fixture `Papi299/videofetch-hls-v2-acceptance-fixture` (`9c84f33b…`) through the complete real Production path. The fixture proves the supported muxed-fMP4 shape over the real Production network/storage/control path; it does not establish general third-party HLS/CMAF compatibility. Separate HLS audio (split TS or split fMP4) was **not** implemented by it — **BLOCKED: HLS audio pairing provenance insufficient** (the pinned yt-dlp removes its internal audio-group id before `-J`); one narrow fMP4 + fMP4 family, proven from a Master Playlist VideoFetch fetches itself, was later implemented, qualified and, on 2026-10-03, Production accepted (§4o). No public schema change and no Vercel deployment. The split-timestamp image kept clear-HLS v2 unchanged: its `-07` qualification passed HLS-11 again (159/159), and on 2026-10-02 the fixture's `preset:1080` job re-delivered the 2026-10-01 output byte for byte (§4n). The current separate-audio image keeps it too: its `-09` qualification passed HLS-11 `-02` (161/161), and on 2026-10-03 the same job re-delivered the same bytes again on the unchanged muxed path; that fixture has no separate-audio rendition, so it does not exercise rung precedence, and muxed-before-separate ownership is a source rule (§4o) | source GitHub-verifiable; qualification and Production acceptance operator-measured, not CI — §4m, §4n, §4o, §11h |
| Split-merge timestamp preservation (`SPLIT-MERGE-TIMESTAMP-PRESERVATION-HARDENING-001`) | **CLOSED / QUALIFIED / DEPLOYED / PRODUCTION ACCEPTED — 2026-10-02.** PR #107 (merge `8ab70200…`). The split merge (progressive split pairs and segmented-DASH halves) no longer re-bases each half to zero on its own. Its two input probes also read `format.start_time`, strictly, and a closed policy keeps the halves' relative timing: MP4 syncs to the half that starts first (`-isync`); WebM syncs the audio to the video, preceded for Opus by a `CodecDelay` `-itsoffset` read by a bounded header reader. Stream copy, the lifecycle, acquisition, the workspace footprint and the public API are unchanged; `-copyts`, `-start_at_zero`, `-avoid_negative_ts` and `-shortest` stay absent. The retained candidate `sha256:2efb85da…` passed SPLIT-07 `-07` 62/62 — SPLIT-06 offset pairs (476,009 µs and 486,000 µs preserved), DASH-01 `-02` (−83,333 µs → −83,008 µs; Δ +326 µs, tolerance 1,104 µs) and SYNC-01 281/281 (worst MP4 −667 µs against 1,086 µs, worst WebM −1,000 µs against 2,000 µs; 19/19 decoded flash/click events within 1,000 µs) — which is the deterministic non-zero timing evidence. `SPLIT-MERGE-TIMESTAMP-PRODUCTION-PROMOTION-REACCEPTANCE-001` promoted it Worker-only (Vercel unchanged, no rollback) and accepted one real `preset:1080` YouTube split job (video half + audio half → `merge-split` → MP4) through the complete real Production path. That live source was **zero-aligned** (both halves first presented at 0 µs; output relative offset 0 µs, Δ 0 µs, tolerance 1,101 µs), so the live job proves the corrected image on the real split path, not the non-zero defect, and its output was byte-identical to the earlier accepted delivery, as expected for zero-aligned input. No public schema change and no Vercel deployment. The current separate-audio image `sha256:262f5633…` (since 2026-10-03) keeps this merge unchanged (`src/services/processing` identical) and reuses its MP4 policy for separate-audio halves; its live separate-audio job was the first Production job to carry a non-zero source offset through that policy (+478,000 µs → +478,000 µs, Δ 0 µs; §4o) | source GitHub-verifiable; qualification and Production acceptance operator-measured, not CI — §4n, §4o, §11h |
| Separate-audio clear HLS (`HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001`) | **CLOSED / QUALIFIED / DEPLOYED / PRODUCTION ACCEPTED — 2026-10-03.** PR #109 (merge `b095dfa1…`), with PR #110's release-acceptance hardening (merge `34c9567a…`; no `src/` byte changed). One further clear-HLS family: a video-only fMP4 rendition plus the single URI-bearing audio-only fMP4 rendition of the `AUDIO` group its variant names. The pair is proven only from a Master Playlist that VideoFetch fetches itself during analysis (one bounded request, no redirect followed), never from yt-dlp, whose pinned runtime still exposes no relationship (**HLS AUDIO PAIRING PROVENANCE INSUFFICIENT** remains true of yt-dlp). The two halves are acquired under one byte budget and ONE acquisition deadline, and merged by the shared split merge with the §4n MP4 synchronization. The first candidate, `sha256:262f5633…` built from `b095dfa1…`, passed SPLIT-07 `-08` 67/67, but its HLS-12 `-01` child never exercised the shared deadline, so that `-08` record could not authorize a promotion and stays historical. After the hardening (HLS-12 `-02`, SPLIT-07 `-09`), a fresh build from exact `main` `34c9567a…` passed `-09` 67/67 with HLS-12 `-02` 214/214, and produced the same immutable image, because every Worker runtime input was byte-identical. `HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001` promoted it Worker-only on the `-09` authority (Vercel unchanged, no rollback) and accepted it on the controlled public fixture `Papi299/videofetch-hls-separate-audio-acceptance-fixture` (`b8cecc60…`): the old Worker offered no download option for it; the new one offered `preset:best` and `preset:1080`, and one `preset:1080` job delivered a 363,116-byte faststart MP4 that kept the source's +478,000 µs audio offset exactly (Δ 0 µs, tolerance 1,099 µs), every packet payload-identical to the public halves — the first live non-zero timing discriminator. The fixture proves one controlled shape over the real Production path, not general third-party HLS/CMAF compatibility, and HLS-12 `-02` remains the exhaustive downloading/processing boundary proof. No public schema change | source GitHub-verifiable; qualification and Production acceptance operator-measured, not CI — §4o, §11h |
| Browser status-poll resilience (`BROWSER-JOB-STATUS-POLL-RESILIENCE-001`) | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED — 2026-09-30 — live browser-only reconnect accepted.** PR #103 (merge `0f8bff3a…`), Vercel/browser only. One status request in flight at a time, transient failures retried with backoff for up to 120 s of continuous outage with the job kept, and **Retry status** for the same job id; definitive answers still stop. Live: on the 1080p job polling stayed single-flight, with exactly one download request and one durable job; with only the test browser taken offline for about 12 s, the reconnect notice appeared, polling resumed on the same job id with no resubmission, and the job reached `ready`. A controlled browser-only interruption, not a tunnel outage | source GitHub-verifiable; Production acceptance operator-measured — §4l, §11h |
| YouTube regression `S_XfAWeXRFQ` | **CURRENT PRODUCTION ACCEPTED — HISTORICAL FAILURE NOT REPRODUCED — accepted 2026-09-30, re-regressed 2026-10-01, 2026-10-02 and 2026-10-03.** After the coordinated rollout (2026-09-30), one normal-UI `preset:1080` job ran `queued → analyzing → downloading → processing → uploading → ready` in about 60 s through `https` + `https` → merge-split → mp4 (no DASH) and delivered 393,827,511 bytes: H.264 1920×1080 with AAC audio, fully decoded. On 2026-10-01 the HLS-v2 rollout re-ran it as its generic regression on `sha256:99ddf3d8…`: `preset:1080`, durable `ready`, 393,827,511 bytes, byte-identical to the 2026-09-30 accepted delivery. On 2026-10-02 it was the split-timestamp rollout's live split acceptance on `sha256:2efb85da…`: `preset:1080`, video half + audio half → `merge-split` → MP4, durable `ready`, 393,827,511 bytes, byte-identical again — the source is zero-aligned (§4n). On 2026-10-03 the separate-audio rollout re-ran it as its generic regression on the current Worker `sha256:262f5633…`: `preset:1080`, durable `ready`, 393,827,511 bytes, byte-identical again (§4o). The historical "We hit a snag" is consistent with the confirmed status-poll defect and observed tunnel interruptions, but that causal chain was never directly captured | operator-measured — §4k, §4m, §4n, §4o, §11h |
| Coordinated-rollout release candidate — promoted | `sha256:db11b5ba547fe52a79614d6874651cc4792e4bf9537549c5b7007fd37818c23b` as `videofetch-worker:rc-0f8bff3aad27-db11b5ba547f` (source `0f8bff3a…`): SPLIT-07 `-05` PASS 52/52, with mp4 (141/141), webm (141/141), clear-HLS (146/146) and DASH-01 (142/142) children passing, and all candidate runs on the same immutable id with no network. Its runtime/package inventory is byte-identical to `sha256:6ececc01…` (inventory SHA-256 `6916a953741ac85ad9625b594f650c813c17eb6072f49c9a214eb5fe83729028`). Promoted 2026-09-30 at 17:06:33.640Z; `videofetch-worker:latest` until 2026-10-01 22:20:05Z, then the immediate Worker rollback until 2026-10-02 12:23:52Z, and now a **deeper Worker rollback**, behind `sha256:2efb85da…` and `sha256:99ddf3d8…` | operator-measured — §11h |
| HLS-v2 release candidate — promoted | `sha256:99ddf3d8c7a87e6e708a7aaa469524a234b14658473cdba77fdfbe993b9618b7` as `videofetch-worker:rc-88f26318f5cf-99ddf3d8c7a8` (source `88f26318…`): SPLIT-07 `-06` PASS 57/57 (the 56 required checks plus the accepted-Worker architecture check), with mp4 (141/141), webm (141/141), clear-HLS (146/146), DASH-01 (142/142) and HLS-11 clear-HLS v2 (159/159) children passing, and all candidate runs on the same immutable id with no network. Runtime Node `v22.23.2`, Python `3.11.2`, yt-dlp `2026.08.19`, FFmpeg and ffprobe `5.1.9`; its `/app` source equals the commit (297 files). Promoted 2026-10-01 at 22:20:05.722Z; `videofetch-worker:latest` until 2026-10-02 12:23:52.407Z, then the immediate Worker rollback until 2026-10-03 15:19:33.868Z, and now a **deeper Worker rollback**, behind `sha256:2efb85da…` | operator-measured — §4m, §11h |
| Split-timestamp release candidate — promoted | `sha256:2efb85da964644806e7c2d163f108ab2b5d20026c269b73c0677a162d37d7870` as `videofetch-worker:rc-8ab702002d70-2efb85da9646` (source `8ab70200…`): SPLIT-07 `-07` PASS 62/62 (the 61 required checks plus the accepted-Worker architecture check), parent `e313e03c…`, with SPLIT-06 mp4 (252/252) and webm (252/252), HLS-09 (146/146), DASH-01 (156/156), HLS-11 (159/159) and SYNC-01 split-merge timing (281/281) children passing, and all twelve candidate runs on the same immutable id with no network. Runtime Node `v22.23.2`, Python `3.11.2`, yt-dlp `2026.08.19`, FFmpeg and ffprobe `5.1.9`; its `/app` source equals the commit (310 files). Promoted 2026-10-02 at 12:23:52.407Z; `videofetch-worker:latest` until 2026-10-03 15:19:33.868Z, and now the **immediate Worker rollback** | operator-measured — §4n, §11h |
| Separate-audio `-08` release candidate — historical, **not the promotion authority** | `sha256:262f5633bc38b28111ea6b14373747c050f198aed846b5b253ac5f0b3f187bf5` as `videofetch-worker:rc-b095dfa12f62-262f5633bc38` (source `b095dfa1…`): SPLIT-07 `-08` PASS 67/67 (the 66 required checks plus the accepted-Worker architecture check), parent `3cfe586e…`, with SPLIT-06 mp4 (252/252) and webm (252/252), HLS-09 (146/146), DASH-01 (156/156), HLS-11 `-02` (161/161), SYNC-01 (281/281) and HLS-12 `-01` (206/206) children passing, and all thirteen candidate runs on the same immutable id with no network. Runtime Node `v22.23.2`, Python `3.11.2`, yt-dlp `2026.08.19`, FFmpeg and ffprobe `5.1.9`; its `/app` source equals the commit (322 files). **This `-08` qualification never authorized a promotion.** Its HLS-12 `-01` child never exercised the separate-audio halves' shared acquisition deadline, so promoting separate audio needed a candidate qualified under SPLIT-07 `-09` (§4o). **The same bytes were later qualified under `-09`:** the fresh `-09` build from `34c9567a…` resolved to this same immutable image (next row), which was promoted on 2026-10-03 on the `-09` authority. This tag stays a historical name for those bytes, and the `-08` record stays historical evidence of exactly what `-08` proved | operator-measured — §4o |
| Separate-audio `-09` release candidate — promoted | `sha256:262f5633bc38b28111ea6b14373747c050f198aed846b5b253ac5f0b3f187bf5` as `videofetch-worker:rc-34c9567abc12-262f5633bc38` (source `34c9567a…`, the PR #110 merge, tree `cda1df8a…`): **the promotion authority**. One fresh build by the committed SPLIT-07 driver from exact `main`. Every one of its 15 steps resolved from the build cache to the layers the `-08` build had created, because every Worker runtime input (`src/`, `Dockerfile.worker`, `.dockerignore`, the package files and both alias scripts) is byte-identical to `b095dfa1…`, so it produced the same immutable image; the build ran, it was not skipped. SPLIT-07 `-09` PASS 67/67 (the 66 required checks plus the accepted-Worker architecture check), parent `7b0fc743…`, with SPLIT-06 mp4 (252/252) and webm (252/252), HLS-09 (146/146), DASH-01 (156/156), HLS-11 `-02` (161/161), SYNC-01 (281/281) and HLS-12 `-02` (214/214, including all eight `neg-deadline` checks) children passing, all thirteen candidate runs on the same immutable id with no network, and the harness verified at all ten checkpoints. Runtime Node `v22.23.2`, Python `3.11.2`, yt-dlp `2026.08.19`, FFmpeg and ffprobe `5.1.9`; its `/app` source equals the commit (322 files). Promoted 2026-10-03 at 15:19:33.868Z and now also `videofetch-worker:latest` | operator-measured — §4o, §11h |
| Worker runtime source | `34c9567abc12ca9280f7fe9f22d703fa03f5199e`, tree `cda1df8a81caf139d865f4367f60b5a6b31dd936` (PR #110 merge) — the qualified source of the image promoted 2026-10-03 by `HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001`. It was `main` itself at the accepted promotion. PR #110 changed acceptance tooling and documentation only: no `src/` byte differs from the PR #109 merge `b095dfa12f628ae4de93a74e840d55350709e15a` (tree `5475e80ca4e61a148e85e9cd983eea49c2f8b93a`). Relative to the previous Worker source `8ab70200…`, its only executable Worker-runtime change is PR #109's separate-audio clear-HLS family: in `src/worker/hls`, `hls-master-playlist.ts`, `hls-master-pairing.server.ts`, `hls-separate-audio-selection.ts` and `hls-separate-audio-execution.server.ts` (all new) and `hls-fragment-acquisition.server.ts` (the two separate fMP4 aggregates, and an optional byte allowance that only the separate-audio seam passes); in analysis, `ytdlp-analysis.server.ts` and `media-analyzer.server.ts` (the master proof and the private `separateHlsSelections` map); in execution, `format-plan.ts` (the private `clear-hls-separate-audio-remux` operation and its rung ownership), `job-executor.server.ts` (its dispatch), `workspace-capacity.ts` (its 2 × footprint) and `ytdlp-download.server.ts` (its refusal from the yt-dlp download path). `hls-source-selection.ts` and `hls-processing.server.ts` changed in comments only; the rest of PR #109 is its tests and acceptance support. `src/services` (the split merge included), `src/worker/state`, `src/worker/runtime`, `src/shared`, `src/web`, `src/lib`, `src/routes`, `src/types`, `Dockerfile.worker`, `.dockerignore` and the package files are identical. It superseded the split-timestamp source `8ab702002d70205e4c506559503e58414cb52540` (tree `79c79acffc6ade18476f3b5984d445686bca4e36`, PR #107 merge, 2026-10-02), whose only executable Worker-runtime change against `88f26318…` was PR #107's split-merge timing preservation in `src/services/processing`: `merge-sync.ts` and `matroska-codec-delay.server.ts` (both new), `ffprobe.server.ts` (a timed probe used only for the merge's two inputs; `probeLocalMedia()` unchanged) and `ffmpeg.server.ts` (the merge argv and its decision); `src/worker/execution/format-plan.ts` and `src/worker/execution/ytdlp-download.server.ts` changed in comments only, and the rest of PR #107 was its acceptance support. `src/worker/hls`, `src/worker/state`, `src/worker/analysis`, `src/worker/runtime`, `src/shared`, `src/web`, `src/lib`, `src/routes`, `src/types`, `Dockerfile.worker`, `.dockerignore` and the package files were identical. That superseded the HLS-v2 source `88f26318f5cf0434091ebd1e093e1017b1717f2f` (tree `55eb5456cdf9d9f1d7494da861ae1c9308bf86db`, PR #105 merge, 2026-10-01), whose executable Worker-runtime changes against `0f8bff3a…` were PR #105's clear-HLS v2 family in `src/worker/hls` (`hls-media-playlist.ts`, `hls-preflight.server.ts`, `hls-fragment-acquisition.server.ts`, `hls-processing.server.ts`, `hls-execution.server.ts`) and the executor's switch to the family-dispatching HLS entry points (`src/worker/execution/job-executor.server.ts`); `hls-source-selection.ts`, `src/worker/analysis/ytdlp-analysis.server.ts`, `src/worker/execution/format-plan.ts` and `src/worker/execution/workspace-capacity.ts` changed in comments only. The durable schema (`src/worker/state`), `src/shared`, `src/web`, `src/lib`, `src/routes`, `Dockerfile.worker`, `.dockerignore` and the package files were identical. That superseded the coordinated-rollout source `0f8bff3aad27389ef6120955b6dc68df49dada0b` (tree `9c2612403cbe06463fa126d2418781e7fa192844`, PR #103 merge, containing PR #101 and PR #102, 2026-09-30), whose executable Worker-runtime changes against the size-integer source `53bb32b6…` were PR #101's failure classification (`src/worker/state/sqlite-job-store.server.ts`, `src/worker/state/job-store.ts`, `src/shared/worker/job-failure.ts`, `src/worker/execution/job-executor.server.ts`, `src/services/extractors/direct.server.ts`) and PR #102's segmented DASH (`src/worker/execution/generic-source.ts`, `src/worker/execution/format-plan.ts`, `src/worker/execution/ytdlp-download.server.ts`, `src/worker/analysis/ytdlp-analysis.server.ts`, `src/worker/runtime/ytdlp-runtime.server.ts`); `src/shared/worker/contracts.ts` changed in a comment only, and PR #103 is Vercel/browser only. The durable schema (`src/worker/state/migrations.server.ts`, version 1), the non-test `src/worker/hls` files, `Dockerfile.worker`, `.dockerignore` and the package files were identical. That superseded the size-integer source `53bb32b64045523c47480bdc37e696ea391cb46c` (tree `f68857e8…`, PR #97, 2026-09-28), whose only executable Worker-runtime behaviour change against `083cbfcc…` was in `src/worker/analysis/ytdlp-analysis.server.ts`: one local predicate, `positiveIntegerSize()`, became the only reader of yt-dlp's `filesize` and `filesize_approx`. That superseded the direct-filesize source `083cbfcc14b98170385d1737c1a5f318e81a38f6` (tree `9c19beb0…`, PR #92, 2026-09-27), whose only runtime change against the ownership source was in `src/services/extractors/direct.server.ts`: `probeDirectWorker()` keeps the source size only on `keep-original` presets. That superseded the ownership hardening's `8f087639e7e23fda07c3bda39c4398d6b0dfb561` (tree `42e7550c…`, PR #90, 2026-09-27), whose only runtime change against the filesize source was in `src/worker/execution/format-plan.ts`: ownership `id in map` → `Object.hasOwn(map, id)`. That superseded the filesize fix's `f9a8109bb1302076b5b415b572c0ab288467250a` (tree `846707b2…`, PR #88, 2026-09-27), whose only runtime change against the HLS-10 source was in `src/worker/analysis/ytdlp-analysis.server.ts`. That superseded HLS-10's `f0b47bd567dd978374bfec1a01e6d9768c747160` (tree `2b1099bb…`, 2026-09-26). The HLS-10 image was **not** built from later `main`: at that promotion `main` was `1524cdc4a8f1347431481e7fc4c2772aabe7ac60` (tree `481e4eac86357fb1bc0d1e4e19d498331e21f3fe`), four documentation-only commits ahead, with no runtime-code drift. HLS-10 superseded P1's `593f47df…` (2026-09-18). Before that came the unknown-audio promotion's `8b59cdff…` (2026-09-18), the 4 GiB rollout's `2e6c0cf9…` (2026-09-17) and SPLIT-08E's `6ce4ce2b…` (2026-09-13) | commit and drift GitHub-verifiable; image↔source identity operator-measured — §4j, §11h |
| Worker image | `sha256:262f5633bc38b28111ea6b14373747c050f198aed846b5b253ac5f0b3f187bf5` as `videofetch-worker:latest`, also retained as `videofetch-worker:rc-34c9567abc12-262f5633bc38` (the `-09` promotion authority) and, as the same bytes under the historical `-08` qualification, `videofetch-worker:rc-b095dfa12f62-262f5633bc38`; pinned yt-dlp `2026.08.19` (`sha256:1fa6733c…`), unchanged. Promoted 2026-10-03 at 15:19:33.868Z by `HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001` (accepted 15:35:37.435Z), and observed as `latest` and as the running Worker throughout that acceptance epoch (MainPID 13075, container `439ebbf0…`, NRestarts 0) and again after the final cold boot (container `77be4d5f…`). Runtime: Node `v22.23.2`, Python `3.11.2`, FFmpeg and ffprobe `5.1.9`, non-root user `node`; arm64, 15 layers, the first 12 identical to those of `sha256:2efb85da…`. It contains the separate-audio clear-HLS family (§4o), the timestamp-preserving split merge (§4n), clear-HLS v1 (MPEG-TS) and clear-HLS v2 (muxed fMP4), split-half segmented DASH, PR #101's Worker-side failure classification, declared-only generic preset `fileSize` read as positive-integer byte counts, own-property generic preset ownership and plan-aware direct preset `fileSize`. **No source-SHA alias exists for this image**; none was created. **Previously** `sha256:2efb85da964644806e7c2d163f108ab2b5d20026c269b73c0677a162d37d7870` (`videofetch-worker:rc-8ab702002d70-2efb85da9646`), Production 2026-10-02 12:23:52Z → 2026-10-03 15:19:33Z: everything above except the separate-audio family. **Before that** `sha256:99ddf3d8c7a87e6e708a7aaa469524a234b14658473cdba77fdfbe993b9618b7` (`videofetch-worker:rc-88f26318f5cf-99ddf3d8c7a8`), Production 2026-10-01 22:20:05Z → 2026-10-02 12:23:52Z: everything above except the separate-audio family and the timestamp-preserving merge. **Earlier** `sha256:db11b5ba547fe52a79614d6874651cc4792e4bf9537549c5b7007fd37818c23b` (`videofetch-worker:rc-0f8bff3aad27-db11b5ba547f`), Production 2026-09-30 17:06:33Z → 2026-10-01 22:20:05Z, whose runtime inventory is byte-identical to that of `sha256:6ececc01…` (inventory SHA-256 `6916a953…`) | operator-measured — §11h |
| Previous Worker image — rollback asset | **Immediate:** `sha256:2efb85da964644806e7c2d163f108ab2b5d20026c269b73c0677a162d37d7870`, retained as `videofetch-worker:rc-8ab702002d70-2efb85da9646` (source `8ab70200…`, the split-timestamp image; Production 2026-10-02 12:23Z → 2026-10-03 15:19Z). A rollback to it removes the separate-audio clear-HLS family: analysis again fetches no Master Playlist, so a video-only HLS rendition that only a master-proven pair could serve is again withheld as `unsupported_protocol` and backs no preset — what the old Worker's analysis of the controlled fixture showed live before the promotion (no preset; deliverable height null). It keeps the timestamp-preserving split merge, clear-HLS v1 and v2, split-half segmented DASH, PR #101's Worker half, `sourceQuality` and every size and ownership semantic. The durable schema is unchanged (version 1), PR #109 changed no public schema, and the current control plane accepted exactly this image live on 2026-10-02, so no Vercel change is needed. It was verified before the separate-audio promotion and not needed (§11h). **Deeper:** `sha256:99ddf3d8c7a87e6e708a7aaa469524a234b14658473cdba77fdfbe993b9618b7`, retained as `videofetch-worker:rc-88f26318f5cf-99ddf3d8c7a8` (source `88f26318…`, the HLS-v2 image; Production 2026-10-01 22:20Z → 2026-10-02 12:23Z; the immediate rollback from the split-timestamp promotion until the separate-audio promotion). A rollback to it also removes the separate-audio family and restores the pre-timestamp-hardening split merge, in which each half is re-based to zero on its own, so a legitimate relative A/V offset in a progressive or segmented-DASH split pair is again erased (§4n); it keeps clear-HLS v1 and v2, split-half segmented DASH, PR #101's Worker half, `sourceQuality` and every size and ownership semantic. A zero-aligned pair, such as the accepted YouTube source, merges to the same bytes on either image. The durable schema is unchanged (version 1), PR #107 changed no public schema, and the current control plane accepted exactly this image live on 2026-10-01, so no Vercel change is needed. It was verified before the split-timestamp promotion and not needed (§11h). **Deeper still:** `sha256:db11b5ba547fe52a79614d6874651cc4792e4bf9537549c5b7007fd37818c23b`, retained as `videofetch-worker:rc-0f8bff3aad27-db11b5ba547f` (source `0f8bff3a…`, the coordinated-rollout image; Production 2026-09-30 17:06Z → 2026-10-01 22:20Z; the immediate rollback from the HLS-v2 promotion until the split-timestamp promotion). A rollback to it keeps clear-HLS v1, split-half segmented DASH, PR #101's Worker half, `sourceQuality` and every size and ownership semantic. It removes clear-HLS v2: a muxed-fMP4 rendition is still advertised, because analysis never fetches a media playlist, but its job is refused at the HLS-2 preflight (`FORMAT_UNAVAILABLE`) before the map is fetched, and an MPEG-TS playlist carrying the exact no-value `EXT-X-INDEPENDENT-SEGMENTS` is again refused. The durable schema is unchanged (version 1), and the current control plane accepted exactly this image live on 2026-09-30, so no Vercel change is needed. It was verified before the HLS-v2 promotion and not needed (§11h). **Then:** `sha256:6ececc018029f1d984be980c35b73c5b6e2e09f17b80408bc674ab6ff020b93b`, retained as `videofetch-worker:rc-53bb32b64045-6ececc018029` (source `53bb32b6…`, the size-integer image; Production 2026-09-28 17:34Z → 2026-09-30 17:06Z; the immediate rollback from the coordinated rollout until the HLS-v2 rollout). A rollback to it also removes segmented-DASH execution (a segmented rendition is again withheld as `unsupported_protocol`) and PR #101's Worker half: a failed row again keeps its last progress label, which the current control plane shows as `Failed`, and a direct mid-body source failure is again `PROCESSING_FAILED`. It keeps clear-HLS v1, `sourceQuality`, positive-integer declared-only generic `fileSize`, own-property ownership and plan-aware direct `fileSize`. The durable schema is unchanged (version 1), and the current control plane was smoked against exactly this image before the coordinated promotion (§11h). It was verified before that promotion and not needed. **Then:** `sha256:629ec04baf36a2a2ef523f3e4408174242f345d811795d9e34ce169ec9051a80`, retained as `videofetch-worker:rc-083cbfcc14b9-629ec04baf36` (source `083cbfcc…`, the direct-filesize image; Production 2026-09-27 21:12Z → 2026-09-28 17:34Z; the immediate rollback from the size-integer promotion until the coordinated rollout). A rollback to it also removes what the size-integer rollback removes, keeps clear HLS, declared-only generic `fileSize`, own-property generic preset ownership and plan-aware direct preset `fileSize`, and restores the pre-integer-hardening size reading: a fractional declared `filesize` again fails the whole generic analysis at the private selection schema and can again hide a valid integer approximation, and a fractional approximation again counts in admission and ranking. It was verified before the size-integer promotion and not needed (§11h). **Then:** `sha256:fd7cdbc9434a3193a797a92b3e669ad00526b79224e382662551903e1d3cf9bf`, retained as `videofetch-worker:rc-8f087639e7e2-fd7cdbc9434a` (source `8f087639…`, the ownership-hardening image; Production 2026-09-27 18:43Z → 21:12Z; the immediate rollback from the direct-filesize promotion until the size-integer promotion). A rollback to it also restores the pre-direct-filesize semantics, in which a transformed direct preset repeats the source `Content-Length`. **Then:** `sha256:0a6e66b0eb1f356892c149f41b548922a0dfd553b6a525f35924be4ad95f81f5`, retained as `videofetch-worker:rc-f9a8109bb130-0a6e66b0eb1f` (source `f9a8109b…`, the filesize-fix image; Production 2026-09-27 14:02Z → 18:43Z, apart from two rolled-back candidate windows, §11h; the immediate rollback from the ownership promotion until the direct-filesize promotion). A rollback to it also restores the pre-hardening `id in map` ownership check. That rollback was executed and verified twice on 2026-09-27 (§11h). **Then:** `sha256:e5b1144c0a7c5ceab23442cd33a6d6619899c6babd5cdca251b72ef4363c375a`, retained as `videofetch-worker:rc-f0b47bd567dd-e5b1144c0a7c` (source `f0b47bd5…`, the HLS-10 clear-HLS image; Production 2026-09-26 → 2026-09-27; the immediate rollback from the filesize promotion until the ownership promotion). A rollback to it keeps clear HLS and also brings back the approximation-backed generic `fileSize`. Since 2026-09-27 (`YTDLP-CURRENT-LIMIT-4GIB-IMAGE-IDENTITY-COMPATIBILITY-ALIAS-001`) the same image is also addressable as `videofetch-worker:f0b47bd567dd978374bfec1a01e6d9768c747160`. That is a Docker **source-SHA compatibility alias** for the older acceptance harness's naming convention, **not provenance**, and it now names a deeper rollback image — **neither** the immediate rollback **nor** current Production. The source→image relationship is the accepted HLS-9B/HLS-10 evidence (§4j, §11). **Then:** `sha256:5925515fb002cd7203228325e1d30fd5987eafde3043ca1663162b9fe04df21e`, retained as `videofetch-worker:rc-593f47dfffe7-5925515fb002` (source `593f47df…`, the P1 image: pre-HLS, sends `sourceQuality`; Production 2026-09-18 → 2026-09-26), then `sha256:d6aa8b404d015e72bb216f364b900271521d44f66bae672bd012d4239fc52b0e`, retained as `videofetch-worker:rc-8b59cdffbfe5-d6aa8b404d01` (source `8b59cdff…`, the unknown-audio image, without `sourceQuality`), then `sha256:a3b062a24799932e31ec18afa7af913ce380c871e47267ee59d3feb3ac59fed0`, retained as `videofetch-worker:rc-2e6c0cf97a50-a3b062a24799` (source `2e6c0cf9…`, the 4 GiB rollout image), then `sha256:d3b951d5189633748cded13016e53c0faf6cdc78392cecde54d60d54adb96b3b`, retained as `videofetch-worker:rc-6ce4ce2b9146-d3b951d51896` (source `6ce4ce2b…`, the SPLIT-08E image, 500 MiB default). Rollback is an image retag onto the same disk-backed unit and workspace | operator-measured — §9, §11h |
| Vercel Production | `dpl_DrDdgct3EUJBBchAZvFAfwPk6LEF` — target `production`, READY / PROMOTED, created 2026-09-30T17:01:47Z, READY 17:02:12Z, both Production aliases (`videofetcher.vercel.app`, `videofetcher-peachys-projects-4596e52a.vercel.app`) assigned by the Production deployment. The provider's deployment-source field is `source: cli`, with no redeploy action; the CLI-recorded `meta.gitCommitSha` `0f8bff3a…` is **not** a Git attestation. Deployed by `PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001` from a pristine detached worktree of exact `main` `0f8bff3aad27389ef6120955b6dc68df49dada0b` (tree `9c261240…`): the content SHA-1s of all 566 uploaded source files in the provider's file tree equal the Git blobs at that commit, with 0 mismatched and 0 extra (method controls: `dpl_8k6e59…` against its own source 500/500, against `0f8bff3a…` 63 mismatches). No project environment row, alias, protection or setting changed. Smoked against the unchanged Worker, then accepted live with the promoted one (§11h). Unchanged by the Worker-only HLS-v2 rollout of 2026-10-01, the Worker-only split-timestamp rollout of 2026-10-02 and the Worker-only separate-audio rollout of 2026-10-03, whose live acceptances it carried (§4m, §4n, §4o). **Previously** `dpl_8k6e59juv1Z3Srb9NSNBmmVGh5Nb` (Production 2026-09-28 13:25:55Z → 2026-09-30 17:02Z; now the immediate Hobby rollback target) — target `production`, READY / PROMOTED, created 2026-09-28T13:25:25.371Z, build started 13:25:26.402Z, READY 13:25:54.815Z, Production aliases assigned 13:25:55.155Z. The provider's deployment-source field is `source: cli`; the provider-recorded action relationship is `meta.action: redeploy` with `meta.originalDeploymentId` `dpl_YrhkEQC4eMi2J46xFn7PUs7cpPE9`; it carries the CLI-recorded `meta.gitCommitSha` `02b3f15f…`, which is **not** a Git attestation. Its uploaded source tree (500 files with content hashes) is identical to that of `dpl_YrhkEQC4…`, `dpl_BJYRG7…` and the P2 deployment `dpl_BcefWQ…`, its eight served client assets are byte-identical to `dpl_YrhkEQC4…`'s, and no project environment row changed after `dpl_YrhkEQC4…` was created. It was accepted live on 2026-09-28 (`VERCEL-KNOWN-GOOD-ROLLBACK-POINT-001`, §11h). The redeploy chain: `dpl_YrhkEQC4…` (2026-09-27 07:17:55Z, the Access repair of `PRODUCTION-CONTROL-PLANE-WORKER-ACCESS-CUTOVER-001`, §11) redeployed `dpl_BJYRG7…` (2026-09-26 20:10Z, `source: redeploy`), which redeployed `dpl_BcefWQBrtw7bJuubiQrTr9h38cvq`, the P2 deployment of 2026-09-19 from `main` `02b3f15f4e4838a64b4ec64c9dd9036145d88478` by chain of custody | *provider-observed* deployment metadata (read-only, 2026-09-30, 2026-10-01, 2026-10-02 and 2026-10-03 for `dpl_DrDdgct3…`, 2026-09-28 for `dpl_8k6e59…`) plus accepted operator-measured deployment-provenance and acceptance evidence (§11h) — establishes deployment identity, state and uploaded-source equality, **not** a Git-attested source commit (§11h) |
| Vercel rollback topology (Hobby) | **Current → immediate Hobby rollback target: `dpl_DrDdgct3…` → `dpl_8k6e59juv1Z3Srb9NSNBmmVGh5Nb`** (since 2026-09-30). Provider `isRollbackCandidate` is `true` on both. `dpl_8k6e59…` was accepted live on 2026-09-28 and carries the current environment generation (no project environment row has changed since 2026-09-27); its code compatibility with the current Worker is repository-verifiable (the shared Worker contract changed in a comment only), but that pairing was not exercised live. `isRollbackCandidate` is `false` on `dpl_YrhkEQC4eMi2J46xFn7PUs7cpPE9`, the known-good target until 2026-09-30, retained and READY but no longer reachable, and on `dpl_BJYRG7…`, which stays retained but is neither eligible nor service-restoring (its environment snapshot carries an Access credential state that did not reach the Worker, §11). On Hobby, Instant Rollback reaches only the single eligible previous Production deployment; a rollback to an older one is refused with HTTP 402. The older deployments — `dpl_BcefWQ…`, `dpl_AFFCLwLi…`, `dpl_BAnK2x…` and earlier — are historical **code-compatibility** layers only, **not** Hobby rollback targets. Rollback readiness needs four separate properties — code compatibility, Cloudflare Access credential compatibility, login-secret compatibility and provider rollback reachability — and must be re-established after every Production deployment, credential rotation and rollback (§9) | *provider-observed* (read-only, 2026-09-30; unchanged in read-only reads on 2026-10-02); the mechanics operator-measured on a disposable probe project on the same Hobby team (§9, §11, §11h) |
| Vercel retention | Project settings read a 30-day Production expiration and `deploymentsToKeep: 10`, but the provider-assigned expirations exempt only the **three most recent** Production deployments: since 2026-09-30 `dpl_DrDdgct3…`, `dpl_8k6e59…` and `dpl_YrhkEQC4…`. Every older listed deployment carries an expiration — `dpl_BJYRG7…` 2026-10-26 (assigned when `dpl_DrDdgct3…` was created), `dpl_BcefWQ…` 2026-10-19 (assigned when `dpl_8k6e59…` was created), `dpl_AFFCLwLi…` 2026-10-18, `dpl_BAnK2x…` 2026-10-11; the oldest listed on 2026-09-28 carried 2026-09-29. **Listed is not protected** (§9) | *provider-observed* (read-only, 2026-09-28 and 2026-09-30) |
| Execution plane | **on demand**; the idle state is **Stopped** | §3c, §11h |
| Worker health (§10) | `GET /v1/healthz` through the TLS endpoint: **ACCEPTED 2026-09-26**. External liveness probe: **CLOSED / PASS / PRODUCTION ACCEPTED 2026-09-26** — the static-account deployment from `main` `db20d910…` (PR #84), after the first `DynamicUser` deployment failed and was rolled back. `videofetch-worker-liveness.timer` is enabled on the VM; the service stays `static`. The probe is an observer only: automatic restart-on-unhealthy was reviewed on 2026-09-28 and **not selected**, so an `active` but unhealthy Worker is handled by the bounded manual procedure in `deploy/README.md` (`WORKER-RESTART-ON-UNHEALTHY-DECISION-CLOSURE-001`). The helper-result classification hardening (`WORKER-LIVENESS-TOOLING-FAULT-CLASSIFICATION-001`) is **CLOSED / DEPLOYED / PRODUCTION ACCEPTED — 2026-09-28**: only the probe executable was replaced (SHA-256 `f9a2cb36…`, from `main` `0965e04e…`, PR #99). It reports `healthy` only on the helper's own `OK`, and `unhealthy` only on its own `FAIL` with one of six outcomes; any other helper result is `config-invalid`, exit `2`. The static account, request module, service, timer and Worker image are unchanged, and automatic restart stays not selected | operator-measured — §8, §10, §11; the restart decision and the classification's source behaviour are repository/source-verifiable — §8, §11 |
| Product media workspace | **4 GiB delivered-media limit (4,294,967,296 bytes) LIVE** on the bounded 10 GiB disk-backed ext4 workspace bound at `/tmp/videofetch` — no Product media tmpfs. `MAX_FILE_SIZE` is absent, so the image default applies. `MAX-FILE-SIZE-4GIB-IMPLEMENTATION-001`, rollout Phases 1A–1E complete, Production accepted 2026-09-17. **Actual-byte guard at that limit LIVE ACCEPTED 2026-09-27** (`limit.actual-byte-guard = PASS`, `YTDLP-CURRENT-LIMIT-4GIB-LIVE-ACCEPTANCE-001-RERUN`): additional behavioural evidence for the current limit, not a replacement for the 2026-09-17 rollout evidence | contract repository/source-verifiable; deployment and live byte-guard operator-measured — §2a, §11, §11h |

Precisely:

- **The execution plane is on demand, not 24/7.** A **Stopped** VM means the
  whole execution plane — Worker, broker, safe-egress boundary and ingress — is
  intentionally offline, while the Vercel control plane stays up and fails
  closed (§9). On a normal `limactl start`, guest systemd brings up the seven
  installed and enabled units — `videofetch-media-dns`,
  `videofetch-media-netns`, `videofetch-egress-policy`,
  `videofetch-egress-watchdog`, `videofetch-r2-broker`, `videofetch-worker` and
  `vf-cloudflared` — and direct **and** generic operation become available with
  no further step. Since 2026-09-26, boot also arms the enabled
  external-liveness timer, `videofetch-worker-liveness.timer`. The liveness
  service itself stays `static` and runs only on timer ticks. It is an observer
  that starts nothing (§8). The older prototype units (`vf-anchor`, `vf-policy`,
  `vf-worker`, `vf-watchdog`) remain present as unit files but are disabled.
  See §3c.
- **Generic extraction is enabled persistently.** `/etc/videofetch/worker.env`
  carries `YTDLP_ENABLED=true` exactly once; the retired
  `YTDLP_NETWORK_ISOLATED` and `YTDLP_PATH` are absent, and the presence of
  either at any value is startup-fatal. The state survives a full VM
  stop/start. `YTDLP_ENABLED` is now the operational kill switch (§11h): it
  switches a feature, and it is **not** the network boundary.
- **Safe egress is enforced outside the Worker** — by the media network
  namespace, its host-owned nftables policy, the policy verifier and the
  watchdog (§3, §3a). Phase 9 accepted that boundary in situ against the exact
  final topology at `a68243868bafeb88125eccca9344ea6751a76cf5`, in the normal
  host-network state and again with the operator's NordVPN client connected.
  See §11a.
- **Production name resolution is deployed and verified.**
  `PRODUCTION-DNS-RESOLVER-001` is **CLOSED**: a durable `systemd-resolved`
  stub listener and a readiness gate serve the designated resolver, with the
  designated address and the nftables policy unchanged. See §11b.
- **The production direct-media path is PROVEN** end to end: authenticated
  Vercel Production → Cloudflare Access → named Tunnel → Worker → R2 through the
  trusted broker → Vercel's separate signed GET, byte-identical. See §11c.
- **Phase 10 is complete.** The pinned runtime (10C1), the bounded analyzer
  (10C2), connected generic execution (10C3) and the acceptance harness (10C4)
  were followed by the Phase-10D live acceptance, the Phase-10E persistent
  enablement and the Phase-10F control-plane correction. §4f–§4i record each
  earlier phase *as it stood at the time* and carry supersession notes; the
  closure record and the current operating state are §11h.
- **Merging to `main` never deploys.** Vercel Git integration is not
  connected, so a Production deployment happens only on explicit Product Owner
  authorization, and its source identity is chain of custody from an exact
  clean `main` worktree — not a Vercel Git attestation.

---

## 1. Topology

| Invariant | Requirement |
| :--- | :--- |
| Replica count | **Exactly 1.** Horizontal autoscaling is not supported. |
| Durable state | One persistent volume mounted at `WORKER_DATA_DIRECTORY`. |
| Volume sharing | The SQLite volume MUST NOT be mounted read/write by a second replica. |
| Ephemeral storage | Writable scratch at `TEMP_DIRECTORY`, discarded freely. |
| Ingress | A TLS endpoint reachable by Vercel. See §1a. |

The single-worker invariant is architectural, not incidental: durable job state
is worker-local SQLite, and the cancellation/idempotency contracts assume one
writer. A second replica sharing the volume corrupts both.

### 1a. Ingress

The provider-neutral requirement is unchanged: **a TLS endpoint reachable by
Vercel, with the Worker never exposed directly to the Internet.** The selected
realization is a Cloudflare Access + Tunnel path onto a dedicated Linux VM:

```
Browser
  → Vercel (private access, WorkerClient, HMAC signing, R2 GET signing)
  → HTTPS
  → Cloudflare Access            (Service Auth policy + service token)
  → named Cloudflare Tunnel
  → cloudflared inside a dedicated Linux VM
  → http://127.0.0.1:<WORKER_PORT>  (VM-local only)
  → Worker container
```

| Invariant | Requirement |
| :--- | :--- |
| Router port forwarding | **None.** `cloudflared` makes only outbound connections. |
| Direct Worker Internet exposure | **None.** The listener is published on VM loopback only. |
| LAN exposure | **None.** No host or LAN interface binding. |
| Hostname | **Stable.** `WORKER_BASE_URL` is a static control-plane value, so an ephemeral `*.trycloudflare.com` quick tunnel is not usable — a named tunnel on a zone the operator controls is required. |
| Inbound to Vercel | **None.** The Worker never initiates a connection to the control plane. |
| Transport | Ordinary HTTPS request/response. No WebSocket is required: job creation is fire-and-forget and progress is polled. |

Any equivalent topology satisfying the invariants above is acceptable. The
provider names describe the selected deployment, not a hard dependency of the
Worker image.

### 1b. Authentication layers

Two independent layers guard the authenticated Worker routes, and **both** must
pass:

| Layer | Owner | Credential | Verified by |
| :--- | :--- | :--- | :--- |
| 1 — transport admission | Access proxy | `CF-Access-Client-Id` / `CF-Access-Client-Secret` | The access layer, before traffic reaches the tunnel |
| 2 — request authenticity | VideoFetch | `WORKER_CONTROL_KEY_ID` / `WORKER_CONTROL_SECRET` HMAC | The Worker itself |

They are deliberately independent:

- The Access service token is **configured and stored on Vercel only**, as
  `CLOUDFLARE_ACCESS_CLIENT_ID` / `CLOUDFLARE_ACCESS_CLIENT_SECRET`. The Worker
  never reads them from its environment, and the Worker application does not
  consume, verify, persist or intentionally log them.

  > **Established and accepted.** Whether Cloudflare Access strips the two
  > request headers before forwarding to the origin was measured externally
  > against the real Service Auth configuration and accepted. See
  > `CLOUDFLARE-ACCESS-ORIGIN-CREDENTIAL-STRIPPING-001` in §11 — **CLOSED**.
  > This remains a statement about the measured ingress path, not a property
  > this repository can re-derive from source.
  >
  > **Worker-side absence, measured and accepted.** A names-only runtime
  > measurement of the running Production Worker found neither
  > `CLOUDFLARE_ACCESS_CLIENT_*` name in its environment. See
  > `CLOUDFLARE-ACCESS-WORKER-CREDENTIAL-ABSENCE-VERIFICATION-001` in §11 —
  > **CLOSED**, and §4j.
- The Access credentials are **not part of the HMAC canonical request**. The
  signing input remains exactly `version | key id | method | canonical path |
  timestamp | request id | idempotency key | SHA-256(raw body)`. A logically
  identical request therefore produces a byte-identical signature whether or
  not Access is in the path, and enabling Access requires **no** shared-auth
  protocol version change.
- Configure **both or neither**. Exactly one half makes the control plane fail
  closed with `WORKER_UNAVAILABLE`, without disclosing which half was wrong.
- Rotating the service token rotates independently of the HMAC pair.

**Denial classification.** HTTP 403 cannot originate from the current Worker
protocol — it is absent from `WORKER_ERROR_HTTP_STATUS` and from every Worker
code path — so a 403 on this endpoint is a **non-Worker, upstream refusal**. A
refused Access service token is the expected cause, but other upstream controls
(WAF, rate limiting, a bot rule) could also produce one; the classification
deliberately does not depend on distinguishing them. The control plane maps it
to `WORKER_UNAVAILABLE` *before* Worker response validation, because such a body
is an upstream page rather than a Worker error envelope. An Access login **redirect** is likewise rejected by
`redirect: "error"` and becomes `WORKER_UNAVAILABLE`. Genuine Worker business
responses (404, 409, 410, 413, 422, 429, 500, 502, 504 …) keep their existing
error-envelope mapping and are never collapsed into unavailability.

**HTTP 401 is not a provenance claim.** Unlike 403, a 401 *can* be
Worker-origin: the Worker's own HTTP server answers 401 (`sendUnauthorized`) for
HMAC, timestamp and replay rejections, and an upstream access layer can answer
401 as well. It still maps to `WORKER_UNAVAILABLE`, but the reason is that 401
is **not a Worker business-error status** — it is absent from
`WORKER_ERROR_HTTP_STATUS`, and the Worker's 401 body is `{"error":"unauthorized"}`,
not a `WorkerErrorResponse` envelope. Either way the control-plane→Worker path
is unavailable to the user, and reporting which side rejected the credential
would disclose auth detail to the browser. Its body is never trusted or
surfaced.

**HTTP 503 is ambiguous, and is the one status that needs disambiguation.**
Unlike 401 and 403, 503 is an *intentional Worker business-error status*:
`WORKER_ERROR_HTTP_STATUS` maps `EXTRACTOR_UNAVAILABLE` to 503, which is what a
non-direct URL returns when generic extraction is unavailable. The control plane
therefore does not classify 503 before validation. It preserves
`EXTRACTOR_UNAVAILABLE` only when the response satisfies the **entire** Worker
response contract — `application/json` content type, valid `Content-Length`,
bounded body read, valid JSON, strict `WorkerErrorResponseSchema`, the exact
`EXTRACTOR_UNAVAILABLE` code, and the canonical safe message for it. This is a
**shape** test: it accepts a response as consistent with the Worker's canonical
`EXTRACTOR_UNAVAILABLE` envelope, which is sufficient for this classification.
It is not authenticated provenance and does not prove Worker origin — that
would need response authentication, which this boundary does not have and this
change does not add. Every other
503 — a proxy or tunnel outage page, HTML, a missing or wrong content type,
malformed/oversized/unreadable bytes, a different Worker code, or a doctored
message — fails closed to `WORKER_UNAVAILABLE`, and no upstream body text is
ever surfaced. The unauthenticated `/health` route has no business-error
envelope, so a 503 there is always `WORKER_UNAVAILABLE`.

**The 503 classification is time-bounded.** Reading a body to classify it means
`requestTimeoutMs` must cover connect + headers + that classification as **one
total budget**, never a fresh second budget per phase. The deadline stays armed
across the 503 branch, so a 503 that returns headers promptly and then stalls
below the byte ceiling — which no size limit can bound — is abandoned and
becomes `WORKER_UNAVAILABLE` rather than waiting for an external
platform-level timeout. The reader is released and the body cancelled on that
path, and neither the partial body nor the abort reason is surfaced.

### Filesystem roles

```
/var/lib/videofetch    persistent volume   SQLite database + WAL/SHM sidecars ONLY
/tmp/videofetch        bounded scratch     media working files ONLY (§2a)
```

These must never be merged. Media is never written to the durable volume, and
durable state is never placed under `/tmp` — a temp-backed database silently
loses every job on restart.

The image is compatible with:

- a **read-only root filesystem**, plus
- a **writable persistent state mount**, plus
- a **writable media working directory at `/tmp/videofetch`** — in the committed
  unit, an exact bind of the bounded disk workspace (§2a).

Size the state volume for job metadata only (kilobytes to low megabytes). Size
the media workspace for ONE job's hard successful peak, **2 × `MAX_FILE_SIZE`**
— 8 GiB at the 4 GiB default — because the Worker runs one job at a time and a
job's original and produced artifact coexist. The Worker refuses to start below
that (§2a).

---

## 2. Container privileges

| Invariant | Requirement |
| :--- | :--- |
| Runtime user | **Non-root.** The image runs as UID 1000 (`node`). |
| Privileged mode | **Never.** |
| Host network | **Never.** The Worker must have its own network namespace. |
| Capabilities | Drop all. Add none. |
| `CAP_NET_ADMIN` | **Never granted.** |
| `CAP_SYS_ADMIN` | **Never granted.** |
| Docker socket | **Never mounted.** |
| Host filesystem | No writable host bind mounts beyond the state volume and the bounded Product media workspace (§2a). |
| setuid helpers | None. |

The Worker requires no elevated capability of any kind. If a deployment appears
to need one, the deployment is wrong — not the image.

### 2a. Product media workspace (`MAX-FILE-SIZE-4GIB-IMPLEMENTATION-001`)

**Deployed and Production accepted (2026-09-17).** The source raises the
delivered-media ceiling to **4 GiB** (4,294,967,296 bytes) and replaces the retired
2 GiB `--tmpfs /tmp/videofetch` with a bounded, disk-backed workspace. The
rollout below is complete: it promoted image `sha256:a3b062a2…` (source
`2e6c0cf9…`) onto the 10 GiB disk-backed workspace, and the 4 GiB limit is live.
Production has since moved to `sha256:d6aa8b40…` (source `8b59cdff…`, 2026-09-18,
§11h), then to `sha256:5925515f…` (source `593f47df…`, 2026-09-18, §11h), then
to `sha256:e5b1144c…` (source `f0b47bd5…`, 2026-09-26, HLS-10, §4j), then to
`sha256:0a6e66b0…` (source `f9a8109b…`, 2026-09-27,
`SOURCE-FILESIZE-ESTIMATE-DRIFT-001`, §11h), then to `sha256:fd7cdbc9…`
(source `8f087639…`, 2026-09-27,
`GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001`, §11h), then to
`sha256:629ec04b…` (source `083cbfcc…`, 2026-09-27,
`DIRECT-PRESET-FILESIZE-PROVENANCE-001`, §11h), then to
`sha256:6ececc01…` (source `53bb32b6…`, 2026-09-28,
`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001`, §11h), then to `sha256:db11b5ba…`
(source `0f8bff3a…`, 2026-09-30), `sha256:99ddf3d8…` (source `88f26318…`,
2026-10-01) and `sha256:2efb85da…` (source `8ab70200…`, 2026-10-02), and since
2026-10-03 it is `sha256:262f5633…` (source `34c9567a…`,
`HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001`, §4o, §11h). All
eleven carry the same 4 GiB source default (*source-verifiable*) and run on the
same workspace. None of HLS-10 and the filesize, ownership, direct-filesize,
size-integer, coordinated-rollout, HLS-v2, split-timestamp and separate-audio
promotions changed `worker.env`.

**Capacity model.** Local media one successful job holds at once:

| Plan | Footprint |
| :--- | :--- |
| keep-original, direct or generic | 1 × `MAX_FILE_SIZE` |
| direct convert / extract-m4a / extract-mp3; generic extract-m4a / extract-mp3 | 2 × — the original plus the produced artifact |
| generic merge-split | 2 × — video + audio (≤ max combined) plus the merged artifact (≤ max) |

The Worker executes **one job at a time** (`WORKER_MAX_CONCURRENT_JOBS = 1`), so
the hard successful media peak of the whole Worker is **8 GiB**. Two application
gates enforce it:

- a plan-aware per-job preflight, run after the trusted plan is derived and before
  any acquisition, requiring 1 × or 2 × free. A refusal is `PROCESSING_FAILED`,
  never `TOO_LARGE`, because local disk is Worker capacity, not a property of the
  media;
- a startup gate that refuses to start unless the filesystem holding the temp root
  has ≥ 2 × `MAX_FILE_SIZE` both total and available. A 4 GiB image on the
  retired 2 GiB tmpfs stops there.

**Why not tmpfs.** The Lima VM has 4 GiB of RAM (4,093,939,712 bytes) and no swap,
so an 8 GiB peak cannot live in memory.

**The workspace.**

| Element | Contract |
| :--- | :--- |
| Backing image | `/var/lib/videofetch-workspace/workspace.ext4`: root:root `0600`, exactly 10,737,418,240 bytes, fully preallocated |
| Filesystem | ext4, made with `mkfs.ext4 -m 0 -T largefile -E nodiscard,lazy_itable_init=0,lazy_journal_init=0`: inode tables and journal are initialized while formatting, never after mount |
| Mount unit | `deploy/systemd/srv-videofetch-media.mount` → `/srv/videofetch/media`, `loop,rw,nodev,nosuid,noexec,noatime`, no `discard`. It fails visibly if the image is absent and never formats one. |
| Workspace | `/srv/videofetch/media/workspace`, `1000:1000`, `0700` |
| Container | `--mount type=bind,source=/srv/videofetch/media/workspace,target=/tmp/videofetch`. Never `-v`, so a missing source fails; never a tmpfs. |
| Worker unit | `Requires=`, `After=` and `BindsTo=srv-videofetch-media.mount`, plus `RequiresMountsFor=/srv/videofetch/media` |
| Verifier | `deploy/bin/vf-media-workspace-verify --wipe`, a fatal `ExecStartPre` that runs after `docker rm -f` |

**Eager ext4 initialization is part of the contract.**

- The first Production provisioning attempt (`MAX-FILE-SIZE-4GIB-ROLLOUT-1B-WORKSPACE-PROVISION-001`)
  formatted with `nodiscard` only, which leaves inode tables to be initialized lazily.
- The image was fully allocated after formatting. Within about a minute of its first
  mount, the kernel's background inode-table initialization punched holes in the
  loop-backing file: 2,609,152 bytes of the reservation were lost.
- The verifier refused the image, and that attempt was rolled back.
- `MAX-FILE-SIZE-4GIB-ROLLOUT-1B0-EXT4-LAZY-INIT-EXPERIMENT-001` reproduced the loss on
  a throwaway image formatted the old way: one hole in the inode-table range, about
  10 seconds after mount.
- The same experiment then validated `lazy_itable_init=0,lazy_journal_init=0`. With it,
  every group's inode table was zeroed before the first mount, and the image stayed fully
  allocated through two mounts and unmounts, with a clean `e2fsck`.
- `lazy_itable_init=0` is what prevents the observed holes. `lazy_journal_init=0`
  completes the same eager recipe.

The verifier stays strict: a backing file that is not fully allocated is a provisioning
defect, never something to accept.

The verifier, in order:

1. proves the backing file, loop identity, mount flags, owner, mode, and ≥ 9,663,676,416 bytes in total (8 GiB peak + 1 GiB headroom);
2. only then empties the workspace — descendants only, `-xdev`, never through a link;
3. re-proves the directory, that it is empty, and that the same available capacity is present.

The bound is the filesystem: ENOSPC from a runaway FFmpeg output stays inside it.
Available capacity is measured after the wipe, so residue from a killed job cannot
block restarts. Nothing is wiped before identity and hardening pass.

**Time and upload bounds are separate.**

- Direct acquisition now has the same absolute deadline generic acquisition already
  had: `DOWNLOAD_TIMEOUT`, 600 s for the whole transfer, never extended by
  progress. A 4 GiB acquisition therefore needs about 57 Mbit/s sustained.
  (`VIDEOFETCH-LD1-STAGE-TIME-LIMITS-001` renames this limit
  `DOWNLOAD_TIME_LIMIT`, same 600 s default, and retires `DOWNLOAD_TIMEOUT`;
  see §7a for its deployment state.)
- `FILE_EXPIRATION_MINUTES` (45) and `DOWNLOAD_TIMEOUT` are unchanged.
- The upload is still one R2 `PutObject`. 4 GiB is below the provider's
  single-part maximum (5 GiB, documented as 4.995 GiB), so no multipart upload,
  new broker action or TTL change is involved.
- The browser still downloads through the 303 → presigned R2 GET; Vercel never
  proxies the body.

**4 GiB rollout — COMPLETE / PRODUCTION ACCEPTED (2026-09-17).** Every phase was
separately authorized. Each result below is *accepted operator-measured evidence*
unless marked otherwise. The two rollbacks are kept as historical facts.

1. **COMPLETE — Phase 1A (Lima disk):** the Lima primary disk was grown from
   24 GiB to **32 GiB**. The guest's primary block device grew and its root
   filesystem expanded automatically. The Production deployment recovered
   unchanged, still on image `d3b951d5…` with the 500 MiB limit of the time.
2. **ROLLED BACK — initial Phase 1B (workspace provisioning):** the image was
   formatted with `nodiscard` only. Lazy inode-table initialization after the first
   mount punched holes in the loop-backing file. The strict verifier correctly
   refused the image, and the attempt was rolled back without leaving a workspace
   (above).
3. **COMPLETE — Phase 1B0 (experiment):** a controlled experiment reproduced the
   old recipe's allocation loss on throwaway images. It then validated the eager
   recipe `nodiscard,lazy_itable_init=0,lazy_journal_init=0`.
4. **COMPLETE / MERGED — Phase 1B1 (recipe fix):** PR #59, merged as `main`
   `2e6c0cf97a50d06b5d3aebd902ab03c386c01ba4` (*GitHub-verifiable*), corrected the
   provisioning recipe in `deploy/README.md` step 4b and this section. It also added
   the regression guard in `src/worker/runtime/media-workspace-deployment-policy.test.ts`.
5. **COMPLETE — Phase 1B retry (workspace provisioning):** the real 10 GiB
   Product image was provisioned with the eager recipe. It stayed fully allocated
   through an extended observation window, a remount and an unmounted `e2fsck`.
   The mount unit and verifier were installed and enabled, and the storage
   substrate was retained for Phase 1C.
6. **COMPLETE — Phase 1C (storage-only cutover):** the committed disk-workspace
   Worker unit was installed and the existing `d3b951d5…` image was moved onto the
   10 GiB workspace, still with its 500 MiB limit.
   - The first attempt was rolled back on an acceptance-**harness** false negative,
     not a Product defect. The cleanup was correct: the Worker leaves an empty
     `jobs/` root. The harness, however, compared `find -printf '%u:%g'` output, which
     prints owner **names**, with numeric ids. Numeric checks (`find -printf '%U:%G'`,
     `stat -c '%u:%g'`) proved compliant `1000:1000` ownership.
   - The retry, with numeric checks, succeeded.
7. **COMPLETE — Phase 1D (candidate image):** an immutable candidate
   `sha256:a3b062a24799932e31ec18afa7af913ce380c871e47267ee59d3feb3ac59fed0` was
   built from `2e6c0cf9…` and retained as
   `videofetch-worker:rc-2e6c0cf97a50-a3b062a24799`. Its acceptance included:
   - release-image acceptance `split07-release-image-candidate-02`: 42/42 checks,
     SPLIT-06 mp4 141/141 and webm 141/141;
   - an exact source-to-image manifest;
   - the exact 4 GiB default in the image;
   - a real ≥ 8 GiB startup-capacity gate that passed;
   - the retired 2 GiB tmpfs refused fail-closed (`total-below-minimum`).
8. **COMPLETE / PRODUCTION ACCEPTED — Phase 1E (promotion):** on 2026-09-17,
   `videofetch-worker:latest` was retagged from the candidate's immutable id,
   moving from `d3b951d5…` to `a3b062a2…`. The Worker restarted through the existing
   disk-backed unit, whose gates all passed, including `vf-media-workspace-verify
   --wipe` and the Worker's own startup-capacity gate.
   - An in-container probe of the live Worker reported `MAX_FILE_SIZE` absent,
     `DEFAULT_MAX_FILE_SIZE_BYTES=4294967296`, and an effective configuration of
     `4294967296` from both configuration readers.
   - One controlled direct-media Production job reached `ready`, with no Worker
     restart or failure.
   - Production stayed stable through the acceptance window.
   - Rollback assets were retained.
   - Evidence: `production-promotion.txt`, SHA-256
     `aca50a8e0bb3ddb44d2348109d344fb5fa377d32184fe28327558d6e747f547d`, an operator-held
     artifact that is not committed.

**Rollback rule.** The normal rollback from the 4 GiB image is an **image**
rollback: retag the retained
`sha256:d3b951d5189633748cded13016e53c0faf6cdc78392cecde54d60d54adb96b3b`
(`videofetch-worker:rc-6ce4ce2b9146-d3b951d51896`) as `videofetch-worker:latest`.
Then restart through the **same** accepted disk-backed unit and workspace. That
image runs normally on the workspace; it is the Phase-1C state. The operator
backup of the pre-cutover tmpfs unit is only a deeper recovery asset, for an
independent failure of the disk-backed unit or workspace itself. It is **not**
the first rollback. A 4 GiB image refuses the 2 GiB tmpfs by design, so the
image must always be rolled back before any tmpfs unit is restored. See §9.

---

## 3. Networking and egress

The safe-egress policy is an **external, host/platform-owned infrastructure
boundary**. It is deliberately *not* implemented inside the container.

| Invariant | Requirement |
| :--- | :--- |
| Deny policy | Host/platform-enforced deny for private, reserved, loopback, link-local and cloud metadata destinations. |
| Enforcement point | Connection time, outside the container's control. |
| Worker capability | The Worker **cannot** read, weaken, mutate or bypass the policy. |
| Firewall tooling in image | None. No `nftables`, `iptables`, `curl`, `wget`, `ssh`, `sudo` or Docker CLI is installed. |
| TLS | Terminated by trusted infrastructure **before** traffic crosses the public internet. The Worker itself speaks plain HTTP. |
| Exposed surface | One port only. No second admin or debug port. |

The container image is intentionally incapable of owning the firewall. That
incapability is the point: an application-level compromise cannot rewrite the
network policy that contains it.

**Phase 9 performs the actual safe-egress acceptance suite from INSIDE the
deployed Worker boundary** — direct-address, redirect, DNS, rebinding,
descendant, firewall-mutation and public-success cases. A deployment is not
accepted until that suite passes in situ. Phase 8A provides no egress evidence
and claims none.

### Prototype status and what it does NOT authorize

A local prototype has demonstrated that this enforcement model is achievable on
a dedicated Linux VM: VM root/systemd installs and verifies an `nftables`
policy inside the media namespace *before* the Worker is allowed to start, the
Worker holds no network-administration capability and cannot alter the policy,
and a missing or mutated policy makes the Worker unavailable rather than
silently unconfined.

That result is **evidence about the enforcement model, not an acceptance**:

- `YTDLP_NETWORK_ISOLATED` was **`false`** throughout Phases 8 and 9, and the
  runtime refused to start if it parsed truthy. That contract has since been
  **retired** by Phase 10C1 — the variable is now refused at *any* value.
  Generic yt-dlp execution was impossible throughout Phases 8 and 9; it became
  possible only after Phase 9 accepted this boundary, through the Phase-10D live
  acceptance and the Phase-10E persistent enablement. See §4 and §11h.
- Formal Phase 9 **was re-run against the exact final topology** on 2026-08-30
  and PASSED. See §11a. Its scope was the Worker **safe-egress** boundary; it did
  not remeasure the ingress path (§1a), which was left unchanged throughout.
- Phase 10 was the only phase authorized to enable yt-dlp. It has since
  completed: generic execution was accepted live in Phase 10D and enabled
  persistently in Phase 10E. See §11h.

The residual evidence items carried into Phase 9 are now CLOSED by that run:
`SAFE-EGRESS-NORDVPN-CONNECTED-RETEST-001`,
`SAFE-EGRESS-MULTICAST-ATTRIBUTION-001`,
`SAFE-EGRESS-ROUTE-VERIFIER-HARDENING-001` — see §11.

### 3a. The recovered safe-egress deployment layer

`PHASE-8B-SAFE-EGRESS-PROTOTYPE-RECOVERY-001` moved the prototype's enforcement
model out of a single VM's filesystem and into reviewed source under `deploy/`,
reconciled with the trusted-broker architecture in §5. **Originally recovered as
source only, without deployment.** Those artefacts have since been installed as
the Phase-8B final stack; the prototype units remain present but disabled and
inactive, kept only as rollback assets. Phase 9 accepted the final safe-egress
topology against that live deployment (§11a), and `PRODUCTION-DNS-RESOLVER-001`
later added the resolver-readiness layer to it (§11b).

| Concern | Artefact |
| :--- | :--- |
| Namespace ownership | `deploy/systemd/videofetch-media-netns.service` |
| Namespace holder image | `deploy/media-netns/` (Dockerfile + `holder.c`) |
| Policy source | `deploy/nftables/videofetch-egress.nft.template` |
| Non-secret configuration | `deploy/systemd/media-egress.env.example` |
| Configuration gate | `deploy/bin/vf-egress-config-check` |
| Install | `deploy/bin/vf-egress-policy-install`, `deploy/systemd/videofetch-egress-policy.service` |
| Verify | `deploy/bin/vf-egress-policy-verify` |
| Watch | `deploy/bin/vf-egress-watchdog`, `deploy/systemd/videofetch-egress-watchdog.service` |
| Shared canonicalization | `deploy/bin/vf-egress-lib.sh` |
| Resolver readiness | `deploy/bin/vf-media-dns-check`, `deploy/systemd/videofetch-media-dns.service` |
| Durable resolver listener | `deploy/systemd/resolved.conf.d/10-videofetch-media-dns.conf.example` |
| Phase-9 multicast helper | `deploy/bin/vf-egress-multicast-route-test` |
| Phase-9 probe harness | `deploy/acceptance/safe-egress/` |
| Static + behavioural tests | `src/worker/runtime/safe-egress-deployment-policy.test.ts` |

**Dependency order (current).** The Worker may run only when the security
boundaries are present **and** the resolver it is configured to use is actually
answering:

```
systemd-resolved.service                 provides the stub listener at the designated address
  └─ videofetch-media-dns.service        FUNCTIONAL readiness: proves the resolver answers
       └─ videofetch-media-netns.service      owns the namespace, publishes 127.0.0.1 only
            └─ videofetch-egress-policy.service     installs + verifies, fingerprints to /run
                 └─ videofetch-egress-watchdog.service  re-verifies continuously
                      └─ videofetch-worker.service
videofetch-r2-broker.service
  └─ videofetch-worker.service
```

**`videofetch-media-dns.service` is functional readiness, not a safe-egress
security boundary.** It proves a resolver is present and speaking DNS at the
designated address; it enforces nothing, and the egress policy is unaffected by
whether it passes. The security boundary remains exactly the namespace, the
policy and the watchdog. The two are kept deliberately separate:
`vf-egress-policy-verify` never consults DNS, and `vf-media-dns-check` never
consults the verifier, so a DNS outage cannot present as a boundary breach and a
breach cannot be masked by DNS being healthy.

The dependency strengths differ, and the difference is the point:

| Unit | On `videofetch-media-dns.service` | Why |
| :--- | :--- | :--- |
| `videofetch-media-netns.service` | `Requires=` + `After=`, **no `BindsTo=`** | A transient DNS fault must not tear down the namespace and force the whole policy to be reinstalled. |
| `videofetch-worker.service` | `Requires=` + `After=` + `BindsTo=` | A resolver that stays gone stops the Worker, rather than leaving it reporting healthy while every lookup fails. |

The Worker's original security dependencies are unchanged: it still declares
`Requires=` + `After=` + `BindsTo=` on `videofetch-media-netns.service`,
`videofetch-egress-policy.service`, `videofetch-egress-watchdog.service` and
`videofetch-r2-broker.service`, so:

| Event | Consequence |
| :--- | :--- |
| Namespace absent | Worker cannot start |
| Policy install or verification fails | Worker cannot start |
| Watchdog unavailable, crashed or hung | Worker stops — it is never left unmonitored |
| Namespace disappears later | Worker stops |
| Broker disappears later | Worker stops |
| Designated resolver stops answering | Worker stops; the namespace, policy and watchdog stay up |
| Boundary invalid after a breach | Worker cannot be restarted; the pre-start verifier is the latch |

**What changed relative to the prototype.**

- **The namespace holder is reproducible.** The prototype ran `alpine:vf`, an
  image that existed on one VM and could not be rebuilt from source. It is
  replaced by a two-stage build whose shipped stage is `FROM scratch` and
  contains one static binary — no shell, no libc, no package manager.
- **The DNS resolver is configuration, not a constant.** The prototype baked
  `172.17.0.1` — one host's Docker bridge address — into its firewall source.
  The resolver is now declared once, in `/etc/videofetch/media-egress.env`, and
  that single declaration feeds both the container runtime's `--dns` and the
  firewall's exception, so the resolver actually queried and the resolver
  admitted cannot drift apart. Each address must be **exact**; a prefix is
  refused, so no broad private-range exception can be introduced as a
  "resolver". Absent or malformed configuration fails closed.
- **The verifier detects added allow rules without a baseline.** It enumerates
  every `accept` verdict in the namespace and requires the set to be exactly
  the intended shape, in addition to the whole-ruleset fingerprint. It also
  asserts exactly one table exists, because a second `nat` table's output hook
  runs at priority `dstnat` — before `filter` — and could DNAT a forbidden
  destination into a permitted one.
- **Routes are verified** (`SAFE-EGRESS-ROUTE-VERIFIER-HARDENING-001`). See §3b.
- **The watchdog's breach path exists.** The prototype invoked
  `vf-policy-breach.target`, which was never defined, so the call silently did
  nothing. No such target is reproduced; the Worker's `BindsTo=` on the
  watchdog unit is the stop path, and it is exercised by tests.
- **The IPv6 deny set is strictly larger.** `::/96` replaces the prototype's
  separate `::/128` and `::1/128`, adding IPv4-**compatible** coverage that
  `safe-egress.md` requires. The three classes cannot be listed separately
  because nftables interval sets reject overlapping elements.
- **The namespace holder builder is pinned immutably** — an exact Alpine patch
  tag *and* the manifest-list digest it resolved to, verified against the
  official registry and confirmed to carry a `linux/arm64` entry. A tag alone,
  even a patch tag, is mutable and cannot support a reproducibility claim.
- **Phase-9 multicast acceptance quiesces the boundary rather than racing it.**
  See §3d.

### 3d. Phase-9 multicast acceptance lifecycle

`deploy/bin/vf-egress-multicast-route-test` must create routes for destinations
the policy denies, so a denial can be attributed to the rule's counter instead
of to a missing route. That means mutating the very route table the watchdog
verifies.

**The production boundary has no acceptance mode.** The verifier and watchdog
contain no allowance, exemption or bypass for "expected" route deltas, and must
not acquire one: such an allowance would be live every second of every day for
the sake of a measurement taken once. The helper instead stops the Worker and
the watchdog for the measurement window, asserts they really stopped, and
restarts them only after the boundary verifies again.

| Phase | Action |
| :--- | :--- |
| Pre-flight | Full verification must already pass; refuse otherwise. |
| Quiesce | Stop the Worker, then the watchdog; **assert** both inactive or abort. |
| Mutate | Record routes, add the minimal test route(s) (`224.0.2.1/32`, `ff0e::1/128`). |
| Bound | Assert the route delta is *exactly* those routes and the nftables fingerprint is unchanged; abort on anything else. |
| Measure | Probe from a disposable, unprivileged container joined to the same namespace; read `deny-v4` / `deny-v6`. |
| Unwind | `EXIT`/signal trap removes the routes, asserts byte-identical restoration, re-verifies the whole boundary. |
| Resume | Start the watchdog, then the Worker — **only** if everything above succeeded. |

No fingerprint is re-baselined at any point: the recorded route baseline keeps
describing the clean namespace throughout, so the closing check is a genuine
comparison against the original state. The installer's `--routes-baseline-only`
mode was removed outright.

Any failure — unexpected route, altered ruleset, failed probe, interrupt —
leaves the Worker and watchdog **stopped**. The failure direction is an outage,
never an unenforced boundary, and the Worker is never running unmonitored
against a knowingly modified route table.

**Executed in Phase 9 on 2026-08-30** against the live VM, in both the normal
host-network state and with NordVPN connected. Both runs quiesced the boundary,
installed exactly the intended narrow routes, restored the route table byte-for-
byte and re-verified the boundary. The helper's own TCP probe reported a flat
counter in every run; §11a records why that is a property of the Linux socket
layer rather than of this boundary, and how the attribution was obtained.

**Not recovered, deliberately.** `cf-api`, `vf-observer.py`, the real
`cloudflared` configuration and credentials, the Lima YAML, macOS launch
wrappers, VM sizing and any VPN tooling are out of scope here and belong to
separate bounded tasks. No macOS LaunchAgent is created and Lima does not start
automatically — see §3c.

### 3b. Route verification (`SAFE-EGRESS-ROUTE-VERIFIER-HARDENING-001`)

The prototype fingerprinted the `nftables` ruleset but not the namespace route
table. That gap is now closed **in source**; it is **not** closed as evidence.

Why it matters even though a route cannot defeat a destination-address deny:
the deny set enumerates address **classes**, not reachability. A new interface
or route appearing inside the media namespace can expose destinations whose
addresses are perfectly public but whose hosts are local — a LAN segment on
public address space, a VPN tunnel, a second bridge. Nothing in the nftables
policy denies those, because by address they are exactly what the Worker is
supposed to reach.

Two independent checks:

1. **A semantic invariant, needing no baseline.** Every policy-routing rule
   must sit at a kernel-default priority and look up a built-in table
   (`local`/`main`/`default`, by name or id). Any injected rule fails,
   whatever it points at. The namespace must also have at least one IPv4
   route — an empty table would make every destination unreachable for reasons
   unrelated to the firewall, which is precisely the ambiguity
   `SAFE-EGRESS-MULTICAST-ATTRIBUTION-001` is about.
2. **A runtime fingerprint**, covering IPv4 routes, IPv6 routes and both rule
   tables, captured after controlled namespace creation and policy install,
   stored under `/run` and regenerated **only** by the trusted install path.

Nothing dynamic is hard-coded: not the Lima-assigned container address, not
Docker's current bridge subnet, not a link-local address, not an interface
name. The baseline is whatever the controlled start path produced, so it
survives an ordinary VM reboot and namespace recreation. Normalization strips
only `expires <n>sec` (a router-advertised lifetime that ticks down every
second), collapses whitespace and sorts; every destination, gateway, device,
metric, scope, table and preference is hashed.

**Status: VERIFIED IN SITU — `SAFE-EGRESS-ROUTE-VERIFIER-HARDENING-001` is
CLOSED.** Source-level tests prove the detection logic against recorded
fixtures; Phase 9 then measured it against the real namespace on the real VM.
The installed verifier hash-matched its `origin/main` blob, passed 50/50
consecutive runs under a connected host VPN with identical fingerprints on every
invocation, and was exercised across the multicast quiesce/mutate/restore
windows. See §11a.

### 3c. Operating model — on demand

The VM is started **manually**, when the application is wanted. There is no
macOS LaunchAgent, Lima does not start at login, and neither the Mac nor the VM
needs to run 24/7.

```
limactl start videofetch
  → guest systemd starts the VideoFetch units
  → safe-egress boundary becomes ready   (namespace, policy, watchdog)
  → broker becomes ready
  → Worker becomes ready
  → cloudflared provides ingress
```

**Current operating state.** Since Phase 10E the idle state is **Stopped**, and
that is the intended state whenever the application is not in use. A stopped
VM takes the entire execution plane offline — Worker, broker, safe-egress
boundary and ingress together — while the Vercel control plane stays up and
fails closed (§9). A normal `limactl start` brings up the seven installed and
enabled units, and direct **and** generic operation become available with no
further step, because `YTDLP_ENABLED=true` persists in
`/etc/videofetch/worker.env` across a full VM stop/start (§11h). Nothing
requires the VM to run 24/7.

The same boot also arms the enabled external-liveness timer,
`videofetch-worker-liveness.timer`, deployed 2026-09-26 (§8). It is not one of
the seven core units. It is an observer: its service stays `static`, runs only
on timer ticks (first 3 minutes after boot, then every 5 minutes of uptime) and
starts nothing. A stopped VM produces no ticks, and `Persistent=false` replays
none at the next boot, so a stopped VM stays the normal idle state rather than
an outage.

The user-facing start/stop wrapper is deliberately **not** part of this work; it
follows once the deployment artefacts have been reviewed and installed.

---

## 4. yt-dlp

**The Worker image ships a pinned yt-dlp runtime (upstream `2026.08.19` with the
LD-3e correction in the promoted image; upstream `2026.11.23` with the same
correction in the source since the runtime upgrade, §4a). Generic yt-dlp
execution is implemented in the source as of Phase 10C3, was accepted live in
Phase 10D, and is ENABLED in Production since Phase 10E.**

Those statements are independent, and the whole design of this section is to
keep them independent:

```
yt-dlp runtime installed
    !=  generic execution implemented
    !=  generic execution enabled
```

*Since `PHASE-10C3-YTDLP-GENERIC-EXECUTION-INTEGRATION-001` a user-supplied URL
CAN reach yt-dlp in the source, through the direct-first router. Since
`PHASE-10E-PERSISTENT-ON-DEMAND-GENERIC-ENABLEMENT-001` it can in Production
too, whenever the on-demand VM is running: `/etc/videofetch/worker.env` sets
`YTDLP_ENABLED=true`. The fail-closed default is unchanged — absent still means
disabled — and removing that line, or setting exactly `false`, then restarting
the Worker is the kill switch (§11h). §4h records the connected contract in
full; §4a–§4f below describe the runtime, argument and environment policy,
which Phase 10C3 did not change.*

*Historical note: throughout Phases 8 and 9 the image contained neither Python
nor yt-dlp, and `YTDLP_NETWORK_ISOLATED=false` was the operative lock. Both
statements were accurate at the time and the Phase-9 and direct-media
acceptance records in §11 are unaffected. What follows describes the contract
as of `PHASE-10C1-YTDLP-RUNTIME-FOUNDATION-001`.*

### 4a. The pinned runtime

| Property | Value |
| :--- | :--- |
| yt-dlp release | `2026.11.23` (exact, immutable release tag) since the runtime upgrade (see below); `2026.08.19` before it |
| Installed identity | `2026.11.23+videofetch.ld3e1` since the runtime upgrade; `2026.08.19+videofetch.ld3e1` in every image built from LD-3e source before the upgrade (see below; images built before LD-3e report the unpatched `2026.08.19`). `--version` prints it and the probe requires it exactly |
| Artifact | The official **platform-independent Unix zipimport executable** — the release's bare `yt-dlp` asset — with two archive members replaced at image-build time (LD-3e) |
| SHA-256 | Upstream asset: pinned in `Dockerfile.worker` via `ADD --checksum` and verified at build time. Installed artifact: `ea103104…` (3,088,893 bytes; `2dfa21ec…`, 3,088,241 bytes, before the runtime upgrade), checked by `sha256sum` in the build stage and by `probeYtdlpRuntime` before every use |
| Python | Debian Bookworm system `python3` (3.11). The release requires >= 3.11 (2026.08.19 required >= 3.10) |
| Bundled EJS | `yt_dlp_ejs` 0.8.0, shipped **inside** the artifact |
| Install path | `/usr/local/lib/videofetch/yt-dlp`, root-owned, mode `0555`, on the read-only root filesystem |

The PyInstaller builds (`yt-dlp_linux_aarch64` and friends) are deliberately
**not** used: they unpack themselves into a temporary directory on every run,
which this container's read-only root and `noexec` media workspace would break.

There is no `pip`, no virtual environment and no package installer anywhere in
the image, so nothing inside it can add, upgrade or replace a Python package.
**yt-dlp cannot update itself**: the artifact is root-owned and read-only, the
Worker runs as `node`, and the argument policy passes `--no-update`. Upgrading
yt-dlp is a reviewed code change to the version and digest — together — followed
by a deployment, never a runtime event.

**The LD-3e patched build** (VIDEOFETCH-LD3E-PINNED-YTDLP-PATCHED-RUNTIME-SOURCE-IMPLEMENTATION-001;
source only until a separately authorized image build and promotion). The pinned
release's HTTP downloader could loop without limit, or append a whole-file answer
to the pieces already written, in its chunked mode. The image therefore installs
the upstream asset with two members replaced by the reviewed files in
`vendor/yt-dlp/2026.08.19-videofetch-ld3e/`: `yt_dlp/downloader/http.py` (the
correction) and `yt_dlp/version.py` (the identity above). A separate build stage
fetches the asset by digest, runs the vendored deterministic builder with no
network, and checks the output's SHA-256; only the output reaches the final
image. At run time the probe reads the installed file and compares its SHA-256
with the pin BEFORE it executes `--version`, so an unpatched, modified or
replaced artifact is refused (`EXTRACTOR_UNAVAILABLE`) without being run. The
directory's `PROVENANCE.md` and `PATCH-MANIFEST.json` record every digest. The
release-image acceptance kit under `deploy/acceptance/ytdlp-generic/` states
this same patched identity in its own, independent constants (SPLIT-07's
version and digest, Stage A's version, both Python policy verifiers), and
`scripts/ytdlp-acceptance-kit-identity.test.mjs` asserts they agree with
`YTDLP_RUNTIME`, the manifest and the Dockerfile
(VIDEOFETCH-LD3E-LINUX-ACCEPTANCE-KIT-IDENTITY-RECONCILIATION-001). That is
source readiness only: no Linux image has been built from this source or
qualified with the kit yet; that remains its own, separately authorized step.
*Status note (added 2026-12-04 by the runtime upgrade below; the paragraph above
is kept as written): that step has since happened. An image built from this
source was qualified with the kit and promoted (`sha256:1eca1cda…`; see the
Production Worker records further down), and every later Worker image carried
the same `2026.08.19+videofetch.ld3e1` runtime until the upgrade.*

**The runtime upgrade** (VIDEOFETCH-YTDLP-CONTROLLED-RUNTIME-UPGRADE-AND-COMPATIBILITY-ASSESSMENT-001;
source only: no image built from it is promoted until a separately authorized
release). The base moves to upstream `2026.11.23`. Its `yt_dlp/downloader/http.py`
is byte-identical to 2026.08.19's, and the chunk-integrity contract still fails
against the unmodified asset (and against the 2026.12.03 nightly), so the same
accepted correction is forward-ported unchanged from
`vendor/yt-dlp/2026.11.23-videofetch-ld3e/`, with a new identity member and new
pins. The earlier directory, `vendor/yt-dlp/2026.08.19-videofetch-ld3e/`, is kept
unchanged as the reviewed record of the runtime it built; no build reads it, and
`ytdlp-patched-runtime-policy.test.ts` pins its files. Every independent copy of
the identity in the acceptance kit moved with it, and each now also refuses the
previous patched identity. The assessment's evidence, including the compatibility
corpus, lives outside the repository.

*What changes for users* (laboratory comparison of the two runtimes inside the
same Worker image, 2026-12-04; representative public sources, not a site-support
claim). Option parsing is unchanged: the Worker's analysis and acquisition argv
parse to identical effective options under both releases. Format admission is
unchanged too, but it now sees more of what the extractors return:

- YouTube: 2026.11.23 also lists 5.1 audio tracks and the progressive 360p
  format 18. Where a video has a 5.1 AAC track, the audio preset and the merged
  video presets now carry it (6 channels, 48 kHz, about three times the audio
  bytes), and the sizes analysis reports grow to match. MP3 conversion still
  produces stereo, because FFmpeg downmixes. Where format 18 is listed, it now
  fills the 360p rung as one progressive file whose size is not known in advance.
- TikTok: public videos that 2026.08.19 failed with an "unexpected response"
  error were extracted. `tiktok.py` is unchanged; the likely cause is the
  refreshed browser User-Agent range.
- A geo-blocked TikTok post and Bandcamp still fail, now with explicit reasons:
  the network origin is blocked, or impersonation is required, which this image
  does not provide. The public error code is the same.

No source that worked in the comparison stopped working, and the controlled
fixtures produced byte-identical outputs.

`src/worker/runtime/ytdlp-runtime.server.ts` holds the same version, digest and
paths, and `container-policy.test.ts` asserts the image and the module agree, so
a bump that touches only one of the two fails the build rather than shipping a
Worker whose probe can never match its image. `ytdlp-patched-runtime-policy.test.ts`
does the same for the vendored members, the builder and its manifest.

### 4b. Execution policy

Every invocation uses one closed, application-owned argument set and one
allowlisted environment built from nothing — `process.env` is never inherited.
The options below were verified against this exact release's own `options.py`
rather than assumed from historical spelling:

| Concern | Mechanism |
| :--- | :--- |
| Configuration discovery | `--ignore-config --no-config-locations` — no system, user, home, XDG or portable config |
| Plugins | `--no-plugin-dirs` (this release has no `--no-plugins`) |
| JavaScript runtime | `--no-js-runtimes` then `--js-runtimes=node:<absolute path>`. The default is otherwise **Deno**, which is not in this image. Order matters: `--js-runtimes` appends |
| Remote components | `--no-remote-components` — EJS is never fetched from npm or GitHub. The requisite package is bundled, so this costs no functionality |
| Self-update | `--no-update`, on a read-only root-owned file |
| Credentials | `--no-cookies --no-cookies-from-browser`; no `--netrc`, username, password, token or authorization header. **Public sources only** |
| Selection | `--no-playlist`, and `--yes-playlist` is never passed. Playlist behaviour is not configurable and not reachable from request data. **Single media item only** — see §4d |
| Downloader | `--downloader=native`, a fixed application-owned value. No caller or user may choose a downloader, and `--downloader-args`, `--exec` and postprocessor commands are never passed. No third-party downloader (`curl`, `wget`, `aria2c`, `httpie`, `axel`) is installed or configurable. **FFmpeg *is* installed** — it is VideoFetch's own processing tool — and yt-dlp recognises `ffmpeg` as a downloader name, so "no external downloader is installed" would be false. See §4c |

### 4c. What `--downloader=native` does and does not guarantee

`--downloader native` parses to `{default: "native"}` and is applied to every
protocol. Measured against the pinned release's own `_get_suitable_downloader`:

| Protocol | Live | Resolves to |
| :--- | :--- | :--- |
| `https` (progressive) | no | `HttpFD` |
| `m3u8_native` | no | `HlsFD` |
| `http_dash_segments` | no | `DashSegmentsFD` (fragment delegate `dash_frag_urls` → none) |
| `http_dash_segments` | yes | `DashSegmentsFD` |
| `m3u8` / `m3u8_native` | **yes** | **`FFmpegFD`** |
| `rtmp_ffmpeg` | — | **`FFmpegFD`** |

*(The two `http_dash_segments` rows are the basis on which
`GENERIC-SEGMENTED-DASH-EXECUTION-001` admitted that protocol — as split halves
only; merged 2026-09-29 and deployed 2026-09-30, see §4k.)*

**It guarantees** that no third-party downloader is ever invoked
(`get_external_downloader()` is not even reached for the value `native`), that
non-live HLS uses the native `HlsFD`, that live DASH segments stay native, and
that the `to_stdout` FFmpeg-merge branch is skipped.

**It does not guarantee that yt-dlp never invokes FFmpeg.** In this release the
live-HLS test runs *before* the downloader preference is consulted, and
`rtmp_ffmpeg` maps straight to `FFmpegFD`. Any claim that "no external
downloader is configured, therefore FFmpeg cannot run during acquisition" is
false.

This matters because of an accepted Worker invariant:

```
downloading  = network acquisition
processing   = local FFmpeg/remux/transcode/extraction
```

An acquisition that internally shells out to FFmpeg performs local media work
while the durable job still says `downloading`.

**Recorded integration gate.** Phase 10C1 has no user-URL execution path, so
nothing is enforced yet. When generic integration is built, it must reject —
or separately design for — every mode in
`YTDLP_FFMPEG_ACQUISITION_MODES` (`src/worker/runtime/ytdlp-runtime.server.ts`):

- live HLS (`m3u8` / `m3u8_native` with `is_live`);
- `rtmp_ffmpeg`;
- section downloads (`--download-sections`);
- stdout output with a merge-requiring format selection;
- multi-protocol format selections that resolve wholly to `FFmpegFD`.

Protocol selection is deliberately **not** implemented in this phase.

### 4d. Single-item contract

**Phase-10 generic v1 is single media item only.**

```
one submitted generic URL  ->  at most one accepted media item
```

Playlists, channels, feeds and other multi-entry extraction are separate future
product features. They must never arrive implicitly through a yt-dlp default.

`--no-playlist` is in the closed base policy and `--yes-playlist` is never
passed, so playlist behaviour is neither operator-configurable nor reachable
from request data.

**What that control actually does, precisely.** In the pinned release,
`InfoExtractor._yes_playlist(playlist_id, video_id, ...)` opens with:

```python
if not playlist_id or not video_id:
    return not video_id
```

so when a URL carries **both** a playlist id and a video id, `--no-playlist`
makes yt-dlp take just the video. When the URL is playlist-only, that early
return fires and the option is never consulted — and extractors that build a
`playlist_result` directly (channels, feeds, listings) do not call
`_yes_playlist` at all.

**Therefore `--no-playlist` is defence in depth against video-vs-playlist
ambiguity. It is not proof that a playlist or multi-video result cannot be
returned.** Any claim that the flag alone prevents playlist extraction is
false.

**Recorded integration gate.** Phase 10C1 has no generic analysis, so no result
inspection is implemented here. The later generic-analysis layer must
explicitly reject, unless a separate product phase authorizes them:

- playlist URLs;
- channel / feed / listing URLs returning playlist-like data;
- multi-video extractor results;
- any other result that expands one submitted URL into multiple independent
  media entries.

### 4e. Configuration contract

| Variable | Status |
| :--- | :--- |
| `YTDLP_NETWORK_ISOLATED` | **RETIRED.** Startup-fatal if present at *any* value, `false` included |
| `YTDLP_PATH` | **RETIRED.** Startup-fatal if present |
| `YTDLP_ENABLED` | The application feature state. Absent means disabled. Exactly `true` or `false`; any other spelling is a startup failure |

`YTDLP_NETWORK_ISOLATED` was an operator *assertion* that yt-dlp ran behind an
isolated network. It was never the boundary — the media network namespace and
its externally owned nftables policy are, and this container can neither read
nor alter them. A boolean that merely restates its own configuration while
looking like a security control is worse than no boolean, so it is retired
outright rather than repurposed, and a stale deployment still setting it fails
closed and visibly.

`YTDLP_PATH` chose the executable *and* prepended arbitrary leading arguments to
every invocation, because it was split on spaces. No repository path let user
input reach it, so this was never a user-input vulnerability — it was an
unnecessarily loose operator execution surface, and the Production Worker has no
need of it. The runtime identity is a reviewed constant in the image.

### 4f. What Phase 10C1 did NOT authorize *(historical — superseded by §4h)*

> **Current disposition (post-Phase 10E).** The note below was itself written
> in Phase 10C3 and is now superseded in one respect: Production **is**
> enabled — by Phase 10E, through `/etc/videofetch/worker.env`. The image and
> the committed systemd unit still carry no `YTDLP_ENABLED`. See §11h.

> **This subsection describes the state as of Phase 10C1 and is retained as
> history. Its central claim — that no user-URL execution path exists — stopped
> being true in Phase 10C3. See §4h for the current contract.** What remains
> true and current is the last paragraph: `YTDLP_ENABLED` is still absent from
> the image and from the committed systemd unit, and Production is still not
> enabled.

**No user-URL execution path exists.** `WorkerService.analyze()` still resolves
only to the direct-media analyzer, `JobExecutor` still has no generic branch,
and the only yt-dlp subprocess operation in any Production Worker code is a
non-network version probe.

Setting `YTDLP_ENABLED=true` in Phase 10C1 changes **reported configuration
state only** — `features.ytdlpEnabled` in Worker diagnostics and the
informational `ytdlpEnabled` field on `/api/sites`. It does not enable generic
extraction, and it must not make `/api/sites.ytdlp` true: that field additionally
requires a generic execution path to exist in the build, which it does not.

Generic analysis, generic download, format planning and the live acceptance
matrix that must precede enabling any of it are later, separately authorized
phases. **Phase 10C1 has not been deployed**, and `YTDLP_ENABLED` is deliberately
absent from the image and from the committed systemd unit.

---

### 4g. Phase 10C2 — the generic analysis foundation *(historical — connected in §4h)*

> **This subsection describes the state as of Phase 10C2 and is retained as
> history. Its central claim — that the analyzer is unreachable — stopped being
> true in Phase 10C3, which connected it deliberately. So did its statement that
> no upstream `format_id` is parsed at all. See §4h for both corrected
> statements.** The analyzer's own bounds, gates and argument policy, described
> below, are unchanged and remain authoritative.

*This subsection records what `PHASE-10C2-YTDLP-GENERIC-ANALYSIS-FOUNDATION-001`
added, which was **code only**.*

A Worker-owned generic yt-dlp **analyzer** and a direct-first **strategy
router** now exist:

```
src/worker/analysis/ytdlp-analysis.server.ts   generic metadata analyzer
src/worker/analysis/media-analyzer.server.ts   direct-first strategy router
```

**Neither is reachable.** All of the following remain exactly as they were:

| Property | State after Phase 10C2 |
| :--- | :--- |
| `WorkerService.analyze()` | direct-media analyzer only |
| `JobExecutor` | direct-media only, no generic branch |
| Worker runtime composition | injects no generic analyzer |
| Vercel `/api/analyze` | unchanged |
| `/api/sites.ytdlp` | **false** |
| `GENERIC_YTDLP_EXECUTION_IMPLEMENTED` | **false** |
| `YTDLP_ENABLED` in Production | unset (absent means disabled) |
| Deployment | **none — Phase 10C2 has not been deployed** |

The operative distinction from §4 now has a third term:

```
runtime installed  !=  analyzer implemented  !=  generic execution enabled
```

A tested-but-unconnected analyzer is not a capability. `/api/sites` therefore
still reports `ytdlp: false`, and that remains the truthful answer.

`control-plane-boundary.test.ts` asserts the disconnection structurally, by
walking the real module graphs from `WorkerService`, the runtime composition
root, the `JobExecutor` and every Vercel API route.

#### Strategy rule

```
1. try direct
2. direct succeeds                       -> return direct metadata, unmodified
3. direct fails EXTRACTOR_UNAVAILABLE
     + ytdlpEnabled = false              -> EXTRACTOR_UNAVAILABLE (fail closed)
     + ytdlpEnabled = true               -> generic analyzer
4. any other direct failure              -> propagate unchanged, NO fallback
```

`EXTRACTOR_UNAVAILABLE` is the **only** code that permits the generic path. It
is the only outcome meaning "this is not a direct media file, so another
strategy might apply". Every other failure is terminal, and one case is a
security property rather than a preference: an `INVALID_URL` from the Worker's
own SSRF/URL boundary must never be retried through yt-dlp, because that would
take a URL the security boundary just rejected and hand it to a second, far
more capable network client. An unexpected non-`AppError` exception and a
caller cancellation are likewise never fallback triggers.

Direct metadata is returned **byte-for-byte unmodified** when direct succeeds;
its formats, presets and `extractor: "direct"` contract are untouched.

#### Analysis command

The base policy from §4c, plus:

```
--dump-single-json --skip-download --no-progress --no-warnings --no-cache-dir
--socket-timeout=10 --retries=2 --extractor-retries=1
--ffmpeg-location=/nonexistent/videofetch-yt-dlp-analysis-no-ffmpeg
--
<validated-url>
```

run under an analysis-specific environment whose `PATH` is
`/nonexistent/videofetch-yt-dlp-analysis-no-path`.

Every option is verified against yt-dlp 2026.08.19's own `options.py`. The
bounded retry/timeout values replace upstream defaults (`--retries 10`,
`--extractor-retries 3`, no socket timeout) that could consume the whole
analysis budget on one unresponsive host.

The URL is always the **final positional argument after a bare `--`**. Both
`optparse` and yt-dlp's own `parse_known_args` override handle `--` explicitly
and stop option processing there, so no user-supplied string can become an
option, an alias, or an option's value. Verified on the pinned runtime in a
`--network none --read-only --cap-drop=ALL` container: the identical token
`--skip-download` is consumed as an *option* without the barrier ("You must
provide at least one URL") and treated as a *positional URL* with it
("'--skip-download' is not a valid URL").

`--skip-download` is passed even though `-J` already implies simulation
(`dump_single_json` is in `any_getting`, so `simulate` resolves true), so that a
change to either mechanism cannot quietly turn analysis into acquisition. No
`-o`, `-P`, `-f`, `--merge-output-format`, `--remux-video`, `-x`,
`--audio-format`, `--download-sections`, `--wait-for-video`, `--write-*`,
`--download-archive`, credential, header or proxy option appears anywhere on
this path.

#### Analysis descendants cannot reach Worker FFmpeg/ffprobe

The generic analysis child **cannot discover Worker FFmpeg/ffprobe**: its closed
`PATH` excludes their location and yt-dlp is explicitly pointed at a fixed
nonexistent ffmpeg location. Node remains available only through its approved
absolute path.

Two independent mechanisms, so the invariant does not rest on either alone.

**1. A PATH that resolves nothing.** The image intentionally ships
`/usr/bin/ffmpeg` and `/usr/bin/ffprobe`, and the Phase-10C1 base environment
sets `PATH=/usr/bin:/bin`. That base environment is unchanged for its existing
callers (notably the non-network diagnostics probe); analysis alone runs with
`PATH=/nonexistent/videofetch-yt-dlp-analysis-no-path`, a directory that does
not exist. It is deliberately a nonexistent absolute path rather than an empty
string, because an empty `PATH` is read by some resolvers as "use the system
default" (`confstr(_CS_PATH)` → `/bin:/usr/bin`), which would silently restore
exactly what this removes.

**2. An explicit ffmpeg-location denial.** Leaving `--ffmpeg-location` unset is
not neutral. Per `FFmpegPostProcessor._determine_executables` in the pinned
release:

```python
location = self.get_param('ffmpeg_location', ...)
if location is None:
    return {p: p for p in programs}   # bare 'ffmpeg'/'ffprobe' -> PATH lookup
if not os.path.exists(location):
    self.report_warning('... does not exist! Continuing without ffmpeg')
    return {}                          # nothing resolvable at all
```

So unset is an *active grant* of PATH discovery, while a nonexistent location
yields an empty executable map. An empty `_paths` makes `_get_ffmpeg_version`
return `(None, {})` through its `{None: None}` cache seed — without attempting a
subprocess — so `basename` is `None`, `available` and `probe_available` are
false, and `FFmpegFD.available()` (which delegates straight to
`FFmpegPostProcessor().available`) is false too. The location is a compile-time
constant: it is never read from the request, the environment, or configuration.

**Node is unaffected.** `_determine_runtime_path` calls `_find_exe` (PATH
discovery) *only* when no path was supplied, and returns an absolute path
verbatim otherwise, so `--js-runtimes=node:<absolute path>` keeps working with a
dead PATH. Deno, Bun and QuickJS stay disabled by `--no-js-runtimes` and would
additionally be undiscoverable.

*Scope: these are subprocess-boundary guarantees. They deny FFmpeg/ffprobe
discovery; they are not a claim about every future upstream extractor
behaviour. Live acceptance must still inspect real descendants under generic
extraction.*

#### Single-item enforcement

`-J` does **not** enforce the single-item contract: its own help text states
that a playlist URL dumps the whole playlist as one object. The parser enforces
it instead.

The gate is `_type === "video"` **exactly**. This is reliable because
`YoutubeDL.sanitize_info` — the function producing every `-J` document — calls
`info_dict.setdefault('_type', 'video')`, so the key is always present and
explicit. `playlist`, `multi_video`, `url`, `url_transparent` and any
unrecognized value are all refused: an unknown shape is rejected, never guessed
at. A second independent gate rejects any document carrying `entries`.

#### Live sources

Rejected: `is_live: true`, and `live_status` of `is_live`, `is_upcoming` or
`post_live`. `post_live` ("was live, VOD not yet processed") is a wait-for-media
state and is refused with the other two. `was_live`, `not_live` and an unknown
status describe finished, fixed-length media and are accepted. Live sources
surface as `VIDEO_UNAVAILABLE`. `--wait-for-video` is never passed and no live
polling exists.

#### Split-stream video

> **Deployed in Production since 2026-09-13.** The description below is of the
> merged source after GENERIC-SPLIT-05, and the Worker image running in
> Production now contains it: `SPLIT-08E-PRODUCTION-PROMOTION-001` promoted the
> candidate image `sha256:d3b951d5…`, built from `6ce4ce2b…`, to
> `videofetch-worker:latest` (§11h). Production has since moved to
> `sha256:a3b062a2…`, built from `2e6c0cf9…` (4 GiB rollout Phase 1E, 2026-09-17,
> §2a), then to `sha256:d6aa8b40…`, built from `8b59cdff…` (unknown-audio
> promotion, 2026-09-18, §11h), then to `sha256:5925515f…`, built from
> `593f47df…` (P1 rendition inventory, 2026-09-18, §11h), then to
> `sha256:e5b1144c…`, built from `f0b47bd5…` (clear-HLS v1, HLS-10, 2026-09-26,
> §4j), then to `sha256:0a6e66b0…`, built from `f9a8109b…`
> (`SOURCE-FILESIZE-ESTIMATE-DRIFT-001`, 2026-09-27, §11h), then to
> `sha256:fd7cdbc9…`, built from `8f087639…`
> (`GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001`, 2026-09-27, §11h),
> then to `sha256:629ec04b…`, built from `083cbfcc…`
> (`DIRECT-PRESET-FILESIZE-PROVENANCE-001`, 2026-09-27, §11h), then to
> `sha256:6ececc01…`, built from `53bb32b6…`
> (`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001`, 2026-09-28, §11h), then to
> `sha256:db11b5ba…` (2026-09-30), `sha256:99ddf3d8…` (2026-10-01) and
> `sha256:2efb85da…` (2026-10-02), and since 2026-10-03 it is
> `sha256:262f5633…`, built from `34c9567a…` (§4o, §11h); all twelve also
> contain it. The *Before SPLIT-05* paragraph is now
> **history**: it describes the Production image before SPLIT-08E,
> `sha256:c3995e18…` (§9).
>
> The image-build and runtime-acceptance steps have a committed gate:
> **SPLIT-07** (`deploy/acceptance/ytdlp-generic/SPLIT-07.md`) builds the image
> with the real `Dockerfile.worker` from a verified clean commit and accepts it
> offline — source-to-image identity, hardening, the pinned runtime, and
> mandatory release children. The schema at HLS-9A was
> `split07-release-image-candidate-03` (HLS-9A, PR #79); the current one is
> `split07-release-image-candidate-09`, with seven children (`SPLIT-07.md`).
> The `-03` mandatory children were:
>
> - the SPLIT-06 full path for **mp4**;
> - the SPLIT-06 full path for **webm**;
> - the **HLS-09 clear-HLS** full path, whose record schema is
>   `hls09-release-image-full-path-01` (§4j).
>
> The earlier `-02` schema required only the two SPLIT-06 children. Candidate
> records produced before HLS-9A carry the schema they were produced under and
> remain valid for what they proved at the time. They are not relabelled `-03`,
> and HLS is not added to them retroactively (§2a, §11h). SPLIT-07 remains a
> **pre-deployment candidate-image gate**: it deploys nothing, never moves
> `videofetch-worker:latest`, and a SPLIT-07 PASS is not Production acceptance.
> The promotion that followed it is recorded in §11h, together with what the
> SPLIT-08A–08D qualification runs did and did not establish.

**Before SPLIT-05.** Video presets were built **only** from source formats that
already contained video *and* audio in one format, so split-stream renditions
produced **no video preset at all** — even when they were the only high-quality
options a site offers — and `capabilities.merge` was always `false`.

**After SPLIT-05 (source).** A video-only rendition may be paired with an
audio-only one and advertised as an **ordinary application-owned preset**. The
browser cannot tell the difference: `preset:1080` is `preset:1080` whether it is
served by one muxed source or by a pair, and the public preset vocabulary,
`WorkerQualityPreset` shape and `formats: []` are all unchanged.

The rules that make this safe are closed and deliberately narrow:

- **Only two container combinations pair**, and each fixes its own target:
  `mp4` video + `m4a` audio → `mp4`, and `webm` video + `webm` audio → `webm`.
  Nothing else is a pair. The target is derived from that table and from nowhere
  else, which is what makes the merge a provably legal **stream copy** with no
  codec identity consulted anywhere.
- **Unknown is never absence, and never presence.** A video half must have audio
  *proven* absent (`acodec == "none"`), and an audio half must have video *proven*
  absent and audio *proven* present. A source whose codec field is merely unknown
  is never promoted into either half.
- **One audio partner per family, chosen once** for the whole analysis, by the
  existing deterministic candidate ranking. There is no alternate-partner
  fallback: a video rendition that cannot pair with its family's partner simply
  has no split fulfilment, so the advertised audio never depends on which video
  rung the user picked.
- **Ranking.** Resolution dominates across rungs, so a 1080p pair beats a 720p
  muxed source for `preset:best`. Within one rung a **muxed source always wins**,
  whatever the pair's container, codec, size or fps — equal quality is served
  from one source rather than two.
- **Sizes.** Each half is already gated individually against the configured
  maximum; a pair is additionally refused when both sizes are known and their
  (safe-integer) sum exceeds it. When either size is unknown the pair may still
  be advertised with `fileSize: null` — actual bytes are enforced during
  acquisition, which is where the real boundary is.
- **Worker FFmpeg is required.** A pair is advertised only when the Worker's own
  FFmpeg is available, because the merge is Worker-local work performed strictly
  after `beginProcessing()` commits. Its absence is never answered by widening
  yt-dlp's authority.
- **Both raw upstream ids stay private.** Two ids instead of one changes the
  count, not the boundary: neither crosses Worker HTTP, enters
  `WorkerVideoMetadata` or SQLite, reaches Vercel or the browser, is logged, or
  appears in an error.
- **yt-dlp still performs NO merge.** There is no `+` in any selector, its
  `--ffmpeg-location` still resolves nothing, and the two halves are acquired by
  two independent single-source invocations.
- **Nothing is persisted.** The pair is rebuilt by a fresh execution analysis at
  job time; a site that changed in between yields `FORMAT_UNAVAILABLE` rather
  than a stale pair.

#### `capabilities.merge` (generic)

For **generic** metadata, `capabilities.merge: true` means exactly:

> at least one preset advertised for **this analyzed source** is fulfilled by the
> approved Worker-local split merge.

It does **not** mean yt-dlp is permitted to merge — yt-dlp merges nothing on this
path — nor that the browser may submit raw split selectors, nor that every media
item needs a merge. It is derived from the final selection map, so a pair that is
merely *possible* but never selected (because a muxed rendition won its rung)
leaves it `false`. The truth table is:

| Worker FFmpeg | pairable streams | `capabilities.merge` |
| --- | --- | --- |
| unavailable | yes | `false` (and no split preset) |
| available | none valid | `false` |
| available | at least one advertised split-backed preset | `true` |

Direct/legacy `capabilities.merge` semantics are unchanged.

#### Acquisition eligibility: progressive HTTP(S) only

A candidate must carry an explicit `protocol` of `http` or `https`. A format
with **no** protocol field is not eligible either — yt-dlp derives a missing
protocol from the media URL at download time, which analysis cannot do without
trusting an upstream URL.

**Native HLS is excluded**, despite `m3u8_native` selecting `HlsFD` under
`--downloader=native`. `HlsFD.real_download` inspects the media playlist at
*download* time and, when `can_download()` rejects it (DRM markers, AES-128 with
ffmpeg present, other unsupported tags), constructs an `FFmpegFD` and delegates
to it — `yt_dlp/downloader/hls.py`, the `if not can_download:` branch. That
decision depends on manifest bytes analysis never fetches, so HLS **cannot be
proven native at analysis time**, and advertising it would risk local FFmpeg
work running while a future durable job still reports `downloading`. This is the
fail-closed reading of the §4d acquisition boundary and can be widened later by
a phase that proves the manifest is native — with evidence.

> **Still current after HLS-7, for HLS.** This rule governs what the **yt-dlp
> downloader** may acquire. No phase has widened it to HLS. HLS-7 left both
> lists at exactly `["http", "https"]`; since `GENERIC-SEGMENTED-DASH-EXECUTION-001`
> (merged 2026-09-29, deployed 2026-09-30) there is ONE list, `GENERIC_SOURCE_PROTOCOLS`, equal to
> `["http", "https", "http_dash_segments"]` — a proven-native DASH spelling,
> admitted with pinned-runtime evidence (§4k), and still no HLS spelling. HLS-7 did not add `m3u8_native` to yt-dlp's
> download allowlist, and it did not make yt-dlp HLS acquisition acceptable.
> Clear-HLS v1 renditions are discovered by yt-dlp during analysis, then
> acquired by VideoFetch's own playlist preflight and fragment transport (§4j).

#### Application-owned presets only, no raw format IDs

Generic metadata returns `formats: []`. All selectable options are presets whose
ids come from a closed vocabulary:

```
preset:best  preset:2160 … preset:144  preset:audio  preset:mp3
```

Every generic preset satisfies `id === formatId` and must match the
application-owned pattern; the analyzer asserts this on its own output before
returning. This matters because the browser's advanced selector echoes
`formats[].id` back as `formatId` on job creation, which would otherwise turn an
upstream string into a browser-controlled selector expression.

> *Superseded in part by §4h.* Phase 10C2 additionally stated that **no upstream
> `format_id` is parsed at all**, the field being absent from the validation
> schema. That was true while no execution path existed to select a source with.
> Phase 10C3 parses it — into a PRIVATE execution-analysis structure only, under
> a strict ASCII grammar, never browser-facing and never durable. The current
> governing statement is in §4h.

Within one resolution bucket the ranking is container → video codec → audio
codec → larger known size → higher fps → upstream position: total, deterministic
and unit-tested. Resolution is never traded away for a nicer codec, because
ranking only ever runs *inside* a bucket.

Audio may additionally derive from a muxed source, because the Worker can
extract with its **own** FFmpeg after a future durable job enters `processing`.
yt-dlp is never asked to extract audio.

#### Bounds

| Bound | Value | Behaviour on breach |
| :--- | :--- | :--- |
| analysis stdout | 4 MiB (UTF-8 **bytes**) | process group terminated, nothing parsed |
| analysis stderr | 256 KiB (UTF-8 **bytes**) | process group terminated |
| raw formats | 512 | fail closed (never silently truncated) |
| emitted presets | 11 | structural assertion on own output |
| title | 1024 chars | truncated, control characters replaced |
| duration | `maxVideoDurationSeconds` | `TOO_LONG` before metadata is returned |
| known file size | `maxFileSizeBytes` | candidate not advertised |
| wall clock | `analysisTimeoutSeconds` | runner terminates the process group |

The stdout ceiling is the only bound that limits what reaches memory; the
format-count bound can only apply after `JSON.parse`. A truncated document is
**never** parsed — partial JSON must not be interpreted as extractor output.

The ceilings are an opt-in extension of the shared hardened process runner
(`maxStdoutBytes` / `maxStderrBytes`). Omitting them preserves the historical
lenient retain-a-tail behaviour exactly, so every pre-existing caller is
unaffected.

They count **UTF-8 bytes**, via `Buffer.byteLength`, not JavaScript UTF-16 code
units. `"€"` is one code unit but three bytes and `"😀"` is two code units but
four, so a `.length` comparison would under-count real output by up to 4x
against a limit that claims to bound memory. Counting decoded chunks is exact
across chunk boundaries: `setEncoding("utf8")` puts a `StringDecoder` in front
of the stream, which buffers an incomplete multibyte sequence and emits it only
once complete, so a sequence split across raw reads is counted once, in full.
The only divergence is malformed UTF-8, where the decoder's U+FFFD replacement
over-counts — a direction that still fails closed.

Analysis writes no persistent cache and no metadata side files.

#### Raw output is never retained

Raw stdout and stderr exist transiently in memory for classification only. They
are never logged, persisted, placed in durable state, returned in HTTP JSON,
surfaced to the browser, or attached to an exception that crosses a module
boundary. The legacy `stderr.slice(-800)` logging pattern is not reproduced, and
the submitted URL is never logged with its query string.

Error classification is a small Worker-owned function mapping a handful of
stable upstream phrases to canonical codes, collapsing anything unrecognized to
`EXTRACTION_FAILED`. The legacy `mapExtractorMessage()` is deliberately not
reused: it returns errors carrying text derived from its input. Tests inject a
`SUPER_SECRET_VALUE` sentinel into fake stdout and stderr and assert it never
appears in any thrown error, returned value, or console call.

#### Thumbnails

Generic metadata returns `thumbnail: null`. An extractor-supplied thumbnail URL
is a secondary network destination that would be handed straight to the browser,
and no repository mechanism validates or proxies such a URL today. The resulting
missing-thumbnail UX for generic sources is **intentional Phase-10 v1
behaviour**, to be revisited only by a deliberate thumbnail-security policy.

#### Metadata ownership

`extractor` is exactly `"yt-dlp"` — the application-owned execution-strategy
identity, never the upstream `extractor`/`extractor_key`, which is an arbitrary
source-controlled string. `webpageUrl` is the URL the **Worker** validated;
upstream `webpage_url` and `original_url` are not parsed at all, so neither can
override it. `source` is derived from the validated URL's hostname.

#### Ordering is a security property

```
1. validate request shape
2. Worker SSRF / URL validation
3. open ONE subprocess deadline for the whole phase
4. exact pinned-runtime probe   (capped by the smaller of its own
                                 maximum and the remaining budget)
5. only now: a network-capable subprocess, with the REMAINING budget
```

Steps 1–2 complete **before any process is spawned, the version probe
included**, so an unsafe or malformed URL causes zero yt-dlp processes and zero
Node/EJS descendants. Step 4 exists because a user URL must never be executed by
an unverified runtime: a missing, mismatched, malformed or unrunnable yt-dlp
fails closed as `EXTRACTOR_UNAVAILABLE` rather than falling back to whatever is
on disk.

**One budget, not two.** `analysisTimeoutSeconds` is the budget for analyzing a
URL, not a per-subprocess allowance. The probe and the network run share a
single deadline: the probe is capped at `min(YTDLP_PROBE_TIMEOUT_MS, remaining)`
and the network run receives only what is left. If the probe exhausts the
budget, **the network-capable subprocess is never started** and the call fails
`TIMEOUT`. Giving the network run a fresh full budget after the probe had
already spent part of one would let the pair consume up to twice what the
configuration permits.

**Cancellation is real, not advisory.** An already-aborted caller starts nothing
at all — not even the probe. The caller's `AbortSignal` is passed into the probe
as well as the analysis run, so a cancellation mid-probe terminates the probe's
own process group through the hardened runner. A cancelled probe **re-throws**
rather than reporting `available: false`: collapsing it into "unavailable" would
surface a cancellation downstream as `EXTRACTOR_UNAVAILABLE`, sending an
operator to look for a runtime-installation problem that does not exist. The
probe's no-argument form is unchanged, so Phase-10C1 diagnostics behave exactly
as before.

Initial URL validation is **defence in depth and not a claim about yt-dlp's own
networking**. Once running, yt-dlp issues its own secondary requests, follows
its own redirects, and fetches manifests, fragments, extractor APIs and
EJS-related resources that this validation never sees. Those are constrained in
Production by the external media network namespace, its nftables policy and the
watchdog (§3) — an architecture this code deliberately does not restate as an
application boolean.

#### Future integration boundary

*Closed by `PHASE-10C3-YTDLP-GENERIC-EXECUTION-INTEGRATION-001`. See §4h.*

---

### 4h. Phase 10C3 — generic execution, CONNECTED but NOT DEPLOYED *(historical — deployed in Phase 10D, enabled in Phase 10E; see §11h)*

> **Current disposition.** This subsection is the snapshot of the state after
> Phase 10C3 and is preserved as written. Its deployment and enablement
> statements — Production deployment and enablement "NOT performed",
> `YTDLP_ENABLED` unset, generic extraction not reachable in Production — were
> true then and are **superseded**: Phase 10D deployed and accepted generic
> execution live, and Phase 10E enabled it persistently. Its code contract — the
> browser trust boundary, raw format-id handling, the selector, the acquisition
> scope, size enforcement and the durable lifecycle — remains current, except
> for the two scope lines that later phases superseded; see the note under
> *Generic v1 acquisition scope*. See §11h.

*The §4a–§4f runtime, argument and environment contracts are unchanged and
remain authoritative. This subsection records what
`PHASE-10C3-YTDLP-GENERIC-EXECUTION-INTEGRATION-001` changed, which is **code
only**.*

| Property | State after Phase 10C3 |
| :--- | :--- |
| Generic execution code | **implemented** |
| `WorkerService.analyze()` | the direct-first strategy router |
| `JobExecutor` | re-analyzes each job and branches to generic acquisition |
| Generic HTTP path | gated by `YTDLP_ENABLED` |
| Generic durable jobs | implemented |
| `GENERIC_YTDLP_EXECUTION_IMPLEMENTED` | **true** |
| `/api/sites.ytdlp` | `implemented && runtime installed && YTDLP_ENABLED` |
| `YTDLP_ENABLED` in Production | **unset — unchanged by this phase** |
| Production deployment | **NOT performed** |
| Production enablement | **NOT performed** |

The operative distinction from §4g keeps all three terms, and the third has
simply become true in the source:

```
runtime installed  !=  execution implemented  !=  generic execution enabled
```

Production still runs the previously built image, with `YTDLP_ENABLED` absent.
Generic extraction is therefore **not reachable in Production**, and
`/api/sites` continues to report `ytdlp: false` there. That is the truthful
answer, and it is produced by conjunction rather than by the constant being
pinned false.

#### The browser trust boundary

A download request is still exactly `{ url, formatId, principalId }`. The
browser cannot name a strategy, an extractor, a raw yt-dlp format id, a yt-dlp
argument, a downloader, an output template, a processing operation, or a source
media URL.

`formatId` is now a **closed vocabulary** (`WorkerRequestedFormatIdSchema`):
`direct-original` plus the eleven `preset:*` rungs. It was previously any
non-empty string. Both the control plane and the Worker validate it
independently; anything outside the vocabulary is `FORMAT_UNAVAILABLE`.

The Worker decides the strategy itself, during durable execution, by
re-analyzing the job's own stored URL. The durable `extractor` column is
**evidence of what an execution selected**, never an input: it is a closed
`direct | yt-dlp` union, and a stale value from a previous attempt has no
authority over the next one.

#### Raw upstream format ids — the corrected statement

Phase 10C2 could truthfully say *"`format_id` is not parsed at all"*, because no
execution path existed to select a source with. **That statement is no longer
true and has been removed from the current-state documentation.** The Phase-10C2
text above is retained only as history.

The governing statement is now:

> A raw yt-dlp `format_id` may exist only inside a private Worker
> execution-analysis structure. It is never browser-facing, never durable, never
> request-controlled, never logged, and never passed to yt-dlp without strict
> validation and application-owned selector construction.

Concretely: `analyzeGenericMediaInternal` returns `{ video, selections }`, and
only `selections` carries upstream ids. `analyzeGenericMedia` — the HTTP path —
returns `video` alone, so the private half is unreachable from the authenticated
surface. `WorkerVideoMetadata` still exposes `formats: []` for generic sources.
The selection is not persisted: a restart re-derives it, which is why
interrupted generic work is failed deterministically rather than resumed.

To become executable at all, an upstream id must match a strict ASCII grammar:

```
^[A-Za-z0-9._-]{1,128}$
```

No `/`, `+`, `,`, `[`, `]`, `(`, `)`, `'`, `"`, `:`, backslash, whitespace or
control character — every character that carries meaning inside yt-dlp's own
selector grammar. An id that fails this produces **no advertised preset**.
Reduced site coverage is the accepted outcome; a selector-injection surface is
not.

#### Why the selector is `b*[format_id="..."]` and not `-f <id>`

Two properties of the pinned 2026.08.19 release drive the exact spelling. Both
were verified by reading the source AND behaviourally, against the pinned
artifact, with synthetic format dictionaries and no network
(`deploy/acceptance/ytdlp-generic/verify-selector.py`).

**1. The value must be QUOTED.** `YoutubeDL._build_format_filter` tries a
NUMERIC regex first:

```
(?P<key>[\w.-]+)\s*(?P<op>=|!=|<|<=|>|>=)(...)?\s*
(?P<value>[0-9.]+(?:[kKmMgGtTpPeEzZyY]i?[Bb]?)?)\s*
```

An unquoted numeric id — `[format_id=22]`, and numeric ids are extremely common
— fullmatches that branch, so yt-dlp computes `float("22") -> 22.0` and compares
`operator.eq("22", 22.0)`, which is False in Python. **The filter silently
matches nothing.** Quoting defeats the numeric branch (its value group admits no
quote character), so parsing falls through to `STR_OPERATORS`, where `=` is
`operator.eq` on the strings. The safe-id grammar already excludes `"`, `'` and
`\`, so the quoting cannot be escaped out of.

**2. The atom must be stated as `b*`.** An OMITTED atom is not neutral:
`_parse_format_selection` does
`if not current_selector: current_selector = FormatSelector(SINGLE, 'best', [])`.
Bare `best` requires a muxed format — so an audio-only source selects **nothing**
— and it sets `format_fallback`, whose behaviour depends on the
extractor-controlled `incomplete_formats` flag. `b*` sets `format_modified`, so
`_filter_f` is `lambda f: True` (no shape restriction of its own, leaving every
shape decision to the explicit filters) and `format_fallback` is False (it can
never substitute a different format).

A bare RAW-ID atom (`-f 22`) is forbidden outright: a bare atom is special-cased
for `best`, `worst`, `all`, `mergeall`, extension names and the `/`, `+` and
grouping operators, any of which an upstream id could collide with.

Filters are applied to `ctx['formats']` BEFORE the atom runs, so an exact
`format_id` equality filter leaves at most one candidate and the atom can only
pick that one or nothing.

The complete emitted selector binds every property the source was approved on,
because acquisition re-runs extraction and the site may have changed in between:

```
b*[format_id="<safe-id>"][protocol="https"][ext="mp4"][vcodec!="none"][acodec!="none"]
```

When analysis established video from the normalized source shape rather than
from a reported codec (`videoConstraint: "video-ext"` — the Generic HTML5 case,
where the pinned extractor reports `vcodec: null`), the video half instead reads:

```
[vcodec!=?"none"][video_ext="mp4"]
```

which accepts an unknown or later-known codec, rejects an explicit `"none"`, and
keeps the shape evidence the approval rested on bound. `audio_ext` is never
constrained. See the Phase-10D fixture notes below for why.

If the same id then resolves to a different protocol, container or stream shape,
the selector matches nothing and the job fails `FORMAT_UNAVAILABLE` — never a
silent substitution. There is no `/` fallback and no `+` merge.

#### Generic v1 acquisition scope

Unchanged from §4d/§4e, and now enforced rather than merely recorded:

```
public sources only          progressive HTTP/HTTPS source formats only
single item only             native yt-dlp downloader only
no playlist/channel/feed     no yt-dlp FFmpeg
no live                      no yt-dlp postprocessing
no HLS                       application-owned presets only
no DASH/fragments            no split video+audio merge
```

> **Later changes to this box (Phase-10C3 snapshot).** Two Product-level lines
> have since been superseded:
>
> - *no split video+audio merge*, by GENERIC-SPLIT-05: a Worker-local merge after
>   `beginProcessing()`, deployed 2026-09-13 (§4g *Split-stream video*);
> - *no HLS*, by clear-HLS v1: source-activated by HLS-7 and **deployed to
>   Production by HLS-10 on 2026-09-26** (§4j). HLS acquisition is VideoFetch's
>   own, not yt-dlp's.
>
> In Production, every yt-dlp-side line still holds. yt-dlp downloads only
> progressive HTTP/HTTPS source formats with its native downloader, and runs no
> FFmpeg and no postprocessing. It performs neither the split merge nor any HLS
> download.
>
> *progressive HTTP/HTTPS source formats only* and *no DASH/fragments* are
> superseded by `GENERIC-SEGMENTED-DASH-EXECUTION-001` (merged 2026-09-29;
> DEPLOYED 2026-09-30 — RELEASE-IMAGE QUALIFIED / PRODUCTION HEALTH ACCEPTED): yt-dlp
> may also acquire a segmented-DASH (`http_dash_segments`) split half with its
> native `DashSegmentsFD`, still with no FFmpeg and no postprocessing (§4k).

Source containers are a closed allowlist: **mp4/webm** for video, and
mp4/webm/m4a/mp3/ogg/opus/aac/flac/wav for audio-only. An unknown or absent
upstream extension is a **rejection**, never a silent default to mp4 — for
execution that value becomes a real file suffix, a MIME decision and an
`[ext=...]` constraint at once.

#### The acquisition command

```
/usr/bin/python3 /usr/local/lib/videofetch/yt-dlp
  <Phase-10C1 closed base policy>
  --no-cache-dir --no-quiet --no-progress --no-warnings
  --socket-timeout=10 --retries=2 --fragment-retries=1 --extractor-retries=1
  --ffmpeg-location=/nonexistent/videofetch-yt-dlp-no-ffmpeg
  --fixup=never
  --max-filesize=<configured maximum bytes>
  --concurrent-fragments=1 --no-keep-fragments
  --no-mtime --no-overwrites
  --format=<application-built exact filter selector>
  --output=<server-owned-workdir>/source.%(ext)s
  -- <validated-url>
```

`PATH` is `/nonexistent/videofetch-yt-dlp-no-path`. `--no-part` is deliberately
NOT passed: keeping yt-dlp's default `.part` behaviour gives the byte guard a
predictable path to watch.

The only interpolation in the output template is `%(ext)s`, and the acquired
extension must then equal the approved container. No title, id, format id or
uploader can influence the path.

#### No FFmpeg during `downloading`

Five independent mechanisms, none trusted alone:

1. `--downloader=native` (inherited from the base policy) → `HttpFD` (and,
   since `GENERIC-SEGMENTED-DASH-EXECUTION-001` (deployed 2026-09-30), `DashSegmentsFD`
   with no fragment delegate for a segmented-DASH split half, §4k);
2. a single approved source per subprocess on a protocol from the closed
   vocabulary, so no HLS or other delegating downloader is reachable and no
   merge is possible (at Phase 10C3: a single progressive http/https source);
3. a PATH that resolves nothing, so `ffmpeg`/`ffprobe` cannot be found by bare
   name;
4. `--ffmpeg-location` at a fixed nonexistent path, which makes the pinned
   release report FFmpeg and ffprobe as unavailable and `FFmpegFD.available()`
   as False;
5. `--fixup=never`, removing the fixup behaviour rather than relying on its tool
   being absent.

Mechanisms 3, 4 and 5 are verified inside the hardened container by
`deploy/acceptance/ytdlp-generic/verify-download-policy.py`.

#### Size enforcement — three gates

`--max-filesize` is **defence in depth, not sufficient**. The pinned
`HttpFD.real_download` checks it only inside `if data_len is not None`, so an
unknown or decompressed Content-Length streams past it unchecked. The three
gates are:

| Gate | What it catches |
| :--- | :--- |
| Metadata bound at analysis | a KNOWN upstream size already over the limit — the preset is never advertised |
| `--max-filesize` | a server-declared Content-Length over the limit |
| **Application byte watcher** | actual bytes on disk, regardless of what any header claimed |

The watcher polls the known `.part`/final paths every 150 ms, and on overflow
aborts the owned process group and classifies the result as `TOO_LARGE` — not as
a user cancellation. A final `stat` after a clean exit catches a file that grew
between the last poll and process exit.

**Every gate reports the same canonical `TOO_LARGE`.** A `--max-filesize`
refusal is not an error to the pinned yt-dlp: `HttpFD` prints one status line,
`[download] File is larger than max-filesize (N bytes > M bytes). Aborting.`,
writes no final file, and the process **exits 0**. Where it refuses decides
what it leaves. On a download's first response nothing is written. On a LATER
response it has already written the earlier responses' bytes to the run's
`.part`. A later response is either the next chunk of a source fetched in HTTP
chunks or a resumed retry. The pinned YouTube extractor requests chunking for
its https formats (`downloader_options.http_chunk_size = 10 << 20`), so that is
the usual YouTube case. Since
`YTDLP-MAX-FILESIZE-REFUSAL-CLASSIFICATION-001` acquisition runs `--no-quiet`
(under `--quiet` that line is swallowed) and maps a zero exit to `TOO_LARGE`
only when all of these hold:

- that exact line is the final stdout line;
- it names exactly the run's own `--max-filesize` allowance;
- no playlist banner was printed;
- no earlier cause (overflow, cancellation, shutdown) was latched;
- the job directory holds exactly what that refusal can leave: either nothing
  new, or only the run's own `.part`. That `.part` must be a regular file
  inside the job directory, hold at least one byte, and hold no more than the
  run's allowance;
- any artifact validated before the run (a split pair's video half) is intact.

Acquisition deletes nothing; the executor removes the partial `.part` along
with the job directory. Anything else keeps its previous classification.
stderr alone classifies a non-zero exit, and neither stream is logged,
persisted or returned. The byte watcher is unchanged and
still required — an unknown, missing or misreported length never reaches
`--max-filesize` at all — and no size ceiling or network policy changed. This
was **source, not deployment** until 2026-09-13: the previous Production image,
built from `e4fa646b…`, passed `--quiet` and reported this refusal as
`PROCESSING_FAILED`. The Production Worker image became `sha256:d3b951d5…`,
built from `6ce4ce2b…`, on 2026-09-13, then `sha256:a3b062a2…`, built from
`2e6c0cf9…`, on 2026-09-17, then `sha256:d6aa8b40…`, built from `8b59cdff…`, on
2026-09-18, then `sha256:5925515f…`, built from `593f47df…`, on 2026-09-18, then
`sha256:e5b1144c…`, built from `f0b47bd5…`, on 2026-09-26 (HLS-10), then
`sha256:0a6e66b0…`, built from `f9a8109b…`, on 2026-09-27
(`SOURCE-FILESIZE-ESTIMATE-DRIFT-001`), then `sha256:fd7cdbc9…`, built from
`8f087639…`, later that day (`GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001`),
then `sha256:629ec04b…`, built from `083cbfcc…`, at 21:12Z that day
(`DIRECT-PRESET-FILESIZE-PROVENANCE-001`), then `sha256:6ececc01…`, built from
`53bb32b6…`, on 2026-09-28 (`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001`), then
`sha256:db11b5ba…`, built from `0f8bff3a…`, on 2026-09-30
(`PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001`), then
`sha256:99ddf3d8…`, built from `88f26318…`, on 2026-10-01
(`HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002`), then `sha256:2efb85da…`, built
from `8ab70200…`, on 2026-10-02
(`SPLIT-MERGE-TIMESTAMP-PRODUCTION-PROMOTION-REACCEPTANCE-001`), and is now
`sha256:262f5633…`, built from `34c9567a…`, since 2026-10-03 15:19Z
(`HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001`). All thirteen
contain this source: `isPinnedMaxFilesizeRefusal` is identical at `53bb32b6…`,
`0f8bff3a…`, `88f26318…`, `8ab70200…` and `34c9567a…` (*repository-verifiable*;
*image↔source identity operator-measured*, §2a, §4j, §11h). No promotion's
smoke exercised this refusal path in Production, so its live behaviour there is
unproven.

#### Durable lifecycle

```
analyzing  -> Worker re-analyzes its own stored URL, derives the strategy,
              pins the single source, then completeAnalysis(extractor=strategy)
downloading-> yt-dlp progressive HTTP(S) acquisition ONLY. Zero Worker FFmpeg.
processing -> Worker FFmpeg ONLY if the plan requires it
uploading  -> R2
ready
```

Generic video keeps one muxed source verbatim, so it invokes **zero** FFmpeg
calls. `preset:audio` from an audio-only source is likewise kept. `preset:audio`
from a muxed source, and `preset:mp3` from any source, are Worker-side FFmpeg
operations performed strictly after `beginProcessing()` commits. `-x`,
`--extract-audio` and `--audio-format` appear nowhere on this path.

#### CORRECTION-01 — review findings closed

Three integration defects were identified in review of the Phase-10C3 draft and
corrected on the same branch. They are recorded here rather than folded silently
into the description above, because each one falsified a claim the phase makes.

**1. Generic-only capability probing was not lazy.** The canonical analysis
policy awaited the Worker FFmpeg availability probe while building its options
object — before the router ran — so on a `YTDLP_ENABLED=true` deployment every
request paid for a subprocess probe that only the generic branch reads, and
"direct first" was untrue in the composition root. FFmpeg availability is now a
resolver (`getFfmpegAvailable`) invoked from exactly one place: inside the
already-authorized generic fallback branch, after direct has failed with
`EXTRACTOR_UNAVAILABLE` and after the operator's switch has been checked.

The routing decision was also de-duplicated in the process. `analyzeMedia` and
`analyzeForExecution` now share ONE `routeDirectFirst` implementation and differ
only in the generic continuation they supply.

**2. The byte monitor could act after acquisition settled.** `clearInterval`
does not stop a sample already suspended on a filesystem await. Such a sample
could resume after `beginProcessing()` had committed and emit `downloading`
progress, which the executor's progress reporter would see fail as a state
conflict — halting the reporter and aborting a job that had actually succeeded.
Every side effect is now gated on a liveness flag cleared synchronously by
`stopMonitor()`, which runs before any outcome is interpreted.

The abort cause is now a one-way latch rather than a mutable boolean. Previously
a later overflow sample could overwrite an earlier caller cancellation.
First writer wins: caller-then-overflow stays a cancellation, and
overflow-then-caller stays `TOO_LARGE`.

**3. The durable schemas still accepted arbitrary strings.** Phase 10C3
introduced the closed vocabularies but applied them only at the HTTP boundary,
so a SQLite row could still carry `extractor = "Youtube"` or
`formatId = "bestvideo+bestaudio"` and become trusted execution state.
`DurableWorkerJob.formatId`, `DurableWorkerJob.extractor` and
`CompleteAnalysisInput.extractor` now use the closed schemas.

No SQLite migration was needed or added: the columns remain `TEXT` and the
trusted read/write schemas enforce the vocabulary. A raw upstream source id
still has no column at all — it stays memory-only for one execution attempt.

An out-of-vocabulary durable value is now indistinguishable from row corruption,
and the store's pre-existing corruption policy applies unchanged: the row is
refused loudly and all-or-nothing rather than being written to or executed.

#### Deployment status

```
generic execution code:   implemented
generic HTTP path:        gated by YTDLP_ENABLED
generic durable jobs:     implemented
Production deployment:    NOT performed
Production enablement:    NOT performed
```

> *Historical — the Phase-10C3 snapshot above and the paragraph below. Both are
> superseded by Phase 10D and Phase 10E; see §11h.*

Enabling generic extraction in Production remains a later, separately authorized
task. It must include live public-site acceptance, a live safe-egress descendant
proof, and a live R2 generic-media proof — none of which this phase performed.
The site catalog stays conservative: `"limited"` entries were **not** upgraded,
because an existing execution path does not guarantee any given URL satisfies
the public-source, progressive-HTTP(S), muxed-single-stream, safe-format-id and
no-live policies.

### 4i. Phase 10C4 — Production acceptance harness, NOT EXECUTED *(historical — executed in Phase 10D; see §11h)*

> **Current disposition.** This subsection and its CORRECTION records are
> preserved as written for the state after Phase 10C4. The harness has since
> been **executed**: Phase 10D completed Stage A and the complete Stage B under
> the final contract `10d-remediation-03`, and Phase 10E then enabled generic
> execution persistently. The "NO" and "NOT performed" states below, the
> statements that `YTDLP_ENABLED` is unset or absent, and the preference for a
> disabled terminal state all describe that earlier time. The harness contract
> itself — the stages, stop gates and evidence rules — remains current. See
> §11h.

*`PHASE-10C4-YTDLP-PRODUCTION-ACCEPTANCE-HARNESS-001` added acceptance tooling
and reconciled stale deployment prose. It changed no Worker execution code, no
safe-egress policy and no functional systemd behaviour, and it touched nothing
in Production.*

```
harness exists:            YES
live generic acceptance:   NO
Production deployment:     NO
Production enablement:     NO
```

| Property | State after Phase 10C4 |
| :--- | :--- |
| Generic execution code | unchanged since §4h |
| `GENERIC_YTDLP_EXECUTION_IMPLEMENTED` | `true`, unchanged |
| `YTDLP_ENABLED` in Production | **unset — unchanged by this phase** |
| Production deployment | **NOT performed** |
| Production enablement | **NOT performed** |
| Live generic media request | **NONE** |
| Provider mutation (Cloudflare / R2 / Vercel) | **NONE** |
| Lima VM | **not started for this phase** |

#### Why the phase exists

Phase 10C3 connected generic execution in source. Enabling it in Production is a
different act, and the failure mode this phase exists to prevent is designing
the test inside Production — improvising `docker`, `systemctl` and `curl`
commands at the moment of enablement, then reporting whatever they happened to
show. That produces evidence nobody reviewed the shape of beforehand.

The ordering is therefore:

```
reviewed generic implementation  (10C3, merged)
        +
reviewed acceptance harness      (10C4, this phase)
        |
        v
staged live deployment           (10D, not yet authorized)
```

#### What was added

`deploy/acceptance/ytdlp-generic/` gains a live-acceptance layer beside the two
existing offline verifiers, which are retained unchanged:

| File | Kind |
| :--- | :--- |
| `verify-selector.py` | offline / static — **retained** |
| `verify-download-policy.py` | offline / static — **retained** |
| `README.md` | the Phase-10D specification |
| `acceptance.mjs` | the live orchestrator |
| `lib/{gate,verdict,stage-a,stage-b,process-tree,redact,evidence,observers}.mjs` | small single-purpose modules |
| `scripts/ytdlp-acceptance.test.mjs` | 84 tests, run by `npm test` |

The two kinds of evidence are kept explicitly separate. The offline verifiers
prove pinned-runtime **semantics** without a network; the orchestrator proves
the behaviour of a **deployed system**. Offline evidence is never labelled
Production acceptance.

#### Accidental live execution

The default invocation is a dry run that exits `BLOCKED`:

```
live execution         : REFUSED
Production mutation    : NONE
network media request  : NONE
job created            : NONE
```

A live run requires **both** `--live` and an exact `VIDEOFETCH_ACCEPT_LIVE=1`.
Neither is inferred from anything: there is no "live if a Production host is
reachable" heuristic, and a Production-shaped environment with no flag still
produces a dry run.

#### The harness does not change what it measures

It never writes `/etc/videofetch/worker.env`, never restarts the Worker to
enable generic execution, never repairs a failed service or policy, and never
creates or rotates a credential. `lib/observers.mjs` enforces this
structurally: a hard read-only command allowlist means `systemctl restart`,
`nft`, `ip route add`, `docker run` and `sh -c` throw before a process is
spawned, rather than being merely discouraged.

Enablement, repair and rollback are Phase-10D operator steps.

#### The two-stage procedure Phase 10D must follow

```
STAGE A — reviewed image deployed, generic DISABLED
   │   17 gates: exact image identity, seven active services, the read-only
   │   vf-egress-policy-verify, media-namespace placement, exact runtime
   │   identity, truthful generic-disabled diagnostics, a forbidden-variable
   │   audit by NAME, and a full direct-media regression proven to the byte.
   │
   │   ALL must PASS. There is no warn-and-continue.
   ▼
   OPERATOR sets YTDLP_ENABLED=true, restarts only what is required
   ▼
STAGE B — generic ENABLED
       capability truthfulness, generic analysis, a real durable job through
       queued→ready, process-descendant sampling, the no-FFmpeg rule, Node/EJS
       containment, namespace identity, a safe-egress negative case, delegated
       R2 write, a Vercel signed GET validated by digest, cancellation,
       shutdown, the actual-byte guard, post-enable direct regression and the
       kill switch.
```

The harness **refuses to grade the wrong stage**: Stage A assertions against an
enabled deployment, or Stage B against a disabled one, exit `BLOCKED` with
`STAGE MISMATCH`. Stage B additionally requires a Stage A evidence record whose
verdict is literally `PASS`; there is no override flag.

#### Stop gates

Stage B is unreachable if any of these is not proven in Stage A:

```
exact image identity      required service chain     safe-egress verifier
exact runtime identity    generic-disabled truth     direct regression
R2 path                   Vercel delivery
```

A security-relevant property that **could not be measured** is `BLOCKED`, not
skipped, and `BLOCKED` stops the run exactly as `FAIL` does. Optional
site-specific coverage reports `NOT_EXERCISED`, which proves nothing and can
never satisfy a required check — so a source that never invokes the Node/EJS
runtime records that fact rather than claiming the containment case passed.

#### Known evidence gap, recorded in advance

The actual-byte-limit case (unknown or misdeclared `Content-Length`) requires a
safe, reproducible live fixture. `--max-filesize` does **not** prove it: the
pinned `HttpFD.real_download` checks that option only inside
`if data_len is not None`. If no such fixture exists at Phase 10D time, the run
must report

```
LIVE UNKNOWN-LENGTH BYTE-GUARD CASE NOT PROVEN
```

and the acceptance is **incomplete**. Substituting a unit test for it is
explicitly forbidden, and the harness fails a case whose declared length was
known — so a `--max-filesize` catch cannot be submitted as evidence for the
application byte watcher.

#### Deployment prose reconciled

Three comments asserted a Phase-10C1 fact that Phase 10C3 falsified — that no
user-URL yt-dlp execution path exists:

- `deploy/systemd/videofetch-worker.service`
- `src/shared/worker/contracts.ts` (the `features.ytdlpEnabled` contract)
- `src/worker/runtime/config.server.ts` (the `ytdlp.enabled` config field)

All three are **comment-only** changes; no functional systemd directive, schema
or code path was altered. The unit's `YTDLP_ENABLED` block now states the
three-value grammar (absent / `"false"` / `"true"`), records that the image may
contain the reviewed execution path while enabling it remains a separate
deployment decision, and reiterates that safe egress is the external
systemd/netns/nftables boundary rather than anything this variable controls.

The unit still sets **no** `Environment=YTDLP_ENABLED`. The deployed value comes
only from `/etc/videofetch/worker.env`, so the operator disables generic
execution by removing the variable there — or setting the approved disabled
value — with no edit to the committed unit.

`src/worker/runtime/worker-unit-ytdlp-policy.test.ts` asserts both halves: that
the retired claim is absent from the unit's comments in any wording, and that
the accepted functional controls are unchanged — the safe-egress and broker
`Requires`/`After`/`BindsTo` edges, both fatal `ExecStartPre` gates, the media
namespace with no fallback, `--cap-drop=ALL`, `no-new-privileges`, the read-only
root, the Product media mount, the read-only broker socket directory, the
numeric `--group-add`, and the absence of any Docker socket mount. The media
mount was the 2 GiB `noexec,nosuid` tmpfs when this was written. Since
`MAX-FILE-SIZE-4GIB-IMPLEMENTATION-001` the test instead asserts an exact
`--mount type=bind` of the bounded disk workspace and no Product media tmpfs
(§2a).

#### Privacy contract of the harness

One redaction implementation covers console output, the JSON record, errors and
command summaries. Query strings are removed wholesale rather than
per-parameter, because the acceptance URL is third-party test data and the
per-run sentinel deliberately lives in a query parameter — a "safe parameter"
allowlist would make the sentinel test unfalsifiable.

Process sampling collects `pid`, `ppid`, `pgid`, executable **basename** and
network-namespace inode. It never collects command lines: the acquisition argv
ends in the submitted URL. A sample carrying `cmdline`, `argv`, `exe`, `command`
or `url` is rejected outright rather than redacted.

The evidence record is assembled from an allowlist, redacted at every depth,
then stripped of forbidden keys. `/etc/videofetch/worker.env` is never dumped or
read — `YTDLP_ENABLED` is observed from the container's bound environment, and
every other variable is reported as a bare name or a boolean.

#### CORRECTION-01 — review findings closed

Four findings were raised in review of the Phase-10C4 draft and corrected on the
same branch. Each falsified something the phase claimed, so they are recorded
rather than folded silently into the description above.

**1. The live CLI depended on test-only observation injection.** The evaluators
were sound, but most observations reached them through `deps.<name>` seams that
only a test populated. A Phase-10D operator would have had to write a script
importing `main()` and fabricating those objects — recreating precisely the
improvised live layer this phase exists to eliminate.

The harness now owns the acquisition path end to end:

| Added | Obtains |
| :--- | :--- |
| `lib/control-plane.mjs` | authenticated login, analyze, job creation, status polling, the 303 signed GET, and byte digests |
| `lib/process-sampler.mjs` | `docker top -o pid,ppid,pgid,comm`, per-PID namespace identity, and the owned yt-dlp PID |
| `lib/cases.mjs` | Stage B case choreography and the case-record contract |
| `lib/coverage.mjs` | the check → producer registry the test suite walks |
| concrete observers | image-SHA and `latest` tag identity, the bundled-EJS version, durable job rows, workDir presence, log capture |

`VIDEOFETCH_ACCESS_SECRET` is now genuinely used: a live run calls the existing
`POST /api/access/login` exactly once and holds the cookie in memory. A missing
secret is a **usage failure** (an unauthenticated probe would 401 and be recorded
as a capability failure — a false finding); a failed login is `BLOCKED`, never a
silent fall-through to unauthenticated observation. `--expected-sha` became
mandatory for the same reason: a live run that cannot say which image it is
grading should not start.

Stage B became multi-run, because enabling generic, cancelling a job, stopping
the Worker mid-acquisition and rolling the switch back are separate operator
transitions. Each case is its own reviewed command emitting a sanitized record;
`--stage B --aggregate` produces the verdict. A record is admitted only if its
harness id, schema version, case name, expected SHA and image object all match
and its payload passes a **strict** validator with no unknown keys — then every
field is re-judged by the pure evaluator. A hand-written `{"passed": true}`
cannot produce a PASS.

A structural test walks `lib/coverage.mjs` against both evaluators and fails if
any emitted check lacks a concrete, non-test producer, so the same incompleteness
cannot return when a check is added.

**2. `["ready"]` satisfied the lifecycle contract.** The old ordering predicate
accepted any ordered subsequence, which made "the poller only ever saw the final
state" indistinguishable from "the job passed through the ladder" — the very
thing the evidence exists to show.

All six states are now required, and the outcome is three-way: complete and
ordered is `PASS`, a backwards trace is `FAIL`, and an **incomplete** trace is
`BLOCKED` — an evidence gap, never proof. Observation was strengthened to meet
the contract rather than the contract weakened to fit observation: the poller
runs at 200 ms, and the trace is seeded from the `POST /api/download` response,
which is the only observation that can witness `queued` for a job that leaves the
queue before the first poll.

**3. The legitimate durable `formatId` was mistaken for a raw selector.** Phase
10C3 persists the application-owned preset in the `format_id` column on purpose;
forbidding it would have rejected every real durable row, under both the
snake_case column name and the camelCase projection.

`formatId` / `format_id` were removed from the forbidden list and replaced with
positive evidence: `durable.application-format-id` proves the durable value is a
`preset:*` rung **and** equals the preset the job was created with. The forbidden
list now names only fields that could carry the private upstream selection —
`source_format_id`, `rawFormatId`, `selector`, `format_selector`, `ytdlpFormat`,
`sourceUrl` and their variants — which have no column at all. The durable reader
projects only `job_id, status, format_id, extractor`; the `url` column is never
selected, because it holds the acceptance URL and, during the sentinel case, the
sentinel.

**4. Process proof accepted any Python process, and the sample schema was a
blacklist.** `process.ytdlp-present` merely looked for a Python descendant, and
`validateSampleShape` rejected a list of known-bad field names — which only
catches the leaks somebody already thought of.

`process.ytdlp-identified` now proves a specific PID: a descendant of the Worker,
with an approved runtime basename, **its own process-group leader**, in the media
namespace. Group leadership is the discriminator — `process-runner.server.ts`
spawns acquisition with `detached: true`, so the owned process necessarily leads
its group while an unrelated Python descendant inherits the Worker's — and it is
the property every containment and termination proof is expressed in terms of.
Zero or several candidates is a measurement failure, not a guess. Node
containment is anchored to that verified PID, and is `BLOCKED` without an anchor
rather than reported as contained.

The sample schema became a true allowlist — exactly `pid`, `ppid`, `pgid`,
`comm`, `netns`, with type validation and a `comm` that must be a bare basename.
`docker top -o pid,ppid,pgid,comm` is used precisely because it cannot return a
command line: `ps -ef` and `/proc/<pid>/cmdline` would each hand back the
acquisition argv, whose last element is the submitted media URL.

Also corrected while closing these: the sentinel is now minted and swept by the
real CLI code path rather than only specified, and console output crosses the
central redaction/scrub boundary structurally instead of relying on each call
site.

#### CORRECTION-02 — five acceptance-integrity gaps closed

**1. Four advertised Stage-B cases had no producer.** `byte-limit`, `shutdown`,
`safe-egress` and `fail-closed-runtime` were listed as case names and counted as
concrete producers, while the CLI dispatch implemented only four of the eight. A
description string is not an implementation.

`byte-limit`, `shutdown` and `safe-egress` are now real producers.
`fail-closed-runtime` is declared **non-live** — it cannot be run as a case
command, is refused at parse time with what it actually is, and its check is
optional in the evaluator so it can never satisfy a required assertion. One
registry (`CASE_PRODUCERS`) is now the single source of truth for the CLI, the
coverage map and the tests, so a name cannot be advertised without a callable
`run`.

The `byte-limit` producer **measures** the unknown-declared-length property
itself rather than accepting an operator boolean: a fixture that declares a
usable `Content-Length` would be caught by `--max-filesize`, and a pass from it
would be evidence for the wrong gate. The `shutdown` producer proves the job is
genuinely acquiring, prints a sanitized prompt, and waits for the operator's
separately authorized stop/restart — `systemctl stop` is not on the read-only
allowlist and is never called. The `safe-egress` producer is an adapter over the
accepted Phase-9 instrument, not a second firewall framework.

**2. Process evidence was not scoped to `downloading`, and lost observations.**
Sampling ran from job creation until the job settled, so `processing` samples fed
a check named "no FFmpeg during downloading" — and Worker FFmpeg is *legitimate*
during `processing` (`preset:mp3`, and `preset:audio` from a muxed source). A
correct deployment would have failed it. The sampler also kept one "best" sample
and discarded the rest, so a transient `ffmpeg` visible in one 250 ms sample was
simply not in the retained evidence.

The window now opens on the first observed `downloading` and closes permanently
on the first state after it, and **every** sample in it contributes: one
appearance of a forbidden or unknown executable, or one namespace mismatch,
fails; a Node solver appearing in one sample is EXERCISED and judged rather than
reported as never having run. Admission depends on when a sample was *taken*, not
when it landed — sampling is asynchronous, and judging by landing time discarded
every sample of a fast job.

**3. Unavailable measurements were converted into clean-looking values.** The R2
producer returned `objectExists: true` when the authenticated Worker job view
could not be read, on the grounds that the job was `ready`. The workDir probe
collapsed "could not measure" into "present". The post-cancellation sampler
returned `postSample: []`, and the direct-regression sampler
`sampledBasenames: []` — both of which *passed* their checks. The sentinel sweep
substituted `""` for an unreadable surface, turning "could not read the logs"
into "the sentinel is absent from the logs".

Each is now a measurement with three distinct outcomes: unavailable is BLOCKED,
measured-negative is FAIL, measured-positive is PASS. The sweep additionally
covers six surfaces each with a real observer — including a cloudflared journal
reader and a **genuine 404 error body** rather than a successful status response
relabelled as an error surface — and the final record is checked before writing:
if the scrubber had to act, the run is BLOCKED, because the scrubber is a
disclosure backstop and not evidence of clean handling.

**4. Local evidence artifacts were not tamper-evident, and the Stage-A image
binding could be null.** Strict schema validation is not provenance: a
hand-written record with the right field names was accepted, which violated the
rule that no arbitrary operator JSON assertion may create a PASS.

Every Stage A and case record is now sealed with an HMAC-SHA256 over a canonical
encoding of harness, schema version, run id, stage, case, expected SHA, image
ids, verdict and payload. Authenticity is verified **before** any field is read.
The key is a per-run, acceptance-only random value in a `0600` local file,
gitignored, never printed and never recorded — deliberately **not** any
application credential, so a leak of the harness's own state is not a production
incident. Stage A begins a run; Stage B joins it and refuses to mint one.
`loadStageA` now requires a complete, self-consistent binding: valid
`expectedSha`, `runningImageId` and `taggedImageId` matching each other and the
current deployment. A `runningImageId: null` record can no longer authorize
anything.

**5. Two live checks overstated what they observed.**
`analysis.routed-to-generic` claimed direct was observed falling through for the
generic URL. It was not — nothing at the application boundary can observe that,
and adding a surface that could would be the debug endpoint this design forbids.
It is now two honest checks: `analysis.generic-selected` and
`analysis.direct-still-selected`, with the direct-first router remaining a
**source-reviewed invariant** tied to the observations by the exact-image
binding.

`selector.constraints-satisfied` presented a container comparison as proof of the
private selector's internal constraints. Those are proven **offline** by
`verify-selector.py` against the pinned parser; the live check is renamed
`delivery.matches-advertised-preset` and claims only that. `vercel.byte-digest`
became `vercel.byte-integrity` and now states exactly which boundaries it
measured — durable `fileSize`, provider `contentLength`, delivered bytes and
their SHA-256 — without implying an independent digest of the Worker-produced
object, which at that time only the direct fixture case genuinely had.

> Superseded for the generic case by
> `PHASE-10D-STAGE-B-SUCCESS-BLOCKER-REMEDIATION-001-CORRECTION-01`: the
> controlled Stage-B fixture is generated locally and hashed before it is
> exposed, so the generic case now has an independent digest too. See
> [the generic fixture digest](#the-generic-fixture-digest-is-an-acceptance-input).

#### CORRECTION-03 — six acceptance-integrity defects closed

**1. The kill-switch case was impossible, and the state gate was not
fail-closed.** Every Stage B case was guarded by a single global requirement
that `YTDLP_ENABLED=true`, so `kill-switch` — whose entire purpose is to prove
generic becomes unusable when the operator turns it off — could never run. The
guard was also silent when the state could not be measured at all.

The required deployment state is now declared PER CASE: `enabled` for `success`,
`cancellation`, `byte-limit`, `shutdown`, `safe-egress` and `direct-regression`;
`disabled` for `kill-switch`, using the accepted grammar (absent or exactly
`"false"`). An UNMEASURED state blocks every case, because a case graded against
an unknown stage produces evidence nobody can interpret. The ordered sequence —
Stage A disabled, operator enables, enabled-state cases, operator disables,
kill-switch, operator restores the chosen final state, aggregate — is documented
rather than left implicit.

**2. Termination proved the wrong thing.** Cancellation and shutdown checked the
CURRENT Worker's descendant tree. A cancelled or restart-orphaned acquisition
process is re-parented away from the Worker, so an ancestry check sees a clean
tree while the process is still running — and after a restart the new Worker
never had those descendants at all. "The new Worker is clean" and "the old
acquisition group died" are different assertions.

Both cases now capture the exact owned yt-dlp PID/PGID while the job is in
durable `downloading` — established by the detached-spawn invariant, `pgid ===
pid` — and afterwards ask the HOST whether that group has any surviving members,
through one allowlisted `ps -eo pid=,ppid=,pgid=,comm=`. (`ps -ef` and `ps aux`
print the full command line, whose last element is the submitted media URL, so
the allowlist was tightened to that single invocation.) Survivors that could not
belong to an acquisition group are treated as PID/PGID reuse and reported
BLOCKED rather than guessed either way.

**3. Safe-egress attribution did not use the Phase-9 standard.** A request
failure plus `vf-egress-policy-verify == 0` proves the policy is intact; it
proves nothing about what stopped that particular connection. Phase 9 already
settled this: a connection that fails while the deny counter increments was
denied by the firewall, while one that fails with every counter flat was denied
by something else — most often a missing route.

The case now reads the actual nftables deny counter before and after, through
one read-only listing (`nsenter -t <netns pid> -n nft -j list chain inet
videofetch_egress output`), using the same rule-comment vocabulary
`deploy/acceptance/safe-egress/counter.py` already consumes. A flat counter can
never pass; an unreadable counter is BLOCKED. The case also proves the forbidden
destination was reached through the GENERIC path, because a submitted URL that
merely redirects to a private address is rejected by the control plane's own
SSRF guard long before generic is reached — such a case would "pass" while
proving only that the direct layer works.

The policy fingerprint is now a hash of the normalized chain JSON with counters
stripped. The previous fingerprint combined the policy unit's systemd
`InvocationID` and activation timestamp, which describe the unit's lifetime
rather than the rules: a rule changed by hand while the unit kept running would
have left both identical.

**4. The byte-limit case measured the wrong request.** It did `HEAD` on the
SUBMITTED URL. The property under test is the transfer semantics of the
progressive media GET yt-dlp selected from that page — so a page with no
`Content-Length` whose media resource declared one would have passed while being
caught by `--max-filesize`, which is precisely the gate this case exists to rule
out.

The harness cannot learn which media URL yt-dlp chose without breaching the
private-selector boundary, so the controlled fixture reports what it actually
served. The case fails if the actual media GET declared a usable length, fails if
the fixture analyzed as `direct`, and remains BLOCKED — `LIVE UNKNOWN-LENGTH
BYTE-GUARD CASE NOT PROVEN` — when the transfer semantics cannot be established.
Every generic-specific case (`success`, `cancellation`, `byte-limit`,
`shutdown`, `safe-egress`) now asserts `extractor === "yt-dlp"` rather than
assuming an operator-supplied "generic URL" caused generic execution.

**5. Only part of the evidence was authenticated.** The HMAC covered a named
subset, leaving `checks[]`, `runtime`, `services`, `delivery`, `process`, the
nested `binding` and every timestamp outside the seal — an editable
`checks[0].outcome` being the clearest example of what that misses. Enumerating
was also the wrong shape, since a field added later would silently fall outside.

The seal now covers the complete record minus only the authenticator itself, so
future fields are authenticated by default. The top-level identity and the
nested binding must additionally agree, and an existing run-key file is refused
on load if it is group- or world-readable.

**6. Final process evidence used the obsolete single-sample shape.** The
serializer still read `observation.value.sample`, which the multi-sample window
does not have, so the record emitted empty basenames and empty namespaces
regardless of what was observed. It now derives from the same aggregate the
evaluator judges, reporting sample counts, basenames seen, owned-PID
identification, Node exercise/containment and violation counts.

Relatedly, a sampling attempt that FAILED while the downloading window was open
now blocks the negative claim — it leaves a real unobserved interval. A sample
that straddles the window close is discarded and counted rather than blocking:
sampling is asynchronous, so the final in-flight snapshot straddles the close on
every healthy run, and treating that as a gap would block every run. The residual
limitation is reported in the evidence as `ambiguousSampleCount` rather than
hidden.

**Also reconciled, comment-only:** `src/worker/http/business-service.server.ts`
still asserted that runtime availability plus operator enablement does not mean a
user URL can reach yt-dlp "because no such path exists". That ceased to be true
in Phase 10C3. The comment now states that runtime availability and operator
enablement are distinct and both necessary, while reachability is supplied by the
reviewed application router and execution path. No diagnostics behaviour changed.

#### CORRECTION-04 — four remaining acceptance-integrity gaps closed

**1. Final aggregation still graded the CURRENT deployment as if generic had to
be enabled.** CORRECTION-03 documented the multi-state sequence but left the
aggregate reading `capability.generic-usable` and `config.ytdlp-enabled` from
the deployment as it stood at aggregation time. That contradicted the sequence
in both directions: the sequence *ends* with the operator restoring the disabled
state and running `kill-switch`, so a correctly executed acceptance would have
failed at the last step — and the same check could be satisfied by enabling
generic in the minute before aggregating, a state with no connection to when any
evidence was captured.

Every case record now carries a `featureState` the harness MEASURED while that
case ran — the deployment's own `YTDLP_ENABLED` spelling and the application's
own `/api/sites` answer — sealed with the record and therefore uneditable. A
`success` artifact recording the disabled state, or a `kill-switch` artifact
recording the enabled state, is rejected outright. The aggregate reads each
state-dependent claim from the artifact that observed it, adds
`killswitch.disabled-state-proven` for the disabled half, and RECORDS the state
at aggregation time under `deployment.final-state-recorded` without grading it.

The terminal-state policy is explicit rather than implied: **either** state
aggregates successfully, `disabled` is the preferred Phase-10D outcome (this
runbook keeps Production `YTDLP_ENABLED` unset, and Phase 10E owns final product
enablement), and an unmeasurable final state is BLOCKED.

**2. Byte-limit fixture evidence was not bound to the case, and never showed the
threshold was crossed.** The probe asked the fixture "did you serve a media
request?" with no way to tell which one — a static endpoint answering
`{"actualMediaRequestObserved": true}` satisfied it, and so did evidence left
over from an earlier run. Separately, `TOO_LARGE` alone says a job failed; it
does not say the application byte threshold was reached, so a fixture serving
less than the limit would have produced a PASS while describing a bug.

Each run now mints a 128-bit correlation id (test data, not a credential),
submits it as `vf_case` on the fixture URL, and requests the fixture's evidence
for exactly that id; a foreign id, a missing association, or a media-request
count other than one is BLOCKED. The case also measures the EFFECTIVE deployed
limit — the single non-secret `MAX_FILE_SIZE` variable read through
`docker inspect` and parsed with the runtime's own grammar, defaulting to 500
MiB — and requires `bytesServed > effectiveMaxFileSizeBytes`. Inferring the
limit from source would be wrong wherever a deployment overrides it.

**3. Any nftables comment could be named as the deny counter.**
`--egress-deny-class` took a free-form string, so `public-http` (an ACCEPT rule
whose counter moves on every ordinary media fetch) or `established` (which moves
on essentially every response) would have attributed a denial to a counter that
had nothing to do with one. The list also named three classes that do not exist
in the deployed ruleset — `deny-v4-mapped`, `deny-multicast`,
`deny-link-local` — whose destinations are elements inside `@forbidden_v4` and
`@forbidden_v6` and increment `deny-v4`/`deny-v6`.

The enum is now exactly the deployed policy's deny rules — `deny-v4`, `deny-v6`,
`deny-v4-broadcast` — parsed at argument-parse time, before any live operation.
Every accept rule, the catch-all `fallthrough-drop` counter, and any unknown
value are usage errors. The fixture family determines which class is expected;
counter-delta, request-failure, verifier and fingerprint requirements are
unchanged.

**4. Malformed host process rows disappeared from termination evidence.** The
parser skipped any non-empty line it could not interpret. The termination proof
is a NEGATIVE one whose evidence is the ABSENCE of matching rows, so a single
unreadable line — precisely where a leaked process's unexpected name would
appear — turned one real survivor into `[]` and therefore into a PASS.

Any non-empty line that is not exactly four fields, three numeric ids and a
plain executable basename now makes the WHOLE listing unmeasured, and the
termination check lands BLOCKED. The refusal names the line number and the
defect, never its content — a malformed line is exactly the case where the
content might not be a `comm`. Blank lines are still skipped.

**Also hardened (two smaller consistency fixes):** the run-key permission check
now applies on EVERY path that touches the file, so Stage A can no longer
silently resume an already group- or world-readable key; and a permission
measurement that fails for any reason other than the file being absent fails
closed, because "we could not read the mode" is not "the mode is fine". The
stale comment in `download-window.mjs` claiming a straddling sample makes the
window unusable was reworded to match the implemented discard-and-count policy.
The accepted CORRECTION-03 ambiguity policy and monotonic clock are unchanged.

#### CORRECTION-05 — six acceptance-integrity gaps closed

**1. The observer retrieved every Worker environment VALUE before discarding the
unwanted ones.** `environmentNames`, `ytdlpEnabledRaw` and `effectiveMaxFileSize`
all rendered `{{range .Config.Env}}{{println .}}{{end}}`, which emits the
complete `NAME=value` environment — `WORKER_CONTROL_SECRET` included — and then
split the values off in JavaScript. For a harness whose subject holds secrets
that is the wrong order of operations: the value crossed into the harness
process, lived in a Node string and in a child process's stdout buffer, and was
discarded only afterwards. Fetched-then-sanitized is not never-fetched.

Environment observation is now three fixed probes, each answering one question:
names only (no `=`, no value, no length, no hash), `YTDLP_ENABLED` alone, and
`MAX_FILE_SIZE` alone — the two non-secret deployment variables the numeric and
grammatical assertions genuinely need. Each probe's source is a compile-time
constant matched whole by the `docker exec` allowlist, so the caller cannot
redirect a read to a different variable, and no general Python execution
capability exists. `docker inspect` is additionally restricted to three named
templates (`{{.Image}}`, `{{.HostConfig.NetworkMode}}`, `{{.State.Pid}}`), which
makes retrieving the environment that way unrepresentable rather than unused.

**2. A case could be sealed against the pre-restart image.** The record bound to
the image measured BEFORE the producer ran. `shutdown` exists to span an operator
restart, and systemd starts `videofetch-worker:latest` — so a restart is an
image-resolution event, and a record could combine pre-restart and post-restart
evidence under an id that only ever described the first half.

Every Stage B case now resolves the authorized SHA-tagged image before the
producer, requires the running image to BE that object, resolves it again after,
and requires exact equality before anything is sealed. An image that changed, or
that could not be re-measured, is BLOCKED with no record written. Container
identity is deliberately not the binding: a restart legitimately recreates the
container from the same image, and the PID is expected to change.

**3. Shutdown accepted any non-empty recovered status.** The predicate was
`typeof recoveredStatus === "string" && length > 0`, under which `ready`,
`cancelled`, and a job still sitting in `downloading` all passed a check named
`job-recovered`. The Worker's policy is deterministic: `recover()` in
`src/worker/state/sqlite-job-store.server.ts` moves every job left in
`analyzing`, `downloading`, `processing` or `uploading` to exactly `failed` /
`PROCESSING_FAILED` / `Worker restarted before the job completed.`

Acceptance now asserts that result. The safe message is asserted rather than
skipped as brittle, because it is a literal in the Worker's own SQL and is the
only field separating "the restart path recovered this job" from "the job failed
on its own and was classified PROCESSING_FAILED" — which every internal
acquisition failure is. It is read through the browser projection `error`, which
`src/web/jobs/public-job.ts` documents as where `safeErrorMessage` surfaces.
Recovery is polled within a bounded window rather than read once, because the
restart is detected the instant the new container's PID appears — before the
Worker has opened its database, run `recover()`, or begun answering HTTP. The
PGID-termination proof remains an independent requirement; neither substitutes
for the other.

**4. Direct-regression sampling errors could be erased by a later success.** The
producer held a single nullable `samplingFailure` that the next successful sample
overwrote with nothing, so a run that lost an observation interval looked
identical to one that never did — while the check it fed claims that no yt-dlp
process appeared across the whole run. Failed attempts are now accumulated, and
one is enough to BLOCK both direct sampling checks regardless of how many clean
samples surround it. This is the rule the generic downloading window already
applied. A yt-dlp process actually observed remains a FAIL, not a BLOCKED.

**5. The host `comm` parser was stricter than procps.** It split on whitespace
and demanded exactly four tokens, but procps permits a `comm` containing spaces
— it derives from the executable name. One unrelated host process with such a
name made the entire listing unmeasurable and every termination check BLOCKED,
for a reason with nothing to do with the captured group: a fail-closed rule
misapplied, turning an irrelevant oddity into an unanswerable question.

The three numeric ids are now parsed structurally and the remainder taken as the
single `comm` field it is by the format's own definition. The fail-closed part is
the numeric prefix — a line whose ids cannot be read might belong to the captured
group — while an unusual `comm` keeps its row under the fixed token
`<unclassified>` rather than being dropped or copied verbatim. An unclassifiable
survivor inside the captured group is reported as ambiguous and BLOCKS; it can
never become an empty survivor set. The `ps` invocation, and its absence of any
argv column, is unchanged.

**6. A present-but-malformed run-key file was silently overwritten.**
`loadOrCreateRun` fell through to "mint a fresh run" on unreadable content or
malformed JSON, which replaced the file — destroying the only key that could
verify the artifacts already sealed under it, and doing so silently at the exact
moment something was already wrong. `ENOENT` is now the only condition that mints
a run; a file that exists is never replaced, and unreadable content, malformed
JSON or an invalid structure each BLOCK. A damaged file is an error rather than a
`null`, because `null` means "no run has been started" and would send the
operator to re-run Stage A over the very file that needed attention.

#### CORRECTION-06 — four residual acceptance-integrity gaps closed

**1. An observation gap could erase a positive finding.** The direct regression
routed two independent questions — *was the run continuously observable?* and
*did any observed sample contain yt-dlp?* — through a single gate, so one failed
sampling attempt downgraded a positively observed yt-dlp process from FAIL to
BLOCKED. That is the strongest evidence the case can produce, turned into
uncertainty because some other interval was uncertain.

The two are now graded separately. Coverage is BLOCKED whenever a sampling
attempt failed; the finding is FAIL whenever an approved yt-dlp runtime basename
appears in a SUCCESSFUL sample, gap or no gap. FAIL already outranks BLOCKED in
the summary, so a finding alongside a gap fails the run — the honest reading:
something bad happened and we could not see all of it. A finding is never
inferred from an error message, because a failed attempt observed nothing.

**2. `docker top` was neither structurally bounded nor fail-closed.** The
allowlist checked `argv[0] === "top"` alone, so `docker top <c> -o args`,
`-o pid,args`, `-o command` and a bare `docker top <c>` (whose default format
includes CMD) all passed the boundary the architecture claims makes command
lines structurally unavailable. The allowlist now admits exactly
`docker top <container> -o pid,ppid,pgid,comm`, with the container name checked
against Docker's own name grammar; every argv-bearing form is refused before a
process is spawned.

The parser also did `continue` on a short row and on a non-numeric id. The
downloading window's assertions are NEGATIVE and their evidence is the absence
of matching rows, so one unreadable line left the remaining rows looking clean
and the window PASSING — and the row most likely to be unusual is exactly the
one those checks exist to catch. An unreadable numeric prefix now makes the whole
SAMPLE unmeasured, which the collector records as a sampler error and the window
gap rule turns into BLOCKED. A valid row with an unusual `comm` keeps its row
under the fixed token `<unclassified>`, which is not an approved acquisition
executable and therefore FAILS `process.no-unknown-descendants` rather than
vanishing. The header is validated rather than skipped, because blindly dropping
the first line loses a real process row when the header is absent; the expected
`PID PPID PGID COMMAND` was verified against the pinned image on this
Docker/procps combination. The host-level PGID parser stays a separate
implementation: both are fail-closed, but they read different commands with
different output contracts.

**3. Cases proved image continuity but not feature-state continuity.** The
deployment state was measured once, before the producer. `shutdown` exists to
span an operator restart, so the same authorized image could come back with
`YTDLP_ENABLED=false` — restart recovery succeeding, image continuity holding —
and the record would still seal `featureState: enabled`, combining two
deployment states while claiming one.

Every executable Stage B case now measures the feature state on both sides of
the producer and refuses to seal unless the case's required configuration state
held and the capability report did not move. `featureContinuity` is sealed with
the record, and `validateCaseRecord` recomputes it rather than trusting its own
boolean; the canonical `featureState` must agree with the continuity it claims.

A particular capability VALUE is deliberately not gated. For `kill-switch`,
`/api/sites` still reporting `ytdlp: true` while the configuration is disabled is
not a precondition failure — it is the most important finding that case can
produce, and refusing to run would convert "the kill switch does not work" into
"we did not look". The evaluator grades that conjunction from the same sealed
evidence, as a FAIL.

**4. A malformed `runId` was still accepted.** The run-key admission test was
`typeof runId === "string"`, so a file carrying `""`, `"abc"`, or uppercase hex
passed with an otherwise valid key. `runId` is inside the authenticated material
and is compared across artifacts to prove they belong to one acceptance run, so
an identity the harness could never have generated is not a run identity. Both
fields are now matched against the exact grammar `loadOrCreateRun` produces —
16 and 64 lowercase hex characters. Every invalid shape BLOCKS on both entry
points and leaves the existing file untouched; ENOENT remains the only condition
that mints a run.

#### CORRECTION-07 — five residual evidence-boundary gaps closed

The governing rule for all five: **never transform raw evidence into a more
favourable identity before deciding whether that raw evidence was valid.**

**1. Run identity was admitted by coercion.** Admission tested
`RUN_ID_PATTERN.test(String(parsed.runId))`, so the value was transformed into a
more admissible shape and the transformed shape was then judged. A JSON NUMBER
escapes that test — `String(1234567890123456)` matches `/^[0-9a-f]{16}$/`
exactly — and it would have been admitted, carried into `verifyRecord`, and
compared against a string, making every artifact of the run unverifiable for a
reason nothing reports. Both fields now require `typeof === "string"` before the
grammar is applied. `loadOrCreateRun` mints `randomBytes(…).toString("hex")`, so
requiring the type is requiring what the harness actually produces. Every invalid
shape BLOCKS on both entry points and leaves the existing file untouched.

**2. `comm` was normalized before it was validated.** The `docker top` parser
computed `basenameOf(raw)` and validated THAT, so `suspicious/python3` became
`python3` — an APPROVED yt-dlp runtime shape. An executable the harness had never
approved acquired the identity of one it had: it stopped being an unknown
descendant, became a candidate for `establishYtdlpPid`, and could be graded as
the owned acquisition process. The check that exists to catch an out-of-band
executable was the check that gave it cover.

The RAW field now decides. A raw `comm` that is already a plain basename is
lowercased and kept; anything else keeps its row and loses its name to
`<unclassified>`, which is not on the approved list and therefore FAILS
`process.no-unknown-descendants`. Paths are not stripped, unusual names are not
trimmed into approved ones, and no row is ever dropped. The host-level PGID
parser already validated its raw field and is unchanged.

**3. Favourable stdout could come from a failed command.** Several observers
consumed a command's buffer without checking its exit status, so a well-formed
value beside a non-zero exit became a measurement. That matters because the
harness's assertions are mostly NEGATIVE: a `docker top` that fails while
emitting a syntactically perfect listing looks exactly like a clean one, a
`workDir` probe printing `False` beside a failure fabricates the most favourable
answer it could give, and a stale `docker inspect` PID sends every containment
proof to the wrong process tree.

Successful completion is now required before stdout may support a measurement
claim, across `docker top`, the four container `docker inspect` templates,
`readlink /proc/<pid>/ns/net`, the Python/Node/EJS version probes, the `workDir`
probe and the media-namespace holder PID. Two commands are STATUS-AS-DATA and
are deliberately unchanged: `systemctl is-active` exits non-zero BECAUSE the unit
is inactive, and `vf-egress-policy-verify`'s exit code IS the verdict. Turning
either into BLOCKED would convert a finding into a refusal.

**4. Evidence was not bound to a container epoch.** Image identity answers which
reviewed image; feature state answers which configuration. Neither answers which
RUNNING INSTANCE produced the evidence — and the unit is `docker run --rm` behind
an `ExecStartPre=-docker rm -f`, so a restart is a container RECREATION from the
same image with the same environment file. Two endpoint measurements agreeing on
image and feature state are fully consistent with an unnoticed restart between
them, and a case whose acquisition window spanned one is two half-observations of
two runtimes reported as one.

`docker inspect --format {{.Id}}` is added to the allowlist — a non-secret
content-addressed object name — and every case now seals a `containerEpoch`.
Ordinary cases require one instance start to finish. `shutdown` pins its one
intentional transition end to end: the instance the case began on must be the
one the restart watcher saw go away, the new instance must genuinely differ, and
the instance current at sealing must be that same new one, so a SECOND
recreation cannot pass as the first. The image, feature state and instance are
read as one BRACKETED snapshot on each side — instance first and last, and they
must match — so the post-case properties cannot describe a container the watcher
never saw. `validateCaseRecord` recomputes the epoch and requires it to agree
with the case's own restart evidence.

The image binding is NOT replaced: it remains what ties evidence to reviewed
code. The epoch only bounds the interval that evidence describes, and the
documented claim says exactly that rather than asserting continuous observation
of every instant.

**5. The run key was created non-atomically.** `stat` → ENOENT → `writeFile` is a
check followed by an unguarded write, and everything CORRECTION-05 established
about never replacing an existing run key lived in the gap between them: two
Stage A invocations both see ENOENT, both write, and the second destroys the key
the first has already begun sealing artifacts with. Creation now uses
`flag: "wx"`. Losing the race is BLOCKED — not "load the winner instead", since
the winner's `runId` identifies a run this invocation did not begin and whose
Stage A binding it has not verified — and the winner's file is neither
overwritten nor `chmod`ed.

Separately, the unused `sampleWhile` helper was REMOVED. It swallowed individual
sampling failures and returned the richest successful sample whenever any had
succeeded — the exact gap policy removed everywhere else. No live path called it;
leaving it exported would only have let a future caller reintroduce the defect by
reaching for the obvious name.

CORRECTION-06's positive-finding precedence, exact `docker top` argv boundary,
header validation, fail-closed row handling, feature continuity and the
kill-switch value-not-gate rule are unchanged.

#### CORRECTION-08 — two final artifact-integrity defects closed

**1. The evidence schema identifier was stale.** It still read
`10c4-correction-03`, which was no longer truthful: the acceptance contract has
changed materially since, even where a record's JSON shape has not.

A valid HMAC proves only that an artifact has not changed since somebody holding
the run key produced it. It says nothing about WHICH revision of the harness's
observation semantics produced the contents it authenticates, and only the
schema version can.

That gap mattered specifically for Stage A. Stage B case records are already
refused structurally when a required field is absent, so an older case artifact
cannot pass today's validator. Stage A's record shape has not changed since
CORRECTION-03, so an artifact produced by a much weaker harness revision could
carry the same runId, the same key, the same source SHA, the same image binding
and a PASS verdict — and therefore satisfy `loadStageA()` and AUTHORIZE CURRENT
STAGE B. What it actually attested was far less: narrow secret-safe environment
observation, non-zero exits no longer accepted as measurements, fail-closed
process parsing, state/feature/image/container-epoch continuity, strict run
identity and atomic key creation all postdate it.

The schema is now `10c4-correction-08`, one constant governing Stage A, case
records and the aggregate so they cannot drift into describing different
contracts. `schemaVersion` identifies the acceptance PRODUCER CONTRACT, not
merely the set of JSON keys, and must be bumped whenever an observer or
evaluator change could make an old artifact mean something WEAKER under the same
shape. No live artifact compatibility is broken: Phase 10D has not run.

**2. Restart endpoints were assembled rather than observed.** The watcher read
the container instance and the PID separately and polled the PID for the
transition. Both halves were wrong.

Polling the PID produced FALSE NEGATIVES: PIDs are not unique across container
objects, so a recreated Worker whose main process received the same pid was
invisible — the watcher timed out and reported that no restart occurred while
one plainly had. That matters because the unit is `docker run --rm` behind an
`ExecStartPre=-docker rm -f`, so the container object is what a restart actually
changes.

Reading the instance around the PID rather than with it produced INCOHERENT
ENDPOINTS: a transition recorded as A -> C could be assembled from an A instance
read that preceded a PID from B and a later PID change that preceded a C
instance read. None of those three observations was of the same runtime, and the
record would claim "container A had PID X" for a pairing that never existed.

The container instance is now the polling authority, and each endpoint is a
coherent bracketed observation — instance, PID, instance again, all agreeing on
the instance. An instance that moves inside the bracket makes the observation
AMBIGUOUS, retried a bounded number of times, with exhaustion a measurement
failure rather than a pairing accepted on the last attempt. The PID remains in
evidence as auxiliary diagnostic data bound to the instance it was read from.

The claim language is bounded accordingly: the watcher observed the transition
from the recorded old container epoch to the recorded new one, and the case's
outer bracketed snapshots add that the new epoch remained current through
sealing. Polling is not claimed to prove that no transient intermediate
container existed between two polls; an additional recreation that IS observed
still BLOCKS.

The CORRECTION-07 epoch architecture is unchanged: `containerEpoch`,
`continuous` mode for ordinary cases, `one-restart` for `shutdown`, the pre/post
bracketed deployment snapshots, image identity as code provenance, feature
continuity, and container identity as runtime-epoch evidence only.

#### CORRECTION-09 — a positively observed restart epoch is no longer erased

CORRECTION-08 made the container instance the restart authority and required
each endpoint to be a coherent observation. One case remained wrong.

When the polling loop SUCCESSFULLY MEASURED a different instance and the
coherent endpoint then settled on a THIRD instance, the watcher recorded the
transition as old -> endpoint and discarded the instance it had just measured.
That is not a gap in observation; it is the deletion of one. The harness did not
merely fail to see an intermediate epoch — it saw one, and then reported a
transition that skipped it.

The two situations look alike and are not:

  AN UNOBSERVED INTERVAL — the container was unavailable, nothing was measured
  during the gap, and one coherent endpoint followed. Recording that transition
  discards no observation, so it remains usable, with the same bounded claim
  CORRECTION-08 established: polling cannot exclude epochs it never saw.

  A POSITIVELY OBSERVED INTERMEDIATE — a probe successfully measured one
  instance and the endpoint settled on another. Two distinct post-transition
  epochs were measured, so no single transition can be attributed to the
  restart.

The poll's sighting is now retained as `detectedInstanceId`, and the coherent
endpoint must equal it. If it does not, the case BLOCKS with "AN ADDITIONAL
WORKER RECREATION WAS OBSERVED WHILE ESTABLISHING THE RESTART ENDPOINT" and no
record is written. An endpoint-bracket retry does not change that: a later,
cleaner observation never overwrites an earlier positive one. The finding names
neither container id, because that two epochs were observed is the whole finding.

One probe establishes that a different container object exists but cannot bind a
PID to it, so the coherent bracket still runs — the accepted endpoint is the
instance the poll saw, carrying the PID that observation established. A PID from
one instance is never attached to another.

This introduces no stronger claim about polling. It only preserves what polling
actually observed. The schema identifier stays `10c4-correction-08`: the change
makes the watcher STRICTER, so no artifact becomes acceptable more weakly, and
the record semantics are unchanged.

Everything CORRECTION-08 established is preserved: the producer-contract schema
and its rejection of stale Stage-A and case artifacts, the container instance as
restart authority, the PID as auxiliary evidence, the instance -> PID -> instance
endpoint bracket with bounded retries, PID reuse being unable to hide a
recreation, the outer bracketed deployment snapshots, and the absence of any
continuous-observation claim.

#### PHASE-10D-BLOCKER-REMEDIATION-01 — the durable-state observer could not address Production

Phase 10D's live preflight found that the acceptance harness's durable observer
named three things and was wrong about all three:

```
database   videofetch.db   ->  worker.sqlite   (WORKER_DATABASE_FILENAME,
                                                 state-directory.server.ts)
table      jobs            ->  worker_jobs     (CREATE TABLE worker_jobs,
                                                 migrations.server.ts)
access     `sqlite3` CLI   ->  node:sqlite     (not installed on the Lima VM)
```

Nothing about this was subtle in effect: `durable.extractor-is-ytdlp`,
`durable.application-format-id`, `durable.no-raw-selector-fields` and the
sentinel sweep's `durable-row` surface could only ever have reported `BLOCKED`,
against any deployment, for a reason describing the instrument rather than the
system under test. That inverts what `BLOCKED` is supposed to mean — *we could
not measure this deployment*, not *this tool has never been able to measure
one* — and it is the precise failure mode the harness's own fail-closed design
exists to make visible rather than silent.

The correction is to the OBSERVER, not to Production. The Worker's contract is
authoritative; a measuring instrument that disagrees with it is the thing that
is wrong.

- the reader uses `node:sqlite` — the Worker's own driver — opened explicitly
  with `readOnly: true`, so no external executable is required and a missing
  database cannot be created by the act of looking for it;
- the projection is unchanged (`job_id, status, format_id, extractor`), and
  `url` is still never selected — a projection, not a post-filter, because the
  column carries the acceptance URL and, during the sentinel case, the sentinel;
- the job id is now a BOUND parameter rather than interpolated into SQL;
- `sqlite3` is REMOVED from the read-only allowlist rather than left dormant;
- the `node:sqlite` import is dynamic, so an older Node runtime costs one
  unmeasured observation instead of making the whole harness unloadable;
- the filename and table are restated in the acceptance layer (it is standalone
  `.mjs` on the VM host and cannot import the Worker's TypeScript constants) and
  cross-checked by the test suite against the sources that define them.

**Evidence schema bumped to `10d-remediation-01`.** The producer contract
changed materially: "durable state was measured" now comes from a producer that
can address the deployment at all. No live artifact is invalidated — Phase 10D
has still not produced one.

**CORRECTION-01 — the read moved INSIDE the Worker container.** The first draft
of this remediation read the database from the host with `node:sqlite`. That
removed the `sqlite3` dependency and introduced two worse ones: the Lima host
runs Node v18.19.1, which has no `node:sqlite` at all, and `/var/lib/videofetch`
is `0700` owned by uid 1000, so the host would also have needed filesystem
privilege. Trading one unmet host prerequisite for another is not remediation —
a tool that needs the deployment changed before it can measure it has not
measured it.

The runtime that can already do this ships with the deployment: the reviewed
Worker image carries `/usr/local/bin/node` v22.23.2, whose `node:sqlite` needs
no flag, and the container already has the durable volume mounted under the
Worker's own uid. The observer therefore spawns exactly one allowlisted probe:

```
docker exec videofetch-worker /usr/local/bin/node -e <fixed probe> <32-hex job id>
```

The probe source is a compile-time constant matched WHOLE by the allowlist, so
`docker exec ... node -e` is one fixed question rather than a general execution
capability. A different script, interpreter, database, table, column list or
argument count is refused before a process is spawned. The probe catches its own
failures and answers with a closed, size-bounded JSON response — `row`, `absent`
or one of three named error classes — so no raw SQLite text, stack, path, SQL or
argv crosses the boundary.

**The Phase-10D host now needs nothing new**: no `node:sqlite`, no `sqlite3`, no
database permission, no `sudo`, and no Node newer than the VM's v18.19.1. The
harness still loads and still refuses a live run there, verified on the VM.

**An absent durable row is a FAIL, not a BLOCKED.** A query that ran and proved
the row is not there is a MEASUREMENT, and the durable ladder is the Worker's
own record of a job the harness watched reach `ready`. Row presence is graded on
its own by the new `durable.row-present` check; the three content checks are
claims about a row, so when the row is provably absent they report that there is
nothing to judge rather than each restating the same finding. `FAIL` outranks
`BLOCKED`, so the case verdict is `FAIL`.

**Still recorded, still not fixed here.** `/var/lib/videofetch` remains `0700`
and is deliberately unchanged; the acceptance operator no longer needs to
traverse it.

**No Production mutation.** No deployment, image retag, `worker.env` edit,
systemd, network-policy, DNS, Cloudflare, R2 or Vercel change was made, and
`YTDLP_ENABLED` remains absent.

#### What Phase 10D is authorized to do

Nothing yet. Only after this harness has been **independently reviewed and
merged** may Phase 10D be authorized to touch the Lima VM, build and deploy the
exact reviewed image, or set `YTDLP_ENABLED=true`.

> *Historical — superseded. Phase 10D was subsequently authorized, executed and
> accepted; see §11h.*

### 4j. Clear-HLS v1 — DEPLOYED / PRODUCTION ACCEPTED (HLS-10, 2026-09-26)

*Recorded 2026-09-26 by `HLS-PRE-HLS10-DOCS-STATE-RECONCILIATION-001`, and updated
later that day by `HLS-10-PRODUCTION-ACCEPTANCE-DOCS-CLOSURE-001` after HLS-10
closed. Both are documentation only; neither re-measured anything. Source facts
are GitHub-verifiable. Image, candidate, runtime and Production-acceptance facts
are accepted operator-measured evidence. Their files are held on the
execution-plane VM, outside this repository, and they are not GitHub CI (this
repository has no CI). The HLS-8, HLS-9B, package-drift and credential-absence
records below are unchanged history; the pre-promotion statements in them were
true when recorded.*

*Current-state note, added 2026-09-27 by
`SOURCE-FILESIZE-ESTIMATE-DRIFT-001-DOCS-CLOSURE-001`: `sha256:e5b1144c…` is no
longer `videofetch-worker:latest`. `SOURCE-FILESIZE-ESTIMATE-DRIFT-001` promoted
`sha256:0a6e66b0…` (source `f9a8109b…`) on 2026-09-27, and `sha256:e5b1144c…` is
now the immediate Worker rollback (§9, §11h). The new image carries the same
clear-HLS source. `src/worker/hls` is identical between `f0b47bd5…` and
`f9a8109b…` (*repository-verifiable*), and the new candidate's SPLIT-07 `-03`
qualification included the clear-HLS child as a mandatory gate, which passed
146/146 (*operator-measured*). Clear HLS was neither reimplemented nor
independently re-accepted on a real HLS source; HLS-10 below remains its
Production acceptance.*

*Current-state note, added 2026-09-27 by
`GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001-DOCS-CLOSURE-001` and updated
later that day by `DIRECT-PRESET-FILESIZE-PROVENANCE-001-DOCS-CLOSURE-001`. It
supersedes the rollback statement of the note above. Later on 2026-09-27,
`GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001` promoted `sha256:fd7cdbc9…`
(source `8f087639…`), and then `DIRECT-PRESET-FILESIZE-PROVENANCE-001` promoted
`sha256:629ec04b…` (source `083cbfcc…`). `sha256:fd7cdbc9…` is now the
immediate Worker rollback; `sha256:0a6e66b0…` and `sha256:e5b1144c…` are deeper
ones (§9, §11h). The current image carries the same clear-HLS source:
`src/worker/hls` is identical between `f0b47bd5…` and `083cbfcc…`
(*repository-verifiable*), and its candidate's SPLIT-07 `-03` qualification
passed the mandatory clear-HLS child 146/146 (*operator-measured*). Neither
later runtime change alters clear-HLS behaviour for analyzer-produced input.
The own-property ownership predicate in `src/worker/execution/format-plan.ts`
leaves analyzer-produced ownership decisions unchanged, and the direct
preset-size rule in `src/services/extractors/direct.server.ts` applies to
direct-media analysis only. Clear HLS was not reimplemented. HLS-10 below still remains clear HLS's
Production acceptance.*

*Current-state note, added 2026-09-28 by
`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001-PRODUCTION-DOCS-CLOSURE-001`. It
supersedes the rollback statements of the notes above. On 2026-09-28
`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001` promoted `sha256:6ececc01…` (source
`53bb32b6…`). `sha256:629ec04b…` is now the immediate Worker rollback;
`sha256:fd7cdbc9…`, `sha256:0a6e66b0…` and `sha256:e5b1144c…` are deeper ones
(§9, §11h). The current image carries the same clear-HLS source:
`src/worker/hls` is identical between `f0b47bd5…` and `53bb32b6…`
(*repository-verifiable*), and its candidate's SPLIT-07 `-03` qualification
passed the mandatory clear-HLS child 146/146 (*operator-measured*). Its only
runtime change reads yt-dlp's two size fields as byte counts only when they
are positive integers, and the clear-HLS size gate uses that same reading: an
integer size behaves exactly as before, a fractional declared size can no
longer hide an over-limit integer approximation, and a fractional value past
the ceiling is size-unknown rather than a refusal. HLS-3 still enforces actual
bytes. Clear HLS was not reimplemented, and HLS-10 below still remains its
Production acceptance.*

*Current-state note, added 2026-09-30 by
`POST-PR101-103-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`. It supersedes
the rollback statements of the notes above. On 2026-09-30
`PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001` promoted `sha256:db11b5ba…`
(source `0f8bff3a…`). `sha256:6ececc01…` is now the immediate Worker rollback;
`sha256:629ec04b…`, `sha256:fd7cdbc9…`, `sha256:0a6e66b0…` and
`sha256:e5b1144c…` are deeper ones (§9, §11h). The current image carries the
same clear-HLS runtime source: every non-test file of `src/worker/hls` is
identical between `f0b47bd5…` and `0f8bff3a…`, and only three of its test files
changed, where PR #102 restated the protocol assertion for the one shared
vocabulary (*repository-verifiable*). Its candidate's SPLIT-07 `-05`
qualification passed the mandatory clear-HLS child (`hls09-release-image-full-path-02`)
146/146 (*operator-measured*). PR #102 admits `http_dash_segments` to yt-dlp's
vocabulary and still no HLS spelling; PR #101 changes only how a failure is
classified and labelled. Clear HLS was not reimplemented, and HLS-10 below
still remains its Production acceptance.*

*Current-state note, added 2026-10-01 by
`HLS-V2-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001` and updated 2026-10-02
by `SPLIT-TIMESTAMP-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001` and
2026-10-03 by `HLS-SEPARATE-AUDIO-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`.
It supersedes the rollback statements of the notes above. On 2026-10-01
`HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002` promoted `sha256:99ddf3d8…`
(source `88f26318…`), on 2026-10-02
`SPLIT-MERGE-TIMESTAMP-PRODUCTION-PROMOTION-REACCEPTANCE-001` promoted
`sha256:2efb85da…` (source `8ab70200…`), which leaves `src/worker/hls` and the
untimed clear-HLS probe unchanged and whose `-07` qualification passed this
clear-HLS child (146/146) again (§4n), and on 2026-10-03
`HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001` promoted
`sha256:262f5633…` (source `34c9567a…`). That image adds the separate-audio
family to `src/worker/hls` beside this path (§4o); its `-09` qualification
passed this clear-HLS child (146/146) again, and in Production the HLS-10
source re-delivered byte-identical output at `preset:144`.
`sha256:2efb85da…` is now the immediate Worker rollback; `sha256:99ddf3d8…`,
`sha256:db11b5ba…`, `sha256:6ececc01…`, `sha256:629ec04b…`,
`sha256:fd7cdbc9…`, `sha256:0a6e66b0…` and `sha256:e5b1144c…` are deeper ones
(§9, §11h). Unlike every earlier
successor, the HLS-v2 image changed the clear-HLS runtime source: PR #105 adds the
v2 muxed-fMP4 family beside this MPEG-TS path (§4m). The MPEG-TS path keeps its
requests, file names, bounds and processing; the one grammar difference is that
an MPEG-TS playlist carrying the exact no-value `EXT-X-INDEPENDENT-SEGMENTS` is
now admitted (v1 refused it as an unknown tag) into the unchanged `mpegts`
model (*repository-verifiable*). Its candidate's SPLIT-07 `-06` qualification
passed the clear-HLS child (`hls09-release-image-full-path-02`) 146/146 and
HLS-11's 1080p MPEG-TS control (*operator-measured*), and in Production the
HLS-10 source re-delivered byte-identical output at `preset:144` (§4m). HLS-10
below remains clear-HLS v1's Production acceptance.*

*This section describes the DEPLOYED clear-HLS **v1** subset (MPEG-TS). The
clear-HLS **v2** subset — muxed fMP4 — has been deployed and Production accepted
since 2026-10-01; see §4m.*

Three separate states apply, and clear HLS has now reached all three:

| State | Clear-HLS v1 |
| :--- | :--- |
| Implemented in merged source | **yes** — source-activated by HLS-7 |
| Qualified in a retained release candidate | **yes** — HLS-9B, `sha256:e5b1144c…` |
| Deployed in Production | **yes** — HLS-10, 2026-09-26: `sha256:e5b1144c…` became `videofetch-worker:latest` and the running Worker, accepted on a real public source (below). On 2026-09-27 the Production image became `sha256:0a6e66b0…` (`SOURCE-FILESIZE-ESTIMATE-DRIFT-001`), then `sha256:fd7cdbc9…` (`GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001`) and then `sha256:629ec04b…` (`DIRECT-PRESET-FILESIZE-PROVENANCE-001`); on 2026-09-28 it became `sha256:6ececc01…` (`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001`); on 2026-09-30 it became `sha256:db11b5ba…` (`PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001`); on 2026-10-01 it became `sha256:99ddf3d8…` (`HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002`); on 2026-10-02 it became `sha256:2efb85da…` (`SPLIT-MERGE-TIMESTAMP-PRODUCTION-PROMOTION-REACCEPTANCE-001`); on 2026-10-03 it became `sha256:262f5633…` (`HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001`). All of them contain this clear-HLS v1 path; the last three also add the clear-HLS v2 fMP4 family beside it (§4m), the last two also the timestamp-preserving split merge (§4n), and the last one also the separate-audio family (§4o) |

#### What the deployed source supports

The HLS-10 image's source: `main` `f0b47bd567dd978374bfec1a01e6d9768c747160`,
tree `2b1099bb146a88f4a4e70bdd3065fba100ef5f7f` (PR #79 merge;
*GitHub-verifiable*). Later `main` commits, through `1524cdc4…`, changed
documentation only. The 2026-09-30 coordinated-rollout image, from
`0f8bff3a…`, has identical non-test `src/worker/hls` files
(*repository-verifiable*), so everything below describes it too; the later
images' `src/worker/hls` changes are in the current-state note above. Its
own-property ownership predicate
(`GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001`) changes only how an
inherited, non-own selection-map key is treated, which analysis never
produces. Its direct preset-size rule (`DIRECT-PRESET-FILESIZE-PROVENANCE-001`)
changes direct-media analysis metadata only, and its positive-integer size
reading (`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001`) changes only how
non-integer size metadata is treated by the admission size gate. Its
segmented-DASH admission (`GENERIC-SEGMENTED-DASH-EXECUTION-001`) touches split
halves only and adds no HLS spelling, and its failure classification
(`MEDIA-EXECUTION-FAILURE-CLASSIFICATION-001`) changes how a failed job is
reported, not how clear HLS runs.

A generic video preset can be backed by exactly three acquisition families:

1. **progressive HTTP(S)** — one format, downloaded by the yt-dlp downloader;
2. **approved split streams** — a video-only + audio-only pair. Each half is
   downloaded by yt-dlp over progressive HTTP(S) — or, since 2026-09-30, as a
   segmented-DASH half by its native `DashSegmentsFD` (§4k) — then merged by the
   Worker's own FFmpeg after `beginProcessing()` (§4g *Split-stream video*);
3. **clear-HLS v1** — the narrow path below.

The clear-HLS v1 boundary:

- **Source eligibility.** Public, single-item and non-live, under the existing
  generic rules (§4d, §4g).
- **yt-dlp is limited to metadata discovery.** The rendition must report exactly
  the upstream protocol `m3u8_native` (`CLEAR_HLS_V1_SHADOW_PROTOCOL`). No other
  m3u8 spelling is admitted.
- **One rendition carries both streams.** It has established video and
  **proven** audio. There is no separate audio-rendition pairing, and
  `preset:audio` / `preset:mp3` are never HLS-backed.
- **Playlist shape.** A clear (unencrypted), finite **VOD** media playlist of
  **MPEG-TS** segments, read against a closed tag allowlist that fails closed.
- **VideoFetch-owned acquisition.** During `downloading`, HLS-2 runs the
  playlist preflight and HLS-3 acquires the fragments sequentially, through the
  Product's fixed safe-HTTP profile. No ffprobe or FFmpeg runs in that phase.
- **Worker-owned processing.** HLS-4 ffprobe validation and a fixed TS → MP4
  **stream-copy** remux run only after the durable `beginProcessing()`
  transition.
- **Worker FFmpeg is required.** Without it, no HLS rendition backs a preset.

Analysis admission is only a metadata screen, and it fetches nothing. The
authoritative check of the playlist is the HLS-2 preflight at job time. A
playlist that fails it fails the job closed with an existing public code
(`FORMAT_UNAVAILABLE`). No HLS-specific error code exists.

**The yt-dlp acquisition boundary did not move for HLS.** HLS-7 left
`YTDLP_V1_NATIVE_PROTOCOLS` and `GENERIC_SOURCE_PROTOCOLS` both exactly
`["http", "https"]`. (`GENERIC-SEGMENTED-DASH-EXECUTION-001` later merged them
into the one `GENERIC_SOURCE_PROTOCOLS` and added `http_dash_segments` — merged
2026-09-29, deployed 2026-09-30, still no HLS spelling; §4k.) `m3u8_native` was
**not** added to yt-dlp's
download allowlist. yt-dlp may
discover a clear-HLS rendition, but it never downloads one. The warnings in
§4c and §4g are still current: `m3u8_native` resolves to `HlsFD`, which can
delegate to `FFmpegFD`, and live HLS goes straight to `FFmpegFD`. Those
behaviours are why VideoFetch performs HLS acquisition itself.

**The public contract is unchanged.** An HLS-backed preset is an ordinary
application-owned preset such as `preset:best`, `preset:1080` or `preset:720`.
There is no HLS-specific public format vocabulary (see
`docs/architecture/worker-api-contract.md`). Analysis decides ownership once:

- a progressive or split fulfilment keeps any rung it serves;
- clear HLS may fill only the rungs it does not;
- `preset:best` follows the tallest rung on offer.

The execution planner re-reads that decision from a fresh execution analysis,
and it refuses (`FORMAT_UNAVAILABLE`) rather than substituting another family.

**Still unsupported.** All of these fail closed. What analysis can see is never
admitted, so it backs no preset. What only the media playlist reveals — which
analysis never fetches — is refused by the job-time HLS-2 preflight
(`FORMAT_UNAVAILABLE`) before any segment is fetched:

- live HLS;
- encrypted HLS: any `EXT-X-KEY` or `EXT-X-SESSION-KEY` line, `METHOD=NONE`
  included;
- DRM;
- fMP4 / `EXT-X-MAP` on this v1 path. Since 2026-10-01 the deployed clear-HLS
  v2 path admits exactly one muxed-fMP4 shape (§4m); every other fMP4
  construct, a byte-range map included, still fails closed;
- byte-range HLS (`EXT-X-BYTERANGE`);
- discontinuities: v1 accepts no `EXT-X-DISCONTINUITY` or
  `EXT-X-DISCONTINUITY-SEQUENCE` at all;
- separate HLS audio-rendition pairing on this v1 path: the pinned yt-dlp
  exposes no video→audio relationship to pair on (§4m). Since 2026-10-03
  (`HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001`) the deployed Worker admits
  exactly one narrow fMP4 + fMP4 family, paired from a Master Playlist that
  VideoFetch fetches itself (§4o); every other separate-audio shape still
  fails closed;
- HLS subtitles;
- any HLS protocol spelling other than exactly `m3u8_native`;
- **segmented DASH** — not an HLS concern. It was inventory-only here; since
  `GENERIC-SEGMENTED-DASH-EXECUTION-001` (deployed 2026-09-30) a segmented-DASH
  split half is acquired by yt-dlp's native `DashSegmentsFD`, never by this path
  (§4k).

An HLS rendition that analysis does not admit to the clear-HLS v1 path still
appears in `sourceQuality` as withheld with `unsupported_protocol`, and so does
every HLS rendition when the Worker has no FFmpeg. `sourceQuality` stays
informational: it never selects or acquires media.

#### Source record (*GitHub-verifiable*)

| Step | State | Merge |
| :--- | :--- | :--- |
| HLS-1 … HLS-6 | closed playlist parser, bounded preflight, streaming fragment acquisition, TS → MP4 processing, private playlist selection and orchestration — merged **dormant** | PRs #66, #67, #69, #70, #71, #72 (and the safe-HTTP abort gate, #68) |
| HLS-7 | **merged / source-activated** — an admitted clear-HLS rendition can back an advertised preset | PR #77, `ff9d5c6698c0f5913644ba117256c9b05ed549fc`, 2026-09-25 |
| HLS-8 | deterministic full-path acceptance tooling **merged** | PR #78, `f5ee804d1bfa91059ae50c77df991c97faf97ce6`, 2026-09-25 |
| HLS-9A | HLS-aware release-image gate **merged** — SPLIT-07 `-03` (§4g) | PR #79, `f0b47bd567dd978374bfec1a01e6d9768c747160`, 2026-09-26 |
| HLS-9B | post-merge retained release candidate **qualified** | no source change; operator-measured (below) |
| HLS-10 | Production promotion and real-source acceptance — **CLOSED / PASS / PRODUCTION ACCEPTED** | no source change; operator-measured, 2026-09-26 (below) |

Merged is not deployed. Merging never deploys here, and the Worker image moves
only through an authorized promotion (§9, §11h). Clear HLS reached Production
only through HLS-10's promotion of the qualified image.

#### HLS-8 — deterministic evidence (*accepted operator-measured*)

Two HLS-8 schemas exist, and they are not interchangeable:

- `hls08-deterministic-full-path-01` is **historical and not accepted**: its
  hostname-placement privacy check was too permissive.
- `hls08-deterministic-full-path-02` is **accepted** deterministic overlay
  evidence: PASS 144/144 for PR #78's head `6296b0db…` (tree `677c5a24…`), run
  against a non-deployable overlay on the accepted base image.

HLS-8 exercises the activated chain deterministically and offline:

```
analysis → HLS preset → fresh execution analysis → clear-hls-remux plan
         → HLS-2 → HLS-3 → HLS-4 → upload → ready
```

It adds three bounded negatives. HLS-8 is source/runtime evidence, not
release-image proof. HLS-9 is the release-image proof, and it does not replace
HLS-8, because the two prove different things
(`deploy/acceptance/ytdlp-generic/HLS-08.md`, `HLS-09.md`).

#### HLS-9B — the retained release candidate (*accepted operator-measured*)

HLS-9B built merged `main` `f0b47bd5…` with the real `Dockerfile.worker`. It
qualified the image with the current SPLIT-07 `-03` gate, using that same merged
checkout as both build context and harness. The candidate was qualified and
retained without promotion; HLS-10 promoted it later (below).

| | |
| :--- | :--- |
| Retained candidate tag | `videofetch-worker:rc-f0b47bd567dd-e5b1144c0a7c` |
| Immutable image | `sha256:e5b1144c0a7c5ceab23442cd33a6d6619899c6babd5cdca251b72ef4363c375a` |
| Source | `f0b47bd567dd978374bfec1a01e6d9768c747160`, tree `2b1099bb146a88f4a4e70bdd3065fba100ef5f7f` |
| Parent record | `split07-release-image-candidate-03`, **PASS 47/47**, SHA-256 `6b8c0b6c30fe05ce3df9a07da6436a1883e19623a50bc557982a755c2aeae072` |
| mp4 child | `split06-deterministic-full-path-04`, PASS 141/141, SHA-256 `ed94b0cae4ddb32286b7ceb741e36ff14f438ca52a3890e9f1df2db5fd73a3a4` |
| webm child | `split06-deterministic-full-path-04`, PASS 141/141, SHA-256 `5a4180e97e4a16f417ad909afc8e0183128b6cec9ab426aa4ca231409791913b` |
| clear-HLS child | `hls09-release-image-full-path-01`, PASS 146/146, SHA-256 `c66e2b6ccb8c56612cd14d0b0c99685ac14a9eca4ecfcc9b4e1e2b87d4ab90d0` |
| Production during the run | unchanged: `videofetch-worker:latest` and the running Worker stayed `sha256:5925515f…` |

The source SHA and tree are GitHub-verifiable. The Docker image identity, the
retained tag and the runtime qualification are accepted operator-measured
evidence. The evidence files are operator-held, not repository files, and not
GitHub CI.

HLS-9B does **not** establish any of the following:

- a deployment, or Production acceptance;
- a real public HLS source;
- Production DNS, safe egress or R2 for an HLS job;
- a real public TLS certificate path — its clear-HLS child uses a deterministic
  offline fixture.

HLS-10 later established a deployment, Production acceptance, a real public HLS
source and Production DNS, safe egress and R2 for an HLS job (below). A rebuild of
the same source would produce a different, unqualified candidate.

#### Pre-HLS-10 package-drift audit (*accepted operator-measured*)

`Dockerfile.worker` pins yt-dlp by digest but does not pin Debian package
versions. HLS-9B's image shares only its first five (base-image) layers with
Production; every later layer, from the apt step onward, differs.
`HLS-PRE-HLS10-RETAINED-CANDIDATE-PACKAGE-DRIFT-AUDIT-001` therefore compared the
two images read-only. It read files with `docker cp` from `docker create`
containers that were never started, so neither image was executed.

| Installed Debian packages (`install ok installed`) | Count |
| :--- | :--- |
| Production `sha256:5925515f…` | 300 |
| Candidate `sha256:e5b1144c…` | 300 |
| identical package + architecture + version | 298 |
| same package + architecture, version changed | 2 |
| Production-only | 0 |
| candidate-only | 0 |

- **The two changes:**
  - `libssl3`: `3.0.20-1~deb12u2` → `3.0.22-1~deb12u1`;
  - `openssl`: `3.0.20-1~deb12u2` → `3.0.22-1~deb12u1`.

  Debian's version comparator (`dpkg --compare-versions`) classified both as
  upgrades. No downgrade occurred.
- **Byte-identical in both images:** the CA bundle, `ffmpeg`, `ffprobe`,
  `python3.11`, Node and the pinned yt-dlp.
- **Evidence:** `/var/tmp/hls09b/package-drift-audit.txt`, SHA-256
  `138b7208f0ae94589895c90a18add2a95c5c3e14a492c08c98d0d68d19e2fe7c`. This file
  is operator-held and not repository-verifiable.

**Disposition (accepted review).** The package-set drift is **non-blocking for
continued HLS promotion preparation**. The candidate contains the same 300
installed packages; only the OpenSSL/libssl version pair changed, and there was
no downgrade. This disposition is **not** Production acceptance. Nor does it claim
that every runtime path has been proven against every TLS endpoint: the audit did
not measure which runtime paths load `libssl3`. HLS-10's real-network acceptance
was a separate step; it has since passed (below).

#### HLS-10 — CLOSED / PASS / PRODUCTION ACCEPTED

*`HLS-10-PRODUCTION-PROMOTION-REAL-SOURCE-ACCEPTANCE-001`, executed on 2026-09-26
as `…-RETRY-001` and independently reviewed as **PASS / PRODUCTION ACCEPTED**.
Accepted operator-measured Production evidence, held outside the repository; not
GitHub CI. A first attempt stopped before the VM was started, because its
acceptance inputs were not yet staged, and it changed nothing. Until this record,
this subsection read "HLS-10 — NOT BEGUN", with Production on the pre-HLS image
`sha256:5925515f…`; that is now history.*

**Promotion.**

| | |
| :--- | :--- |
| Promoted image | `sha256:e5b1144c0a7c5ceab23442cd33a6d6619899c6babd5cdca251b72ef4363c375a`, retagged **by immutable id** as `videofetch-worker:latest`; still also `videofetch-worker:rc-f0b47bd567dd-e5b1144c0a7c` |
| Image source | `f0b47bd567dd978374bfec1a01e6d9768c747160`, tree `2b1099bb146a88f4a4e70bdd3065fba100ef5f7f` — the HLS-9B build, not rebuilt. `main` at promotion was `1524cdc4a8f1347431481e7fc4c2772aabe7ac60`, tree `481e4eac86357fb1bc0d1e4e19d498331e21f3fe`: four documentation-only commits ahead (`README.md` and two `docs/architecture` files), with nothing changed under `src`, `deploy`, `scripts`, the package files or `Dockerfile.worker`. The image was **not** built from `1524cdc4…` |
| Previous Production — the immediate rollback at HLS-10 (a deeper rollback since 2026-09-27, §9) | `sha256:5925515fb002cd7203228325e1d30fd5987eafde3043ca1663162b9fe04df21e` as `videofetch-worker:rc-593f47dfffe7-5925515fb002` (source `593f47df…`); tag and id verified before promotion and again at the end |
| Mutations | `docker image tag <candidate id> videofetch-worker:latest` at 2026-09-26T16:05:26.998Z, then `systemctl restart videofetch-worker.service` — nothing else |
| Candidate epoch | container `0bfaf6810dc233819ac3281903fc750c66fb5a969ed6725c5408521399dbbf83`, StartedAt `2026-09-26T16:05:27.747382873Z`, NRestarts 0. The same container, image, StartedAt and MainPID held to the end |
| Pre-promotion gates | GitHub baseline and drift; the HLS-9B records re-hashed (parent `6b8c0b6c…` 47/47, clear-HLS child `c66e2b6c…` 146/146, handoff `02c47382…`, drift audit `138b7208…`); Production, rollback and candidate identities; the Worker idle (queue 0, running 0), re-checked immediately before the retag |
| Rollback | **not required** — every mandatory gate passed (110 of 110) |

**Infrastructure.** Before the promotion, after it and at the end:

- the R2 broker, media DNS, media network namespace, egress policy, egress
  watchdog, `vf-cloudflared`, the Product workspace mount
  (`srv-videofetch-media.mount`) and the Worker unit were all active;
- the read-only egress verifier exited 0;
- every Worker `ExecStartPre` step returned 0, including
  `vf-media-workspace-verify`;
- the Worker shared the media network namespace, by both Docker's container
  identity and the kernel's namespace identity.

No infrastructure configuration changed.

**Credential custody after promotion.** The committed names-only observer
`makeSystemObservers().environmentNames()` ran immediately after the promotion
and again at the end, against the same Worker epoch. No value was retrieved.

- **Absent:** `CLOUDFLARE_ACCESS_CLIENT_ID`, `CLOUDFLARE_ACCESS_CLIENT_SECRET`,
  `VIDEOFETCH_ACCESS_SECRET`, all case-insensitive variants of them, any name
  containing `CLOUDFLARE`, any `CF_ACCESS`-like name, and every checked R2
  parent/signer/writer credential name.
- **Present (positive controls):** `WORKER_CONTROL_KEY_ID`,
  `WORKER_CONTROL_SECRET`, `R2_BROKER_SOCKET_PATH`.

This closes the post-promotion credential-custody condition that the
pre-promotion measurement below left open.

**Control plane.** No Vercel deployment occurred. The Production control plane
accepted the new Worker unchanged. `/api/sites` and `/api/diagnostics` stayed
healthy before and after the promotion: status `ok`, the pinned yt-dlp
`2026.08.19` installed and enabled, generic extraction usable, FFmpeg present.

**Direct-media regression (before any HLS job).** The accepted 5-second direct
fixture:

- extractor `direct`, status `ready`, with 0 yt-dlp processes across the 3
  observed samples;
- the file route answered `303` to a presigned R2 GET, and 2,848,208 bytes were
  delivered, equal to the job `fileSize`;
- the SHA-256 matched the expected digest both before promotion (an independent
  fixture fetch) and after it (the delivered bytes).

*Evidence limitation.* The historical full expected SHA-256 is not stored in
repository evidence or in the HLS-10 acceptance artifact. Its provenance is an
operator-held historical session transcript. HLS-10 nevertheless revalidated that
same full digest before and after promotion. This limitation is not an HLS-10
failure.

**Real public HLS source.** An operator-approved public HTTPS HLS test master,
published for HLS testing. The source URL, its host, the selected media-playlist
URL and every raw upstream format identifier are deliberately not recorded here.

| | Previous image `5925515f…` (before promotion) | Promoted image `e5b1144c…` |
| :--- | :--- | :--- |
| Extractor | `yt-dlp` | `yt-dlp` |
| Duration | ≈ 634 s | ≈ 634 s |
| Advertised presets | **0** | `preset:best`, `preset:1080`, `preset:720`, `preset:480`, `preset:240`, `preset:144` |
| `sourceQuality` | observed max 1080, deliverable none; 5 HLS renditions withheld as `unsupported_protocol` | observed max 1080, deliverable 1080; nothing withheld |

Every named preset stated exactly the clear-HLS public facts: `container: "mp4"`,
`fileSize: null`, `hasVideo` and `hasAudio` true, `null` codecs and fps, and
`formatId === id`. No private provenance appeared in any browser-facing analysis
or job response. The acceptance selected the lowest named HLS-owned rung,
**`preset:144`**, to bound the transfer.

**Lifecycle.** `queued → analyzing → downloading → processing → uploading →
ready`, with every state directly observed and none inferred.

**Download phase.** The `downloading` window was trustworthy: 35 attributed
samples and 0 sampler errors. It showed 0 yt-dlp media processes, 0 `ffmpeg` and
0 `ffprobe`. yt-dlp appeared only during `analyzing`, for metadata discovery.
This is Production evidence that HLS media acquisition stayed VideoFetch-owned,
not yt-dlp-owned.

**Processing boundary.** Production directly observed the durable `processing`
state. One `ffprobe` observation straddled the `downloading → processing`
boundary, so it was excluded from the downloading window. The sub-second FFmpeg
remux was not sampled, and HLS-10 did not observe its argv. The fixed
stream-copy argv (`-map 0:v:0 -map 0:a:0 -c:v copy -c:a copy`) remains
source-verifiable (`src/worker/hls/hls-processing.server.ts`) and was exercised
deterministically by HLS-9. HLS-10 independently established the Production
phase boundary and the final media shape.

**Ready output.** Extractor `yt-dlp`, container `mp4`, `fileSize` 20,049,865,
`quality` `144`, durable format `preset:144`, filename `x36xhzz-144.mp4`. The
filename is ordinary Product-facing metadata derived from the submitted public
source (its stem is the source's title); it is not private HLS provenance. Future
acceptance records should prefer a source-neutral filename assertion, such as the
`.mp4` suffix, where the exact stem is unnecessary. The historical evidence file
is not modified.

**R2 delivery.** The file route answered `303`, and the presigned R2 GET
delivered 20,049,865 bytes, equal to the Product `fileSize`, with SHA-256
`91cd6fc0e6f1afa6fac5a81bc6d9ccb483a737fa130003428e362ec2cccaa16e` and
`Content-Type: video/mp4`. The presigned URL is not recorded. This proves
Product-output integrity through R2 delivery. It does **not** claim that the
delivered bytes equal any upstream source bytes.

**MIME.** The browser job response deliberately has no `mime` field (see
`docs/architecture/worker-api-contract.md`). `video/mp4` was observed from the
delivered object's `Content-Type`.

**Delivered media shape.** An offline ffprobe from the promoted image, run by
immutable id with no network, a read-only root, no secrets, no state volume and
no broker socket, and one read-only bind of the delivered file:

| | |
| :--- | :--- |
| Container | MP4 / ISO-BMFF |
| Video | 1 stream — H.264, Constrained Baseline, 320×184 |
| Audio | 1 stream — AAC (HE-AAC), 44.1 kHz, stereo |
| Other streams | 0 |
| Duration | 634.634 s |

**Evidence.** `/var/tmp/hls10/hls10-production-acceptance.txt`, mode `0444`,
SHA-256 `83b0e2374eb29effe54190bdbb55890e9252f8583c2334e9ca6d7e648b1dcf2e`. It is
accepted operator-measured Production evidence, outside the repository, and not
GitHub CI. It holds bounded facts only: no source URL, no signed URL, no secret
and no raw log.

**Not changed.** No Vercel deployment occurred. No Cloudflare configuration
changed. No R2 configuration or credentials changed. No systemd unit changed.
`worker.env` did not change. No image was rebuilt, and no egress rule changed.

**VM state.** `videofetch` was **Stopped** initially. HLS-10 started it for the
acceptance and returned it to **Stopped** once the evidence was final. That is
the expected on-demand idle state, not a rollback. At that point the next normal
boot resolved `videofetch-worker:latest` to the accepted HLS image. On
2026-09-27, `latest` became `sha256:0a6e66b0…`, then `sha256:fd7cdbc9…`, and
then `sha256:629ec04b…`; on 2026-09-28 it became `sha256:6ececc01…`, on
2026-09-30 `sha256:db11b5ba…`, on 2026-10-01 `sha256:99ddf3d8…`, on
2026-10-02 `sha256:2efb85da…`, and on 2026-10-03 `sha256:262f5633…`, the
current image (§11h).

**What HLS-10 does not close.** `genericPresetOwner()` / `id in map` stays
**OPEN** as non-blocking defense-in-depth debt. The external liveness probe and
`GET /v1/healthz` through the TLS endpoint (§10) are unchanged, because HLS-10
did not measure either of them.

#### Worker credential absence — CLOSED by a dedicated runtime measurement

*Recorded 2026-09-26 by
`CLOUDFLARE-ACCESS-WORKER-CREDENTIAL-ABSENCE-VERIFICATION-001-DOCS-CLOSURE`;
documentation only. The evidence is accepted operator-measured runtime evidence,
not GitHub CI.*

`CLOUDFLARE-ACCESS-WORKER-CREDENTIAL-ABSENCE-VERIFICATION-001` is **CLOSED /
PASS**. No HLS step closed it. A later, dedicated measurement closed it, and it
measured the **then-current Production Worker** (2026-09-26), not the retained HLS candidate.

- **Method.** It used the committed observer
  `makeSystemObservers().environmentNames()` in
  `deploy/acceptance/ytdlp-generic/lib/observers.mjs`, from an exact clean
  checkout of `main` `77732cfe…`, against the running `videofetch-worker`
  container. The probe emits environment variable **names only**. Nothing else
  was retrieved:
  - no `NAME=value` assignment;
  - no secret value;
  - no value hash;
  - no value length.

  `/etc/videofetch/worker.env`, `/proc/*/environ` and the systemd `Environment`
  values were not read.
- **Runtime binding.**
  - Production `latest` and the running Worker image:
    `sha256:5925515fb002cd7203228325e1d30fd5987eafde3043ca1663162b9fe04df21e`.
  - Worker container:
    `cd6e46d0dd23c83bad6afc6e21c101a3a175fce3d0fbee3603d3268585a70be9`.
  - Restart count: 0.
  - The same runtime epoch was observed before and after the measurement.

| Name | In the Worker runtime environment |
| :--- | :--- |
| `CLOUDFLARE_ACCESS_CLIENT_ID` | absent |
| `CLOUDFLARE_ACCESS_CLIENT_SECRET` | absent |
| `VIDEOFETCH_ACCESS_SECRET` | absent |
| case-insensitive variants of those three names | absent |
| `WORKER_CONTROL_KEY_ID` — positive control | present |
| `WORKER_CONTROL_SECRET` — positive control | present |
| `R2_BROKER_SOCKET_PATH` — positive control | present |

The positive controls establish that the names-only probe actually observed the
Worker's runtime environment, not an empty or unrelated one. `WORKER_CONTROL_*`
is expected: it is the separate Vercel → Worker HMAC credential plane (§1b).

- **Supplementary.** The same observation found none of these R2 credential
  names. This supplements the accepted R2 work (§5) and does not reopen it.
  - `R2_BROKER_PARENT_ACCESS_KEY_ID`, `R2_BROKER_PARENT_SECRET_ACCESS_KEY`
  - `R2_SIGNER_ACCESS_KEY_ID`, `R2_SIGNER_SECRET_ACCESS_KEY`
  - `R2_WRITER_ACCESS_KEY_ID`, `R2_WRITER_SECRET_ACCESS_KEY`,
    `R2_WRITER_SESSION_TOKEN`
- **Evidence.** `/var/tmp/pre-hls10-security/cloudflare-access-worker-credential-absence.txt`,
  mode `0444`, SHA-256
  `702d6a350a08f263a19ac6aa3445ee7a8cd0fe2238fe0d7c213baac6a17f8971`. The file is
  operator-held, outside the repository. It contains bounded booleans and
  identities only: no credential value and no environment dump.
- **An earlier attempt was discarded** before any evidence artifact was
  accepted. The task-local artifact privacy heuristic had falsely classified one
  of its own boolean key names as secret-bearing. The environment probe itself
  was names-only. The heuristic was corrected and tested with positive and
  negative controls, and the complete measurement was then repeated. Only the
  second run is accepted.

What this proves, and nothing more: the Worker runtime **deployed at the time**
(`sha256:5925515f…`) did not contain the forbidden control-plane or
private-access credential names. It established nothing about the retained
candidate's runtime after a promotion. HLS-10 then repeated the same names-only
check on the promoted Worker, immediately after the promotion and at the end, and
it passed (see *HLS-10* above).

#### Carried forward

Carried forward at HLS-10 and **since closed — deployed and Production
accepted on 2026-09-27**:
- `genericPresetOwner()` / `id in map` — the non-blocking defense-in-depth debt.
  It was **OPEN** at HLS-10 (above). It was then implemented in source by PR #90
  (`main` `8f087639…`), and on 2026-09-27 that source's qualified image
  `sha256:fd7cdbc9…` was promoted and accepted in Production
  (`GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001`, §11, §11h). Ownership is
  now own-property only (`Object.hasOwn()`), in source and in the Production
  Worker.

Carried forward at HLS-10 and **since closed**. HLS-10 measured neither, and
both closed later on 2026-09-26:
- The external liveness probe. Its first live deployment failed and was rolled
  back; the static-account deployment was then accepted (§8, §10).
- `GET /v1/healthz` through the TLS endpoint — accepted (§10).

### 4k. Segmented DASH — DEPLOYED — RELEASE-IMAGE QUALIFIED / PRODUCTION HEALTH ACCEPTED

*Current state, recorded 2026-09-30 by
`POST-PR101-103-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`:*
**DEPLOYED — RELEASE-IMAGE QUALIFIED / PRODUCTION HEALTH ACCEPTED (2026-09-30).**
PR #102 was merged on 2026-09-29 (`c8dfe9a9…`) and deployed on 2026-09-30 in
the Production Worker image `sha256:db11b5ba…` by
`PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001` (§11h). That exact image
passed DASH-01 (142/142) inside SPLIT-07 `-05` with real pinned `DashSegmentsFD`
acquisition, fragmented media, ffprobe, FFmpeg and output validation, and
Production health, egress, workspace and broker were accepted after its
promotion. **LIVE PUBLIC DASH SOURCE NOT SEPARATELY EXERCISED:** the mandatory
YouTube source used `https` halves. The source's current status is **CURRENT
PRODUCTION ACCEPTED — HISTORICAL FAILURE NOT REPRODUCED** (dated record at the
end of this section). Everything from here to that record is kept as written at
PR #102 time (2026-09-29) and by the later diagnostic; its source-only and
"not deployed" statements were true then.

*Current-state note, added 2026-10-01 by
`HLS-V2-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`: the HLS-v2 image
`sha256:99ddf3d8…`, Production from 2026-10-01 until 2026-10-02, keeps split-half segmented
DASH unchanged — PR #105 left `generic-source.ts`, `ytdlp-download.server.ts`
and `ytdlp-runtime.server.ts` unchanged and touched `format-plan.ts` and
`ytdlp-analysis.server.ts` in comments only (*repository-verifiable*) — and its
SPLIT-07 `-06` qualification passed DASH-01 again (142/142,
*operator-measured*). Real-public segmented-DASH compatibility was not
re-proven by the HLS-v2 rollout; the deployed segmented-DASH scope and the
candidate's DASH-01 release qualification remain the evidence.*

*Current-state note, added 2026-10-02 by
`SPLIT-TIMESTAMP-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`: the
split-timestamp image `sha256:2efb85da…`, Production from 2026-10-02 until
2026-10-03, keeps split-half segmented-DASH acquisition unchanged — PR #107 left
`generic-source.ts` and `ytdlp-runtime.server.ts` unchanged and touched
`format-plan.ts` and `ytdlp-download.server.ts` in comments only
(*repository-verifiable*). Its merge of the two halves now preserves their
relative timing (§4n), and its SPLIT-07 `-07` qualification passed DASH-01
`-02` 156/156 with the fixture's −83,333 µs offset kept (−83,008 µs; Δ +326 µs,
tolerance 1,104 µs; *operator-measured*). Every earlier DASH-01 `-01` run,
including both above, erased that offset unseen. Real-public segmented-DASH
compatibility was not re-proven by the split-timestamp rollout either.*

*Current-state note, added 2026-10-03 by
`HLS-SEPARATE-AUDIO-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`: the
separate-audio image `sha256:262f5633…`, Production since 2026-10-03, keeps
split-half segmented-DASH acquisition and the timestamp-preserving merge
unchanged — PR #109 left `generic-source.ts`, `ytdlp-runtime.server.ts` and
`src/services/processing` unchanged, and its change to
`ytdlp-download.server.ts` only adds the separate-audio operation to the plans
kept away from yt-dlp's download path (*repository-verifiable*) — and its
SPLIT-07 `-09` qualification passed DASH-01 `-02` again (156/156,
*operator-measured*). Real-public segmented-DASH compatibility was not
re-proven by the separate-audio rollout either.*

*Recorded 2026-09-29 by `GENERIC-SEGMENTED-DASH-EXECUTION-001` (Draft PR #102,
`feat/generic-segmented-dash-execution-001`) and its review corrections. Source
only at that time: nothing was deployed, promoted or retagged, and the
Production Worker did not contain this change. The only images built were
temporary, structurally non-deployable qualification candidates on an isolated
Docker Desktop host (never the Production VM), removed after the run. In
Production a segmented-DASH rendition was then still withheld exactly as
§4g/§11h describe.*

**What is admitted.** `GENERIC_SOURCE_PROTOCOLS`
(`src/worker/execution/generic-source.ts`) is now the ONE closed vocabulary the
analyzer, the private selection schema and the acquisition selector all read:
`http`, `https`, `http_dash_segments`. The analyzer's former second list
(`YTDLP_V1_NATIVE_PROTOCOLS`) is gone. NOT admitted: `http_dash_segments_generator`
(emitted only by the pinned YouTube extractor's live-from-start path; its
fragments are a callable that keeps polling the live manifest during the
download), `m3u8`, `m3u8_native` (unchanged: clear HLS stays VideoFetch-owned,
§4j), and every other spelling.

**Pinned downloader proof** (yt-dlp `2026.08.19`, artifact SHA-256
`1fa6733c…`, read from the pinned source and executed):

| Protocol | Live | Downloader under the acquisition argv | Fragment delegate (`dash_frag_urls`) | FFmpeg |
| :--- | :--- | :--- | :--- | :--- |
| `http` / `https` | either | `HttpFD` | — | never |
| `http_dash_segments` | no | `DashSegmentsFD` | none — fragments fetched natively | never |
| `http_dash_segments` | yes | `DashSegmentsFD` (and it refuses live DASH itself) | none | never |
| `http_dash_segments`, WITHOUT `--downloader=native` | yes | **`FFmpegFD`** | — | control only |

The selection does not move when FFmpeg is made available. Proven by
`src/worker/runtime/ytdlp-dash-downloader-contract.server.test.ts` (executes the
pinned artifact; runs automatically inside the image, elsewhere only against a
copy whose digest equals the pin) and re-proven inside every release candidate
by `verify-download-policy.py` §7. The static pin in `generic-source.test.ts`
fails the moment the runtime pin changes, so an upgrade cannot pass without this
boundary being reviewed again.

**Scope: split halves only.** A segmented source may be a proven video-only
half (`audioConstraint: "absent"`) or a proven audio-only half
(`videoConstraint: "absent"`, audio `codec-present`) of an ordinary
`merge-split` pair — DASH + DASH, DASH + HTTPS or HTTPS + DASH; protocols never
have to match. It never backs a `keep-original`, `extract-m4a` or `extract-mp3`
plan (refused by the plan schema, the analyzer's preset construction and its
structural assertion), and a muxed or unknown-audio segmented rendition is not a
candidate at all (withheld as `unsupported_protocol`). Why: the pinned runtime
marks every MPD-derived format `is_dash_periods`, and its default fixup would run
`FFmpegFixupDuplicateMoovPP` (and `FFmpegFixupM4aPP` for DASH m4a) on every such
download. `--fixup=never` correctly suppresses that during `downloading`, so the
acquired file is the raw fragment concatenation. Only the Worker's own merge,
after `beginProcessing()`, rewrites and validates it. Single-source DASH would be
delivered verbatim, which nothing has yet proven safe.

**Acquisition policy.** Unchanged except ONE added option:
`--abort-on-unavailable-fragments`. The pinned default (`skip_unavailable_fragments=True`)
skips a failed fragment after the first and exits 0 with media missing — proven
against the pinned artifact on a local MPD. Every other rule stands:
`--downloader=native`, dead acquisition `PATH`, dead `--ffmpeg-location`,
`--fixup=never`, `--concurrent-fragments=1`, `--no-keep-fragments`, no
postprocessor/external-downloader/merge/remux/exec options, one source per
subprocess, no `+` and no `/` in any selector.

**Fragment grammar** (pinned `FragmentFD`, observed on the real artifact):

| Entry | Meaning |
| :--- | :--- |
| `<final>.ytdl` | JSON bookkeeping; not media; must be gone at success |
| `<final>.part` | the aggregate, while fragments are appended |
| `<final>.part-Frag<N>.part` | the fragment in flight (`N` from 1; fragment 1 is the init segment) |
| `<final>.part-Frag<N>` | a completed fragment, about to be appended and removed |
| `<final>` | the aggregate after the final rename |

**Byte guard and progress.** For a segmented half the monitor lists the job
directory each poll and charges the aggregate, the fragment in flight, any
completed fragment's bytes not yet in the aggregate, and every unexpected entry
against the run's allowance (the combined split budget minus the validated video
bytes). "Not yet in the aggregate" is exact when the fragment was seen in flight
(the pinned downloader appends strictly sequentially); a fragment never seen in
flight is charged whole — conservative, and it can refuse media within one
fragment of the ceiling. Progress counts each byte once and stays monotonic;
`totalBytes` stays `null` unless both halves declared sizes. A segmented run's
stdout is never read as a `--max-filesize` refusal (its fragments print no
witness). Residual, deliberate: a single fragment whose DECLARED length alone
exceeds the allowance is refused by the pinned per-fragment `HttpFD` before any
byte is written and surfaces as a failed fragment — `EXTRACTION_FAILED`, not
`TOO_LARGE`.

**Workspace.** The 2 × `MAX_FILE_SIZE` bound is unchanged. During acquisition the
media on disk is at most the combined allowance, plus one fragment's copy during
its append window (the monitor charges the not-yet-appended bytes once, as
designed), plus whatever arrives within one guard poll (150 ms) after a
violation — the guard is reactive, exactly as it is for progressive sources, and
kills the run on the first poll that observes the violation. `.ytdl` bookkeeping
is a few hundred bytes and is gone before processing. None of that approaches
the 2 × preflight, and processing is unchanged (inputs + output). Success still
requires exactly `video-source.<ext>` then both halves — no fragment, `.part`,
`.ytdl` or other entry. Measured on real media by DASH-01 (below): acquisition
peak = the two artifacts exactly; processing peak = inputs + output exactly; the
guard negative observed 172,566 B on disk against a 160,136 B allowance at the
kill — one fragment in flight, bounded as stated.

**Lifecycle.** `downloading` = acquisition only; `processing` = Worker
FFmpeg/ffprobe only. Asserted by
`src/worker/execution/segmented-dash-execution.server.test.ts` (faked
subprocesses) and — with the real binaries — by DASH-01, which records the
durable status at the instant of EVERY Worker subprocess spawn: the runtime
probe and both yt-dlp acquisitions at `downloading`; the two input ffprobes, the
one FFmpeg stream copy and the output ffprobe at `processing`; zero FFmpeg or
ffprobe while `downloading`.

**Public contract.** Unchanged: no new field, reason, preset id or schema. A
segmented rendition that became executable is now `deliverable` /
`not_selected` / a pairing or size reason instead of `unsupported_protocol`, and
one refused by an ordinary gate is reported for that gate (e.g. an MPD
Representation id containing `=` is `unsafe_selector_identity`). No DASH URL,
fragment URL, protocol, format id or selector reaches the browser, SQLite, logs
or errors.

**Release harness.** The clear-HLS acceptance chain imported the retired list and
asserted "exactly `http`/`https`". Its invariant is restated as "the one
vocabulary names no HLS spelling and equals exactly the reviewed
`http`/`https`/`http_dash_segments`", which bumps
`hls08-deterministic-full-path-03` and `hls09-release-image-full-path-02`.

**Real-media qualification: DASH-01** (`deploy/acceptance/ytdlp-generic/DASH-01.md`,
schema `dash01-release-image-full-path-01`; `-02`, which adds a timing oracle,
from SPLIT-07 `-07` — see §4n). A mandatory child of every SPLIT-07
release-image run since `split07-release-image-candidate-05` (`-04` is historical:
it never ran real fragmented DASH and no `-04` record was ever produced). Inside the
candidate image, offline, with NO faked yt-dlp, FFmpeg or ffprobe, it drives a
deterministic local 1920×1080 segmented-DASH fixture (fragmented MP4 cut into an
init + media segments and served as an MPD `SegmentList`; audio as segmented DASH
M4A, and separately as progressive M4A) through the real analysis → `preset:1080`
→ fresh execution analysis → merge-split plan → pinned `DashSegmentsFD`
acquisition → real ffprobe input validation → the real `mergeSplitMedia` FFmpeg
stream copy → real output validation → upload lifecycle → `ready`, plus three
bounded negatives (fragment-aware guard → `TOO_LARGE` inside the held fragment;
combined split budget → `TOO_LARGE`; a 404 fragment → `EXTRACTION_FAILED`, aborted
not skipped). It fails the candidate if native DASH acquisition, fragment-residue
cleanliness, byte accounting, input ffprobe, the real merge, output ffprobe, the
video or audio stream, the 1920×1080 geometry, or the downloading/processing
boundary fails.

Result for the PR #102 head (GENERIC-SEGMENTED-DASH-EXECUTION-001 review
corrections, 2026-09-29, isolated Docker Desktop on the Mac — never the
Production VM): the raw fragmented artifact acquired by the pinned runtime is
byte-for-byte the init + fragment concatenation and IS processable by the
Worker's real ffprobe (`mov,mp4,m4a,3gp,3g2,mj2`, h264 1920×1080, video only /
aac, audio only), the real stream-copy merge exits 0, and the delivered MP4 has
exactly one h264 1920×1080 video stream and one aac audio stream with
compressed-packet identity to the acquired inputs. No application change was
needed. The complete report is in PR #102.

**Mandatory Production acceptance source:**
`https://youtu.be/S_XfAWeXRFQ?si=WAQXxhU-vUaD5PjB`.

**Status at PR #102 time (2026-09-29; superseded below):
`UNRESOLVED — PRODUCTION EXECUTION FAILURE REQUIRES DIAGNOSIS`.**

The user's supplied Production regression is a **complete download failure**, not
merely a missing-quality issue: VideoFetch analyzed the URL and showed
source-quality information, the user started a download, the download failed,
the terminal UI showed the generic "We hit a snag", and no video was delivered at
any quality. The higher-source-quality / unsupported-stream warning the user
also saw is an additional symptom.

A non-Production metadata inspection (2026-09-29; hash-verified pinned artifact,
the Worker's own analysis argv, no cookies, no credentials, no media) observed
executable-looking `https` adaptive video/audio (video-only up to 1080p, mp4 and
webm; audio-only) plus `m3u8_native` renditions, and did not observe segmented
DASH. Current `main` could construct an `https` 1080p split from that
non-Production inventory. Therefore neither segmented DASH nor split HLS has yet
been established as the cause of the Production failure, and this DASH work does
not claim to fix that URL. The source remains unresolved pending a
Production-image diagnosis.

The regression is **not** considered fixed until an actual VideoFetch job for the
supplied source reaches `ready` and delivers validated media; and, if 1080p is
accessible, non-DRM and within Product limits at acceptance time, until
`preset:1080` also completes. Advertising a preset does not satisfy it; fixing
the source-quality warning does not satisfy it.

**The next required task — a Production-image diagnostic** (not part of PR #102).
It must capture, safely: (1) the public/browser analysis; (2) the requested
preset; (3) a fresh execution analysis; (4) the selected private video protocol
family; (5) the selected private audio protocol family; (6) the durable stage
before failure; (7) the canonical error code; (8) whether video acquisition
started and (9) completed; (10) whether audio acquisition started and (11)
completed; (12) whether `beginProcessing()` committed; (13) whether ffprobe
started; (14) whether the FFmpeg merge started; (15) whether output validation
started; (16) whether upload started; (17) bounded, sanitized logs. It must
never capture signed media URLs, raw yt-dlp stderr in user-visible evidence,
cookies, secrets or access tokens. No code may special-case YouTube (hostname,
extractor, video id or format ids).

**PR #101 relationship (at PR #102 time).** PR #101 (media-execution failure
classification) was then merged into source but NOT deployed, so Production
still used the older classification and the historical "We hit a snag" cannot
identify the failing subsystem — it is not evidence of an FFmpeg, network, extraction, HLS or DASH
failure. The diagnostic must either deploy #101's classification first (as part
of a coordinated release) or gather internal sanitized evidence independently of
the old browser message.

**Coordinated rollout (as planned at PR #102 time).** Nothing was deployed
then. After PR #102 passes
independent review and is merged, the Production-image diagnosis identifies the
YouTube failure, and any additional required fix is implemented and reviewed,
the preferred release is ONE coordinated acceptance sequence covering PR #101,
PR #102 and that fix — avoiding multiple Worker rollouts. The release candidate
must PASS `split07-release-image-candidate-05` (including DASH-01), and the
supplied YouTube source must reach `ready` with validated media.

*Later (2026-09-29, `YOUTUBE-PRODUCTION-EXECUTION-DIAGNOSTIC-001`):* the
Production-image diagnostic did **not** reproduce a media failure. One real
Production `preset:1080` job for the supplied source ran `queued → analyzing →
downloading → processing → uploading → ready` in 67 s and delivered a validated
1080p MP4, through `https` video-only + `https` audio-only → merge-split → Worker
FFmpeg stream copy; no segmented DASH was involved, so PR #102 does not explain
this failure, and PR #101 only improves its classification. The Worker database
held no failed or cancelled row for the source (such rows are never deleted),
which leaves a failed browser status read as the only UI path consistent with
the report. **Current Production successfully downloads the source at 1080p.
The historical failure is consistent with the confirmed one-shot browser polling
defect and observed tunnel interruptions, but that historical causal chain was
not directly reproduced** (`NOT REPRODUCED — CONSISTENT WITH CONFIRMED
STATUS-POLL DEFECT`). The polling defect is corrected in source by §4l. The
sentences above stay as the PR #102 record; the source remains the mandatory
acceptance source for the coordinated rollout, which now also carries §4l.

*Final (2026-09-30, `PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001`, §11h):*
the coordinated rollout deployed PR #101, PR #102 and PR #103 together, with no
rollback. Its Worker candidate passed SPLIT-07 `-05` (52/52), including DASH-01,
before anything was deployed. After the Vercel deployment and the Worker
promotion, the mandatory source was accepted again through the normal Product
UI: analysis offered 1080p; `preset:1080` was selected; exactly one job ran
`queued → analyzing → downloading → processing → uploading → ready` in about
60 s through `https` video-only + `https` audio-only → merge-split → mp4, with
no DASH involved; and it delivered 393,827,511 bytes of H.264 1920×1080 video
with AAC audio that decoded completely. **Status: `CURRENT PRODUCTION ACCEPTED —
HISTORICAL FAILURE NOT REPRODUCED`.** Current Production accepts the source at
1080p. The historical failure was not reproduced; it is consistent with the
previously confirmed status-poll defect and observed tunnel interruptions, but
that causal chain was never directly captured. Segmented DASH did not fix this
source, which never used it.

---

### 4l. Browser job-status polling — DEPLOYED — PRODUCTION ACCEPTED

*Current state, recorded 2026-09-30 by
`POST-PR101-103-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`:*
**DEPLOYED — PRODUCTION ACCEPTED (2026-09-30), LIVE BROWSER RECONNECT
ACCEPTED.** PR #103 (merged as `0f8bff3a…`) went live in Vercel Production
`dpl_DrDdgct3…` in the coordinated rollout (§11h); the production acceptance is
recorded at the end of this section.

*At implementation time (recorded 2026-09-30 by
`BROWSER-JOB-STATUS-POLL-RESILIENCE-001`, Draft PR,
`fix/browser-job-status-poll-resilience-001`, before the rollout) this was
Vercel/browser source only: no Worker, yt-dlp, DASH, HLS, FFmpeg, R2, systemd or
tunnel change, and nothing was deployed. PR #101 and PR #102 were then MERGED —
NOT DEPLOYED.*

**The defect.** The downloader polled `GET /api/download/:jobId/status` with a
fixed 800 ms interval, and any rejected read set the page to its terminal error
card ("We hit a snag"). That also tore the polling effect down, so ONE transient
failure — a dropped tunnel connection, a `WORKER_UNAVAILABLE`, a browser network
blip — permanently abandoned a job the Worker kept running and might finish.
The browser also kept only the error's message text, so it could not tell a
transient failure from a definitive one without matching English strings.

**Typed browser error.** Every control-plane call now fails with a
`ClientApiError` (`src/lib/client-api.ts`) carrying only structure: `kind`
(`response` or `network`), `status` (the HTTP status, or null with no
response), and `code` — the envelope's `error.code` only if it is one of the
application's own `ErrorCode`s (`Object.hasOwn(ERROR_MESSAGES, code)`), else
null. A malformed body, an HTML error page, or an unknown or differently-cased
code keeps only the status and the generic message; no part of an unrecognized
body reaches the page. A rejected `fetch` becomes `network` with
application-owned copy, never the browser's "Failed to fetch". A status 2xx
whose body is not a job status (for example an interstitial page) is a
`response` failure carrying that 2xx.

**Classification** (`classifyStatusPollFailure`, structure only):

| Failed status read | Class |
| :--- | :--- |
| no response (`network`), including an aborted hung request | transient |
| `WORKER_UNAVAILABLE` | transient |
| any other 5xx, with or without an envelope (`PROCESSING_FAILED` 500, edge 502/504) | transient |
| 408, 429 (`RATE_LIMITED`) | transient |
| a 2xx whose body is not a job status | transient |
| `NOT_FOUND`, `EXPIRED`, `ACCESS_REQUIRED`, `ACCESS_NOT_CONFIGURED` (503), `FORBIDDEN` | definitive |
| any other 4xx | definitive |

A dead tunnel reaches the browser as a **500 `PROCESSING_FAILED`**, not as
`WORKER_UNAVAILABLE`: the edge's HTML error page fails the Worker response
contract in `WorkerClient`. Treating every 5xx as transient is what makes the
browser tolerate it. The cost is bounded: a persistent 5xx (for example a
Worker view the control plane refuses) ends in the recoverable retry-exhausted
state below, not in a terminal card.

**Loop** (`src/lib/job-status-poller.ts`). Single flight: the next request is
scheduled only after the previous one settles, so at most one status request
per job is ever in flight, and a slow response delays the loop rather than
stacking requests. Healthy cadence 800 ms after each answer. Transient backoff
800 ms → 1.5 s → 3 s → 5 s (cap), reset by any successful read. A read not
settled after 15 s is aborted and counted as transient (healthy Production round
trips measured ~0.4 s). **Retry budget: 120 s of continuous outage**, measured
in elapsed time from the start of the first failed request, reset by any
successful read. It is sized against the Production tunnel as measured on
2026-09-29: each all-connection drop re-registered within 1–2 s of detection,
while a read caught in one can take up to the control plane's 30 s Worker
request budget to fail. Multi-minute outages (2026-09-17) are not ordinary
reconnects and end in the retry-exhausted state.

**Page state** (`src/lib/downloader-state.ts`). One reducer owns `phase`,
`job` and `error`, plus a browser-only `connectivity` of `connected`,
`reconnecting` or `retry_exhausted`. Every poll result is tagged with its job id
and polling-session generation and is dropped unless both match the current
state, so a reset, a replacing job, a superseded session or an unmount cannot be
overwritten by a late response; the loop itself also reports nothing after
`stop()`, which aborts its request in flight. History is derived from accepted
state and records only a job's own terminal status.

**What the person sees.**

| Situation | Screen |
| :--- | :--- |
| healthy | progress card, as before |
| transient failure | progress card with the last known progress, plus "Connection interrupted. Reconnecting…" / "Your download may still be running." — the phase stays `processing` and the job id is kept |
| recovered | the notice clears; progress continues; `ready` shows the ordinary complete card and download link |
| budget exhausted | last known progress, plus "We couldn't reconnect to the processing worker." / "Your download may still be running.", with **Retry status** (resumes the SAME job id at once, fresh budget; never resubmits or reanalyzes) and **Start over**; nothing is written to history |
| job `failed` / `cancelled` | PR #101's terminal card, unchanged: closed stage heading and canonical message |
| definitive status answer | the error card with the generic heading and the code's canonical message; not recorded as a failed job |

**Control-plane correction.** `handleDownloadStatus` answered any unexpected
non-`AppError` failure as `NOT_FOUND` (404), which would tell the browser a job
that may still be running does not exist. Its fallback is now
`PROCESSING_FAILED` (500, canonical message). Every definitive answer —
malformed id and missing job (`NOT_FOUND`), `EXPIRED`, access failures,
`WORKER_UNAVAILABLE` — was already an `AppError` and keeps its code. No public
error code was added.

**Separate, not changed here.** The Production named tunnel's repeated
all-connection QUIC drops (`timeout: no recent network activity`) are an
operational concern for a separate bounded tunnel-stability task; this PR does
not touch the cloudflared protocol or configuration. *(Later: the tunnel stays
auto → QUIC and unchanged; awake-host outages remain intermittent with an
unresolved origin, and the extended soak is a non-blocking follow-up, §11.)*

**Deployment.** Vercel-only. It is independent of the Worker version and was
intended to ship with the coordinated #101 + #102 rollout (§4k), which it did.

**Production acceptance (2026-09-30,
`PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001`, §11h;
*operator-measured*).** The deployed Vercel source is exact `main` `0f8bff3a…`,
and its served bundle carries the reconnect and **Retry status** copy. It was
first smoked against the unchanged Worker, then used for the mandatory YouTube
job through the real UI:

- **Ordinary polling.** Status polling stayed single-flight (never more than one
  status request in flight), exactly one `POST /api/download` was made, only
  one job id was ever polled, and exactly one durable Worker job was created.
- **Live browser reconnect — accepted.** Only the test browser was taken offline
  (browser-context network emulation), for about 12 s, while the job was
  `downloading`; the Production host, tunnel and Worker were not disrupted. The
  reconnect notice appeared, the failed reads backed off as designed, polling
  resumed on the **same job id** with no resubmission, the notice cleared, and
  the job reached `ready`. This was a controlled browser-only interruption, not
  a real tunnel outage; the deterministic source tests remain the proof of the
  outage-budget and retry-exhausted paths.

---

### 4m. Clear-HLS v2 (muxed fMP4) — DEPLOYED / PRODUCTION ACCEPTED (2026-10-01)

*Current state, recorded 2026-10-01 by
`HLS-V2-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001` (documentation only):*
**CLOSED / QUALIFIED / DEPLOYED / PRODUCTION ACCEPTED (2026-10-01).** PR #105
was merged on 2026-10-01 as `main` `88f26318…`. A release candidate built from
that exact merge was qualified and retained, then promoted Worker-only and
accepted on a controlled public fixture by
`HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002` (the Production record at the end
of this section; §11h). Source facts are GitHub-verifiable. Candidate,
qualification, fixture and Production facts are operator-measured evidence held
outside this repository; they are not CI (this repository has no CI).

*The design sections from here to the Production record were written by
`HLS-V2-ADAPTIVE-VOD-EXPANSION-001` while PR #105 was a Draft (branch
`feat/hls-v2-adaptive-vod-expansion-001`, base `main` `7f1ecdaa…`). Its review
qualification is history: SPLIT-07 `-06` ran on an isolated Docker host against
the reviewed PR head, before the merge, and no candidate was retained. It is
**not** the Production candidate's qualification, which is in the Production
record below.*

| State | Clear-HLS v2 |
| :--- | :--- |
| Implemented in merged source | **yes** — PR #105, merge `88f26318f5cf0434091ebd1e093e1017b1717f2f` (2026-10-01) |
| Qualified in a retained release candidate | **yes** — `sha256:99ddf3d8…` (`videofetch-worker:rc-88f26318f5cf-99ddf3d8c7a8`), SPLIT-07 `-06` PASS 57/57 against exact `88f26318…` |
| Deployed in Production | **yes** — 2026-10-01: a Worker-only promotion, accepted on the controlled public fixture (below); Vercel unchanged. Kept unchanged by the split-timestamp image `sha256:2efb85da…` (2026-10-02) and by the separate-audio image `sha256:262f5633…` (2026-10-03), whose fixture regressions each re-delivered the same bytes (§4n, §4o) |

#### What v2 adds — and the one thing it deliberately does not

Clear-HLS v1 (§4j) accepted one muxed MPEG-TS rendition. v2 admits exactly
**one** further shape:

- **muxed fMP4** — a finite, clear VOD media playlist whose one
  `#EXT-X-MAP:URI="…"` initialization map precedes every fragment, that
  declares `#EXT-X-VERSION` 6 or higher, with ordinary full-resource fMP4
  fragments, where the rendition itself carries the video and the audio.

It does **not** add separate HLS audio — a video-only rendition plus an
audio-only rendition, in MPEG-TS or fMP4. That is **BLOCKED — HLS AUDIO
PAIRING PROVENANCE INSUFFICIENT**. The pinned yt-dlp `2026.08.19`
(`sha256:1fa6733c…`) records a variant's `AUDIO` group only in an internal
`_audio_group_id`. `_parse_m3u8_formats_and_subtitles` pops that field from
every format before `-J` prints. So a video variant that references an audio
group and a video-only variant that references none are identical in every
field `-J` carries: both have `acodec: "none"` and the same key set. The only
association-like signals left are the audio format-id text
(`hls-<group>-<NAME>`), NAME/LANGUAGE labels and bitrate ranks
(`source_preference`). This task forbids every one of them as a pairing rule.
The finding was measured on deterministic masters with the exact Production
analysis argv, and the HLS-11 release child re-proves it inside the candidate
image. Such renditions still back no preset, and they are reported as
`unsupported_protocol` in `sourceQuality`. A future design would need either an
upstream relationship or an approved master-playlist seam.

*Pointer, added 2026-10-03: that master-playlist seam was later approved,
implemented and, on 2026-10-03, Production accepted for one narrow fMP4 + fMP4
family (§4o). The paragraph above records v2's own scope, and its yt-dlp
finding is still true.*

#### The v2 media-playlist grammar (`hls-media-playlist.ts`)

The v1 allowlist is unchanged (`HLS_V1_ALLOWED_TAGS`, seven tags). The v2
grammar (`HLS_V2_ALLOWED_TAGS`) adds exactly two tags. The parser holds every
playlist, MPEG-TS included, to it.

`#EXT-X-MAP` is admitted only as:

- exactly `URI="<reference>"`, a quoted string and no other attribute;
- at most once, and before the first `#EXTINF`, so one map applies to every
  fragment;
- a reference held to the fragment-reference grammar and its 2 KiB bound;
- in a playlist that declares exactly one `#EXT-X-VERSION` of **6 or higher**
  (RFC 8216 §7: `EXT-X-MAP` outside an I-frame playlist, and I-frame playlists
  are refused). A missing version or a lower one is refused as
  `incompatible_version`, a private reason with a fixed message, mapped to
  `FORMAT_UNAVAILABLE` at HLS-2. The version is never inferred, repaired or
  retained, and the existing 1–10 bound is unchanged. A playlist without a map
  keeps the v1 rule: any bounded version, or none.

`#EXT-X-INDEPENDENT-SEGMENTS` is admitted only as exactly that line — no colon,
no value, no attribute — at most once (`duplicate_tag`); any value-bearing
spelling is `malformed_tag_value`. It names no resource, range, key or order,
so it is validated and discarded: it is not retained in the model or the plan,
changes no request, ordering, acquisition or processing decision, and is not
read as evidence of a segment family, codec, keyframe structure or stream.
Common packagers emit it in fMP4 media playlists; the pinned FFmpeg `hls`
muxer writes `#EXT-X-VERSION:7` and `#EXT-X-INDEPENDENT-SEGMENTS` for
`-hls_flags independent_segments`. Because the grammar is shared, an MPEG-TS
playlist carrying the same exact line is admitted too (v1 refused it as an
unknown tag); it still parses to the unchanged v1 `mpegts` model, and nothing
else about the MPEG-TS path changes.

A `BYTERANGE` map attribute is refused as `byte_range`. Any other attribute, an
unquoted or empty URI, a second map (`duplicate_tag`) and a map after a
fragment has begun (`initialization_map_position`) are refused too. A playlist
without a map is the unchanged `mpegts` model, and one with a map is the
`fmp4` model: `{ segmentType, initializationMap: { reference }, fragments,
fragmentCount }`. Everything v1 refused is still refused: keys and session
keys, live/EVENT, missing `ENDLIST`, `EXT-X-BYTERANGE`, discontinuities, master
constructs, subtitles, I-frame playlists, `EXT-X-START`, `EXT-X-DATERANGE`,
`EXT-X-GAP`, the low-latency tags and every other unknown tag.

#### Acquisition, processing and the lifecycle boundary

- **HLS-2** resolves the map against the final (post-redirect) playlist URL
  through the same static policy and 4 KiB bound as a fragment. An
  unacceptable map is `initialization_map_url_invalid` → `FORMAT_UNAVAILABLE`,
  before any fragment is resolved. The map is not fetched here.
- **HLS-3** (`acquireClearHlsFmp4`) fetches the map FIRST, through the same
  one-logical-`safeGet()`-per-resource primitive, then each fragment
  sequentially, into one file, `hls-source.fmp4`. The map is held to the same
  64 MiB per-resource ceiling and counts against the ONE actual-byte aggregate
  limit. It is not a fragment for progress. The v1 MPEG-TS path keeps its
  exact requests, names and bounds; each entry point refuses the other
  family's plan (`invalid_plan`). The same deadline, cancellation,
  finalization barrier and commit point apply.
- **HLS-4** (`processClearHlsFmp4ToMp4`) probes the source with the explicit
  `mov` demuxer and requires exactly one video and one audio stream. It
  remuxes with the v1 argv, token for token, except `-f mov` for `-f mpegts`,
  and validates the produced and final MP4 as in v1. A video-only fMP4
  rendition is refused by the real ffprobe before any FFmpeg run. No encoder
  is ever named: the pinned FFmpeg `5.1.9` stream-copied a real
  `styp`/`sidx`/`moof`/`mdat` CMAF concatenation into a faststart MP4 with every
  packet byte-identical.
- The **execution seam** (`hls-execution.server.ts`) learns the family only
  from the fresh playlist HLS-2 fetched. It dispatches without fallback, and
  every primitive re-checks the family it was handed. Downloading remains
  network acquisition only. No ffprobe or FFmpeg runs until the durable job
  is `processing` — pinned by `hls-v2-execution-boundary.server.test.ts`
  through the production composition, and measured again in the release
  image.

#### Workspace, public contract, `sourceQuality`

- **Workspace.** Unchanged at `2 × maxFileSize`. The fMP4 aggregate is ONE
  input file whose map is counted inside the same actual-byte bound, so input
  ≤ max, output ≤ max and input + output ≤ 2 × max.
- **Public contract.** Unchanged. An HLS-backed preset is still an ordinary
  `mp4` preset with video and audio. The browser never learns the segment
  family, and no schema, error code or Vercel change is involved.
- **`sourceQuality`.** Analysis never fetches a media playlist, so it cannot
  tell MPEG-TS from fMP4. A muxed m3u8_native rendition with proven video and
  audio was already advertised and counted as deliverable under v1. v2 changes
  what happens at job time: such an fMP4 rendition used to fail the HLS-2
  preflight with `FORMAT_UNAVAILABLE`, and it now completes. Unsupported shapes
  keep the existing generic browser copy.

#### Release-image qualification: HLS-11 and SPLIT-07 `-06`

`deploy/acceptance/ytdlp-generic/hls11-full-path.mjs`
(`hls11-release-image-full-path-01`, 159 mandatory checks) runs inside the
candidate image, offline, with its own `--add-host`
(`hls11-fixture.example.invalid`). It is a new mandatory child beside the
unchanged HLS-09. It covers:

- a 1920x1080 MPEG-TS control and a 1920x1080 fMP4 rendition (4 × 1 s,
  bit-exact recipes) from real pinned-yt-dlp analysis to `ready`. The fMP4
  playlist is the pinned FFmpeg's own `-hls_flags independent_segments`
  output, served verbatim: `#EXT-X-VERSION:7` and the no-value
  `#EXT-X-INDEPENDENT-SEGMENTS`;
- the v2 grammar measured with the candidate's parser on that text: the
  declaration derives no state (the model equals the model without it),
  version 6 is admitted into the same model, and versions 5, 1 and none are
  refused;
- the durable status at every playlist, map and fragment request
  (`downloading`), every ffprobe/FFmpeg (`processing`) and the upload
  (`uploading`);
- the delivered MP4's streams, geometry, duration, faststart layout and packet
  preservation;
- eight fail-closed negatives — a byte-range map, an encrypted playlist, a 404
  map, a budget that is exceeded only because the map counts, a video-only
  rendition whose master claims audio, and three grammar refusals before the
  map is requested: version 5, no version, and a valued
  `EXT-X-INDEPENDENT-SEGMENTS`;
- the split-master pairing case.

SPLIT-07 moves to `split07-release-image-candidate-06`; `-05` is historical and
stays valid for the images it qualified. Mutation controls showed the gate
catches:

- skipping the map fetch;
- admitting an audio-less rendition;
- running FFmpeg while `downloading`;
- excluding the map from the byte budget;
- dropping audio from the output;
- removing the fMP4 version gate (M6: the version-5 and no-version negatives
  reach `ready`);
- removing the independent-segments admission (M7: the fMP4 positive fails at
  HLS-2).

#### Deployment and follow-ups

Worker-only, with no Vercel step — as planned at PR #105 time, and as executed
on 2026-10-01 under its own authorization: merge, a retained release candidate
passing SPLIT-07 `-06`, promotion, and real-source regressions that included
the accepted clear-HLS v1 source (Production record below). Tracked in §11:
separate HLS audio pairing (blocked). The earlier
`EXT-X-INDEPENDENT-SEGMENTS` follow-up was folded into this PR at independent
review: the exact no-value tag is now admitted and discarded (above).

#### Production record — `HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002` (2026-10-01)

*Recorded by `HLS-V2-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`
(documentation only; it re-measured nothing). Every fact here is accepted
operator-measured evidence held outside this repository, not CI: the
release-candidate qualification (SHA-256 manifest `13d18747…`), the fixture
publication (`6931f98d…`) and the rollout (`8cfbfbbb…`, privacy-scanned).*

`HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-001` stopped earlier the same day before
any Production action: no public muxed-fMP4 HLS source it surveyed satisfied
the supported shape (a master whose one muxed variant declares video and audio,
over a URI-only-map fMP4 media playlist). `HLS-V2-PUBLIC-ACCEPTANCE-FIXTURE-001`
then published the controlled fixture below, and `…-002` ran the rollout.

| | |
| :--- | :--- |
| Source | `main` `88f26318f5cf0434091ebd1e093e1017b1717f2f`, tree `55eb5456cdf9d9f1d7494da861ae1c9308bf86db` (PR #105 merge); no newer commit and no open PR at qualification, at promotion or at this record |
| Candidate | `sha256:99ddf3d8c7a87e6e708a7aaa469524a234b14658473cdba77fdfbe993b9618b7`, retained as `videofetch-worker:rc-88f26318f5cf-99ddf3d8c7a8` (tagged from the immutable id; the build's temporary tag removed). Built in the Production VM by the committed SPLIT-07 driver from a clean clone at the exact merge, used as both release context and harness; Production `latest` and the running Worker were unchanged throughout |
| Qualification | `split07-release-image-candidate-06` PASS 57/57 — the 56 required checks plus `image/architecture-matches-the-accepted-worker`, which is recorded when a Production Worker exists — parent `b7aea081c37bd02de55acfbd1e83f203b1a72b74d9f6084d8d57e7f38e58ac42`: SPLIT-06 mp4 141/141, webm 141/141, HLS-09 146/146, DASH-01 142/142, HLS-11 159/159; every candidate run named the same immutable id, with no network. Runtime Node `v22.23.2`, Python `3.11.2`, yt-dlp `2026.08.19` (`sha256:1fa6733c…`), FFmpeg and ffprobe `5.1.9`; `/app` equals the commit (297 files). Re-validated with the committed validators before the promotion, with no problem |
| Fixture | `Papi299/videofetch-hls-v2-acceptance-fixture` at commit `9c84f33bdf26276a0f4624a48450de1cc09c3747` (tree `9068ee03316fd7e6fb54e951361cdfd318b5b88e`), on GitHub Pages; submitted page `https://papi299.github.io/videofetch-hls-v2-acceptance-fixture/`. A separate repository, not part of this one. Synthetic acceptance material, not user content: the unmodified output of this repository's HLS-11 `v2-fmp4` recipe (`fixtures/hls11-media.mjs`; a `testsrc2` pattern and a 440 Hz tone) packaged by FFmpeg `5.1.9` — a 1920×1080 H.264 + AAC-LC rendition, `init.mp4` and 4 × 1 s fragments — under a one-variant master with `CODECS="avc1.640028,mp4a.40.2"` and no `AUDIO` group |
| Fixture preflight | Before the retag, from inside the running Production Worker, through the media namespace and the egress boundary, with the Product's own lookup and `safeGet` (no redirect followed): four public IPv4 answers, IPv4 pinned; the page, the master, the media playlist, the map and the four fragments all HTTP 200 with identity encoding, byte-equal to the fixture's committed `SHA256SUMS`; the master and the media playlist in the exact supported shape |
| Promotion | Worker only. `videofetch-worker:latest` ← `sha256:99ddf3d8…` by immutable id at 22:20:05.722Z; only `videofetch-worker.service` stopped and started (health back after 1.3 s); startup, boundary, custody and liveness gates passed; accepted 22:35:57Z under a 75-minute dead-man rule. The task's first run that evening stopped before any mutation, because the operator access-secret intake was not yet in place |
| Generic regression | The established YouTube case `S_XfAWeXRFQ`, `preset:1080`, through the normal UI: durable `ready`; 393,827,511 bytes, equal to its durable `fileSize` and byte-identical to the 2026-09-30 accepted delivery |
| Clear-HLS v1 regression | The HLS-10 Mux source, `preset:144`: durable `ready`, VideoFetch-owned MPEG-TS acquisition; 20,049,865 bytes, byte-identical to the HLS-10 accepted delivery |
| Clear-HLS v2 acceptance | The fixture page through Vercel → Cloudflare Access/Tunnel → the Production Worker → the real media namespace/nftables → public DNS → GitHub Pages HTTPS/CDN → VideoFetch-owned playlist, map and fragment acquisition → the real ffprobe/FFmpeg → the R2 broker and upload → signed delivery. Analysis offered `preset:best` and `preset:1080` with the clear-HLS public facts, `sourceQuality` 1080 observed and deliverable with nothing withheld, and no playlist, map, fragment or raw format id in the public response. The `preset:1080` job ran `queued → analyzing → downloading → processing → uploading → ready` (durable), with only the Worker's own process running while `downloading`, into `hls-source.fmp4` |
| Delivered output | 363,260 bytes, equal to the durable `fileSize`: a faststart MP4 (`ftyp`, `moov` before `mdat`, no `moof`/`mvex`) with one H.264 High@4.0 1920×1080 stream (100 packets) and one AAC-LC 48 kHz mono stream (189 packets), 4.032 s — byte-identical to the merged source's offline dry run against the same fixture |
| Stability and logs | 11/11 VM and 11/11 control-plane samples over 5 minutes; no error-class Worker log line, and no fixture, playlist or object-store name in the Worker's container log |
| Unchanged | Vercel (`dpl_DrDdgct3…`), Cloudflare Access/Tunnel (cloudflared the same process, config unchanged, auto → QUIC), R2 and the broker, `worker.env` (`3583770c…`), the systemd units, nftables and the media namespace, Lima, and the fixture repository; no image deleted |
| Rollback | `sha256:db11b5ba…` (`videofetch-worker:rc-0f8bff3aad27-db11b5ba547f`) verified as the immediate rollback; not used |
| VM | Stopped → Stopped |

**What it proves, and what it does not.** The controlled fixture proves the
supported muxed-fMP4 clear-HLS v2 shape over the real Production
network/storage/control path; it does not establish general third-party
HLS/CMAF compatibility, compatibility with other CDNs or packagers, byte-range
fMP4, encrypted or live HLS, or discontinuities. Before the promotion the old
Worker's analysis advertised the same fixture presets, because analysis cannot
see the segment family, so the completed job — not the analysis — is the v2
proof. Real-public segmented-DASH compatibility was not re-proven by the HLS-v2
rollout; the deployed segmented-DASH scope and the candidate's DASH-01 release
qualification remain the evidence. Separate HLS audio stays **BLOCKED — HLS
AUDIO PAIRING PROVENANCE INSUFFICIENT**: no heuristic pairing was implemented
or accepted.

### 4n. Split-merge timestamp preservation — CLOSED / QUALIFIED / DEPLOYED / PRODUCTION ACCEPTED (2026-10-02)

*Current state, recorded 2026-10-02 by
`SPLIT-TIMESTAMP-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001` (documentation
only; it re-measured nothing):* **CLOSED / QUALIFIED / DEPLOYED / PRODUCTION
ACCEPTED (2026-10-02).** PR #107 was merged on 2026-10-02 as `main`
`8ab70200…`. A release candidate built from that exact merge was qualified under
SPLIT-07 `-07` and retained, then promoted Worker-only and accepted on a real
Production split job (the qualification and Production records at the end of
this section; §11h). Source facts are GitHub-verifiable. Candidate,
qualification and Production facts are operator-measured evidence held outside
this repository, and the Vercel facts are provider-observed; none of them is CI
(this repository has no CI).

*Current-state note, added 2026-10-03 by
`HLS-SEPARATE-AUDIO-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`: on
2026-10-03 the separate-audio image `sha256:262f5633…` superseded
`sha256:2efb85da…`. It keeps this merge unchanged (`src/services/processing` is
identical between `8ab70200…` and `34c9567a…`, *repository-verifiable*) and
reuses its MP4 synchronization for the separate-audio halves. Its SPLIT-07
`-09` qualification passed the SPLIT-06 offset pairs, DASH-01 `-02` and SYNC-01
again. Its live separate-audio job was the first Production job to carry a
non-zero source offset through this MP4 policy: +478,000 µs → +478,000 µs, Δ
0 µs, tolerance 1,099 µs (§4o). `sha256:2efb85da…` is now the immediate Worker
rollback.*

*The sections from here to the qualification record were written on 2026-10-02
by `SPLIT-MERGE-TIMESTAMP-PRESERVATION-HARDENING-001` during the review of
PR #107 (branch `fix/split-merge-timestamp-preservation-001`, from base `main`
`73176b20…`). Their audit, trial and mutation-control facts are operator-measured
on a disposable, non-deployable image; that trial is **not** the release
qualification, which is in the record below.*

| State | |
| :--- | :--- |
| Defect | **CONFIRMED** by `SPLIT-MERGE-TIMESTAMP-PRESERVATION-AUDIT-001` (2026-10-02, read-only) |
| Source correction | **MERGED** — PR #107, merge `8ab702002d70205e4c506559503e58414cb52540`, tree `79c79acffc6ade18476f3b5984d445686bca4e36` (2026-10-02) |
| Release image | **QUALIFIED** — `sha256:2efb85da…` (`videofetch-worker:rc-8ab702002d70-2efb85da9646`), SPLIT-07 `-07` PASS 62/62 against exact `8ab70200…` (record below) |
| Production Worker | `sha256:2efb85da…` from 2026-10-02 12:23:52.407Z until 2026-10-03 15:19:33.868Z — a Worker-only promotion; Vercel unchanged. Superseded by the separate-audio image `sha256:262f5633…`, which keeps this merge unchanged (§4o). `sha256:2efb85da…` is now the immediate Worker rollback, and `sha256:99ddf3d8…` (§4m), which carries the defect, a deeper one |
| Production re-acceptance | **COMPLETE** — accepted 2026-10-02 12:39:15.633Z on a real `preset:1080` split job (record below). The live source was zero-aligned, so the non-zero timing proof is the qualification record |

**The defect.** `buildSplitMergeArgs()` named both halves as separate inputs
and nothing else about time. The pinned FFmpeg 5.1.9 gives each input its own
`ts_offset = -start_time`, so each half was re-based to zero on its own and any
relative A/V offset the source carried was erased. The audit measured 400–471 ms
offsets destroyed in MP4 and WebM pairs. `-copyts -start_at_zero` uses the
same per-input formula and does not help. `-copyts -avoid_negative_ts
make_zero` keeps the offset but shifts by the lowest DTS and un-hides
edit-list-trimmed media (AAC priming, video pre-roll). The merge has been
product-reachable since SPLIT-05 (progressive split pairs) and segmented DASH
(§4k). The accepted evidence could not see it: SPLIT-06 (`-04`) and DASH-01
(`-01`) hashed packet payloads and checked duration to ±0.25 s. The DASH-01
fixture's own 83.3 ms offset (B-frame composition delay, video late) was
erased in every accepted run, including the SPLIT-07 `-06` qualification of the
image then in Production, `sha256:99ddf3d8…`.

**The correction** (`src/services/processing/merge-sync.ts`,
`matroska-codec-delay.server.ts`, `ffprobe.server.ts`, `ffmpeg.server.ts`):

- The merge's two INPUT probes also read `format.start_time`
  (`probeLocalMediaWithStartTime`), parsed strictly from ffprobe's six-decimal
  `%f` text into integer microseconds and bounded at |t| < 2³¹ s. A missing,
  `N/A`, malformed or out-of-bound start is `PROCESSING_FAILED` before the
  merge, because `-isync` silently does nothing for an unknown start. Every
  other `probeLocalMedia()` caller — clear-HLS processing (MPEG-TS and fMP4:
  its source, produced and final probes) and the merge's own output probe —
  keeps the byte-identical untimed command and result, so a muxed job never
  fails for timing metadata it does not need.
- A closed decision type, not argument strings. **MP4:** the half that starts
  first is the reference — `-isync 0` before the audio input when the video
  starts first or both start together, `-isync 1` before the video input when
  the audio starts first. **WebM:** the audio is synced to the video
  (`-isync 0`). For Opus it is preceded by `-itsoffset <CodecDelay>`, because
  the pinned Matroska demuxer subtracts `CodecDelay` and the pinned muxer does
  not add it back. The value is read from the half's own header by a bounded,
  single-purpose reader (1 MiB, 1,024 elements, depth 3, exactly one audio
  TrackEntry, allowlisted elements, `O_NOFOLLOW`, fail-closed, no detail in
  errors), quantized through the 48 kHz Opus clock and printed with six
  decimals. A Vorbis track declaring a `CodecDelay` is refused.
- Every earlier merge protection is unchanged: `-n`, `-nostdin`, explicit
  demuxers, per-input `-protocol_whitelist file`, explicit maps, stream copy
  (`-c:v copy -c:a copy`),
  metadata and chapter stripping, no `-shortest`, MP4 `+faststart`,
  containment, no-clobber, the size gate, shape validation, cancellation,
  timeout and sanitized errors. `-copyts`, `-start_at_zero`,
  `-avoid_negative_ts` and `-shortest` stay absent, and no caller value,
  duration or upstream metadata participates.
- No change to the lifecycle (every ffprobe/FFmpeg still runs at
  `processing`), the `merge-split` workspace footprint (2), acquisition, the
  execution-plan vocabulary or the browser/public API.

**Acceptance.** SPLIT-06 moves to `split06-deterministic-full-path-05` (a
zero-aligned and a 0.5 s-offset pair, each through the full path, measured
against a pre-job packet-timestamp oracle). DASH-01 moves to
`dash01-release-image-full-path-02` (the same oracle, plus the pre-job merge
policy). The new SYNC-01 child (`sync01-release-image-merge-timing-01`) runs a
19-case MP4/WebM timing matrix with decoded flash/click events, checks that
zero-aligned controls are identical to the historical merge, and runs an
oracle-sensitivity control. SPLIT-07 moves to
`split07-release-image-candidate-07`, which requires all of them. `-06` stays
valid for exactly what it proved. Mutation controls (`SYNC-01.md`) show the
children fail, for the intended reason, against each of eleven bad
implementations, including the exact pre-correction Production argv (the merge
`sha256:99ddf3d8…` and every earlier Worker ran).

**HLS separate-audio dependency.** `HLS-SEPARATE-AUDIO-PAIRING-001` is not
implemented here; it was blocked because yt-dlp exposes no pairing provenance
(§4m). The separate fMP4 + fMP4 clear-HLS processor that
`HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001` later implemented in source,
pairing from a Master Playlist instead (§4o), reuses this MP4 synchronization
policy (a lower-level local-media seam, not the split-plan types), **not** the
`-copyts -avoid_negative_ts make_zero` command its design investigation used.

**Rollout — complete.** The four stages ran in order on 2026-10-02, each under
its own authorization:

1. source review and merge (PR #107, merged 11:35:57Z);
2. a release candidate built from merged `main` and qualified by SPLIT-07
   `-07`;
3. Worker-only promotion;
4. Production re-acceptance on a real split job.

Merging PR #107 alone did not change the running Worker: Production split and
segmented-DASH merges kept the defect until the 12:23:52Z promotion recorded
below.

#### Release qualification — `SPLIT-MERGE-TIMESTAMP-SPLIT07B-RETAINED-RC-QUALIFICATION-001` (2026-10-02)

*Recorded by `SPLIT-TIMESTAMP-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`
(documentation only). Operator-measured evidence held outside this repository,
not CI: 50 evidence files plus the `SHA256SUMS` manifest (51 files total);
manifest SHA-256
`684ebb695689e8ea9444809aaab0606921ff00212d287d973c612d7037330b28`.*

| | |
| :--- | :--- |
| Source | `main` `8ab702002d70205e4c506559503e58414cb52540`, tree `79c79acffc6ade18476f3b5984d445686bca4e36` (PR #107 merge); no newer commit and no open PR at qualification, at promotion or at this record |
| Build | Exactly one build, by the committed SPLIT-07 driver in the Production VM, from one clean clone at the exact merge used as both release context and harness; `Dockerfile.worker`, `.dockerignore` and the package files identical to `88f26318…`. Production `latest` and the running Worker were unchanged throughout |
| Candidate | `sha256:2efb85da964644806e7c2d163f108ab2b5d20026c269b73c0677a162d37d7870` — arm64, 329,346,641 bytes, 15 layers (the first 12 identical to those of `sha256:99ddf3d8…`); retained as `videofetch-worker:rc-8ab702002d70-2efb85da9646`, tagged from the immutable id after validation, with the build's temporary tag removed. Runtime Node `v22.23.2`, Python `3.11.2`, yt-dlp `2026.08.19` (`sha256:1fa6733c…`), FFmpeg and ffprobe `5.1.9-0+deb12u1`, user `node`; `/app` equals the commit (310 files) |
| Parent | `split07-release-image-candidate-07` **PASS**, 62 checks, all passing: the 61 required checks, each exactly once, plus the conditional `image/architecture-matches-the-accepted-worker`. Record SHA-256 `e313e03c2e6912a8a0fc611fcf00acb70e22f8e46568141dc51bdece3a4c6919`. All twelve required candidate runs named the same immutable id, with network `none`, and the harness was verified at all nine checkpoints |
| SPLIT-06 mp4 | `split06-deterministic-full-path-05` PASS 252/252, `43f94160150001a37d30a0d92a031bb017fde82c5a4f8480f6c6e6251cbcccba`. Offset pair 476,009 µs → 476,009 µs (tolerance 1,120 µs); control pair 0 → 0 µs |
| SPLIT-06 webm | `split06-deterministic-full-path-05` PASS 252/252, `55f2d450f5634baede1aec5b2509d33cba8dfac144f4c13f84241930b9156f5e`. Offset pair 486,000 µs → 486,000 µs (tolerance 2,000 µs); control pair −7,000 → −7,000 µs |
| HLS-09 | `hls09-release-image-full-path-02` PASS 146/146, `0d7a95c3655207da3adb0827eecb31ac598ff04045dbf830da9d7855bc0e4f20` |
| DASH-01 | `dash01-release-image-full-path-02` PASS 156/156, `9900d480ecec6d44f9c2e8f8768761674bc5d8e617c0abb9ced37f18a86df85c`. In both pairings the source's −83,333 µs offset became −83,008 µs in the output (Δ +326 µs, tolerance 1,104 µs), and the observed merge options equalled the pre-job policy |
| HLS-11 | `hls11-release-image-full-path-01` PASS 159/159, `4114bbacda7bba9122c8601ad74dc2aded638fcee17b64a3b258dbbf16581b45` |
| SYNC-01 | `sync01-release-image-merge-timing-01` PASS 281/281, `eb7e0f404538c22755540340acfb5f4a956974bb620f303e0fce54e9c223d448`. Worst MP4 delta −667 µs (tolerance 1,086 µs), worst WebM −1,000 µs (tolerance 2,000 µs); all 19 decoded flash/click events preserved within 1,000 µs; the five zero-aligned controls identical to the historical merge; the oracle-sensitivity control detected −456,000 µs and −471,000 µs |
| Re-validation | Before the promotion, the retained parent and child bytes were re-read and the committed validators re-run against them, with no problem; nothing was regenerated or re-run |
| VM | Stopped → Stopped |

#### Production record — `SPLIT-MERGE-TIMESTAMP-PRODUCTION-PROMOTION-REACCEPTANCE-001` (2026-10-02)

*Recorded by `SPLIT-TIMESTAMP-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`
(documentation only; it re-measured nothing). The Production facts are accepted
operator-measured evidence held outside this repository, not CI: 107 evidence
files plus the `SHA256SUMS` manifest (108 files total); manifest SHA-256
`bc66fdbbf6d73befd26a864e3ceaf56a9b7f892bcd4ec40b6b3c8352b28be768`,
privacy-scanned. The image identity is the operator's measurement, not a
provider attestation. The Vercel facts are provider-observed (read-only).*

| | |
| :--- | :--- |
| Gates before mutation | GitHub `main` exactly `8ab70200…` with no open PR. The RC tag resolved to the qualified id, with the qualified size, layers and runtime. The retained `-07` evidence re-validated (above). Vercel Production `dpl_DrDdgct3…` READY with both Production aliases. The old Worker `sha256:99ddf3d8…` healthy: every boundary verifier, the six dependency units, custody and the tunnel passing, no active or queued job, an empty workspace. Stage A (render, private access, diagnostics, sites, the canonical missing-job and malformed-job answers) passed on the old Worker, and an analysis-only check found `preset:1080` still advertised for the YouTube source |
| Promotion | Worker only. `videofetch-worker:latest` ← `sha256:2efb85da…` by immutable id at 12:23:52.407Z; only `videofetch-worker.service` stopped and started (stop 0.129 s, start 0.144 s, health back after 0.821 s). New container `7787ebd0…`, MainPID 11564, NRestarts 0, user `node`. No rebuild, pull, cloudflared restart, Vercel deployment or provider/configuration mutation. A 75-minute dead-man rollback to `sha256:99ddf3d8…` was armed at the retag (deadline 13:38:52Z) and cancelled by the acceptance at 12:39:15.633Z; it never executed |
| Post-promotion gates | Health, the safe-egress, workspace, DNS and broker/GID verifiers, the six dependency units, custody (forbidden names absent, required names present) and Stage A passed on the new Worker, and the first liveness tick of the new epoch was `healthy` (12:27:50Z). `worker.env` (`3583770c…`), the unit files, nftables and the media namespace were unchanged; cloudflared stayed the same process with 0 restarts |
| Live split job | YouTube `https://www.youtube.com/watch?v=S_XfAWeXRFQ`, `preset:1080`, through the normal Production UI and control plane. It executed as video half + audio half → `merge-split` → MP4: the job's workspace held `video-source.mp4` (video only) and `audio-source.m4a` (audio only), both input probes were the new timed probes, and one FFmpeg stream-copy merge carried the expected `-isync 0` before the audio input. This is private process observation; none of it reaches a browser response |
| Lifecycle (durable) | `queued` 12:28:38.065Z → `analyzing` 12:28:38.074Z → `downloading` 12:28:41.105Z → `processing` 12:29:09.264Z → `uploading` 12:29:11.044Z → `ready` 12:29:43.984Z. yt-dlp and every `.part` file only while analyzing/downloading; the first ffprobe at 12:29:09.333Z, after `processing` began, and no media FFmpeg during `downloading`; no retry or restart; the workspace empty after `ready` |
| Delivered output | Through the ordinary Download File route and its signed object-store redirect: 393,827,511 bytes, equal to the durable `fileSize`; a faststart MP4 with one H.264 High 1920×1080 25 fps stream (40,288 packets) and one AAC-LC 44.1 kHz stereo stream (69,405 packets), 1611.58 s; full decode clean. Every video and audio packet was payload-identical to its source half |
| Timing | The live source was **zero-aligned**: video and audio both first presented at 0 µs. Output relative offset 0 µs; Δ 0 µs against a tolerance of 1,101 µs. The output was byte-identical to the historical `sha256:99ddf3d8…` delivery of the same source (`542c3884…`), as expected for zero-aligned input. This live job is **not** a non-zero timing discriminator |
| Clear-HLS v2 regression | The controlled fixture at `preset:1080` → durable `ready`; 363,260 bytes, byte-identical to the 2026-10-01 accepted delivery. Regression evidence only |
| Privacy | No analysis, job-creation or status response carried a source format id, source URL, signed query, raw yt-dlp field, start time, `CodecDelay`, synchronization option, workspace path or ffprobe output |
| Stability and logs | 11/11 VM and 11/11 control-plane samples over 5 minutes, 0 Product 5xx, NRestarts 0; no error-class Worker log line since the retag; exactly the one promotion stop/start |
| Cold boot | A final VM stop/start brought the Worker up from `latest` → `sha256:2efb85da…`, with every startup, boundary and configuration gate passing |
| Unchanged | Vercel (`dpl_DrDdgct3…`), Cloudflare Access/Tunnel (cloudflared auto → QUIC, config unchanged), R2 and the broker, `worker.env`, the systemd units, nftables and the media namespace, Lima and the fixture repository; no image deleted |
| Rollback | `sha256:99ddf3d8…` (`videofetch-worker:rc-88f26318f5cf-99ddf3d8c7a8`) verified as the immediate rollback; not used. `sha256:db11b5ba…` is the next deeper one |
| VM | Stopped → Stopped |

**What it proves, and what it does not.** The live job proves real split
routing, the new timed input probes and merge policy executing in Production,
the complete Product lifecycle, a correct stream-copy output and no
zero-aligned regression. It does **not** prove the original non-zero offset
failure live: the Production source was zero-aligned. The non-zero correction
rests on the qualification record above — the SPLIT-06 offset pairs, DASH-01's
83.3 ms fixture offset and SYNC-01's 19-case matrix. No real-public
segmented-DASH job was run, so real-public segmented-DASH compatibility was not
re-proven by this rollout. Separate HLS audio stays **BLOCKED — HLS AUDIO
PAIRING PROVENANCE INSUFFICIENT**: this rollout deployed only the MP4
synchronization policy. The fMP4 + fMP4 merge that
`HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001` later implemented in source
reuses that policy (§4o); this rollout did not contain it.

### 4o. Separate-audio clear HLS — CLOSED / QUALIFIED / DEPLOYED / PRODUCTION ACCEPTED (2026-10-03)

*Current state, recorded 2026-10-03 by
`HLS-SEPARATE-AUDIO-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`
(documentation only; it re-measured nothing):* **CLOSED / QUALIFIED / DEPLOYED
/ PRODUCTION ACCEPTED (2026-10-03).**

- **Source.** PR #109 was merged on 2026-10-02 as `main` `b095dfa1…`, and
  PR #110's release-acceptance hardening on 2026-10-03 as `main` `34c9567a…`
  (tree `cda1df8a…`), with no `src/` byte changed. `34c9567a…` is the accepted
  Worker source.
- **Historical `-08`.** The first candidate, built from `b095dfa1…`, passed the
  then-current SPLIT-07 `-08` (67/67). Its HLS-12 `-01` child never exercised
  the ONE acquisition deadline the two halves share, so that `-08` record could
  not authorize a promotion. It stays historical (record below).
- **Hardening.** HLS-12 `-02` adds the `neg-deadline` case (214 checks), and
  SPLIT-07 `-09` requires it (record below).
- **Qualification under `-09`.** A fresh build from exact `main` `34c9567a…`
  passed SPLIT-07 `-09` 67/67, including HLS-12 `-02` 214/214. The build ran,
  and every one of its steps resolved from the build cache, because every
  Worker runtime input is byte-identical to `b095dfa1…`. It therefore produced
  the same immutable image as the `-08` candidate, `sha256:262f5633…`: the same
  runtime bytes under two qualification generations. The `-09` record is the
  promotion authority, and the `-08` record stays historical (record below).
- **Fixture.** A controlled public separate-audio fixture was published and
  qualified in its own repository (record below).
- **Production.** `HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001`
  promoted that image Worker-only on 2026-10-03 and accepted it live, including
  the first live non-zero timing discriminator in Production (record below;
  §11h). No Vercel deployment and no rollback.

Read literally, stage 3 of the hardening record below names the `-08` image id,
`sha256:262f5633…`, as never to be promoted, and that same id was promoted: the
fresh `-09` build resolved to identical bytes. What the clause guarded against,
a promotion on the authority of the `-08` qualification, did not happen. The
authority is the fresh `-09` record.

Source facts are GitHub-verifiable. Candidate, qualification, fixture and
Production facts are operator-measured evidence held outside this repository,
and the Vercel facts are provider-observed; none of them is CI (this repository
has no CI). The running image's identity is the operator's measurement: GitHub
does not attest it.

*Superseded state, recorded 2026-10-03 by
`HLS-SEPARATE-AUDIO-HLS12-SHARED-DEADLINE-HARDENING-001` before the `-09`
qualification and the promotion (acceptance tooling and documentation only; it
changes no Product runtime byte). The current state above supersedes it:*
**SOURCE IMPLEMENTATION UNCHANGED — RELEASE ACCEPTANCE HARDENING REQUIRED
BEFORE PROMOTION.**

- **Merge.** PR #109 was merged on 2026-10-02 as `main` `b095dfa1…`.
- **The `-08` candidate.** A release candidate built from that exact merge
  passed the then-current SPLIT-07 `-08` and was retained (the qualification
  record at the end of this section).
- **The gap.** Operator review then found that its HLS-12 `-01` child never
  exercised the ONE acquisition deadline the two halves share. The runtime
  implements that deadline and its unit tests cover it; the release acceptance
  did not.
- **Consequence.** That candidate is retained as historical evidence and is
  **not promotable**.
- **The hardening.** The PR that wrote this record hardens the acceptance:
  HLS-12 `-02` and SPLIT-07 `-09` (the hardening record at the end of this
  section). Wherever this paragraph appears on `main`, that hardening was
  merged with it.
- **Before promotion.** Promoting a separate-audio Worker requires a new
  candidate qualified under SPLIT-07 `-09`.

Source facts are GitHub-verifiable. Candidate, qualification and
development-image facts are operator-measured evidence held outside this
repository; none of them is CI (this repository has no CI).

*The record from here through its **Rollout** list is
`HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001`'s, as merged, and describes
2026-10-02. Where it says that no SPLIT-07 `-08` record has been produced, that
the full `-08` qualification has not been run, that a candidate is to be
qualified by `-08`, that the Production Worker does not carry separate HLS
audio, that Production acceptance is pending, or that Production offers no
separate HLS audio, the records at the end of this section supersede it.*

*Recorded 2026-10-02 by `HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001`. It
was written during the review of the PR that carries the implementation
(branch `feat/hls-separate-audio-pairing-001`, from base `main` `eb1c3d11…`,
tree `88e258f2…`). The source facts are GitHub-verifiable in that PR. Wherever
this section appears on `main`, the implementation it describes was merged
with it. Release qualification and Production acceptance are separate, later,
operator-measured stages, and this record attests neither. The
development-image measurements below are operator-measured on a disposable,
non-deployable image. They are not the release qualification and not CI (this
repository has no CI).*

| State | |
| :--- | :--- |
| yt-dlp provenance | **Still insufficient**: the pinned yt-dlp `2026.08.19` pops its internal `_audio_group_id` from every HLS format before `-J` (§4m). yt-dlp is not, and does not become, the pairing authority |
| Design | `HLS-SEPARATE-AUDIO-PAIRING-DESIGN-001`: **VIABLE** — a standards-based seam over a Master Playlist that VideoFetch fetches itself |
| Source | **IMPLEMENTED** by the PR above. Review and merge are the repository stage, distinct from release qualification and Production deployment |
| Release image | **not qualified**: no SPLIT-07 `-08` record has been produced |
| Production Worker | **unchanged**: still `sha256:2efb85da…` (§4n), which does not carry separate HLS audio |
| Production acceptance | **pending**: needs a separately authorized promotion of a qualified Worker image that contains the implementation, then acceptance on a separately authorized controlled source |

**The authority.** The pairing authority is no longer yt-dlp. RFC 8216
§4.3.4.2 defines the relationship: a variant's `EXT-X-STREAM-INF` `AUDIO`
attribute names the `GROUP-ID` of `EXT-X-MEDIA` renditions of `TYPE=AUDIO`.
VideoFetch reads that relationship only from the Master Playlist **it fetches
itself**. yt-dlp's `manifest_url` only locates that master. yt-dlp's format
rows only *nominate* a video candidate, and nothing in them decides the pair.

**The ONE family.**

- The video side is a `m3u8_native` row that is video-bearing, explicitly not
  audio-bearing, with an accepted media-playlist URL and an accepted
  `manifest_url`.
- The master contains exactly one `EXT-X-STREAM-INF` whose URI resolves to that
  exact URL. That variant carries `AUDIO="<group>"`, and its `RESOLUTION`, when
  present, agrees with the row.
- The group holds exactly **one** rendition, and that rendition carries a `URI`
  (Option A). A member without a `URI` is in-band audio, so it is no pair, and
  a second member is ambiguity.
- The audio URL is accepted unchanged and is no variant's URL.
- Both media playlists turn out to be fMP4 (checked at job time).

Identity is exact: signed queries are significant, and the comparison is never
"closest" and never by path or filename. Order, format-id text, `NAME`,
`LANGUAGE`, bitrate, height, `DEFAULT` and a merely convenient audio row are
never used. A pair that cannot be proven is not offered, and it keeps its
`unsupported_protocol` accounting in `sourceQuality`.

**The master grammar** (`src/worker/hls/hls-master-playlist.ts`) is pure and
closed. It allows five tags only: `#EXTM3U`, one `#EXT-X-VERSION`, the no-value
`#EXT-X-INDEPENDENT-SEGMENTS`, `#EXT-X-MEDIA` (`TYPE=AUDIO` only) and
`#EXT-X-STREAM-INF`. Each takes a closed attribute set, and a quoted-ness
mismatch, a variable reference or an unknown attribute is refused. Every
media-playlist tag is refused, so a document is never both master and media.
I-frame playlists, session data/keys, content steering, `EXT-X-DEFINE`,
`EXT-X-START` and every other tag are refused too. The bounds are 256 KiB,
8 KiB per line, 64 variants, 32 renditions, 24 attributes per tag, 256-byte
values and 2 KiB URIs. Every reference must lie in the **join-stable subset**,
where the pinned yt-dlp's Python `urljoin` and the Worker's WHATWG `URL` agree.
Group names, labels and languages are validated, then dropped: groups survive
only as indices. The parser does no I/O, keeps no clock and does no logging.

**The fetch** (`src/worker/hls/hls-master-pairing.server.ts`) is one
`safeGet(masterUrl, { signal, timeoutMs, maxRedirects: 0 })`. It requires:

- no redirect followed: a 30x is a refusal, and its target is never resolved
  or requested;
- status 200 at exactly the requested location, and an identity
  `Content-Encoding`;
- a body of at most 256 KiB, enforced both on `Content-Length` and while
  streaming;
- strict UTF-8 with no BOM;
- a 10 s total deadline, and cancellation.

The global redirect policy is unchanged. Masters are deduplicated, at most
**4** distinct masters are fetched per analysis (more withholds separate HLS
entirely), and they are fetched sequentially within the analysis deadline.
A master that fails withholds only its own candidates.

**The analysis-time invariant, narrowed.** The former invariant was "no HLS
playlist fetch during analysis". It is replaced by a narrower, tested one:

- yt-dlp stays metadata-only;
- analysis fetches **no media playlist, map or segment, and no media byte**;
- the one admitted analysis-time request is this bounded master proof, made
  only when yt-dlp exposes a video-only HLS candidate the progressive and muxed
  ladder does not already serve.

Muxed HLS (v1 and v2) gains no request.

**Planning and privacy.**

- **The private map.** A proven pair becomes one entry in a new Worker-private
  map, `separateHlsSelections`, with exactly `{videoPlaylistUrl,
  audioPlaylistUrl, height}`.
- **Rung ownership.** It is progressive first, then muxed HLS, then separate
  HLS, which fills only rungs nothing else serves.
- **The private operation.** The planner derives
  `clear-hls-separate-audio-remux`. It is never a public format id, field or
  error code, and `src/shared` is unchanged.
- **What stays private.** The master URL, its body, every group name, label or
  language, both playlist URLs and the operation stay Worker-private and
  transient. They are never persisted, never logged and never returned. A
  browser sees only the ordinary presets and states.

**Execution.**

- **Downloading.** The job preflights the video playlist (HLS-2, unchanged),
  then the audio playlist. Both must be fMP4: MPEG-TS on either side is
  `FORMAT_UNAVAILABLE`, refused before any map or fragment. HLS-3 then acquires
  the video half into `hls-video.fmp4`, then the audio half into
  `hls-audio.fmp4`. The halves share **one** deadline and **one** byte budget:
  the audio half may use only what the video half's actual bytes left of the
  effective limit, so neither half alone can consume the ceiling. The
  workspace footprint is 2 × `maxFileSize`: both halves together, then the MP4.
  There is no ffprobe and no FFmpeg in this phase.
- **Processing.** After `beginProcessing()`, the job uses the shared
  `mergeSplitMedia()` (`mp4` target). It probes each half's exact stream shape
  (one video and no audio, then one audio and no video) and its start time, and
  applies PR #107's MP4 synchronization decision. The earlier-starting half is
  the `-isync` reference, and the video wins a tie. It never uses `-copyts
  -avoid_negative_ts make_zero`. The job then stream-copies the halves to a
  faststart MP4 and validates it. The algorithm is not restated, and the WebM
  merge is untouched.
- **Failures.** Every failure maps onto the existing public codes.

**Acceptance.**

- **The HLS-12 child.** A new real-media release child, HLS-12
  (`hls12-release-image-separate-audio-01`, 206 mandatory checks, `HLS-12.md`).
  It measures each pair's source timing with the shared packet oracle *before*
  the job, then holds the delivered MP4 to it:
  - audio-late, video-late and zero-aligned pairs from the image's own FFmpeg;
  - the relative offset preserved within a time-base tolerance, with
    packet-payload identity;
  - the control byte-identical to the historical merge;
  - the oracle proven sensitive to per-input zeroing.

  Four master negatives advertise nothing:
  - an ambiguous two-rendition group;
  - a variant naming no group beside an unreferenced one;
  - a master that answers the Product with a redirect, whose target is never
    requested;
  - a master that re-signs the video URL.

  Five execution negatives fail closed before any upload:
  - an MPEG-TS audio half;
  - a muxed "video" half;
  - a video "audio" half;
  - the shared byte budget, one byte short;
  - an audio map that returns 404.
- **HLS-11.** It moves to `hls11-release-image-full-path-02` (161 mandatory
  checks). Its split master is now consulted by the Product: one unredirected
  request, no media request, and both variants refused.
- **HLS-09.** It is unchanged.
- **SPLIT-07.** It moves to `split07-release-image-candidate-08` (seven
  children: SPLIT-06 mp4 and webm, HLS-09, DASH-01, HLS-11, SYNC-01 and HLS-12;
  66 required checks, plus the accepted-Worker architecture check when a
  Production Worker exists). `-07` stays a valid historical record. The full
  `-08` qualification has **not** been run.

**Development-image measurements** (Docker Desktop, a disposable image built
from the implementation, offline, `--network none`, each child launched by its
real SPLIT-07 builder with an empty posture-violation list):

| Child | Result |
| :--- | :--- |
| HLS-12 | PASS 206/206. Audio-late: source +478,000 µs → output +478,000 µs (`-isync 0`); video-late: −521,016 µs → −521,016 µs (`-isync 1`); control: 0 → 0, byte-identical to the historical merge. Tolerance 1,099 µs; every packet payload identical. The historical merge of the audio-late pair came out at 0 µs, and the oracle flagged it |
| HLS-11 `-02` | PASS 161/161: one Product master request (200), no media request, both split-master variants refused |
| HLS-09 | PASS 146/146 |

**Mutation controls** (each a deliberate regression in a disposable copy, built
into its own throwaway image and run through HLS-12; full table in `HLS-12.md`):

- these each FAIL HLS-12 at the case built to catch them, and nowhere else:
  - Option A dropped;
  - a convenient-audio-row fallback;
  - path-only URL identity;
  - redirects followed;
  - a sync direction that ignores start times.
- per-half byte budgets in the seam alone stay masked: the executor's
  independent combined-size assertion still refuses `TOO_LARGE`. With that
  assertion removed as well, the over-budget pair is merged and uploaded, and
  HLS-12 FAILs.

**Still unsupported:**

- separate MPEG-TS audio;
- an audio group with more than one rendition;
- an audio rendition without a `URI`;
- a redirecting master;
- subtitles, closed captions, I-frame playlists, content steering, session
  keys/data, variable substitution and any other master construct outside the
  grammar;
- more than four masters in one analysis;
- everything §4j and §4m already exclude: live/EVENT, encryption, byte-range,
  discontinuities.

**Rollout.** This record authorizes no step of it. The stages, in order:

1. source review and merge;
2. a release candidate built from a `main` that contains the implementation,
   and qualified by SPLIT-07 `-08`;
3. Worker-only promotion;
4. Production acceptance on a separately authorized controlled source.
   `Papi299/videofetch-hls-v2-acceptance-fixture` is immutable muxed-HLS v2
   evidence and is not reused for separate audio.

Merging alone does not change the running Worker. Production keeps offering no
separate HLS audio until a newly qualified Worker image that contains it is
promoted.

#### Release qualification under `-08` — `HLS-SEPARATE-AUDIO-SPLIT07B-RETAINED-RC-QUALIFICATION-001` (2026-10-02/03)

*Recorded 2026-10-03 by `HLS-SEPARATE-AUDIO-HLS12-SHARED-DEADLINE-HARDENING-001`
(documentation; it re-measured nothing). Operator-measured evidence held
outside this repository, not CI: 68 evidence files plus the `SHA256SUMS`
manifest (69 files total); manifest SHA-256
`1a836cddf069495da5b04b7af608067e76a811220708834aacbb6e72bb4669aa`.*

| | |
| :--- | :--- |
| Source | `main` `b095dfa12f628ae4de93a74e840d55350709e15a`, tree `5475e80ca4e61a148e85e9cd983eea49c2f8b93a` (PR #109 merge); no newer commit and no open PR at qualification |
| Build | Exactly one build, by the committed SPLIT-07 driver in the Production VM, from one clean clone at the exact merge used as both release context and harness; `Dockerfile.worker`, `.dockerignore` and the package files identical to `8ab70200…`. Production `latest` and the running Worker were unchanged throughout |
| Candidate | `sha256:262f5633bc38b28111ea6b14373747c050f198aed846b5b253ac5f0b3f187bf5` — arm64, 329,409,616 bytes, 15 layers (the first 12 identical to those of `sha256:2efb85da…`); retained as `videofetch-worker:rc-b095dfa12f62-262f5633bc38`, tagged from the immutable id after validation, with the build's temporary tag removed. Runtime Node `v22.23.2`, Python `3.11.2`, yt-dlp `2026.08.19` (`sha256:1fa6733c…`), FFmpeg and ffprobe `5.1.9-0+deb12u1`, user `node`; `/app` equals the commit (322 files) |
| Parent | `split07-release-image-candidate-08` **PASS**, 67 checks, all passing: the 66 required checks, each exactly once, plus the conditional `image/architecture-matches-the-accepted-worker`. Record SHA-256 `3cfe586e16513f6cdf603df11ea74f7dcd7b6290a54d05882b148ddbdea9013a`. All thirteen required candidate runs named the same immutable id, with network `none`, and the harness was verified at all ten checkpoints |
| SPLIT-06 mp4 | `split06-deterministic-full-path-05` PASS 252/252, `ae96fe4a8cf01f348c368489ad1b0ec0329082a0239d01052d7efb0edee356db`. Offset pair 476,009 µs → 476,009 µs (tolerance 1,120 µs); control pair 0 → 0 µs |
| SPLIT-06 webm | `split06-deterministic-full-path-05` PASS 252/252, `c864038a3bb8fd02ad7fcbb5b96348cc2a17d9bda159af059f4b819e553073cc`. Offset pair 486,000 µs → 486,000 µs (tolerance 2,000 µs); control pair −7,000 → −7,000 µs |
| HLS-09 | `hls09-release-image-full-path-02` PASS 146/146, `a26c8a198474bd0209d589b75b0c9ebdbe5e95480a398641bdb049fa842104aa` |
| DASH-01 | `dash01-release-image-full-path-02` PASS 156/156, `892e532c87ced168f7d82c66d0a7ac33b4443765a9d0bf8de4c2eed6b38fd56e`. The source's −83,333 µs offset became −83,008 µs (Δ +326 µs, tolerance 1,104 µs) |
| HLS-11 | `hls11-release-image-full-path-02` PASS 161/161, `db48fd9c48fb492454e50560fa1e5e83e94ba38d4b05f5e07f94ff87359055cf`. The split master: one Product master request (200), no media request, both variants refused |
| SYNC-01 | `sync01-release-image-merge-timing-01` PASS 281/281, `a44f9e29ce00c3e6901defeefbe4099f49ecdfc46e7419ae9c1bece5f769613f`. Worst MP4 delta −667 µs (tolerance 1,086 µs), worst WebM −1,000 µs (tolerance 2,000 µs) |
| HLS-12 | `hls12-release-image-separate-audio-01` PASS 206/206, `3849c8621077c2948b580b16ffb8b842ad9be3254b9b91b9f07ba129cd373652`. Audio-late +478,000 µs → +478,000 µs, with the video as the reference (`-isync 0` on the audio input); video-late −521,016 µs → −521,016 µs, with the audio as the reference (`-isync 1` on the video input); control 0 → 0 µs, byte-identical to the historical merge. Tolerance 1,099 µs; every packet payload identical. The shared byte budget refused `TOO_LARGE` at one byte under the halves' sum. **No case approached a deadline** (next record) |
| VM | Stopped → Stopped |

The candidate was never promoted, and the next record makes it **not
promotable**. It is kept as historical evidence of exactly what `-08` proved.

*Note, added 2026-10-03 by
`HLS-SEPARATE-AUDIO-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`: the same
bytes were later rebuilt from `34c9567a…`, qualified under `-09` and promoted
on that authority (records below). This `-08` record was not the authority, and
it stays historical.*

#### Shared-deadline release-acceptance hardening — `HLS-SEPARATE-AUDIO-HLS12-SHARED-DEADLINE-HARDENING-001` (2026-10-03)

*Recorded 2026-10-03 by `HLS-SEPARATE-AUDIO-HLS12-SHARED-DEADLINE-HARDENING-001`
during the review of the PR that carries the hardening (branch
`test/hls12-shared-deadline-001`, from base `main` `b095dfa1…`, tree
`5475e80c…`). Wherever this section appears on `main`, the hardening it
describes was merged with it. The development-image measurements are
operator-measured on disposable, non-deployable images. They are not the
release qualification and not CI.*

**The gap.**

- **What the runtime does.** `acquireSelectedSeparateHlsMedia()` arms ONE
  acquisition deadline before the video half and hands the audio half only
  what is left of it. When nothing is left before the audio half, it fails
  `TIMEOUT`. `hls-separate-audio-execution.server.test.ts` covers this.
- **What HLS-12 `-01` measured.** Its halves are local and fast, so no case
  ever approached a deadline. A candidate that handed the audio half a fresh
  budget would have passed it, and the `-08` qualification above with it.
- **The byte budget is different.** The ONE shared byte budget was
  release-proven by `neg-budget`.

**The runtime is unchanged.** No `src/` byte changed, and the source unit tests
pass unchanged.

**HLS-12 `-02`.** A sixth execution negative, `neg-deadline` (`HLS-12.md`):

- **The control.** The Product's own configured download budget
  (`config.downloadTimeoutMs`, the `DOWNLOAD_TIMEOUT` value) is narrowed to
  10 s for that one job. The fixture holds two answers, late and never
  altered: the video half's last fragment until 6 s after the video map
  arrived, and the audio map until 13 s after it, answered then only if the
  Product is still waiting.
- **The shared deadline.** It stops the audio map, unanswered, at about 10 s.
  The job fails `TIMEOUT`, with no media tool and no upload, and the workDir is
  removed.
- **A fresh per-half deadline** would run to at least 16 s, take the late
  answer and reach `ready`.
- **The margins** are whole seconds. They are stated as inequalities that the
  case checks before it runs.

It adds eight mandatory checks: 214, up from 206.

**SPLIT-07 `-09`.** It requires HLS-12 `-02`. Everything else is `-08`'s:

- the same seven children;
- the same thirteen candidate-run purposes;
- the same ten harness checkpoints;
- the same 66 required parent checks.

`-08` stays valid historical evidence for exactly what it proved, and is never
re-read under `-09`.

**Development-image measurements** (Docker Desktop, offline, `--network none`,
the child launched through its real SPLIT-07 builder with an empty
posture-violation list):

| Image | HLS-12 `-02` result |
| :--- | :--- |
| built from the PR head | PASS 214/214. `neg-deadline`: the video half completed about 6.0 s after the video map arrived, leaving about 4.0 s of the 10 s budget. The audio map, requested just after, was abandoned unanswered about 10.0 s after the video map, inside the ±1.5 s window, while a fresh deadline would have run past 16 s. `TIMEOUT`, trace `queued → analyzing → downloading → failed`, no media tool, no upload |
| the same source, with the audio half handed a fresh full `config.downloadTimeoutMs` (mutation M-DL) | FAIL, exactly: `neg-deadline/timeout`, `neg-deadline/no-upload-never-ready`, `neg-deadline/audio-did-not-receive-a-fresh-deadline`, `neg-deadline/requests-end-at-the-unanswered-audio-map` and `neg-deadline/never-processing-no-media-tool`. The audio map was answered about 13 s after the video map arrived, five audio fragments followed, and the job was merged, uploaded and reached `ready` |

**Rollout (as recorded by the hardening; now complete, records below).** This
record authorizes none of these stages:

1. source review and merge of this hardening;
2. a NEW release candidate, built from a `main` that contains it, qualified by
   SPLIT-07 `-09`;
3. Worker-only promotion of that candidate, and never of `sha256:262f5633…`;
4. Production acceptance on a separately authorized, newly created controlled
   separate-audio source. `Papi299/videofetch-hls-v2-acceptance-fixture` is
   immutable muxed-HLS v2 evidence and is not reused.

All four stages are complete. PR #110 was merged as `main` `34c9567a…`; a fresh
build from it was qualified under `-09`; that build is the same immutable
`sha256:262f5633…`, promoted on the `-09` authority and never on the `-08`
one; and Production acceptance used a newly created controlled fixture
repository. The three records below are those stages.

#### Release qualification under `-09` — `HLS-SEPARATE-AUDIO-SPLIT07C-RETAINED-RC-QUALIFICATION-001` (2026-10-03)

*Recorded 2026-10-03 by
`HLS-SEPARATE-AUDIO-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`
(documentation only; it re-measured nothing). Operator-measured evidence held
outside this repository, not CI: 74 evidence files plus the `SHA256SUMS`
manifest (75 files total); manifest SHA-256
`784611e949ac13c4777167ea2df9afb3043ecc06a6dffac7356eb08547d1588c`.*

| | |
| :--- | :--- |
| Source | `main` `34c9567abc12ca9280f7fe9f22d703fa03f5199e`, tree `cda1df8a81caf139d865f4367f60b5a6b31dd936` (PR #110 merge; parents `b095dfa1…` and `0153a753…`); no newer commit and no open PR at qualification, at promotion or at this record |
| Build | Exactly one `docker build`, by the committed SPLIT-07 driver in the Production VM, from one new clean clone at the exact merge used as both release context and harness. All 15 steps resolved from the existing build cache (step 9, `COPY src`, to the layer the `-08` build had created), because every Worker runtime input — `src/`, `Dockerfile.worker`, `.dockerignore`, the package files and both alias scripts — is byte-identical to `b095dfa1…`. The build ran and was not skipped; it created no new image. Production `latest` and the running Worker were unchanged throughout |
| Candidate | `sha256:262f5633bc38b28111ea6b14373747c050f198aed846b5b253ac5f0b3f187bf5` — the same immutable image as the `-08` candidate: arm64, 329,409,616 bytes, 15 layers. Retained as `videofetch-worker:rc-34c9567abc12-262f5633bc38`, tagged from the immutable id at 10:04:10Z after validation, with the build's temporary tag removed; the historical `videofetch-worker:rc-b095dfa12f62-262f5633bc38` was left untouched. Runtime Node `v22.23.2`, Python `3.11.2`, yt-dlp `2026.08.19` (`sha256:1fa6733c…`), FFmpeg and ffprobe `5.1.9-0+deb12u1`, user `node`; `/app` equals the commit (322 files) |
| Parent | `split07-release-image-candidate-09` **PASS**, 67 checks, all passing: the 66 required checks, each exactly once, plus the conditional `image/architecture-matches-the-accepted-worker`. Record SHA-256 `7b0fc7434844ea3cc02c75cf62110634605765d0317e22c249d2c573696e3d28`; `validateReleaseParentRecord` reports no problem. All thirteen required candidate runs named the same immutable id, with network `none`, and the harness was verified at all ten checkpoints. Run 2026-10-03 06:59:46Z–07:03:03Z |
| SPLIT-06 mp4 | `split06-deterministic-full-path-05` PASS 252/252, `0013049c68c1edc4900f2abd68b7ea886cadb910ae12c59d0dbf43f37f52b829` |
| SPLIT-06 webm | `split06-deterministic-full-path-05` PASS 252/252, `08f3c641ec88510624f57d95b93b71ea2595fe4547e9dd854f17e2eb667d39d8` |
| HLS-09 | `hls09-release-image-full-path-02` PASS 146/146, `28e777332938374751bbba44fd4c27814bf5232517e79e2ba1fa0d8f1cd6b51f` |
| DASH-01 | `dash01-release-image-full-path-02` PASS 156/156, `79461808b3c1ac48651ac67212fcd612c2d37f61b99d6cac98c69669076bdd8b` |
| HLS-11 | `hls11-release-image-full-path-02` PASS 161/161, `68605b31cf97a15740289482c4422738371454d9c823eb215d58b5387e31950f` |
| SYNC-01 | `sync01-release-image-merge-timing-01` PASS 281/281, `870804aaef23d16eda5247933406c5424d57962c21a468a7b206f123cfaa6504` |
| HLS-12 | `hls12-release-image-separate-audio-02` PASS 214/214, `f03f35131d484bd500dda2055f275339450152561a3c79041249aa0082232d38`. All eight `neg-deadline` checks passed: `timeout`, `no-upload-never-ready`, `workdir-removed`, `video-consumed-the-shared-deadline`, `audio-did-not-receive-a-fresh-deadline`, `requests-end-at-the-unanswered-audio-map`, `download-timeout-restored` and `never-processing-no-media-tool`. The video half completed 6,002 ms after the video map arrived. The audio map, requested at 6,009 ms, was abandoned unanswered at 10,002 ms, while a fresh per-half deadline would have run to at least 16,002 ms: `TIMEOUT`, no audio fragment, no upload, no media tool. Pairs: audio-late +478,000 µs → +478,000 µs, video-late −521,016 µs → −521,016 µs, control 0 → 0 µs (tolerance 1,099 µs) |
| Re-validation | Before the promotion, the retained parent and seven child records were re-read, found byte-identical to the qualification record, and re-validated with the committed validators; nothing was regenerated or re-run |
| VM | Stopped → Stopped |

The `-09` gate is `-08`'s with one change: the HLS-12 child is `-02`. The seven
children, thirteen candidate-run purposes, ten harness checkpoints and 66
required parent checks are the same.

#### Controlled public fixture — `HLS-SEPARATE-AUDIO-PUBLIC-ACCEPTANCE-FIXTURE-001` (2026-10-03)

*Recorded 2026-10-03 by
`HLS-SEPARATE-AUDIO-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`
(documentation only). The repository facts are GitHub-verifiable. The
qualification facts are operator-measured evidence held outside this
repository, not CI: 127 evidence files plus the `SHA256SUMS` manifest (128
files total); manifest SHA-256
`d67e8fa9cb4c732505c310a9f69da61c312f5fbbe44ae7f10d96342991c582d8`. The fixture
is controlled synthetic acceptance material in a separate repository, not user
content, and not proof of arbitrary third-party HLS/CMAF compatibility.*

| | |
| :--- | :--- |
| Repository | `Papi299/videofetch-hls-separate-audio-acceptance-fixture` — public, one commit, served by GitHub Pages from `main` |
| Commit | `b8cecc6029cd3fc58e9da705eb0fdcd4820a1ce4`, tree `2fcf7b160ea0f9b293e93e235a9d515962e1dc86` |
| Submitted URL | `https://papi299.github.io/videofetch-hls-separate-audio-acceptance-fixture/` (with the trailing slash) |
| Manifest | `SHA256SUMS`, SHA-256 `ee861fcaf043a097bf1441b412a3a0d3719b1a6df9bceefa662919aebe475e76`, 15 entries |
| Shape | Exactly one video-only fMP4 variant; exactly one `AUDIO` group, which that variant names; exactly one URI-bearing audio-only fMP4 rendition in it, so there is no alternate audio choice. No query strings and no redirect |
| Video | H.264 High@4.0, 1920×1080, 25 fps, 100 packets in 4 fragments (aggregate 328,770 bytes) |
| Audio | AAC-LC, mono, 48 kHz, 189 packets in 5 fragments (aggregate 34,982 bytes) |
| Source timing | Video first presented at 80,000 µs, audio at 558,000 µs: audio − video = **+478,000 µs**, measured on the published bytes |
| Origin | The HLS-12 `pair-audio-late` recipe, run with the candidate image's own FFmpeg 5.1.9 offline, bit-exact across two runs; the two aggregates equal the HLS-12 record's |
| Qualification | Static checks inside the candidate image, without network, 20/20. The published bytes equal the manifest (15/15) and the commit's Git blobs, with identity encoding and no cookies. The pinned yt-dlp exposes exactly a video-only 1080p rendition and an audio-only rendition, with no muxed 1080p row and no pairing relationship. The candidate's own analysis proved the pair from the master (one master request per analysis) and offered `preset:best` and `preset:1080`, while the then-Production image `sha256:2efb85da…` withheld it (`unsupported_protocol`). A candidate-only dry run delivered 363,116 bytes, with the halves equal to the published aggregates and the offset preserved (Δ 0 µs) |
| Immutability | Re-checked by the rollout before and after its stability window, unchanged; never republished or repaired |

#### Production record — `HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001` (2026-10-03)

*Recorded 2026-10-03 by
`HLS-SEPARATE-AUDIO-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`
(documentation only; it re-measured nothing). The Production facts are accepted
operator-measured evidence held outside this repository, not CI. The evidence
directory `~/vf-saprod-20261003T150616Z/` holds 195 evidence files, listed as
the 195 entries of its `SHA256SUMS` manifest, plus that manifest file: 196
regular files in total. Manifest SHA-256
`591396d8060382f41f88b8fc72f49ac136c6c9e395e13b64dfffabfbb4543965`; every entry
verifies. Its privacy scan is CLEAN, with planted positive controls firing. A
secret-value scan of all the task's material found 0 hits, with its positive
control firing, and the temporary operator access-secret file was deleted and
verified absent. The image identity is the operator's measurement, not a
provider attestation. The Vercel facts are provider-observed (read-only).*

| | |
| :--- | :--- |
| Gates before mutation | GitHub `main` exactly `34c9567a…`, with PR #110 merged and no open PR; the fixture repository exactly `b8cecc60…` / `2fcf7b16…`. The RC tag resolved to the qualified id with the `-09` record's layers, and an offline runtime probe of that id read Node `v22.23.2`, FFmpeg `5.1.9-0+deb12u1`, yt-dlp `2026.08.19` at `sha256:1fa6733c…` and uid 1000. The retained `-09` evidence re-validated (above). Vercel Production `dpl_DrDdgct3…` READY with both Production aliases. The old Worker `sha256:2efb85da…` healthy: every boundary verifier, the dependency units, custody, the container security posture and the tunnel passing, no active or queued job, an empty workspace. The rollback tag `videofetch-worker:rc-8ab702002d70-2efb85da9646` → `sha256:2efb85da…`, present |
| Fixture preflight | Over the real Production egress path: inside the running old Worker, as its own user, with the Product's own `safeGet` and no redirect allowed. Public IPv4 answers only; the 15 manifest-listed assets (the page included) and the manifest itself (16 requests) answered 200, with no redirect, no content encoding and no cookie or authorization, and every byte equal to the pin. The candidate's own parsers, offline, accepted the master and both media playlists and proved the exact audio pairing (12/12). In a disposable candidate container on the default Docker bridge network (not the Production egress path), the pinned yt-dlp returned exactly the two renditions and no muxed 1080p row |
| Old-Worker discriminator | Live, through the real control plane, analysis only (no job): no preset; `sourceQuality` observed 1080, deliverable `null`, `unsupported_protocol` ×1 at 1080; the UI showed no compatible download |
| Promotion | Worker only. `videofetch-worker:latest` `sha256:2efb85da…` → `sha256:262f5633…` by immutable id at 15:19:33.868Z; only `videofetch-worker.service` stopped and started (stop 0.164 s, start 0.190 s, health back after 1.024 s). New container `439ebbf0…`, StartedAt 15:19:34.346Z, MainPID 13075, NRestarts 0, user `node`. No rebuild, pull, cloudflared restart, Vercel deployment or provider or configuration mutation |
| Dead-man | A 75-minute rollback to `sha256:2efb85da…`, run as a detached root transaction with no secret embedded, was armed at 15:19:33Z (deadline 16:34:33Z) and cancelled by the acceptance at 15:35:37.435Z. It never executed, and no helper process, timer or persistent rollback artifact remained |
| Post-promotion gates | Startup, boundary and custody gates passed; the container security posture was unchanged (same digest, uid 1000); cloudflared stayed the same process with 0 restarts and 4 connections; Stage A (private access, diagnostics, sites, the canonical missing-job and malformed-job answers) matched the old Worker's; the first liveness tick of the new epoch was `healthy` |
| Live analysis | `preset:best` and `preset:1080`, both MP4 with `hasVideo` and `hasAudio` `true`; `sourceQuality` observed 1080, deliverable 1080, nothing withheld. It matched the candidate's pre-promotion, non-Production analysis (a disposable candidate container on the default Docker bridge network) field for field before the Download action was allowed |
| Privacy | No analysis, job-creation or status response carried the master URL, a video or audio media-playlist URL, a map or fragment name, a rendition directory, the `AUDIO` group id, a `NAME` or `LANGUAGE`, a raw yt-dlp format id or `clear-hls-separate-audio-remux` |
| Live job | Exactly one: `958e054f63f6846100797f8da3d3d298`, `preset:1080`, through the normal Production UI. No retry, no restart, no resubmission |
| Lifecycle (durable) | Created 15:23:51.859Z → `analyzing` 15:23:51.865Z → `downloading` 15:23:54.973Z → `uploading` 15:24:00.250Z → `ready` 15:24:01.038Z, about 9.18 s in all. The brief `processing` state fell between samples (*Lifecycle boundary*, below) |
| Delivered output | Through the ordinary Download File route and its signed object-store redirect: 363,116 bytes (SHA-256 `96d1ad67…`), equal to the durable `fileSize` and byte-identical to the candidate-only dry run against the same fixture. A faststart MP4 (`ftyp moov free mdat`: `moov` before the media data, no `moof`/`mvex`) with H.264 High@4.0 1920×1080 25 fps (100 packets) and AAC-LC mono 48 kHz (189 packets); decode clean |
| Timing | Source, the pinned public halves: audio − video **+478,000 µs**. Production output: **+478,000 µs**. Δ **0 µs**, against a tolerance of 1,099 µs derived from the time bases (1/12,800 s + 1/48,000 s + 1/1,000 s). Both streams were shifted by the same −80,000 µs. **The live non-zero timing discriminator passed.** Its oracle was self-tested first: a correct merge kept the offset, and a naive merge collapsed it to 0 µs and failed |
| Payload identity | All 100 video and all 189 audio packet payloads were identical to the pinned public halves; only timestamps and the container changed. The halves Production acquired, `hls-video.fmp4` (328,770 bytes) and `hls-audio.fmp4` (34,982 bytes), were byte-identical to the public aggregates |
| Lifecycle boundary | Observed: `downloading` with only Node running and the private half files still growing; an ffprobe of `hls-video.fmp4` and one of `merged.mp4`; `uploading` with both halves and `merged.mp4` present; an empty workspace after `ready`. Not observed: the `processing` state (about 0.25 s) and two of the four media-tool starts (the second ffprobe and the FFmpeg merge), which fell between samples. There is no observed evidence of media processing during `downloading`, but the live sampling was not exhaustive, and it does not claim that all four media tools were observed. HLS-12 `-02` remains the exhaustive downloading/processing boundary proof |
| Regressions | All PASS, each run only after its analysis matched the last accepted facts exactly. YouTube `S_XfAWeXRFQ` `preset:1080` → `ready`, 393,827,511 bytes, byte-identical (`542c3884…`), through the generic split merge. The clear-HLS v2 fixture (`9c84f33bdf26276a0f4624a48450de1cc09c3747`) `preset:1080` → `ready`, 363,260 bytes, byte-identical (`14e38928…`), still on the muxed path (that fixture has no separate-audio rendition, so this is not a test of rung precedence; muxed-before-separate ownership is a source rule, *The ONE family* above). HLS-10 Mux `x36xhzz` `preset:144` → `ready`, 20,049,865 bytes, byte-identical (`91cd6fc0…`). None of the four jobs had an error code or a private-token leak |
| Stability and logs | 11/11 VM samples (health 200, image `262f5633…`, the same container and MainPID, NRestarts 0, cloudflared healthy, 0 failed units, 0 jobs after completion) and 11/11 control-plane samples over about 302 s, with 0 Product 5xx. No error-class line, private fixture name or token in the Worker logs since the retag |
| Cold boot | A final VM stop/start brought the Worker up from `latest` → `sha256:262f5633…` (container `77be4d5f…`, health 200, NRestarts 0). All 19 static configuration, unit, nftables and posture hashes were unchanged, and control-plane Stage A passed |
| Unchanged | Vercel (`dpl_DrDdgct3…`, READY, both aliases; no deployment, no environment change, no share link), Cloudflare Access and the Tunnel (cloudflared auto → QUIC, config unchanged), R2 and the broker, `worker.env` (`3583770c…`), the systemd units, nftables and the media namespace, Lima and both fixture repositories. No image was deleted, and only `latest` moved |
| Rollback | `sha256:2efb85da…` (`videofetch-worker:rc-8ab702002d70-2efb85da9646`) verified as the immediate rollback; not used. `sha256:99ddf3d8…`, then `sha256:db11b5ba…`, are the next deeper ones |
| VM | Stopped → Stopped |

**What it proves, and what it does not.** The live job proves the
separate-audio family end to end on the real Production path: the Product's
own master proof, both halves acquired through the real egress boundary, the
shared merge with a **non-zero** offset preserved, the upload and the signed
delivery. The before/after discriminator, with the same pinned yt-dlp
`2026.08.19` in both images, shows that the promoted Worker enabled the family,
not yt-dlp drift. It does **not** prove general HLS or CMAF support: the
fixture is one controlled synthetic shape, and every exclusion of this section
still holds (separate MPEG-TS audio, multiple audio renditions or a language
choice, an audio group without a `URI`, mixed TS/fMP4, encryption, byte-range
media, live/EVENT, discontinuities and every master construct outside the
grammar). The live sampling was not exhaustive, so HLS-12 `-02` remains the
boundary proof. No real-public segmented-DASH job was run, so real-public
segmented-DASH compatibility was not newly proven by this rollout.

## 5. Object storage (R2)

Three boundaries operate here and they are documented separately, because
conflating them would overstate the security posture:

- **5a** — what the application code can express (software-enforced).
- **5b** — what the provider credential actually permits.
- **5c** — who holds the persistent credential at all (custody).

`WORKER-R2-TEMP-CREDENTIAL-DELEGATION-001` closed the gap between 5a and 5b for
the Worker, and moved custody out of the media container entirely.

### 5a. Application operation boundary (enforced in software)

This boundary is real, is enforced by the code in this repository, and is
covered by tests.

| Runtime | Operations the production code can perform |
| :--- | :--- |
| Worker (`ObjectStoreWriter`) | `PutObject`, `HeadObject`, `DeleteObject` — nothing else. |
| Vercel (signer) | Signs `GetObject` — nothing else. |

The Worker's `ObjectStoreWriter` interface exposes exactly `put`, `head` and
`delete`. It has no `get`, no `list`, no presign and no bucket-administration
method, so no Worker code path can express those operations. Deletion is always
by exact object key; there is no prefix, wildcard, list or bucket-clear path.

Vercel never receives a Worker credential, and the Worker never receives
`R2_SIGNER_*`.

### 5b. Provider credential boundary

> **This section previously documented a weaker boundary than 5a.** Cloudflare
> R2's **persistent** S3 API token presets are coarse — approximately *Object
> Read & Write* (read + write + list) and *Object Read only* (read + list) —
> with no persistent preset granting exactly `PutObject + HeadObject +
> DeleteObject`. Under the superseded static-credential model the honest
> statement was: *the application only ever invokes its own narrow operation
> set, while the underlying token may permit more.*

**That gap is now closed for the Worker** by
`WORKER-R2-TEMP-CREDENTIAL-DELEGATION-001`. The Worker no longer holds a
persistent credential of any kind. Each operation uses a credential minted just
in time and scoped to a single S3 action:

| Worker operation | S3 action granted | Actions NOT granted |
| :--- | :--- | :--- |
| `put()` | `PutObject` | Get, Head, Delete, List, multipart, admin |
| `head()` | `HeadObject` | Put, Get, Delete, List, multipart, admin |
| `delete()` | `DeleteObject` | Put, Get, Head, List, multipart, admin |

Exact action scoping is reachable only through **R2 temporary-credential local
signing**, not through the Temporary Credentials API — the API accepts the
coarse presets above, whereas local signing accepts an explicit `actions` list.
That is why the broker signs locally rather than calling an API.

**The delegated JWT states its authority with `actions` and nothing else.**
Cloudflare's concept-level contract is that permitted operations are specified
using `scope` (spelled `permission` in the Temporary Credentials API) **or**
`actions`, with at least one required — the two are alternatives, not a preset
that a list then narrows. Each minted credential therefore carries exactly:

- `bucket` — the broker's single configured bucket;
- `actions` — **exactly one** S3 action, and **no** `scope` or `permission`
  claim of any kind;
- `paths.objectPaths` — **exactly one** exact object key;
- `paths.prefixPaths` — **empty**, so no credential can reach a sibling object
  under the same job prefix;
- a bounded `exp`;
- the standard `sub` / `iss` / `aud` / `iat` identity and time claims.

Narrowing is accomplished **entirely** by that explicit one-action list plus the
exact object path. No coarse preset is present to narrow away from.

The scheme is Cloudflare's documented one: sign a JWT (HS256) with the parent
secret, reuse the parent access key id, derive the temporary secret as the
SHA-256 hex digest of the signed JWT, and encode the session token as
`base64("jwt/" + <jwt>)`. `src/broker/r2/temporary-credentials.test.ts` pins the
signing output byte-for-byte against the `jose` reference implementation the
Cloudflare example uses. That pin proves our `node:crypto` signer serializes and
signs the intended claims identically to `jose` — it is **not** evidence that R2
accepts the claim shape, which only the live endpoint can establish.

#### Why `actions` alone — measured, not assumed

The first implementation emitted `scope: "object-read-write"` **alongside**
`actions`, following Cloudflare's runnable local-signing example, which still
builds a required `scope` with an optional `actions`. The **first** live
acceptance attempt (`R2-BROKER-LIVE-MINT-VERIFICATION-001`) reached real R2 and
found that the example does not describe what the endpoint accepts:

| Claim shape | Live R2 result |
| :--- | :--- |
| `scope` only | accepted |
| `scope` + paths | accepted |
| `scope` + `actions` | **rejected** |
| `scope` + `actions` + paths | **rejected** |
| `actions` only | accepted |
| `actions` only + exact paths | accepted |

The merged `scope + actions` credential was rejected with `HTTP 400
InvalidArgument` on `X-Amz-Security-Token` — at token **parsing**, before any
authorization decision. Diagnostic action-only credentials were accepted and
demonstrated the intended enforcement: `PutObject` on the exact key succeeded
while Get/Head/Delete/List and a sibling `PutObject` were denied; `HeadObject`
on the exact key succeeded while cross-action, list and sibling head were
denied. That first attempt measured nothing about expiration.

Nothing here corrected Cloudflare's own material, and none of it should be read
as Cloudflare requiring `scope` in general. Its **concept** documentation
describes `scope` and `actions` as alternatives — at least one required, with
`actions` currently supported through local signing — while it is the
**runnable local-signing example** above that constructs a required `scope`
with an optional `actions`. The live endpoint matched the concept-level
`scope OR actions` contract rather than that example. What changed is our claim
shape, which now matches what the endpoint actually accepts.

`R2-TEMP-CREDENTIAL-ACTIONS-ONLY-001` changed the production claim shape to the
measured-compatible action-only form, and **the corrected production path has
since been exercised live and accepted.** The definitive rerun ran the merged
implementation itself — the merged `mintTemporaryCredential` signer, the merged
`CloudflareR2ObjectStoreWriter` for Put/Head/Delete, repository-generated
`WorkerObjectKey` values, all three temporary-credential fields on every
delegated request, and no parent-credential fallback. A raw AWS SDK client was
used only for `GetObject` and `ListObjectsV2`, which the production writer
deliberately does not implement. No alternate diagnostic claim shape appeared in
the definitive matrix.

Every credential inspected in that rerun carried exactly `bucket`, `actions`,
`paths`, `sub`, `iss`, `aud`, `iat` and `exp` — one action, one `objectPaths`
entry, empty `prefixPaths`, no `scope`, no `permission`, the correct `aud`, a
bounded expiry, and no parent secret in the returned material. The action-only
production correction therefore passed real-provider validation. The full
Put/Head/Delete matrix passed while cross-action, sibling and `ListObjectsV2`
access were denied provider-side, so
`R2-BROKER-LIVE-MINT-VERIFICATION-001` is now **CLOSED — accepted** (§11) and no
longer blocks production R2 traffic.

**Expiration, finally measured.** A production `PutObject` credential was minted
at the merged contract minimum of `TTL = 1s` (§5d) and replayed at `exp + 30s`
against real R2 on real wall-clock time, with no clock manipulation. In this
acceptance R2 surfaced the expired credential provider-side as
`403 SignatureDoesNotMatch` rather than a dedicated expiry code, and the expired
operation did not create its target object. Because that response is not
expiry-specific, the result was isolated by confirming that equivalent 1-second
production credentials were accepted **before** expiry and rejected **after**
it, for both `HeadObject` and `PutObject`. The requirement is accepted on that
before/after evidence and on the response actually observed —
`SignatureDoesNotMatch`, not `ExpiredToken`. That records what this measurement
returned; it is not a general claim about how R2 reports expiry.

**Still true, and still worth stating plainly:** the broker's own *parent* token
is a persistent **bucket-scoped *Object Read & Write*** credential (read + write
+ list on the one bucket, no bucket administration). Its provider permissions
therefore remain broader than `PutObject + HeadObject + DeleteObject`, and
broader than every temporary credential derived from it — removing `scope` from
the delegated JWT changes nothing about the parent, which is not a temporary
credential and carries no claims. The change is one of **custody**, and it is
the change that matters: that token now lives only on the
trusted VM host, outside the media namespace, and nothing the media container
can do reaches it. The Vercel signer identity is likewise unchanged and remains
a separate persistent read-only identity — it is **not** part of this work.

### 5c. Trusted broker architecture

```
media container  (NO R2 credential of any kind)
  │  validated WorkerObjectKey + action + bounded TTL
  │  AF_UNIX socket, bind-mounted read-only. Not the network.
  ▼
trusted broker  (VM host, own user, own systemd unit, own namespace)
  │  sole holder of the persistent R2 parent credential
  ▼
short-lived credential:  1 bucket · 1 exact object key · 1 S3 action
```

| Invariant | Requirement |
| :--- | :--- |
| Parent credential custody | The broker process **only**. Never in the media container, never on Vercel. |
| Parent credential transport | Root-owned `EnvironmentFile`, mode `0400`. **Never** argv — `/proc` makes argv world-readable. |
| Worker credential | Minted per operation. No persistent credential exists to fall back to. |
| Boundary transport | Unix domain socket. Creates **no network egress**, so it neither depends on nor widens the safe-egress policy. |
| Socket permissions | Mode `0660`, broker user and group. The Worker joins the group to `connect(2)`. |
| Socket directory | Bind-mounted **read-only** into the container, so the Worker cannot unlink, replace or shadow the socket with a listener of its own. |
| Broker network | **None.** Local signing makes no API call, so the unit sets `PrivateNetwork=yes` and `RestrictAddressFamilies=AF_UNIX`. Verified active on the VM. |
| Broker Node runtime | **Node `v22.23.2`**, supplied by the deployment. The distro's packaged Node 18 cannot run `--experimental-strip-types`. |
| Broker package manager | **npm `11.19.1`**, pinned by `packageManager` in `package.json` and installed explicitly. The npm bundled with Node v22.23.2 is 10.9.8 and **cannot** install this lockfile. See §5g. |
| Broker install command | `npm ci --omit=dev --ignore-scripts --no-audit --no-fund`. Never `npm install`, never `--legacy-peer-deps`, never `--force`. |
| `MemoryDenyWriteExecute` | **Not set**, by measurement. With the JIT the broker SIGTRAPs; with `--jitless` the type stripper loses the WebAssembly it needs. See §5g. |
| Worker supplementary group | A **numeric GID**, resolved on the host at install time. A `--group-add` NAME would be resolved inside the image, which defines no such group. |
| Broker validation | Re-validates the object key against the authoritative `WorkerObjectKeySchema`, the bucket by equality with its single configured bucket, the action against a closed three-entry set, and the TTL against the policy window. |
| Broker failure mode | Fails closed on any malformed action, key, bucket or TTL. Returns a bare category code, never a value from the request. |
| Broker logging | Never logs a credential, session token, object key or bucket. The observer hook's type cannot carry one. |
| Worker privileges | Unchanged: no `NET_ADMIN`, no `SYS_ADMIN`, no Docker socket, no host networking. |

The Worker validates the object key itself *before* contacting the broker, so
the broker's key check is a second independent gate rather than the only one.

### 5d. Credential TTL policy

Minted just in time. Two DIFFERENT rules apply, because the two kinds of
operation have opposite relationships to job expiry.

| Operation | S3 action | Ceiling | Rule |
| :--- | :--- | :--- | :--- |
| `put()` | `PutObject` | 900s | **Deadline-bound** |
| `head()` | `HeadObject` | 120s | **Deadline-bound** |
| `delete()` | `DeleteObject` | 120s | **Cleanup**, floor 60s |

**Deadline-bound (`PutObject` / `HeadObject`).** The credential must never
outlive the job it serves.

*LD-5a (2026-11-25, observed, not documented by Cloudflare):* a credential bounds when
a request may *start*, not how long an accepted single `PutObject` may run. R2 completed
single-PUT bodies of about 3,360 s that streamed 41 minutes past their 900 s credential,
and refused every new request made with an expired one (`403 SignatureDoesNotMatch`).
Re-qualify after any change Cloudflare makes to R2's authentication.

- remaining lifetime known and positive → `min(remaining, ceiling)`. A job with
  30 seconds left yields a 30-second credential, not a floored 60-second one.
- remaining lifetime known and **already expired** → **fail closed.** No
  credential is requested at all, and the broker is never contacted. Writing or
  inspecting an object whose authorization has lapsed is not something a floor
  should be allowed to paper over.
- deadline unknown → the action's conservative ceiling.

**Cleanup (`DeleteObject`).** Must keep working precisely *because* the job
expired, so it retains a 60-second floor and a 120-second ceiling. Maintenance
therefore mints a **fresh, bounded, delete-only** credential long after expiry
rather than relying on a stale upload credential. Deleting an expired object
grants nothing to anyone, and the credential carries no Put or Head authority.

Global bounds: minimum 1s, absolute hard cap 900s.

#### Where each rule is enforced

The split is deliberate and is not a gap:

| Rule | Enforced by | Why there |
| :--- | :--- | :--- |
| Integer TTL within `[1, ceiling(action)]` | **Broker** | Verifiable without a job store. Refused, never clamped — an out-of-policy ask is a bug or an attack. |
| TTL ≤ remaining job lifetime | **Worker** | Only the Worker knows the job deadline. |
| Expired job → no Put/Head credential | **Worker** | Same reason. |

A compromised Worker therefore cannot negotiate a credential longer than the
per-action ceiling; an honest Worker additionally cannot obtain one that
outlives its job. The broker does not claim to verify deadline-boundness, and
the code does not pretend otherwise.

### 5e. What is still required at provisioning time

| Invariant | Requirement |
| :--- | :--- |
| Bucket | Private, Standard class. Never public-read. |
| Identities | Two **separate** credentials — one parent for the broker, one for Vercel. Never one shared token. |
| Scope | Bucket-specific. Never account-wide. |
| Administration | No bucket administration on either credential. |
| Broker parent token custody | VM host only, `0400`, root-owned. Never supplied to the Worker container or to Vercel. |
| Separation of use | Enforced in software per 5a/5b, and by never cross-supplying the broker parent and `R2_SIGNER_*`. |
| Provider lifecycle | A TTL backstop, configured only during authorized provisioning. |

Set the provider lifecycle retention slightly **longer** than the application
expiration (`FILE_EXPIRATION_MINUTES`) so ordinary Worker cleanup attempts the
exact-key deletion first and the provider TTL only catches what the Worker
missed.

*LD-5b (§7f, not yet deployed):* the relation becomes a guaranteed bound rather than
"slightly longer": a ready result's expiry is capped at the object's `Last-Modified` + 55
minutes, at least five minutes inside the 60-minute rule, whatever
`FILE_EXPIRATION_MINUTES` is. The cap assumes a rule age of at least 3,600 s (a longer
rule stays safe, a shorter one breaks the cap): a deployment invariant (§7f).

Expiration is enforced by `expiresAt` in durable metadata, independently of
whether cleanup succeeded. A failed object deletion never extends user
authorization.

### 5f. `R2-CREDENTIAL-SCOPE-DECISION-001` — RESOLVED / CLOSED

**Status: CLOSED. The Product Owner selected Option B.**

- ~~Option A — accept bucket-scoped **persistent** R2 credentials whose provider
  permissions are broader than the application operation surface, relying on the
  strict software separation in 5a for v1.~~ **Not selected.**
- **Option B — renewable, action-scoped temporary credentials.** **Selected and
  implemented** by `WORKER-R2-TEMP-CREDENTIAL-DELEGATION-001`.

The renewal complexity Option B was expected to carry is handled by minting
per operation rather than by running a renewal loop: there is no long-lived
credential in the Worker to keep fresh, and therefore no rotation schedule, no
refresh timer and no cached credential to invalidate. Rotating the **parent**
credential is a broker-side restart.

*At the time this decision was closed, no production R2 bucket, token, lifecycle
rule or account change had been made, and it was an unprovisioned design.*
**Production R2 and its credential plane have since been provisioned** — before
Phase 9 — and the provider lifecycle backstop was configured afterwards under
`R2-PROVIDER-LIFECYCLE-BACKSTOP-001` (§5h). None of that changed the decision
itself: Option B, action-scoped temporary credentials minted per operation,
still stands exactly as described above.

Historically, a disposable bucket and parent
token were used for the live acceptance recorded under
`R2-BROKER-LIVE-MINT-VERIFICATION-001` and were **subsequently torn down after
that acceptance passed** — the parent token revoked, the bucket confirmed empty
and then deleted, and the operator's local acceptance credential file
(`~/.config/videofetch/r2-live-acceptance.env`) removed. That teardown is
**operator-attested**; it was not independently re-verified through the
Cloudflare API, and no attempt is made to re-verify it, which would require
recreating the very access that was revoked. The bucket was throwaway
verification material, never production provisioning, and no repository change
depends on it.

### 5g. Measured host constraints

Both items below were found by running the real broker on the target VM
(Ubuntu 24.04.4, Node 22.23.2, aarch64) with fake deterministic credentials and
no R2 endpoint. They are recorded because both would otherwise ship as units
that cannot start.

**1. `MemoryDenyWriteExecute` is unusable while the broker runs TypeScript.**

| Configuration | Result |
| :--- | :--- |
| `MemoryDenyWriteExecute=yes`, JIT enabled | V8 fatal in `OS::SetPermissions` (errno 12); `Result=core-dump`, `status=5/TRAP`. Never starts. |
| `MemoryDenyWriteExecute=yes`, `--jitless` | `ERR_WEBASSEMBLY_NOT_SUPPORTED` at `stripTypeScriptModuleTypes`. Never starts. |
| No `MemoryDenyWriteExecute`, JIT enabled | **Active, listening, stable.** |

V8's tiering compiler needs executable heap pages, which W^X denies. `--jitless`
removes the JIT but also disables WebAssembly — and Node's native type stripper
is a WASM module. The two are jointly unusable here, so the directive is
omitted rather than shipped broken. A unit that cannot start is not a security
control. Every other confinement directive is retained and was verified active
in the same run.

To reinstate W^X the broker would have to stop relying on runtime type
stripping (precompiled JS), at which point `--jitless` becomes viable again.

**3. The npm bundled with Node v22.23.2 cannot install this repository.**

Measured on the target VM with Node `v22.23.2`, whose bundled npm is `10.9.8`:

```
npm ci --omit=dev --ignore-scripts --no-audit --no-fund

npm error `npm ci` can only install packages when your package.json and
npm error package-lock.json are in sync.
npm error Missing: lru-cache@11.5.2 from lock file
```

`lru-cache@^11.2.6` is an **optional peer dependency** of
`unstorage@2.0.0-alpha.7`, which is reached only through the **dev-only**
`nitro` devDependency. Nothing requires it, so it is correctly absent from the
committed lockfile. npm 10 resolves and installs it anyway — writing an entry
explicitly flagged `"dev": true, "optional": true, "peer": true` — and then
fails `npm ci` because the committed lockfile does not contain the entry npm
itself invented.

| npm | clean `npm ci` | prod-only `npm ci` | lockfile mutated |
| :--- | :--- | :--- | :--- |
| 10.9.8 (bundled) | **fails** `EUSAGE` | **fails** `EUSAGE` | — |
| 10.9.9 | **fails** `EUSAGE` | **fails** `EUSAGE` | — |
| **11.19.1 (pinned)** | **passes** | **passes** | **none** |
| 12.0.2 | passes | passes | none |

The committed lockfile is the fixed point of npm >= 11: `npm install` under
npm 11 reproduces it byte-for-byte. Adding the entry npm 10 wants is **not** a
fix — npm 11 deletes it again on the next `npm install`, so the lockfile would
flap with whichever npm last touched it. The repository therefore pins the
package manager instead of editing the lockfile, and `package.json` carries an
exact `"packageManager": "npm@11.19.1"`.

Install it explicitly on the broker host; do not rely on the bundled npm:

```
/opt/videofetch/node/bin/npm install -g npm@11.19.1
/opt/videofetch/node/bin/node -v   # v22.23.2
/opt/videofetch/node/bin/npm -v    # 11.19.1
```

`src/worker/runtime/toolchain-policy.test.ts` fails the build if the pin is
removed, loosened to a range, or drifts from the documented versions.

**2. The Worker's supplementary group must be a numeric GID.**

`docker run --group-add <name>` resolves the NAME inside the container image.
The Worker image defines no `videofetch-broker` group, so a named `--group-add`
cannot work. The host allocates the GID when the group is created, so it must
not be hard-coded either.

`deploy/bin/vf-r2-broker-gid-write` resolves it at install time into
`/etc/videofetch/broker-gid.env` (world-readable; a group id is not a secret),
and `deploy/bin/vf-r2-broker-gid-verify` runs as an `ExecStartPre` gate that
refuses to start the Worker unless the configured GID numerically equals the
group owning the socket and the socket is group-connectable but not
world-accessible. Neither `/etc/passwd` nor `/etc/group` is mounted into the
media container.

### 5h. `R2-PROVIDER-LIFECYCLE-BACKSTOP-001` — CLOSED

**Status: CLOSED.** The provider lifecycle backstop is configured on the
production bucket and verified by API readback.

| | |
| :--- | :--- |
| Rule name | `videofetch-expired-job-backstop` |
| Scope | prefix `videofetch/jobs/` — the exact object-key namespace |
| Action | delete objects after an age of **3600 seconds (60 minutes)** |
| Enabled | yes |
| Storage-class transition | none |

**It is a backstop, not the cleanup path.** Ordinary expiry remains the
application's job: `FILE_EXPIRATION_MINUTES` is **45 minutes** and the Worker
deletes each object by exact key through a delegated `DeleteObject` credential.
The provider rule exists only to collect what that path misses — a Worker killed
mid-job, a delete that failed and was never retried. 60 minutes is deliberately
*longer* than 45 so the application always gets its attempt first, and bounded
enough that an escaped object is measured in minutes rather than days.

*LD-2a (§7b, deployed since 2026-10-30):* the 45 minutes are counted from the job's
`ready` commit instead of from job creation, and `FILE_EXPIRATION_MINUTES` is capped
at 55. *Corrected 2026-11-25 (LD-5a, LD-5b):* this note used to conclude that the cap
alone keeps a ready link at least five minutes before this rule can delete its object.
It does not. The rule counts from the object's `Last-Modified`, which LD-5a measured to
be the upload's completion (R2 reports `expiry-date = Last-Modified + 3,600 s` exactly),
while the ready commit may follow the completion by minutes: every wait between them
is an inactivity bound, not a total. LD-5b (§7f) caps the ready expiry at
`Last-Modified + 55 min`, which keeps every ready link at least five minutes inside this
rule at any `R`. Until it is deployed, keep `FILE_EXPIRATION_MINUTES` at 45.

Two properties worth stating precisely:

- **Provider deletion is asynchronous.** Cloudflare removes objects on its own
  schedule after the age threshold; the rule guarantees eventual deletion, not
  deletion at a particular instant. Nothing in this system depends on the
  timing — user authorization is governed by `expiresAt` in durable metadata,
  independently of whether any object still exists.
- **The rule does not weaken application cleanup**, and application cleanup is
  not relaxed because the rule exists. Both run.

**Verification.** The rule was written by API and then read back independently —
a dashboard success message is not evidence. The readback confirmed the rule
enabled with the exact prefix, a delete-objects transition at age 3600, no
storage-class transition, and a pre-existing default multipart-abort rule
preserved unchanged alongside it (it was appended to, never replaced).

A single throwaway object was then created under `videofetch/jobs/` through the
real delegated `PutObject` path. The provider returned:

```
x-amz-expiration: expiry-date="…20:40:12 GMT", rule-id="videofetch-expired-job-backstop"
```

naming this rule and an expiry exactly 3600 seconds after the object was
written, on both the `PUT` and a subsequent `HEAD`. The object was then removed
immediately through the normal exact-key delegated `DeleteObject` path,
confirmed absent (HTTP 404), and the bucket confirmed to hold zero objects at
`videofetch/jobs/`, at `videofetch/` and bucket-wide. Nothing was left for the
backstop to collect — the header is evidence that the rule *applies*, not a
measurement of deletion timing.

Authorization for this change was a temporary R2 token scoped to nothing beyond
R2 storage editing, used only for the lifecycle `GET`/`PUT` and readback. Its
local copy was securely deleted immediately afterwards and never appeared in
shell history, and the operator has since **revoked the token** at the provider
— *operator-attested, and not independently re-verified here, because revoking
or inspecting a token requires the token-management permission this work
deliberately did not hold.* The broker's parent credential was never used for
any of it and, as §5b requires, cannot be: it is refused `AccessDenied` on
lifecycle operations. No account identifier, bucket name, token or secret value
is recorded here.

---

## 6. Secrets

| Invariant | Requirement |
| :--- | :--- |
| Baked into image | **Never.** The image contains no secret in any layer, `ENV` or build argument. |
| Supplied via | The platform's runtime secret store / environment injection. |
| Build arguments | Never used for credentials. |
| Logging | Neither runtime logs `process.env`, R2 credentials, session tokens, the HMAC secret, or exception cause chains. A configuration failure names the offending **variable** only, never its value. The broker additionally never logs an object key or bucket — its observer hook's type cannot carry one. |
| Parent credential custody | The trusted broker process **only**. See §5c. |

Required on the **Worker** at runtime:

```
WORKER_DATA_DIRECTORY          absolute, persistent, not under /tmp
WORKER_CONTROL_KEY_ID          shared with Vercel
WORKER_CONTROL_SECRET          shared with Vercel, >= 32 UTF-8 bytes
R2_ACCOUNT_ID
R2_BUCKET
R2_BROKER_SOCKET_PATH          absolute path to the trusted broker's socket
```

Optional on the Worker:

```
WORKER_BIND_HOST               default 0.0.0.0
WORKER_PORT                    default 8080
R2_JURISDICTION                default | eu | us
WORKER_CONTROL_PREVIOUS_KEY_ID \  both or neither; ids must differ
WORKER_CONTROL_PREVIOUS_SECRET /
```

**FORBIDDEN on the Worker.** These are not ignored — their mere presence is a
startup failure, unconditionally and without consulting `NODE_ENV`, because
each one means a long-lived R2 credential is sitting inside the media
container:

```
R2_WRITER_ACCESS_KEY_ID             \
R2_WRITER_SECRET_ACCESS_KEY          |  the superseded persistent contract
R2_WRITER_SESSION_TOKEN             /
R2_BROKER_PARENT_ACCESS_KEY_ID      \  the broker's parent credential
R2_BROKER_PARENT_SECRET_ACCESS_KEY  /
```

Required on the **trusted broker host only** (root-owned `EnvironmentFile`,
mode `0400`, never argv):

```
R2_BROKER_SOCKET_PATH
R2_ACCOUNT_ID
R2_BUCKET
R2_JURISDICTION                optional; default | eu | us
R2_BROKER_PARENT_ACCESS_KEY_ID
R2_BROKER_PARENT_SECRET_ACCESS_KEY
```

Every malformed **required** value fails startup closed, before `listen()`, on
both runtimes. A broker that cannot configure itself does not bind its socket,
which is what makes the Worker's dependency on it fail closed at the systemd
level rather than degrade.

Configured on **Vercel only** (never on the Worker), optional until the access
layer is deployed, and both-or-neither:

```
CLOUDFLARE_ACCESS_CLIENT_ID        \  supply BOTH or NEITHER; exactly one half
CLOUDFLARE_ACCESS_CLIENT_SECRET    /  fails closed as WORKER_UNAVAILABLE
```

Whitespace-only counts as absent. Neither value is ever logged, echoed in an
error, exposed to the browser, or prefixed with `VITE_`. See §1b.

### HMAC rotation procedure

1. Set `WORKER_CONTROL_PREVIOUS_*` on the Worker to the **current** pair.
2. Set `WORKER_CONTROL_*` on the Worker to the **new** pair. Restart.
   The Worker now accepts both identities.
3. Update Vercel's `WORKER_CONTROL_*` to the new pair.
4. Once no request signs with the old key, clear `WORKER_CONTROL_PREVIOUS_*`
   and restart.

---

## 7. Startup and shutdown behaviour

Startup is strictly ordered and fails closed. The Worker does **not** listen
until all of the following have succeeded:

```
validate configuration
  -> prepare/validate persistent directory
  -> open SQLite
  -> apply migrations
  -> conservative recovery
  -> construct writer/executor/queue/service
  -> listen
  -> wake queue
```

- An unsupported **future** schema version is a startup failure.
- A corrupt or missing expected V1 schema is a startup failure.
- An existing incompatible database is **never** silently recreated or discarded.

Recovery policy on restart (unchanged and authoritative):

| Prior state | After recovery |
| :--- | :--- |
| `queued` | stays `queued`, resumes after the startup queue wake |
| interrupted active | fails deterministically with a worker-restart classification |
| `ready` | unchanged |
| terminal | unchanged |

An operator restart is **never** converted into a user `cancelled` state.

On `SIGTERM`/`SIGINT` the Worker stops accepting new connections, stops the
maintenance timer, stops claiming further queued work, aborts in-flight media
(so no FFmpeg descendant survives the container), and closes SQLite last, all
within a bounded grace period.

**Who owns an interrupted active row.** Aborting in-flight media at shutdown is
*process hygiene only*. The dying process deliberately writes **no** terminal
state for the executions it aborted: it unwinds them, unregisters their abort
controllers and removes their per-job work directories, and leaves each durable
row in whichever active state (`analyzing` / `downloading` / `processing` /
`uploading`) it had reached. The **next** process owns the transition —
`store.recover()`, which runs inside `createWorkerRuntime()` before `listen()`
and before any job can be claimed.

That single-owner rule is what makes the operator-restart outcome deterministic:

```
failed / PROCESSING_FAILED
"Worker restarted before the job completed."   stage: Worker restarted
```

The executor distinguishes a shutdown abort from an ordinary failure by the
**identity of the AbortSignal it marked before aborting it**, held in a
module-private `WeakSet`. It is never inferred from an error message, from the
`PROCESSING_FAILED` code (ordinary failures carry it too), from `signal.aborted`
alone (a user cancellation and a halted progress reporter both set it), or from
anything thrown by yt-dlp, the direct downloader or FFmpeg. A user cancellation
is still checked **first** and still wins outright, so a cancel that lands in the
window between a shutdown abort and the executor's catch stays authoritative.

Before `PHASE-10D-WORKER-RESTART-RECOVERY-DETERMINISM-001` the dying process
classified its own shutdown abort and committed an ordinary terminal `failed`
row. That row was already terminal by the time the next process ran
`store.recover()`, which correctly refuses to overwrite a terminal state, so the
restart message never appeared. See §11f.

Configure the platform's termination grace period to at least the Worker's
shutdown grace so a clean SIGTERM is not truncated by an immediate SIGKILL.

### Long-download phases — state of record (2026-11-25)

The §7a–§7e sections below were written as source changes for review. Their status
paragraphs are kept as written; this table records what is live. Identities are from
each phase's accepted release record.

| Phase | Source | Production | State |
| :--- | :--- | :--- | :--- |
| LD-1 stage time limits (§7a) | PR #113 | Worker `e067a435` since 2026-10-24 | live, carried by every later image |
| LD-2a job lifetime and retention (§7b) | PR #114 | Worker `02b6e110` since 2026-10-30 | live, carried by every later image |
| LD-2b bounded, cancellable upload (§7c) | PR #115 | Worker `a3657ed8` since 2026-11-09 | live, carried by every later image |
| LD-3 inactivity watchdog (§7d) | PR #128, `main` `388b187c` | Worker `f8007864` 2026-11-23 09:31Z → 2026-11-24 12:13Z, carried by `6e2f9edc` | live; closed by Product Owner adjudication |
| LD-4a protected cancellation (§7e's predecessor) | PR #121, `main` `93f0027b` | Vercel N4 2026-11-13 → 2026-11-23, carried by N5 | live |
| LD-4b activity and reattachment (§7e) | PR #129, `main` `f95c655e` | Vercel N5 `dpl_47noctv6…` since 2026-11-23 17:55Z; Worker `6e2f9edc` since 2026-11-24 12:13Z; `JOB_STATUS_ACTIVITY_ENABLED=true` since 2026-11-24 22:41Z | **live, activity publishing ON** |
| LD-5a R2 long-upload qualification | no source change | none (disposable bucket) | **QUALIFIED** 2026-11-25, `LD5A_G_UPLOAD_EXISTING_ARCHITECTURE_QUALIFIED`, accepted by the Product Owner under ADJ-D |
| LD-5b retention hardening (§7f) | this change | none | **NOT MERGED, NOT DEPLOYED** |
| LD-5b activation (`DOWNLOAD_TIME_LIMIT=9000`) | — | none | **NOT ACTIVATED**: Production stays at 600 s |

**Current Production rollback constraint.** The Worker publishes `activity`. Vercel's
Hobby one-step rollback target is N4 (`dpl_6sCxg3t2…`), which rejects any Worker status
that carries an `activity` key, `null` included. **N4 MUST NOT BE RESTORED WHILE THE
WORKER PUBLISHES ACTIVITY**: first remove `JOB_STATUS_ACTIVITY_ENABLED` from
`worker.env` (restore the original), restart the Worker, and verify that the switch is
absent and raw status answers omit `activity`; only then roll Vercel back to N4 (§7e).
The immediate Worker image rollback is `f8007864` (LD-3; separately authorised; it does
not publish activity).

**LD-5a in brief (2026-11-25; evidence archive SHA-256 `f1c3adbf…`).** Real R2, the
production signer and broker, the existing single-PUT architecture:

- An in-flight single `PutObject` completes after its ≤ 900 s credential expires: the
  longest measured bodies streamed about **3,360 s** (D1b, D1b-x2), 41 minutes past the
  credential, and each became ready about 4 minutes before the 3,600 s stage deadline. A
  new request with an expired credential is refused. This is observed provider behaviour,
  not documented by Cloudflare: re-qualify it after any change to R2's authentication.
- The pre-registered near-hour attempt **D1 failed with HTTP 502 at 229.5 s**; the
  frozen gate D stays FAIL. Two further sequential attempts passed, and Q14 is accepted
  under ADJ-D. The 502's cause is not established; two passes show capability, not
  guaranteed reliability. A single PUT cannot resume: such a fault costs the transfer.
- Lifecycle: `Last-Modified` is the upload's completion, and `expiry-date` =
  `Last-Modified + 3,600 s` exactly on PUT, HEAD and GET.
- Not verified: sizes above 105 MiB over near-hour durations (a 4 GiB body in about
  3,360 s needs about 10.2 Mbit/s sustained), and the provider's single-PUT maximum.
- No credential, multipart or upload-architecture change follows; the retention
  hardening (§7f) is the one application change it called for.

### 7a. Stage time limits (`VIDEOFETCH-LD1-STAGE-TIME-LIMITS-001`) — source change, NOT DEPLOYED

> **Status update (2026-11-25).** Merged and live since 2026-10-24, carried by the current Worker `6e2f9edc`; see the state of record above.
> The status paragraph below is this section's original text, kept as written.


**Status.** A source change for review. No image has been built for Production
and nothing is deployed: the Production Worker still runs its earlier image,
which reads `DOWNLOAD_TIMEOUT` (default 600 s) and ignores the names below.
This is the first phase (LD-1) of the bounded long-download design; it does
**not** enable long downloads.

The strict loader is now the one owner of the Worker's acquisition and
processing limits. It builds them once into `WorkerTimeLimits`
(`src/worker/runtime/time-limits.ts`), and the runtime hands that model to every
acquisition path (direct, generic yt-dlp single and split, clear HLS,
separate-audio HLS) and every processing stage. No Worker execution path reads
the legacy module value `config.downloadTimeoutMs` any more
(`worker-time-limits-boundary.test.ts`).

| Variable | Unit, range | Default | Meaning |
| :--- | :--- | ---: | :--- |
| `DOWNLOAD_TIME_LIMIT` | seconds, 60–21,600 | 600 | ONE absolute deadline for a job's whole acquisition, armed after analysis and the URL check. The yt-dlp runtime probe, both halves of a split or separate-audio pair, every fragment and every retry share it. Progress never extends it. |
| `PROCESSING_TIMEOUT` | seconds, 60–14,400 | 600 | ONE absolute deadline per processing stage, shared by every FFmpeg and ffprobe subprocess of that stage — never a fresh budget per subprocess. |
| `DOWNLOAD_TIMEOUT` | — | — | **RETIRED.** Startup-fatal if present at *any* value, empty and whitespace included. It is not an alias of either variable above. |
| `ANALYSIS_TIMEOUT`, `MAX_FILE_SIZE`, `FILE_EXPIRATION_MINUTES` | — | 45 s / 4 GiB / 45 | Unchanged. |

Both new variables use the loader's existing grammar: unset, empty or
whitespace-only means the default; anything else must be a decimal integer
(`^[0-9]{1,17}$`) inside the range, or the Worker refuses to start, naming only
the variable (`startup blocked: invalid configuration for <NAME>`).

**Behaviour changes at the defaults — exactly three, all deliberate:**

1. A `DOWNLOAD_TIMEOUT` still present in the Worker environment, even empty,
   blocks startup: `startup blocked: invalid configuration for DOWNLOAD_TIMEOUT`.
2. Split-media merge processing (`mergeSplitMedia`) shares ONE 600 s budget
   across its two input probes, FFmpeg and its output probe. Before, each of the
   four could receive the full value, so the stage could take up to 4 × 600 s.
   Clear-HLS and separate-audio processing already shared one budget.
3. In the legacy module loader (`src/lib/config.ts`) a whitespace-only numeric
   value now means the default instead of `0`, so it agrees with the strict
   loader for every value the strict loader accepts.

**Unchanged:** the 600 s acquisition default (the long-download value,
9,000 s, is a later phase, LD-5b); no inactivity watchdog (LD-3); job expiry,
still creation + `FILE_EXPIRATION_MINUTES` (LD-2a); the R2 upload, still
unbounded (LD-2b); yt-dlp arguments, retries and socket timeout; the direct and
HLS socket-idle timeouts (equal to the acquisition limit, as before);
concurrency; size and workspace limits; safe egress; R2 credentials; the
Worker/control-plane contract; the SQLite schema (v1).

#### Pre-deployment check — MANDATORY before an image with this change starts

A new image refuses to start while `DOWNLOAD_TIMEOUT` is in its environment.
The image sets no such `ENV`, and the unit passes only
`R2_BROKER_SOCKET_PATH` beside `--env-file /etc/videofetch/worker.env`, so that
file is the one place to check. Read-only, names first, values only for the
non-secret keys named here — never print the file:

```
# 1. The retired key: must print 0 (a bare "DOWNLOAD_TIMEOUT" line counts too).
sudo grep -c -E '^[[:space:]]*DOWNLOAD_TIMEOUT([[:space:]]*=|[[:space:]]*$)' /etc/videofetch/worker.env

# 2. Stage-time and retention keys: prints only these non-secret lines.
sudo grep -E '^[[:space:]]*(DOWNLOAD_TIME_LIMIT|PROCESSING_TIMEOUT|DOWNLOAD_INACTIVITY_TIMEOUT|UPLOAD_TIMEOUT|FILE_EXPIRATION_MINUTES)[[:space:]]*=' /etc/videofetch/worker.env
```

| Finding | Action |
| :--- | :--- |
| check 1 prints anything but `0` | **BLOCK the promotion.** Remove the key through a separately authorised `worker.env` change, never as part of the image promotion and never by automation, then repeat the check. The Worker is never changed to accept it. |
| `DOWNLOAD_TIME_LIMIT` above 600, or `PROCESSING_TIMEOUT` set at all | **STOP** for a decision: LD-1 is meant to run at the defaults. A longer acquisition limit belongs to the later phases. |
| `DOWNLOAD_INACTIVITY_TIMEOUT` or `UPLOAD_TIMEOUT` present | **STOP**: future-phase overrides that this image ignores; remove them before they meet the phase that reads them. |
| `FILE_EXPIRATION_MINUTES` above 55 | Not a blocker for LD-1. **Flag it for LD-2a**, whose loader caps the value at 55. |

**Rollback.** Retag the previous image. An earlier image's strict loader does
not read `DOWNLOAD_TIME_LIMIT` or `PROCESSING_TIMEOUT`, so a rollback can never
apply a longer limit to the old coupled code: with `DOWNLOAD_TIMEOUT` absent it
runs at its own 600 s default. No schema or contract change is involved, so an
old control plane and a new Worker are compatible in either order.

### 7b. Job lifetime and retention (`VIDEOFETCH-LD2A-JOB-LIFETIME-AND-RETENTION-001`) — source change, NOT DEPLOYED

> **Status update (2026-11-25).** Merged and live since 2026-10-30, carried by the current Worker `6e2f9edc`. LD-5b (§7f) caps the `ready` assignment at the object's `Last-Modified` + 55 minutes; until it is deployed, keep `FILE_EXPIRATION_MINUTES` at 45.
> The status paragraph below is this section's original text, kept as written.


**Status.** A source change for review. No image has been built for Production
and nothing is deployed. A Worker image without this change keeps the
creation-based expiry: every job's `expires_at_ms` is
`created + FILE_EXPIRATION_MINUTES`, whatever its status, and its job view
answers `410 EXPIRED` past that instant even while the job runs. This is phase
LD-2a of the bounded long-download design. It does **not** enable long
downloads: `DOWNLOAD_TIME_LIMIT` stays 600 s.

**The model.** One existing column, `worker_jobs.expires_at_ms` — "the instant
after which this job is no longer authorised" — is assigned at most three times
per job, each inside the transaction of its state transition, together with the
job's idempotency record:

| Transition | `expires_at_ms` | What it bounds |
| :--- | :--- | :--- |
| create (→ `queued`) | `created + L` | the queue wait |
| claim (`queued` → `analyzing`) | `claimed + L` | the execution |
| `ready`, `failed`, `cancelled`, restart recovery | `finished + R` | the retention |

*Since LD-5b (§7f, not yet deployed): the `ready` row is `min(finished + R, Last-Modified + 3,300 s)`;
`failed`, `cancelled` and restart recovery keep `finished + R`.*

- `L` = `ANALYSIS_TIMEOUT` + `DOWNLOAD_TIME_LIMIT` + `PROCESSING_TIMEOUT` +
  `UPLOAD_TIMEOUT` + 600 s, derived once in `src/worker/runtime/time-limits.ts`
  and never configured: **5,445 s** (1 h 30 min 45 s) at the defaults, at most
  54,600 s.
- `R` = `FILE_EXPIRATION_MINUTES` × 60 s: **2,700 s** (45 min) at the default.
- No progress write, stage transition, retry or replay moves it, and the status
  machine is acyclic, so there is no renewal path. An unfinished job lives at
  most `2L` (queue wait, then execution), and its outcome `R` more.

| Variable | Unit, range | Default | Meaning |
| :--- | :--- | ---: | :--- |
| `UPLOAD_TIMEOUT` | seconds, 300–14,400 | 3,600 | **New.** The upload's share of `L`. **Parsed and budgeted, NOT enforced:** nothing bounds or cancels the R2 upload before LD-2b. |
| `FILE_EXPIRATION_MINUTES` | minutes, **1–55** (was 1–1,440) | 45 | **Redefined:** the retention after a job ends — ready, failed or cancelled — counted from that moment. |
| `ANALYSIS_TIMEOUT`, `DOWNLOAD_TIME_LIMIT`, `PROCESSING_TIMEOUT` | — | 45 / 600 / 600 s | Unchanged; now also terms of `L`. |

There is no `JOB_LIFETIME` variable. Both variables use the strict loader's
grammar (§7a); an invalid value blocks startup, naming only the variable.

**Behaviour changes at the defaults:**

1. A ready link lasts 45 minutes **from ready**, however long the job took.
2. A failed or cancelled outcome stays viewable for 45 minutes after it ends.
3. The Worker job view never answers 410 for an **active** job (`analyzing` …
   `uploading`). A queued job past `created + L` and a terminal one past
   `finished + R` answer `410 EXPIRED`, as before.
4. A running job past `claimed + L` is failed by its executor as `TIMEOUT`
   ("The video took too long to process.") with the stage of its status —
   through a one-shot backstop timer at the claimed deadline or a stage-boundary
   check — never as `EXPIRED` ("This download link has expired"). Cancellation
   and operator shutdown keep their precedence over it.
5. The ready commit requires `claimed + L` to still be running, as part of its
   conditional write. An upload finishing later loses: its exact object key is
   deleted and the job fails `TIMEOUT` · "Upload failed".
6. `FILE_EXPIRATION_MINUTES` above 55 blocks startup.

**Unchanged:** the 600 s acquisition and 600 s per-stage processing defaults;
the R2 upload itself (one unbounded, non-cancellable `PutObject`, until LD-2b);
credential ceilings (`PutObject` ≤ min(900 s, remaining lifetime) — a longer
lifetime never lengthens a credential); maintenance (exact-key deletion of
expired READY objects only, metadata after the object, idempotency tombstones
kept, failed and cancelled rows kept); the Worker/control-plane contract (no new
field, `expiresAt` keeps its type); the SQLite schema (v1, no migration); yt-dlp,
safe egress, concurrency and size limits.

**Idempotency.** Every assignment mirrors into the job's idempotency record in
the same transaction: `job_expires_at_ms` = the new expiry and `expires_at_ms` =
max(record creation + 24 h, the new expiry). The 24-hour floor counts from the
record's creation, never from a transition. A replay returns the job while it is
authorised and `EXPIRED` (410) after, and never mints a second job while the
record is retained. At the widest configuration a job can stay authorised past
24 hours; its record then lives exactly as long as that authorisation.

**Known limitations of LD-2a:**

- **The upload is neither bounded nor cancellable before LD-2b.** The backstop's
  abort does not stop a `PutObject` already in flight: it runs to its own end.
  LD-2a guarantees only that such an upload can never commit `ready` after the
  lifetime, and that its exact key is then deleted. A PUT that never returns
  holds the single execution slot until LD-2b, or a Worker restart.
- A `PutObject` credential is at most 900 s. Whether R2 completes a single PUT
  whose body outlives its credential is **unverified** (gate G-UPLOAD, LD-2b /
  LD-5a).
  *Answered by LD-5a (2026-11-25): yes, as observed provider behaviour; see the state of
  record above.*
- **Provider lifecycle margin.** `R` ≤ 55 min keeps a ready link at least five
  minutes inside the 3,600 s backstop (§5h) when the ready commit closely
  follows the object write, which it does: a HEAD and one SQLite transaction.
  If R2 dates an object from the start of a long upload rather than its
  completion, the margin shrinks by that upload's duration. Unverified; it
  belongs with G-UPLOAD.
  *Answered by LD-5a: R2 dates the object at its completion. But "closely follows" is
  measured, not guaranteed — the code allows minutes between them — so LD-5b (§7f) caps
  the ready expiry at `Last-Modified` + 55 minutes.*
- **Wall-clock regression.** Every assignment after creation is floored at
  `created_at_ms`, which the schema's `CHECK` requires. Only a clock stepped
  back past a job's creation by more than the window reaches the floor; without
  it, such a clock would make `recover()` fail at every start.
  *LD-5b (§7f, not yet deployed): the ready transition no longer floors. An expiry that
  would precede the job's creation is refused (`expiry_before_job`) instead of being
  lengthened.*

#### Pre-deployment check — before an image with this change starts

The §7a check (no `DOWNLOAD_TIMEOUT`) still applies. Then, read-only and
names-first, for the two keys LD-2a reads:

```
sudo grep -E '^[[:space:]]*(FILE_EXPIRATION_MINUTES|UPLOAD_TIMEOUT)[[:space:]]*=' /etc/videofetch/worker.env
```

| Finding | Action |
| :--- | :--- |
| `FILE_EXPIRATION_MINUTES` above 55, or not a plain decimal integer | **BLOCK the promotion**: the image refuses to start. Change `worker.env` through a separately authorised change first, never as part of the promotion. |
| `UPLOAD_TIMEOUT` present | **STOP** for a decision. In range it only lengthens `L` and the queue bound — it enforces nothing before LD-2b; out of range it blocks startup. |
| neither present | Proceed: `L` 5,445 s, `R` 2,700 s. |

#### Mixed versions and rollback

| Situation | Behaviour |
| :--- | :--- |
| Old control plane + LD-2a Worker | Compatible: no contract change. The control plane uses `expiresAt` as before; it signs only `ready && now < expiresAt`. |
| LD-2a Worker on a pre-LD-2a database | No migration. Queued rows keep `created + 45 min` until claimed, then `claimed + L`; ready and terminal rows keep their instants; active rows are recovered at start with `recovery + R`. |
| Previous Worker (rollback) on an LD-2a database | No migration: schema v1 opens and every row hydrates. It treats `expires_at_ms` as an opaque deadline and never re-assigns it: a running row it recovers at start keeps `claimed + L` (viewable up to `L` instead of `R`); a row still queued at the rollback keeps `created + L` through its claim, execution and ready commit under the old code. |

**Rollback** is the image retag and a Worker-only restart; no database restore.
One transient consequence: a job queued by LD-2a and completed by the rolled-back
image keeps `created + L` as its ready link's end, which can outlive the R2
backstop by up to about 30 minutes; the object is still collected on time and the
link then fails rather than serving it. Rolling back with an empty queue (the
promotion procedure's in-flight check) avoids it.

### 7c. Bounded, cancellable R2 upload (`VIDEOFETCH-LD2B-BOUNDED-CANCELLABLE-UPLOAD-001`) — source change, NOT DEPLOYED

> **Status update (2026-11-25).** Merged and live since 2026-11-09, carried by the current Worker `6e2f9edc`. Gate G-UPLOAD, described below as unverified, was answered by LD-5a on 2026-11-25 (state of record above). LD-5b (§7f, not yet deployed) adds the provider `Last-Modified` to the HeadObject verification.
> The status paragraph below is this section's original text, kept as written.


**Status.** A source change for review. No image has been built for Production
and nothing is deployed. LD-2a (§7b) is the reported accepted Production
baseline; this section does not restate its state of record. A Worker image
without this change keeps LD-2a's upload: one `PutObject` that no timer,
cancellation or shutdown stops once it is in flight (§7b, *Known limitations*).
This is phase LD-2b of the bounded long-download design. It does **not** enable
long downloads: `DOWNLOAD_TIME_LIMIT` stays 600 s.

**The deadline.** `UPLOAD_TIMEOUT` keeps its range and default (300–14,400 s,
3,600 s) and is now enforced as ONE absolute deadline for a job's whole upload
stage:

```
upload deadline = min(uploading + UPLOAD_TIMEOUT, claimed + L)
```

- `uploading` is the instant the durable `processing → uploading` transition
  committed (that row's own `updated_at_ms`); `claimed + L` is the job's
  execution deadline (§7b), so the upload stage never outlives its job.
- It is derived once (`deriveUploadStageDeadlineMs`, `time-limits.ts`) and armed
  once. Every step of the stage shares it: each credential mint, the
  `PutObject`, the `HeadObject` verification, the metadata check and the ready
  commit. No step gets a fresh budget — a slow PUT leaves the HEAD only the
  remainder — and neither progress nor an SDK retry extends it. The upload
  lifecycle receives the absolute deadline, never the duration.
- At the defaults (`L` = 5,445 s) the upload gets the full 3,600 s whenever the
  job reaches the upload stage within 1,845 s of its claim, which every job does
  while analysis, acquisition and processing stay inside their own bounds
  (45 + 600 + 600 = 1,245 s).

**Cancellation, shutdown and the lifetime backstop reach the request.** The
executor's existing per-execution `AbortController` signal is handed to the
upload stage, which composes it with its deadline into one internal signal; the
stage never aborts the execution's controller, so cancellation and shutdown
provenance stay the executor's. That one signal reaches:

1. the broker exchange — an abort destroys the Unix-socket request, rather than
   waiting out the client's 5 s timeout;
2. the delegated writer — no credential is minted after an abort, and one that
   arrives after an abort is discarded unused, so no request is started with it;
3. the AWS SDK, as `abortSignal`, whose Node request handler destroys the
   in-flight request and its socket.

The R2 writer then destroys the request body it created, which stops reading the
file at once, and the executor closes the file it opened on every outcome before
its work directory is removed.

**Transport bounds** (`R2_TRANSPORT_POLICY`, `cloudflare-r2-writer.server.ts`).
Constants, not configuration; the SDK's own environment-driven defaults
(`AWS_MAX_ATTEMPTS`, `AWS_RETRY_MODE`, `AWS_REQUEST_CHECKSUM_CALCULATION`, the
shared config file) are overridden in code.

| Bound | Value | What it bounds |
| :--- | :--- | :--- |
| Connection | 30 s | Request creation to TCP connect, DNS lookup included. |
| Socket inactivity | 120 s | No byte read or written for 120 s ends the request: a stalled TLS handshake, a peer that stopped reading the body, a response that never starts. Progress resets it; it is a stall detector, not a total. |
| Total | the upload deadline | The stage's signal. |
| Attempts | 3, explicit | A `PutObject` is never re-attempted: its body is a non-replayable stream, which the SDK refuses to retry. `HeadObject` and `DeleteObject` may be retried on a transient error. No attempt starts after an abort. |

Two further settings belong to the same change:

- **`requestChecksumCalculation: WHEN_REQUIRED`.** Under the SDK default
  (`WHEN_SUPPORTED`) a streaming `PutObject` body is re-framed by an aws-chunked
  encoder that drains its source in flowing mode with no backpressure. Measured
  against a synthetic peer that stopped reading after 7 bytes, it pulled a
  256 MiB source entirely into memory within 4 s, and it would keep reading the
  file after an abort. With `WHEN_REQUIRED` the body is piped straight into the
  request with its declared `Content-Length`, read only as fast as the socket
  drains it. Integrity in transit is TLS; the stored object's size, type and
  disposition are verified by `HeadObject`, as before.
- **Keep-alive off.** Every writer serves one operation with one scoped
  credential, so a pooled socket could never be reused; each request's socket
  closes when its exchange ends.

**Cleanup.** After an upload stage that ends without a ready commit — the
deadline, a cancellation, a shutdown, the backstop, or any failure after a PUT
was started — the exact attempted key is deleted under its own allowance of
**5 s** (`UPLOAD_CLEANUP_BUDGET_MS`), never under the stage's signal, which may
be what ended the stage. 5 s is the broker client's timeout and half the
Worker's 10 s shutdown grace, so an operator restart still completes the attempt
before the database closes. The cleanup mints a DeleteObject-only credential
(§5d, unchanged), never resumes the upload, never renews the stage and never
permits a ready commit. A delete that fails or runs out is recorded internally as
a failed cleanup, with no provider detail, and the object is left to the R2
lifecycle rule (§5h, 3,600 s after write). A stage that ended before its PUT
started deletes nothing.

**Late completion.** No ready commit can follow the stage's end. The stage is
re-checked after every operation and immediately before the ready commit, which
is synchronous; a PUT or HEAD that settles after the deadline or an abort — even
successfully — is never trusted, and the attempted key is deleted.

**Outcome precedence.** The order is unchanged and extended:

1. a cancellation whose durable CAS won stays `cancelled`;
2. an operator shutdown leaves the row active for the next process's
   `recover()` ("Worker restarted");
3. the execution-lifetime backstop is `TIMEOUT`;
4. the upload deadline is `TIMEOUT`;
5. an ordinary upload failure is `PROCESSING_FAILED`.

3–5 carry the stage "Upload failed", derived from the `uploading` status. No
error code, stage label or contract field is added.

**Unchanged:** the SQLite schema (v1, no migration); the Worker/control-plane
contract; the credential policy — ceilings 900 / 120 / 120 s, one exact key, one
action, the Worker-side deadline rule (the upload stage does not shorten a
credential); the 600 s acquisition and processing defaults; `L` (5,445 s) and
`R` (45 min); the 4 GiB ceiling; safe egress; concurrency.

**Known limitations of LD-2b:**

- **G-UPLOAD (carried from §7b).** Whether R2 completes a single PUT whose body
  outlives its ≤ 900 s `PutObject` credential is unverified. LD-2b neither
  lengthens the credential nor adds a multipart path. Until G-UPLOAD passes,
  900 s — not `UPLOAD_TIMEOUT`'s 3,600 s — is the dependable upload duration,
  about 38 Mbit/s for 4 GiB.
- **Residual late-commit race.** An abort destroys the local request, but bytes
  already handed to the kernel can still reach R2. If they complete the body, R2
  can commit the object after the exact-key DeleteObject. Such an object is never
  referenced by a ready job — its key is opaque and never published — and the R2
  lifecycle rule removes it within 3,600 s of its write. Removing the race needs
  provider-side conditional semantics or a durable record of attempted keys (a
  schema change); both are later decisions.
- **`PutObject` wire format.** A plain `Content-Length` body replaces the
  aws-chunked framing with a CRC32 trailer. It is verified here only against a
  synthetic local endpoint; a real R2 upload by the candidate image is a
  promotion prerequisite (below).
- **SDK internal timers, bounded.** After an abort during a connection that never
  establishes, the SDK's connection timer stays armed until its 30 s bound and
  then does nothing. An abort that lands in a HeadObject or DeleteObject retry
  backoff settles when the backoff ends: with three attempts a few seconds at
  most, and never above the SDK's 20 s cap.
- **Maintenance deletes** (§8) carry no signal of their own. They are now bounded
  by the transport (30 s connection, 120 s inactivity, 3 attempts) instead of
  being unbounded.

#### Pre-deployment check — before an image with this change starts

The §7a and §7b checks still apply. `UPLOAD_TIMEOUT` is now enforced:

| Finding | Action |
| :--- | :--- |
| `UPLOAD_TIMEOUT` present | **STOP** for a decision. In range it changes the upload deadline and `L`; out of range it blocks startup. |
| absent | Proceed: the upload deadline is `min(uploading + 3,600 s, claimed + 5,445 s)`. |

#### Release qualification — before promotion

- Build the candidate from merged `main`; SPLIT-07 release-image gate.
- The LD-2b suites inside the candidate image (`r2-transport`, `upload-stage`,
  the upload lifecycle, delegated writer and broker client), network none.
- The Node 22 suite in the candidate image, compared by test identity with
  LD-2a's.
- **One real R2 `PutObject` / `HeadObject` / `DeleteObject` through the candidate
  image** (the controlled fixture job of the release acceptance), because the
  `PutObject` framing changed. Disposable material only.
- The names-only `worker.env` check above.
- G-UPLOAD stays with LD-5a.

#### Mixed versions and rollback

No schema or contract change, and LD-2b writes no new durable value: an LD-2a
Worker and an LD-2b Worker read and write the same rows. Rollback is the LD-2a
image retag and a Worker-only restart, with an empty queue as in §7b. An upload in
flight at the restart is aborted by the shutdown in either image and recovered as
"Worker restarted".

### 7d. Acquisition inactivity watchdog (`VIDEOFETCH-LD3-WATCHDOG-RUNTIME-ACTIVATION-001`) — source change, NOT MERGED, NOT DEPLOYED

> **Status update (2026-11-25).** Merged as `388b187c` and live since 2026-11-23, carried by the current Worker `6e2f9edc`; see the state of record above.
> The status paragraph below is this section's original text, kept as written.


**Status.** A source change on a Draft PR, for independent review. It is not
merged, no image has been built from it, and nothing is deployed: the
Production Worker (LD-3e, `sha256:1eca1cda…`) still runs with the watchdog
DISCONNECTED, as every image before it. The default absolute acquisition limit
stays 600 s; long downloads (9,000 s) are a later phase (LD-5b).

**What it connects.** LD-3a (activity observation), LD-3b (the inactivity
watchdog), LD-3c (filesystem observation hardening) and LD-3d (the `watched`
yt-dlp retry policy) were merged as source with the watchdog deliberately
disconnected. This change connects it in the composition root
(`createWorkerRuntime()`): the executor ALWAYS receives the enforcement — the
window from the strict loader, the reviewed tick (1 s), suspension gap (30 s)
and observation allowance (= the window), and the filesystem-observed plans
opted in. There is no flag, variable or value that disconnects it.

| Variable | Unit, range | Default | Meaning |
| :--- | :--- | ---: | :--- |
| `DOWNLOAD_INACTIVITY_TIMEOUT` | seconds, 60–900, **strictly below `DOWNLOAD_TIME_LIMIT`** | 120 | The watchdog's window: a live acquisition phase with no growth of at least 65,536 real media bytes for this long is stopped. Subordinate to the absolute limit: it never extends it, and it is not part of the job lifetime `L`. |

The loader's grammar is the existing one (unset, empty or whitespace = the
default; otherwise `^[0-9]{1,17}$` inside the range). The range is the accepted
design's: at least 60 s, more than one yt-dlp attempt at the watched policy's
30 s socket timeout and more than the watchdog's 30 s suspension gap; at most
900 s, beyond which it stops being a stall detector. The cross-field rule
(`< DOWNLOAD_TIME_LIMIT`) names **both** variables, and applies to the default
too: a `DOWNLOAD_TIME_LIMIT` of 120 s or less needs an explicit, shorter window,
and `DOWNLOAD_TIME_LIMIT=60` — its own minimum — has no window under it and is
refused. Every refusal happens before any directory or database is touched.

**Which acquisitions are watched — all of them, one watchdog each.**

| Family | Evidence the watchdog reads |
| :--- | :--- |
| Direct | bytes accepted by the in-process transport |
| Clear HLS, MPEG-TS and fMP4 | bytes accepted, per chunk — never per completed fragment; a resource boundary is not progress |
| Separate-audio clear HLS | the same, per half (`video`, then `audio`), under the one shared deadline |
| yt-dlp progressive (keep-original, extract-m4a, extract-mp3) | the child's real file growth (`.part`, then the final file) |
| yt-dlp split pair, progressive or segmented (DASH) halves | real file growth per half; for a segmented half the aggregate and the fragment in flight |

A percentage, a progress callback, a rename, a fragment boundary, a retry, a
log line or a metadata request is never progress. A filesystem observer that
cannot read (an unreadable file or directory, an incomplete segmented listing, a
held file vanishing) is blind, never "stalled": blind time does not count toward
the window, and blindness for the whole allowance ends the acquisition as an
**observation loss**. A detected suspension (two ticks more than 30 s apart)
grants one fresh window from the resume; the absolute deadline is never
re-anchored, and past it the watchdog decides nothing.

**Retry policy.** A yt-dlp acquisition now receives the watchdog's two stops,
which alone select the `watched` policy (`--socket-timeout=30 --retries=20
--fragment-retries=3 --extractor-retries=1`) instead of `bounded` (10/2/1/1);
both halves of a split pair run under the same policy. No configuration or
request value can select a policy. All counts stay finite, the watchdog remains
the stall authority, and the absolute deadline the final bound.

**Durable outcomes.**

| Cause | Status / code / stage |
| :--- | :--- |
| The watchdog stops a stalled acquisition | `failed` / `TIMEOUT` / `Download stalled` |
| The acquisition's own absolute deadline ends it first (the seam's first-cause latch, also at a step boundary) | `failed` / `TIMEOUT` / `Download time limit reached` |
| A `TIMEOUT` the seam did not attribute to its deadline (a per-request timeout, a subprocess's own failure) | `failed` / `TIMEOUT` / `Download failed` (no cause claimed) |
| Observation loss | `failed` / `PROCESSING_FAILED` / `Download failed` (never a stall) |
| User cancellation | `cancelled` (always wins; never `TIMEOUT`) |
| Operator shutdown | left active; the next process's `recover()` writes `Worker restarted` |
| Execution-lifetime backstop, processing or upload timeout | unchanged: `TIMEOUT` with `Download failed` / `Processing failed` / `Upload failed` |

The two stages are written only by `failJob()`, only for a job leaving
`downloading` and only beside `TIMEOUT`, from a closed two-entry table — never
from an error message. No new error code, no schema change and no migration:
the stage is the existing `stage_label` column, which every older image reads
unchanged. The control plane has recognised both stages since LD-4a and
forwards them only with `TIMEOUT`, so the deployed N4 control plane already
shows `Download stalled` / `Time limit reached` with their messages.

#### Pre-deployment check — names only, before an image with this change starts

```
sudo grep -E '^[[:space:]]*(DOWNLOAD_TIME_LIMIT|DOWNLOAD_INACTIVITY_TIMEOUT)[[:space:]]*=' /etc/videofetch/worker.env
```

| Finding | Action |
| :--- | :--- |
| neither present (the recorded state of `worker.env` `3583770c…`) | Proceed: 600 s absolute, 120 s window. |
| `DOWNLOAD_TIME_LIMIT` at 120 or below without a shorter window, or a window at or above the limit | **BLOCK**: the image refuses to start; correct `worker.env` in a separately authorised change first. |
| `DOWNLOAD_INACTIVITY_TIMEOUT` present | **STOP** for a decision: an override of the reviewed 120 s. |

#### Release qualification — before promotion (a later, separate task)

- The watchdog-specific suites inside the candidate image (Node 22), including
  `inactivity-runtime-activation.server.test.ts`, which builds the REAL runtime.
- The pinned-artifact contracts in the image's own Python, both retry policies
  (`ytdlp-retry-contract.server.test.ts`): the release-image download-policy
  verifier (`verify-download-policy.py`) still parses the `bounded` arguments
  only, while Production yt-dlp acquisitions now run `watched`.
- A controlled stall fixture (never a public source): a 120 s silence ends as
  `Download stalled`, and a slow-but-steady source completes.
- Linux real-process containment of a stopped child (process group gone).

#### Mixed versions and rollback

No schema or contract change. Rollback to the LD-3e image is a retag and a
Worker-only restart; rows this image wrote with `Download stalled` or
`Download time limit reached` stay readable by it (the stage column is free
text), and the control plane forwards them unchanged. An acquisition in flight
at the restart is recovered as `Worker restarted`, as before.

---

### 7e. Job-status activity and reload reattachment (`VIDEOFETCH-LD4B-ACTIVITY-CONTRACT-PROGRESS-AND-REATTACHMENT-001`) — source change, NOT MERGED, NOT DEPLOYED

> **Status update (2026-11-25).** Merged as `f95c655e`; the schema was accepted by the Product Owner. Vercel N5 has been Production since 2026-11-23 and the Worker `6e2f9edc` since 2026-11-24, with `JOB_STATUS_ACTIVITY_ENABLED=true` since 2026-11-24. The table's "N4 (current)" row is now the Hobby rollback target: N4 must not be restored while the flag is on (state of record above).
> The status paragraph below is this section's original text, kept as written.


**Status.** A Draft PR for independent review; its public `activity` schema is
a proposal awaiting Product Owner acceptance. Nothing is built or deployed.
The acquisition limit stays 600 s and the inactivity window 120 s.

| Variable | Values | Default | Meaning |
| :--- | :--- | ---: | :--- |
| `JOB_STATUS_ACTIVITY_ENABLED` | exactly `true` or `false` (whitespace tolerated; unset, empty = default; anything else is startup-fatal, naming the variable only) | `false` | Publish the live acquisition `activity` in job statuses. Off keeps every status body exactly as an LD-3 Worker's. |

**Compatibility.** A control plane that predates LD-4b (N4) parses Worker
statuses strictly and REJECTS any `activity` key, `null` included: every status
read would answer 500 and browsers would show "Reconnecting…". Hence:

| Control plane ↓ / Worker → | LD-3 `f8007864` | LD-4b, flag off | LD-4b, flag on |
| :--- | :--- | :--- | :--- |
| N4 (current) | compatible (today) | compatible (wire identical) | **INCOMPATIBLE** — never run |
| LD-4b control plane | compatible (`activity: null`) | compatible | compatible (activity shown) |

**Release order.** (1) Deploy the LD-4b control plane; verify it against the
running LD-3 Worker. (2) The LD-4b Worker image may be promoted with the flag
unset — before or after (1); its wire is unchanged. (3) Only after (1) is
accepted, set `JOB_STATUS_ACTIVITY_ENABLED=true` in `worker.env` and restart the
Worker. **Rollback order.** First remove the flag (or roll the Worker back to
`f8007864` / `1eca1cda`), then — only then — roll Vercel back to N4. Rolling the
Worker back alone is always safe with the LD-4b control plane.

**Nothing else changes.** No migration, no new route, no new credential, no
change to the watchdog, the deadline, the yt-dlp runtime, `Dockerfile.worker`,
the units, the broker or the egress policy. The browser part (progress details,
`sessionStorage` reattachment) ships with the control plane and works — without
activity details — against the LD-3 Worker.

### 7f. Ready-result retention bounded by the R2 lifecycle (`VIDEOFETCH-LD5B-R2-RETENTION-LIFECYCLE-HARDENING-001`) — source change, NOT MERGED, NOT DEPLOYED

**Status.** A Draft PR for independent review. Nothing is built or deployed:
Production stays Worker `6e2f9edc` with Vercel N5, and `DOWNLOAD_TIME_LIMIT` stays
600 s. This is the retention prerequisite of LD-5b, not its activation.

**Why.** The backstop rule (§5h) makes an object eligible for deletion at
`Last-Modified + 3,600 s`. LD-5a measured that `Last-Modified` is the upload's
completion, truncated to the whole second. A ready result's expiry was `ready + R`,
and every wait between the completion and the ready commit is an inactivity bound,
not a total: with silent waits the code allows a commit about 381 s after the
completion (about 936 s if R2 did not refuse an expired HEAD credential), and a
trickling peer can stretch it to the stage deadline. At `R` = 55 minutes a link could
then outlive its object. LD-5a's margins at 55 / 45 minutes: about −81 s / +519 s with
silent waits under the observed provider behaviour (a commit ≈381 s after the
completion); −231 s / +369 s and −636 s / −36 s under its two untested HEAD behaviours
(≈531 s and ≈936 s); unbounded with a trickling peer. Measured margins, not guaranteed
ones.

**The invariant (Product Owner decision PO-20).**

```
expiresAt(ready) = min(finished + R, Last-Modified + 3,600,000 − 300,000)
```

- `R2_OBJECT_LIFECYCLE_AGE_MS` = 3,600,000 and `R2_RESULT_LIFECYCLE_SAFETY_MARGIN_MS` =
  300,000 live in `src/worker/runtime/time-limits.ts`, the one source;
  `FILE_EXPIRATION_MINUTES`'s 55-minute maximum is pinned equal to age − margin.
- `deriveReadyExpiresAtMs` computes it. Its one caller is the durable ready transition
  (`commitReadyFromUploading`), inside its `BEGIN IMMEDIATE` transaction, with the
  commit instant read once the write lock is held. The committed value is mirrored into
  the idempotency record in the same transaction. Nothing earlier decides it, so neither
  a delayed HEAD nor a delayed commit can carry it past either bound.
- Failed, cancelled and recovered jobs keep `finished + R`.
- The second term is on R2's clock, and so is the provider's deletion. The control
  plane's signer keeps every URL's `X-Amz-Date + X-Amz-Expires` at or before
  `expiresAt`, so R2 stops honouring every link at least 300 s before it may delete the
  object, whatever the Worker's or Vercel's clock reads. No Vercel change is needed:
  the signer, the file route and the DTO already read the Worker's `expiresAt` as is.

**The provider timestamp.** `ObjectStoreHead` gains a required `lastModifiedAtMs`: the
HeadObject's `Last-Modified` as whole-second epoch milliseconds, taken from the SDK's
own `Date` (`@aws-sdk/client-s3` 3.1120.0; garbage, RFC 850 or ISO values make the SDK
itself fail the HEAD, without a retry). The delegated writer re-validates it through
the same strict schema, and the ready commit's input requires it: there is no fallback
to `finished + R` alone and no local time substitutes for it. The raw value is never
stored or serialised: it appears in no job view, N5 DTO, activity, browser storage or
signed URL. The capped `expiresAt` is derived from it, though, and whenever the cap
binds, `expiresAt − 3,300 s` equals the object's `Last-Modified`, the user's own
upload-completion second (a consequence of PO-20 for the Product Owner to accept). No
migration, no new public field, no new error code. The Worker does not read the
provider's `x-amz-expiration` header. A runtime interlock on it (refuse, or
`min(Last-Modified + age, reported expiry)`) was considered in design and is left to a
separate Product Owner decision.

**Refusals.** No ready commit; nothing is written; the exact key is deleted; the job
fails `PROCESSING_FAILED` · "Upload failed" and is retained `finished + R`.

| Internal reason | When |
| :--- | :--- |
| — (refused before any expiry is derived) | a missing or malformed `Last-Modified`: refused at the HEAD (`Invalid head response`) or at the commit input; the same public outcome |
| `invalid_last_modified` | a cap past the safe integers (the commit input already requires a nonnegative safe whole-second integer) |
| `last_modified_in_future` | more than 300 s after the commit (the Worker's request-timestamp tolerance): bad data that would disable the cap |
| `provider_window_elapsed` | `Last-Modified + 55 min` is not after the commit |
| `expiry_before_job` | the expiry would precede the job's creation (a wall clock stepped back): refused, never floored into a longer expiry |

**Operations.**

- **Clock.** The Worker VM's clock must stay within 300 s of R2's. A larger lag refuses
  every ready commit until it is corrected. Guest clock steps of minutes after a host
  sleep have been recorded (+236 s, 2026-09-17). Symptom: a run of "Upload failed" jobs
  whose uploads themselves completed.
- **Lifecycle rule.** The cap assumes a rule age of at least 3,600 s: a longer rule
  stays safe, a shorter one breaks the cap. Never shorten the Production rule before
  shipping a matching constant and letting existing rows expire.
  LD-5b's pre-flight reads the rule read-only.
- **Retention.** Once this is deployed, `FILE_EXPIRATION_MINUTES` may be raised toward 55
  without the lifecycle dead-link risk LD-5a found (the known limitations below remain).
  It stays 45 unless the Product Owner decides otherwise.
- **Versions and rollback.** No contract or schema change. Rolling the Worker back to
  `6e2f9edc` restores `ready + R`; rows this version wrote keep their shorter expiry. If
  `FILE_EXPIRATION_MINUTES` was raised above 45, return it to 45 through a separately
  authorised `worker.env` change before rolling back to `6e2f9edc` or any earlier image.
  The acceptance kit's local writer (`deploy/acceptance/ytdlp-generic/lib/local-object-writer.mjs`)
  must match the image it runs against: both sides are strict. A harness and a product
  on different sides of LD-5b fail every full-path child at upload verification, which
  reads like a product failure; a SPLIT-07A or HLS-9A pair must not straddle LD-5b
  (SPLIT-07, "LD-5b boundary").

**Known limitations.**

- A provider-safe window of 1–999 ms commits ready but cannot be served (the signer
  needs at least one second). It needs a commit about 3,299 s after the completion;
  a minimum usable window would be a Product Owner decision.
- The refusal reason is internal: the public outcome is the existing
  `PROCESSING_FAILED` · "Upload failed", and the Worker logs nothing per job.
- A plausible but wrong `Last-Modified` cannot be detected.
- Maintenance deletes on the Worker's clock, so a Worker clock running ahead deletes an
  object early (pre-existing, unchanged).

## 8. Health and maintenance

| Endpoint | Use |
| :--- | :--- |
| `GET /v1/healthz` | Unauthenticated **liveness only** — no readiness or dependency check (below). **Unchanged.** |
| `GET /v1/diagnostics` | **Authenticated.** Never use it to gate container health. |

**Liveness, not readiness.** The Worker's HTTP server answers
`GET /v1/healthz` with `200 {"status":"ok"}` immediately after route matching
(`src/worker/http/server.server.ts`): before any body is read, before
authentication and before any asynchronous work. It checks nothing else — not
SQLite or durable state, R2 or the broker, yt-dlp, FFmpeg, DNS, safe egress,
Cloudflare, authentication or the media workspace. The only readiness it
implies is a start-up fact: the listener is bound only after configuration
validation, the media-workspace capacity check, migrations, durable recovery
and runtime construction have all succeeded (§7). After that it performs no
ongoing readiness check. A `200` means the Worker process is listening and its
event loop answered; a failed request does not, by itself, say which component
is at fault. Earlier revisions of this table said "liveness/readiness", which
overstated the endpoint; the endpoint and its API contract are unchanged.

### Liveness ownership — the image ships NO healthcheck

`Dockerfile.worker` deliberately declares **no `HEALTHCHECK`**, and the
container-policy suite fails the build if one is reintroduced.

The reason is architectural, not cosmetic. §3 requires an externally-owned
egress policy that denies loopback, private, link-local and reserved
destinations *from inside the media namespace* — including the Worker's own
listener address. An in-container probe would therefore have to target exactly
what the boundary exists to block. The only ways to make such a probe succeed
are to add an allow exception for `127.0.0.1`/`::1`/the container's own private
address, or to weaken the deny set. **Both are forbidden.** The security
boundary outranks the convenience of a built-in healthcheck.

| Concern | Owner |
| :--- | :--- |
| Health endpoint | The Worker application — `/v1/healthz`, unchanged |
| Health **probe** | The deployment layer / VM supervisor, **from outside the restricted media namespace** |
| Restart-on-unhealthy | **Not automated, by decision** (2026-09-28, below). The operator diagnoses and may restart once, by the manual procedure in `deploy/README.md` |

The probe reaches the Worker the same way the tunnel does — over the published
loopback address on the VM host, outside the media namespace — so it never
traverses the denied path. This is a deployment-layer responsibility and is
deliberately **not** implemented in application code.

### The external liveness probe — deployed and accepted

*`WORKER-EXTERNAL-LIVENESS-TLS-HEALTH-IMPLEMENTATION-001`, runtime identity
corrected by `WORKER-LIVENESS-STATIC-USER-CORRECTION-001` — **deployed in
Production and live-accepted on 2026-09-26** by
`WORKER-LIVENESS-STATIC-USER-LIVE-REACCEPTANCE-001`; see "Static-account
deployment" below. The first live deployment, earlier the same day, failed and
was rolled back; see "First live deployment" below. The §10 item is closed.
On 2026-09-28 the probe executable alone was replaced by the helper-result
classification of `WORKER-LIVENESS-TOOLING-FAULT-CLASSIFICATION-001` and live
re-accepted; see "Helper-result classification" and "Tooling-fault
classification deployment" below.*

The probe owner in the table above has a reviewed implementation, installed on
the VM: `deploy/bin/vf-worker-liveness-probe`, run by
`videofetch-worker-liveness.service` and scheduled by
`videofetch-worker-liveness.timer`. Full operator detail is in
`deploy/README.md` ("External Worker liveness").

| Property | How it holds |
| :--- | :--- |
| Runs outside the media namespace | VM host namespace; no `nsenter`, no `docker exec`, no container runtime at all; `RestrictNamespaces=yes` |
| Probes loopback only | `http://127.0.0.1:<VIDEOFETCH_WORKER_PORT>/v1/healthz` — host and path are constants, only the port is configuration |
| One port declaration | `VIDEOFETCH_WORKER_PORT` in `/etc/videofetch/media-egress.env` — the file the namespace holder's port also comes from — is the authoritative source. `/etc/videofetch` is root `0700` and stays so, so the probe's unprivileged account never opens it. **PID 1 reads the file as root** (`EnvironmentFile=-…`, the holder's own mechanism and parser), pins the variable so it cannot come from the manager environment, and passes only that value to the unprivileged process; no copy, no second setting |
| No new host package | the pinned host Node the broker already requires; no curl, no wget. Traversal of `/opt/videofetch` is an install-time check run as the probe's own account (`deploy/README.md` step 6c). On 2026-09-26 the path measured `755 root:root` at every component. Node `v22.23.2` ran under a `DynamicUser` in the first deployment and as `videofetch-liveness` in the accepted one (*operator-measured*) |
| Runtime identity | a dedicated static system account, `User=`/`Group=videofetch-liveness`: its own group only (no `docker`, no `videofetch-broker`, no `SupplementaryGroups=`), `nologin`, no home, no sudo, no capability. **Not** `DynamicUser=`, which was measured unable to make the systemd query on the Production VM (below); the static account made that query successfully in the accepted deployment. The operator provisions it before the timer is enabled (`deploy/README.md` step 6a) |
| One verdict per run | every exit, including configuration faults, signals and unexpected shell errors, emits exactly one `OUTCOME=` line |
| Only the helper's verdict is a health verdict | `healthy` needs the helper's own `OK outcome=healthy` with exit `0`; `unhealthy` needs its own `FAIL` with one of six outcomes and exit `1`; any other helper result is `OUTCOME=config-invalid reason=health-helper-contract`, exit `2`. Deployed and live re-accepted on 2026-09-28 (*operator-measured*, below) |
| On-demand preserved | a stopped VM produces no ticks and `Persistent=false` forbids catch-up; an `inactive` Worker is `idle` with **no request made**; a `failed` Worker is always a failure |
| Observer, not supervisor | read-only `systemctl show`/`is-failed` only; no activating dependency on the Worker; `StartLimitIntervalSec=0` so failures cannot silence it |

**The probe never restarts anything, and nothing restarts the Worker on its
behalf.** What exists is systemd's `Restart=on-failure` on
`videofetch-worker.service`, which acts when the Worker *process* fails. A
Worker that is running but answers unhealthily is *observed* — the probe
records `OUTCOME=unhealthy` and its own unit enters `failed` — and the operator
decides what happens next. Automatic restart-on-unhealthy was reviewed and
**not selected**; see "Restart-on-unhealthy" below.

### Helper-result classification — DEPLOYED / PRODUCTION ACCEPTED (2026-09-28)

*`WORKER-LIVENESS-TOOLING-FAULT-CLASSIFICATION-001` — implemented by PR #99
(merged as `main` `0965e04e…`), then installed and live re-accepted on
2026-09-28 by `WORKER-LIVENESS-TOOLING-FAULT-CLASSIFICATION-001-LIVE-REACCEPTANCE`
(see "Tooling-fault classification deployment" below). The behaviour below is
repository/source-verifiable from the probe and its policy tests; that it is
what runs in Production is accepted operator-measured evidence.*

**Current Production behaviour.** The installed probe (SHA-256
`f9a2cb36b9258d54ab97b06f61e7d342f586fd4dd687f78ef1bdb90cca91ae5b`, the source
at `main` `0965e04e…`) accepts only the helper's own protocol as a health
verdict:

| Helper result | Installed probe |
| :--- | :--- |
| exit `0` and exactly one line `vf-worker-health-request: OK outcome=healthy target=http://127.0.0.1:<port>/v1/healthz …` | `OUTCOME=healthy`, exit `0` |
| exit `1` and exactly one line `vf-worker-health-request: FAIL outcome=<o> target=http://127.0.0.1:<port>/v1/healthz …`, where `<o>` is `connect-failed`, `timeout`, `bad-status`, `body-too-large`, `malformed-body` or `wrong-state` | `OUTCOME=unhealthy`, exit `1` |
| anything else: the helper's exit `2`, a Node syntax, import or runtime failure, a signal, another executable at the Node or module path, an unknown outcome, an exit status that disagrees with the line, or any extra output line | `OUTCOME=config-invalid reason=health-helper-contract helper_status=<n>`, exit `2` |

- **Genuine failures are unchanged.** A valid `FAIL outcome=<one of six>`
  with helper exit `1` is still `OUTCOME=unhealthy`, exit `1`. Only tooling,
  configuration and protocol faults left that category.
- **The vocabulary.** The six failure outcomes duplicate the helper's
  `LIVENESS_OUTCOMES`, and the liveness policy suite keeps the two identical.
- **The target.** The reported target is compared with the helper's fixed
  host and path and the delivered port. A leading-zero port, which
  `vf_validate_port` accepts, is normalized first.
- **Diagnostics.** The helper's text stays diagnostic only. It is echoed at
  most 20 lines, with `OUTCOME=` defanged, is never evaluated, and never
  reaches the `OUTCOME=` line.
- **Unchanged.** The HTTP health contract (`127.0.0.1`, `/v1/healthz`, no
  redirects, no credentials, a body cap, one total timeout, strict `200`,
  JSON object and `status: "ok"`); the helper module itself; every Worker-state
  classification; exactly one `OUTCOME=` line; the observer-only model; and
  the units, cadence, identity and privileges.

**Before-state — historical, no longer installed.** The probe accepted on
2026-09-26 (SHA-256 `180e605e…`, blob `d61c83f5…`: the same bytes at `main`
`db20d910…` and `c20d1f75…`) mapped helper exit `0` to `OUTCOME=healthy` and
**any** nonzero helper exit to `OUTCOME=unhealthy`. So a helper configuration
error or a Node or module failure read `unhealthy`, and another program at the
Node or module path that exited `0` read `healthy`. Source comparison, measured
before PR #99 merged, with the Worker's real listener healthy in each tooling
case:

| Case | Before (2026-09-26 probe) | Current |
| :--- | :--- | :--- |
| real helper, healthy listener | `healthy` / `0` | `healthy` / `0` |
| real helper: `connect-failed`, `timeout`, `bad-status`, `malformed-body`, `wrong-state`, `body-too-large` | `unhealthy` / `1` | `unhealthy` / `1` |
| real helper, configuration error (`--timeout-ms 0`), helper exit `2` | `unhealthy` / `1` | `config-invalid` / `2` |
| module that crashes at load, or a Node import/syntax failure (exit `1`) | `unhealthy` / `1` | `config-invalid` / `2` |
| module or Node stand-in that exits `0` with no verdict | **`healthy` / `0`** | `config-invalid` / `2` |
| `FAIL outcome=made-up-value`, exit `1` | `unhealthy` / `1` | `config-invalid` / `2` |
| `FAIL outcome=timeout` with exit `0` | **`healthy` / `0`** | `config-invalid` / `2` |

### Tooling-fault classification deployment — ACCEPTED (2026-09-28)

*`WORKER-LIVENESS-TOOLING-FAULT-CLASSIFICATION-001-LIVE-REACCEPTANCE` —
**accepted operator-measured Production evidence, not CI.** It is not
independently verifiable from GitHub. The evidence bundle is operator-held at
`~/vf-liveness-tooling-reaccept-20260928T193216Z/`, outside the repository:
33 files, mode `0400`, a `SHA256SUMS` of 32 entries that verified (its own
SHA-256 `eb1fdf52…`), `SUMMARY.txt` `2f6af627…`, privacy scan clean.*

An in-place update of one file. The account, the request module, the egress
library, the service and the timer were **not** reinstalled; this was not a
repeat of `deploy/README.md` step 6.

| Stage | Result |
| :--- | :--- |
| Source | `main` `0965e04e40c44c97a2cda9b9f82d598d963ed0ed` (tree `7c357a6f…`), PR #99 merged from `89312b72…`. Source probe SHA-256 `f9a2cb36…`, blob `f2a7cbd2…`, from a clean checkout |
| VM | initially **Stopped**; started 19:32:45Z; returned to **Stopped** at 19:44:41Z. No auto-start change |
| Baseline | Worker `active`/`running` on `sha256:6ececc01…`, `NRestarts=0`; 0 running and 0 queued jobs, from a read-only count in the Worker's own database; all six dependencies `active`; the egress, workspace (read-only form), broker-GID and DNS verifiers OK |
| Installed before | probe `180e605e…`, the pre-PR-99 bytes above, `root:root 0755`. Request module, egress library, service and timer byte-identical to source; no drop-in |
| Old probe, natural boot tick (19:35:46Z) | `healthy` / `0`, the before-state's ordinary case |
| Change | timer **stopped, never disabled**; old probe backed up root-only; `/usr/local/sbin/vf-worker-liveness-probe` replaced by the exact source bytes, `root:root 0755`, SHA-256 `f9a2cb36…`, byte-compare equal. The only persistent artefact changed; no `daemon-reload` was needed |
| Account | `videofetch-liveness` unchanged: uid `995`, its own group `987` only, no `docker` or broker group, locked, `nologin`, no sudo. The probe carries no file capability |
| Step-6c gates, as the account | Node `v22.23.2`; the read-only systemd query exited `0` with `LoadState=loaded` and the Worker `active`/`running`, and 0 `Transport endpoint is not connected` |
| Real unit, Worker active | helper `OK outcome=healthy`; exactly one `OUTCOME=healthy`; exit `0`; no warning |
| Classification discriminators | below |
| Intentional idle | 0 running and 0 queued jobs immediately before. Only `videofetch-worker.service` was stopped (19:37:40.654Z). The real unit then gave exactly one `OUTCOME=idle`, exit `0`, "no health request attempted", 0 helper lines. The Worker stayed `inactive`, with no MainPID and no container. From 19:37:42Z to 19:38:12Z there were 0 docker events (no pull, tag, create or start), 0 Worker or dependency journal entries and no queued systemd job, while the same queries do show the operator stop |
| Worker restored | normal `systemctl start` at 19:38:27Z; all pre-start gates passed. Same image `sha256:6ececc01…`, image and tag list identical, `worker.env` `3583770c…` unchanged. New epoch MainPID `12573`, InvocationID `0adda773…`, container `5c9a16fe…`, `NRestarts=0`: a deliberate operator stop/start, not a failure restart. All six dependencies `active`, verifiers OK |
| Real unit, after restore | `healthy` / `0` |
| Timer | started again: `enabled`, `active`/`waiting`, `Persistent=no`; the service stays `static`; unit files unchanged |
| First natural tick of the new probe (19:43:52Z) | helper `OK`, `OUTCOME=healthy`, exit `0` |
| Real-unit outcomes this boot | `healthy` 4 (one of them the old probe's boot tick), `idle` 1, `config-invalid` 0, `state-unavailable` 0, `unhealthy` 0 |
| Cleanup | stand-in modules, backup and staging copy removed; no transient unit left |
| Rollback | **not executed** — acceptance passed |

**Classification discriminators.** Each ran the **installed** probe once in a
transient unit as `videofetch-liveness`, with the installed unit's own sandbox
directives and only the Worker port supplied. The two stand-ins were
temporary, inert helper modules under `/run`: no network request, no
credential, no state. They were observer-test fixtures, not Production
requests. The real helper, the unit files and `/etc/videofetch` were not
modified, and no drop-in was used.

| Helper case | Production result |
| :--- | :--- |
| real helper (control) | `OUTCOME=healthy`, exit `0` |
| stand-in, silent exit `0` | `OUTCOME=config-invalid reason=health-helper-contract helper_status=0`, exit `2` |
| stand-in, silent exit `1` | `OUTCOME=config-invalid reason=health-helper-contract helper_status=1`, exit `2` |
| real helper, its own configuration error (`VF_LIVENESS_TIMEOUT_MS=0`, helper exit `2`) | `OUTCOME=config-invalid reason=health-helper-contract helper_status=2`, exit `2` |

- **Every run.** Each emitted exactly one `OUTCOME=` line. The Worker epoch
  stayed unchanged, with no Worker or dependency journal entry and no docker
  event.
- **What this proves.** The silent exit `0` case is decisive: the before-state
  probe reported it `healthy`. These discriminators, not the ordinary
  `healthy` runs, prove the new classification is what is installed.
- **Evidence note.** The first idle-window check was void, because macOS
  `date` has no `%3N`; the corrected check above is the evidence.

**Unchanged by this deployment.**
- The Worker image `sha256:6ececc01…`, its tags, and the immediate rollback
  `sha256:629ec04b…`.
- `worker.env`, the broker, the egress policy, DNS and the workspace.
- The request module, the egress library, the service and timer and their
  cadence, and the account.
- Vercel: no deployment or configuration change; Production stayed
  `dpl_8k6e59…` (until 2026-09-30).
- Cloudflare: no Access, tunnel, DNS or policy change.
- R2: no administrative change.
- No Production media request was needed.

### Restart-on-unhealthy — reviewed and NOT selected (2026-09-28)

*`WORKER-RESTART-ON-UNHEALTHY-DESIGN-AUDIT-001`, a read-only audit of `main`
`940dbceb…`, concluded **AUTOMATIC RESTART NOT RECOMMENDED**;
`WORKER-RESTART-ON-UNHEALTHY-DECISION-CLOSURE-001` records the decision.
Evidence class: repository/source-verifiable analysis, plus the systemd 255
manual pages for start limits, `OnFailure=`, `Requires=` and `BindsTo=`. No
live measurement was made, and no Worker, probe or unit changed.*

**Decision.** The current on-demand execution plane has **no automated
restart-on-unhealthy supervisor**. The external liveness probe stays an
**observer only**, and the two failure cases stay separate:

```
Worker process exits or fails
  → videofetch-worker.service  Restart=on-failure  (RestartSec=5)
  → systemd owns process recovery

Worker stays active, external /v1/healthz check fails
  → OUTCOME=unhealthy  (the probe's own unit enters failed)
  → the operator investigates (deploy/README.md) — no automatic restart
```

**Why automatic restart was rejected.** The reasons are cumulative.

1. **An unhealthy result is ambiguous.** `/v1/healthz` is liveness only
   (above). While the Worker unit is `active`, `OUTCOME=unhealthy` can mean
   any of the following, and only some are repaired by a Worker restart:

   | Cause | Repaired by a Worker restart? |
   | :--- | :--- |
   | event loop permanently wedged | likely |
   | process alive, listener no longer answering | likely |
   | temporary CPU, GC or memory stall (for example during a large job) | no — it clears itself, and a restart destroys the running job |
   | VM pause or Mac sleep during the request | no — transient |
   | start-up race: `Type=simple` makes the unit `active` when the container client starts, before Node listens | no — transient |
   | loopback publication broken (owned by `videofetch-media-netns.service`) | no |
   | a foreign listener answering the port | no — and it is a security question first |
   | health-helper or tooling failure — only before 2026-09-28; the installed probe now reports it as `config-invalid`, not `unhealthy` (item 2) | no |

   `OUTCOME=unhealthy` is therefore **not** the same statement as "the Worker
   process must be restarted".

2. **The probe's verdict is still not a restart command.** The probe runs the
   Node helper `vf-worker-health-request.mjs`. The helper exits `0` when
   healthy, `1` for a genuine HTTP/liveness failure and `2` for an argument or
   configuration error, and Node exits nonzero on its own if it cannot load or
   run the module.
   - *Tooling faults — fixed and deployed.* Until 2026-09-28 the installed
     probe mapped **any** nonzero helper exit to `unhealthy`, so a helper
     configuration error or a Node runtime failure read `OUTCOME=unhealthy`.
     Since `WORKER-LIVENESS-TOOLING-FAULT-CLASSIFICATION-001` was deployed and
     live re-accepted (above), only the helper's own verdict yields `healthy`
     or `unhealthy`. Every other helper result is
     `OUTCOME=config-invalid reason=health-helper-contract`, exit `2`. The
     classification is now precise enough to tell a helper tooling fault
     from a genuine liveness failure.
   - *What remains.* `unhealthy` is still not a restart command. The probe's
     exit `1` also covers `failed-unit` and `unknown-state`, which are not
     helper verdicts, so a supervisor acting on the exit code alone could not
     tell them apart. And a genuine `unhealthy` verdict is still ambiguous
     about whether a Worker restart would repair it (item 1).

   The classification fix improves observability accuracy. It was **not**
   required for current operation, and it does not reopen this decision:
   items 1 and 3–6 hold independently of it.

3. **Process recovery already exists.** A Worker that actually exits or fails
   is restarted by PID 1 through `Restart=on-failure` / `RestartSec=5`. A
   second supervisor for that case would compete with it.

4. **Fail-closed dependencies.** The Worker has `Requires=`/`After=`/`BindsTo=`
   on `videofetch-r2-broker.service`, `videofetch-media-netns.service`,
   `videofetch-egress-policy.service`, `videofetch-egress-watchdog.service`,
   `videofetch-media-dns.service` and `srv-videofetch-media.mount`. The egress
   watchdog deliberately has **no automatic repair path**: a breach stops the
   Worker and leaves the failure visible for the operator (§3a). A start or
   restart transaction also activates required units that are inactive, so an
   automatic health-triggered restart that raced a dependency or boundary
   incident could pull components back toward active. The fatal
   `vf-egress-policy-verify` pre-start gate would still refuse an invalid
   boundary, but the architecture deliberately does not turn liveness into an
   implicit repair mechanism. Outside PID 1's own boot-time activation and
   `Restart=` handling, every automation around the Worker — the watchdog's
   breach path and `BindsTo=` propagation — only ever stops it.

5. **A restart is not free.** Every Worker start runs
   `vf-media-workspace-verify --wipe`, and durable recovery (§7) turns an
   interrupted `analyzing`, `downloading`, `processing` or `uploading` job into
   `failed` / `PROCESSING_FAILED` — "Worker restarted before the job
   completed." `queued` jobs survive and resume; `ready`, `failed` and
   `cancelled` rows are unchanged. The Worker runs one job at a time, so a
   false-positive restart can destroy one legitimate in-flight job. A Worker
   whose event loop is wedged cannot run its `SIGTERM` handler and is killed
   when `docker stop`'s 15-second grace expires; the durable outcome is the
   same.

6. **On-demand operation.** VideoFetch is not an unattended 24×7 service. A
   stopped VM produces no probe tick, `Persistent=false` replays none after
   boot, and an intentionally inactive Worker is `idle` and is never started
   by the liveness mechanism. The execution plane runs while the operator is
   using it, and stopping the VM ends any wedged session. That does not prove
   a fault cannot happen. It lowers the benefit of autonomous recovery, and it
   lets the first real incident be diagnosed instead of erased by a restart.

**What the operator does instead.** `deploy/README.md`, "What a failed probe
does, and does not do", holds the bounded manual procedure:
- investigate after two consecutive unhealthy timer ticks, or a live Product
  failure — never after one isolated tick;
- confirm the helper's own verdict;
- confirm the Worker is `active`/`running` and all six dependencies are
  `active` — a dependency or boundary incident is excluded from the procedure;
- tell the Worker's listener apart from the publication path;
- capture evidence;
- restart **once**, verify, and stop rather than loop.

**Re-open criteria.** Revisit this decision only if:

1. a real, confirmed `active` and persistently unhealthy Worker incident occurs
   whose root cause cannot reasonably be removed in application or deployment
   code; or
2. VideoFetch moves from operator-attended, on-demand execution to unattended
   or 24×7 operation.

That automation is possible is not a reason to reopen it.

**RESERVE DESIGN — NOT IMPLEMENTED / NOT CURRENTLY AUTHORIZED.** Recorded so
that a future investigation does not start from zero. If automatic recovery is
ever reconsidered, the preferred candidate is a **separate root-owned recovery
oneshot**, triggered by a liveness failure, while the probe stays unprivileged
and observer-only. Its required properties:
- fix the helper/tooling classification first — **SATISFIED** on
  2026-09-28: `WORKER-LIVENESS-TOOLING-FAULT-CLASSIFICATION-001` is deployed
  and live re-accepted. Satisfying this prerequisite does **not** authorize or
  recommend automatic restart. Every other requirement in this list remains
  unimplemented;
- never grant restart authority to `videofetch-liveness`;
- validate the Worker (`loaded`/`active`/`running`) and all six dependencies
  independently, immediately before acting;
- require multiple consecutive genuine unhealthy observations — audit value
  **3**, which is at least ~10 minutes of sustained failure at the current
  5-minute cadence;
- keep boot-scoped state only, with no recovery debt across VM boots — audit
  value: a `/run`-scoped, root-only lockout marker;
- a strict budget — audit value: at most **1** automated restart per VM boot,
  then lockout;
- act with `try-restart` (and `--job-mode=fail`, so it cannot replace a
  pending stop) on the one fixed Worker unit — never an unconditional start,
  and no other unit;
- keep observing after lockout: the probe's `StartLimitIntervalSec=0` stays;
- hold no credentials, no Docker socket and no network access.

### First live deployment — FAILED and rolled back (2026-09-26)

`WORKER-EXTERNAL-LIVENESS-TLS-HEALTH-LIVE-ACCEPTANCE-001`, from `main`
`394fe60cdcdc04feaa9b65b664734bf29eb80564` (the PR #83 merge). Evidence SHA-256
`867f6eca937e0fa004ce8e3ce5924ee07aa2d78b5444dd919b2cbdfb0c5448da` (held by
the operator, not in the repository) — *operator-measured failed-deployment
evidence*. It proves the failure and the rollback; it does **not** prove
liveness acceptance.

| Stage | Result |
| :--- | :--- |
| Baseline | VM initially **Stopped**; Worker image `sha256:e5b1144c…`; no liveness artefact present |
| `DynamicUser` Node prerequisite | **PASS** — Node `v22.23.2` |
| Installation | all four PR #83 artefacts installed **byte-identical** to source |
| `systemd-analyze verify` | clean after installation |
| Timer | enabled, `active`/`waiting`, `Persistent=no`; the service stayed `static` |
| First timer-triggered probe (19:41:49Z) | exactly one `OUTCOME=state-unavailable`, exit `2`; no health request was made |
| Liveness stages: active and healthy, idle, idle timer tick, restore | **not reached** — every invocation stopped at the systemd state query |
| Worker | never stopped or restarted: same main PID and container, `NRestarts=0` |
| Rollback (19:43:47Z–19:43:48Z) | timer disabled, four artefacts removed, units `not-found`, no failed unit, every pre-existing unit unchanged |
| End state | VM returned to **Stopped** |

**Root cause, as measured.** The probe's read-only `systemctl show` failed with
`Transport endpoint is not connected`, and the failure was isolated to the
`DynamicUser` identity:
- a `DynamicUser` with no other hardening failed the same way;
- the full sandbox minus each of 11 hardening directives, one at a time, failed
  the same way;
- a static unprivileged identity (`nobody`) made the same query successfully;
- the kernel recorded no seccomp denial.

**Bounded conclusion.** On the current Production Lima VM, whose classic
`dbus-daemon` is 1.14.10 (systemd 255), the `DynamicUser` service identity
could not complete the read-only systemd query; a stable static unprivileged
identity could. That is not a claim about `DynamicUser` or D-Bus in general,
and the mechanism inside the bus daemon that rejects the transient identity
was not isolated.

**Correction — PR #84, source only.**
`WORKER-LIVENESS-STATIC-USER-CORRECTION-001` runs the unit as a dedicated
static account, `videofetch-liveness` (`deploy/README.md`, "Runtime
identity"). Everything else in the table above is unchanged:
- the hardening set, with `RemoveIPC=yes`, which `DynamicUser=` implied, now
  stated explicitly;
- PID 1's delivery of the port;
- `/etc/videofetch` at `0700 root:root`;
- the loopback-only request and the observer-only behaviour;
- the timer.

That task installed nothing. Its corrected unit was installed and accepted
live afterwards, below.

### Static-account deployment — ACCEPTED (2026-09-26)

`WORKER-LIVENESS-STATIC-USER-LIVE-REACCEPTANCE-001`, from `main`
`db20d910eafc743da3a86667c6c523e15b1836b5` (tree `3b870cb9…`, the PR #84
merge), by `deploy/README.md` install order step 6 (6a → 6d).
- **Evidence.** SHA-256
  `5c3a0b3e91a47c174588dbefb49ec39c1d982cf94c9abe8d72e3d6378ecf1e83`, held by
  the operator outside the repository — **accepted operator-measured
  Production evidence, not CI**.
- **Two evidence classes.** GitHub verifies the source identity. Only the
  operator-held record verifies what happened on the VM.

| Stage | Result |
| :--- | :--- |
| Baseline | VM initially **Stopped**; no liveness account or artefact present; the Production stack healthy on Worker image `sha256:e5b1144c…` |
| Account (6a) | `videofetch-liveness` created as a system account: its own primary group only, no supplementary group (not `docker`, not `videofetch-broker`), home `/nonexistent` never created, `/usr/sbin/nologin`, password locked, no sudo. As the account: `/etc/videofetch` and `media-egress.env` denied, the Docker and broker sockets unreachable, no capabilities |
| Installation (6b) | all four artefacts installed `root:root` at `0644`/`0755`/`0644`/`0644`, **byte-identical**: merged source, an in-VM clone and the installed files hashed the same, re-checked at the end. `systemd-analyze verify` exited `0` with no output |
| Node as the account (6c) | **PASS** — `v22.23.2` |
| systemd query as the account (6c) | **PASS** — `LoadState=loaded`, `ActiveState=active`, `SubState=running`, exit `0`. `Transport endpoint is not connected` occurred **zero** times in the whole acceptance |
| On-demand run, Worker active (6c) | `396d19a39df145f6b462573a137b9cae`: exactly one `OUTCOME=healthy` from loopback `/v1/healthz`, HTTP `200`. The Worker's main PID, container and `NRestarts=0` were unchanged |
| Timer enabled (6d) | enabled, `active`/`waiting`, `Persistent=no`; the service stayed `static`. `OnBootSec=3min` had already elapsed, so enabling the timer fired one immediate run, `80b35abd39ea47a1935a145fe3dbef28`: `healthy`, Worker unchanged. That run is supporting evidence only |
| Worker intentionally stopped | `videofetch-worker.service` only: `inactive`, not failed; no other unit changed |
| Manual run, Worker inactive | `4901811612594a069dde39d7a398db83`: exactly one `OUTCOME=idle`. No health request, no Worker activation, no Worker container |
| **Naturally scheduled timer tick, Worker inactive** | `1415ed8538b34ca0a622dbe6c376dfb0`, timer-triggered at 2026-09-26T21:38:57Z, not a manual start: exactly one `OUTCOME=idle`, no health request. A bounded 5-second sampler covered the whole idle window. Throughout it the Worker stayed inactive, with no main PID, no Worker container and `NRestarts=0`. Docker recorded no start and no pull. The broker, namespace, policy, watchdog, resolver, mount and tunnel units were unchanged, and the safe-egress verifier reported the same policy and routes |
| Worker restored | through its normal start path and pre-start gates, on the same image `sha256:e5b1144c…`. The safe-egress verifier passed; the broker relationship and loopback-only ingress were intact; local health `200`; tunnel ready; `NRestarts=0` |
| Final run | `d5595ac083c54e528859952aadc307a8`: exactly one `OUTCOME=healthy`; the restored Worker's epoch and `NRestarts` unchanged across it |
| End state | account, four artefacts and enabled timer left installed; service `static`; VM returned to **Stopped** |

**One measurement corrected in flight.** An early container check used an
expression that also matched the Worker *image* of the same name once the
container was gone. It was replaced by a container-only check. That check and
`docker ps` both confirmed that no Worker container existed, and nothing was
concluded from the overbroad form.

**What this closes.** The incompatibility behind the first rollback: on this
VM, the static account completes the probe's read-only systemd query where the
`DynamicUser` identity could not. That remains a statement about this VM and
runtime, not about `DynamicUser` or D-Bus in general.

**What it did not change.**
- No Worker image was promoted.
- `/etc/videofetch`, the safe-egress policy, D-Bus and systemd policy, R2,
  Cloudflare and Vercel were untouched.
- The TLS item (below) was not re-run.
- The Worker was stopped and restarted once, deliberately, to prove the idle
  semantics, so its container epoch changed.

**Persistent state on the VM.**
- **Installed:** the `videofetch-liveness` account and the four artefacts. The
  probe executable among them was updated in place on 2026-09-28 (SHA-256
  `f9a2cb36…`; "Tooling-fault classification deployment", above); the other
  three are unchanged.
- **Timer:** `videofetch-worker-liveness.timer` is enabled, and
  `active`/`waiting` while the VM runs. `Persistent=no`, `OnBootSec=3min`,
  `OnUnitActiveSec=5min`, `AccuracySec=30s`, `RandomizedDelaySec=15s`.
- **Service:** `videofetch-worker-liveness.service` is `static`, never enabled
  on its own, and runs only on timer ticks.
- **Idle:** a stopped VM is still the expected Product idle state. The timer
  does not run while the VM is stopped, and `Persistent=false` replays no
  missed tick at the next boot.
- **Account IDs:** the numeric UID/GID are whatever this one VM assigned. The
  contract is the account's name and properties, not its numbers.

### TLS `/v1/healthz` acceptance — CLOSED / PASS (2026-09-26)

`deploy/acceptance/worker-health/tls-healthz-acceptance.mjs` is the tool for the
second open health item: `GET /v1/healthz` through the **real external HTTPS
endpoint**, as opposed to the loopback path above. It requires `https:`, the
exact path, ordinary certificate validation (no `--insecure`; refuses
`NODE_TLS_REJECT_UNAUTHORIZED=0`), **no** redirect, HTTP 200 and
`{"status":"ok"}` within a 4096-byte body limit enforced **while streaming**.
When Cloudflare Access requires Service Auth, the pair is read from the
environment — both or neither — and **no** VideoFetch Worker HMAC header is
sent, because `/v1/healthz` is unauthenticated at the application layer. Its
evidence record (`worker-tls-healthz-02`) records each fact only once the run
reaches the stage that measures it, and it withholds the hostname and every
credential value. The record is written to a new file created exclusively
with mode `0600` before the request. See
`deploy/acceptance/worker-health/README.md`.

**Accepted in Production on 2026-09-26** by
`WORKER-EXTERNAL-LIVENESS-TLS-HEALTH-LIVE-ACCEPTANCE-001`, in one run of this
tool from `main` `394fe60c…`.
- **Path.** From the operator's Mac over the real external path: public HTTPS →
  Cloudflare Access (Service Auth) → named tunnel → VM loopback ingress →
  Worker.
- **Result.** Schema `worker-tls-healthz-02`, verdict `PASS`, outcome
  `healthy`, HTTP `200`. `requestAttempted` and `httpsUsed` are `true`,
  `tlsVerification` is `"enabled"`, and `redirectObserved` is `false`. The body
  was within the limit and matched the healthy shape.
- **Credentials.** The Access pair was present (`both`) and both Service Auth
  header names were sent. `workerHmacEmitted` is `false`.
- **Evidence.** SHA-256
  `5745ece713e824585d9d21c67214b4c140d7a58e91aa4251a4323a4f0ae03f35` —
  **accepted operator-measured Production evidence, not CI**. The record's
  `task` field is the harness constant
  (`WORKER-EXTERNAL-LIVENESS-TLS-HEALTH-IMPLEMENTATION-001`).
- **Privacy.** The record withholds the hostname. Neither it nor this document
  holds the origin, an Access value or anything derived from one.

Do not "fix" an unhealthy-looking container by punching a hole in the egress
policy. A Worker that cannot be probed from outside its namespace is a
deployment wiring problem, not a policy problem.

Bounded maintenance runs on a modest interval (60s) and never overlaps: expired
replay reservations, expired idempotency records, and exact-key deletion of
expired ready objects followed by conditional removal of exactly that job's
metadata. A failure in one category never stops the others and never terminates
the HTTP runtime.

---

## 9. Rollback and failure model

| Situation | Behaviour |
| :--- | :--- |
| Worker unavailable | Vercel **fails closed** with `WORKER_UNAVAILABLE`. |
| **Broker unavailable** | The Worker's R2 operation **fails closed**. `BindsTo=` stops the Worker with the broker. There is never a fallback to a persistent Worker R2 credential — none exists, and supplying one is a startup failure. |
| Local fallback | **Never.** Production must never fall back to running media processing or yt-dlp inside the Vercel runtime. |
| Worker down at expiry | Vercel still refuses to sign new URLs; the provider TTL eventually removes the object. |
| Rolling back the Worker | Retag the previous image **by image id** as `videofetch-worker:latest` and restart the unit against the **same** persistent volume. Schema V1 is unchanged, so no data migration is involved. No rebuild, no registry pull, no Vercel deployment and no Cloudflare change. |
| Rolling forward | Never point a new Worker at a volume written by a **newer** schema — startup will refuse, by design. |
| Rolling back the media workspace | **Not part of a normal rollback.** The disk-backed unit and workspace were accepted on their own in Phase 1C, and the previous image runs on them, so a 4 GiB rollback is an image rollback only (below, §2a). Only an independent failure of the disk-backed unit or workspace itself would justify restoring the old tmpfs unit. That is a separately authorized recovery: roll the image back **first**, because an image with the 4 GiB default refuses a 2 GiB workspace, then restore the tmpfs unit and `daemon-reload`. Growing the Lima disk is not reversed. |

Because the replica count is exactly 1, a deployment is a brief interruption,
not a zero-downtime rollout. Queued jobs survive it; interrupted active jobs are
failed deterministically and may be retried by the user.

**Current rollback assets (recorded 2026-10-03, after
`HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001`).**
`videofetch-worker:latest` resolves to
`sha256:262f5633bc38b28111ea6b14373747c050f198aed846b5b253ac5f0b3f187bf5`
(source `34c9567a…`; the separate-audio clear-HLS family, the
timestamp-preserving split merge, clear-HLS v1 and v2, split-half segmented
DASH, PR #101's Worker failure classification, declared-only generic preset
`fileSize` read as positive-integer byte counts, own-property generic preset
ownership and plan-aware direct preset `fileSize`, §4o, §11h), also retained as
`videofetch-worker:rc-34c9567abc12-262f5633bc38` (the `-09` promotion
authority) and, as the same bytes under the historical `-08` qualification,
`videofetch-worker:rc-b095dfa12f62-262f5633bc38`. Twelve earlier Production
images are retained locally:

```
latest / current — the separate-audio image (Production since 2026-10-03 15:19Z)
videofetch-worker:latest, videofetch-worker:rc-34c9567abc12-262f5633bc38
  (also videofetch-worker:rc-b095dfa12f62-262f5633bc38 — the historical -08 tag,
   the same bytes; not the promotion authority)
  → sha256:262f5633bc38b28111ea6b14373747c050f198aed846b5b253ac5f0b3f187bf5

immediate — the split-timestamp image (Production 2026-10-02 12:23Z → 2026-10-03 15:19Z)
videofetch-worker:rc-8ab702002d70-2efb85da9646
  → sha256:2efb85da964644806e7c2d163f108ab2b5d20026c269b73c0677a162d37d7870

deeper — the HLS-v2 image (Production 2026-10-01 22:20Z → 2026-10-02 12:23Z)
videofetch-worker:rc-88f26318f5cf-99ddf3d8c7a8
  → sha256:99ddf3d8c7a87e6e708a7aaa469524a234b14658473cdba77fdfbe993b9618b7

deeper still — the coordinated-rollout image (Production 2026-09-30 17:06Z → 2026-10-01 22:20Z)
videofetch-worker:rc-0f8bff3aad27-db11b5ba547f
  → sha256:db11b5ba547fe52a79614d6874651cc4792e4bf9537549c5b7007fd37818c23b

deeper still — the size-integer image (Production 2026-09-28 17:34Z → 2026-09-30 17:06Z)
videofetch-worker:rc-53bb32b64045-6ececc018029
  → sha256:6ececc018029f1d984be980c35b73c5b6e2e09f17b80408bc674ab6ff020b93b

deeper still — the direct-filesize image (Production 2026-09-27 21:12Z → 2026-09-28 17:34Z)
videofetch-worker:rc-083cbfcc14b9-629ec04baf36
  → sha256:629ec04baf36a2a2ef523f3e4408174242f345d811795d9e34ce169ec9051a80

deeper still — the ownership-hardening image (Production 2026-09-27 18:43Z → 21:12Z)
videofetch-worker:rc-8f087639e7e2-fd7cdbc9434a
  → sha256:fd7cdbc9434a3193a797a92b3e669ad00526b79224e382662551903e1d3cf9bf

deeper still — the filesize-fix image (Production 2026-09-27 14:02Z → 18:43Z, apart
               from two rolled-back candidate windows, §11h)
videofetch-worker:rc-f9a8109bb130-0a6e66b0eb1f
  → sha256:0a6e66b0eb1f356892c149f41b548922a0dfd553b6a525f35924be4ad95f81f5

deeper still — the HLS-10 clear-HLS image (Production 2026-09-26 16:05Z → 2026-09-27 14:02Z)
videofetch-worker:rc-f0b47bd567dd-e5b1144c0a7c
  → sha256:e5b1144c0a7c5ceab23442cd33a6d6619899c6babd5cdca251b72ef4363c375a
  (also addressable as videofetch-worker:f0b47bd567dd978374bfec1a01e6d9768c747160 —
   a compatibility alias, not provenance)

deeper still — the P1 rendition-inventory image, pre-HLS (Production 2026-09-18 21:00Z → 2026-09-26 16:05Z)
videofetch-worker:rc-593f47dfffe7-5925515fb002
  → sha256:5925515fb002cd7203228325e1d30fd5987eafde3043ca1663162b9fe04df21e

deeper still — the unknown-audio image (Production 2026-09-18 04:56Z → 21:00Z)
videofetch-worker:rc-8b59cdffbfe5-d6aa8b404d01
  → sha256:d6aa8b404d015e72bb216f364b900271521d44f66bae672bd012d4239fc52b0e

deeper still — the 4 GiB rollout image (Production 2026-09-17 → 2026-09-18)
videofetch-worker:rc-2e6c0cf97a50-a3b062a24799
  → sha256:a3b062a24799932e31ec18afa7af913ce380c871e47267ee59d3feb3ac59fed0

deeper still — the SPLIT-08E image (Production 2026-09-13 → 2026-09-17), 500 MiB default
videofetch-worker:rc-6ce4ce2b9146-d3b951d51896
  → sha256:d3b951d5189633748cded13016e53c0faf6cdc78392cecde54d60d54adb96b3b
```

Rolling back to any of them is a local retag onto the **current** disk-backed unit
and workspace, conceptually:

1. confirm no active job — every `worker_jobs` row terminal;
2. stop `videofetch-worker` cleanly;
3. retag the chosen image **id** as `videofetch-worker:latest`;
4. start `videofetch-worker` normally, so the unit's own `ExecStartPre` gates —
   broker GID, safe-egress policy and `vf-media-workspace-verify --wipe` — execute
   unchanged;
5. verify that the running image is the chosen id, that the disk-backed workspace
   is still in use, and that broker, egress, DNS, Worker health and the control
   plane are healthy.

HLS-10's pre-authorized rollback had the same shape: retag the immediate rollback
image **by id**, then one `systemctl restart videofetch-worker.service`. It was
not needed. The `SOURCE-FILESIZE-ESTIMATE-DRIFT-001` promotion's pre-authorized
rollback had the same shape too: require quiescence, retag `sha256:e5b1144c…` by
id, and stop and start only `videofetch-worker.service`. It was not needed.

The `GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001` rollback had the same
shape: require quiescence, retag `sha256:0a6e66b0…` by id, and stop and start
only `videofetch-worker.service`. It was **executed twice** on 2026-09-27 and
verified healthy both times: once by the first promotion task's YouTube gate,
later adjudicated a false negative, and once by the retry's 75-minute dead-man
safety timeout, with no candidate verdict. The accepted third transaction did
not need it (§11h).

The `DIRECT-PRESET-FILESIZE-PROVENANCE-001` promotion's pre-authorized rollback
had the same shape as well: require quiescence, retag `sha256:fd7cdbc9…` by id,
and stop and start only `videofetch-worker.service`, under a 75-minute dead-man
rule. It was not needed (§11h).

The `GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001` promotion's pre-authorized
rollback had the same shape: require quiescence, retag `sha256:629ec04b…` by
id, and stop and start only `videofetch-worker.service`, under a 75-minute
dead-man rule armed at the retag. It was not needed (§11h).

The `PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001` promotion's
pre-authorized rollback had the same shape: require quiescence, retag
`sha256:6ececc01…` by id, and stop and start only `videofetch-worker.service`,
under a 75-minute dead-man rule armed at the retag. Its default transaction
policy also restored the control plane, after the Worker, to `dpl_8k6e59…` on
a failed combined acceptance. Neither was needed (§11h). **Operator execution:**
before an authorized Production rollout that needs host or VM root writes,
establish an execution mode that permits exactly the authorized root
operations; do not discover this only after the transaction has begun.

The `HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002` promotion's pre-authorized
rollback had the same shape: require quiescence, retag `sha256:db11b5ba…` by
id, and stop and start only `videofetch-worker.service`, under a 75-minute
dead-man rule armed at the retag. It was Worker-only, with no Vercel step, and
it was not needed (§11h).

The `SPLIT-MERGE-TIMESTAMP-PRODUCTION-PROMOTION-REACCEPTANCE-001` promotion's
pre-authorized rollback had the same shape: require quiescence, retag
`sha256:99ddf3d8…` by id, and stop and start only
`videofetch-worker.service`, under a 75-minute dead-man rule armed at the
retag. It was Worker-only, with no Vercel step; the dead-man was cancelled by
the acceptance and never executed, and the rollback was not needed (§4n,
§11h).

The `HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001` promotion's
pre-authorized rollback had the same shape: require quiescence, retag
`sha256:2efb85da…` by id, and stop and start only
`videofetch-worker.service`, under a 75-minute dead-man rule armed at the
retag and run as a detached transaction with no secret embedded. It was
Worker-only, with no Vercel step; the dead-man was cancelled by the acceptance
and never executed, and the rollback was not needed (§4o, §11h).

Rolling back to `2efb85da…` restores the split-timestamp state — the Worker as
it was before the separate-audio rollout:

- **Unchanged.** The timestamp-preserving split merge, clear-HLS v1 (MPEG-TS)
  and v2 (muxed fMP4), split-half segmented DASH, PR #101's Worker-side failure
  classification, `sourceQuality`, declared-only positive-integer generic
  `fileSize`, own-property ownership, plan-aware direct `fileSize`, the pinned
  yt-dlp, the 4 GiB source default, the unit and the workspace.
- **Why it is that simple.** `Dockerfile.worker`, `.dockerignore`, the package
  files and the durable schema (`src/worker/state`) are identical between
  `8ab70200…` and `34c9567a…`, and nothing under `src/shared`, `src/web`,
  `src/lib`, `src/routes`, `src/types`, `src/services` or `src/worker/runtime`
  changed (*repository-verifiable*). PR #109's executable change is confined to
  `src/worker/hls` and to Worker analysis, planning and dispatch; PR #110
  changed no `src/` byte.
- **What returns.** The separate-audio family is removed. Analysis again
  fetches no Master Playlist, so a video-only HLS rendition that only a
  master-proven pair could serve is again withheld as `unsupported_protocol`
  and backs no preset — what the old Worker's live analysis of the controlled
  fixture showed before the promotion. A queued or running separate-audio job
  has no separate-audio path on the older image (step 1 matters).
- **No Vercel change is needed.** PR #109 changed no public schema, and the
  current control plane `dpl_DrDdgct3…` accepted exactly this Worker live on
  2026-10-02 (§4n).

Rolling back to `99ddf3d8…` returns everything the `2efb85da…` rollback returns
and restores the HLS-v2 state — the Worker as it was before the split-timestamp
rollout:

- **Unchanged.** Clear-HLS v1 (MPEG-TS) and v2 (muxed fMP4), split-half
  segmented DASH, PR #101's Worker-side failure classification,
  `sourceQuality`, declared-only positive-integer generic `fileSize`,
  own-property ownership, plan-aware direct `fileSize`, the pinned yt-dlp, the
  4 GiB source default, the unit and the workspace.
- **Why it is that simple.** `Dockerfile.worker`, `.dockerignore`, the package
  files and the durable schema (`src/worker/state`) are identical between
  `88f26318…` and `8ab70200…`, and nothing under `src/shared`, `src/web`,
  `src/lib`, `src/routes`, `src/worker/hls` or `src/worker/analysis` changed
  (*repository-verifiable*). PR #107's executable change is confined to the
  split merge in `src/services/processing`.
- **What returns.** The pre-correction split merge: each half of a progressive
  or segmented-DASH split pair is re-based to zero on its own, so a legitimate
  relative A/V offset is again erased (§4n). A zero-aligned pair, such as the
  accepted YouTube source, merges to the same bytes on either image.
- **No Vercel change is needed.** PR #107 changed no public schema, and the
  current control plane `dpl_DrDdgct3…` accepted exactly this Worker live on
  2026-10-01 (§4m).

Rolling back to `db11b5ba…` returns everything the `99ddf3d8…` rollback returns
and restores the coordinated-rollout state — the Worker as it was before the
HLS-v2 rollout:

- **Unchanged.** Clear-HLS v1 (MPEG-TS), split-half segmented DASH, PR #101's
  Worker-side failure classification, `sourceQuality`, declared-only
  positive-integer generic `fileSize`, own-property ownership, plan-aware
  direct `fileSize`, the pinned yt-dlp, the 4 GiB source default, the unit and
  the workspace.
- **Why it is that simple.** `Dockerfile.worker`, `.dockerignore`, the package
  files and the durable schema (`src/worker/state`) are identical between
  `0f8bff3a…` and `88f26318…`, and nothing under `src/shared`, `src/web`,
  `src/lib` or `src/routes` changed (*repository-verifiable*). PR #105's
  executable change is confined to the clear-HLS stages and the executor's
  dispatch to them.
- **What returns.** Clear-HLS v2 is removed. A muxed-fMP4 rendition with proven
  video and audio is still advertised, because analysis never fetches a media
  playlist — the old image advertised the acceptance fixture exactly as the new
  one does, observed before the promotion — but its job is refused at the HLS-2
  preflight with `FORMAT_UNAVAILABLE` before the map or any fragment is fetched.
  An MPEG-TS playlist carrying the exact no-value `EXT-X-INDEPENDENT-SEGMENTS`
  is again refused as an unknown tag. A queued or running fMP4 job has no fMP4
  path on the older image (step 1 matters).
- **No Vercel change is needed.** PR #105 changed no public schema, and the
  current control plane `dpl_DrDdgct3…` accepted exactly this Worker live on
  2026-09-30 (§11h).

Rolling back to `6ececc01…` returns everything the `db11b5ba…` rollback returns
and restores the size-integer state — the Worker as it was before the
coordinated rollout:

- **Unchanged.** Clear HLS is still offered, `sourceQuality` is still sent,
  generic preset `fileSize` stays declared-only and positive-integer, ownership
  stays own-property only, transformed direct presets still publish `null`,
  and the pinned yt-dlp, the 4 GiB source default, the unit and the workspace
  are the same.
- **Why it is that simple.** The runtime/package inventories of the two images
  are byte-identical (*operator-measured*). The durable schema is version 1 in
  both: `src/worker/state/migrations.server.ts` is identical, and PR #101
  changed only `failJob()`'s DML, which now also writes the existing
  `stage_label` column (*repository-verifiable*). A row the current image
  failed with a closed stage label stays readable by the older image.
- **What returns.** Segmented-DASH halves are again withheld as
  `unsupported_protocol`, so a preset that only a DASH half could back is no
  longer offered, and a queued or running job for such a preset has no DASH
  path on the older image (step 1 matters). The Worker again leaves a failed
  row's last progress label, which the current control plane shows as
  `Failed`, and a direct mid-body source failure is again `PROCESSING_FAILED`.
- **No Vercel change is needed.** The current control plane was smoked against
  exactly this Worker before the coordinated promotion (§11h), and none of
  PR #101, PR #102 and PR #105 changed a public schema.

Rolling back to `629ec04b…` returns everything the size-integer rollback
returns and restores the direct-filesize state — the Worker as it was before
`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001`:

- **Unchanged.** Clear HLS is still offered, `sourceQuality` is still sent,
  generic preset `fileSize` stays declared-only, generic preset ownership stays
  own-property only, transformed direct presets still publish `null`, and the
  pinned yt-dlp, the 4 GiB source default, the unit and the workspace are the
  same.
- **Why it is that simple.** The runtime/package inventories of the two images
  are byte-identical (*operator-measured*). Against the size-integer source, it
  differs only in how `src/worker/analysis/ytdlp-analysis.server.ts` reads
  yt-dlp's two size fields (*repository-verifiable*).
- **What returns.** Size fields are again read as byte counts whenever they are
  positive, integer or not. A fractional declared `filesize` again reaches the
  integer private selection schema and fails the whole generic analysis
  (`PROCESSING_FAILED` at the Worker boundary). It can again hide a valid
  integer `filesize_approx` from the per-format and clear-HLS size gates, and a
  fractional approximation again counts in admission and ranking. Integer size
  metadata behaves identically in both images, and actual-byte enforcement is
  unaffected.
- **No Vercel change is needed either way.** PR #97 changed no public schema.

Rolling back to `fd7cdbc9…` restores the ownership-hardening state:

- **Unchanged.** Clear HLS is still offered, `sourceQuality` is still sent,
  generic preset `fileSize` stays declared-only, generic preset ownership stays
  own-property only, and the pinned yt-dlp, the 4 GiB source default, the unit
  and the workspace are the same.
- **Why it is that simple.** The runtime/package inventories of the current
  image, `629ec04b…` and `fd7cdbc9…` are byte-identical (*operator-measured*).
  Against the size-integer source, `8f087639…` differs only in the preset-size step
  of `probeDirectWorker()` in `src/services/extractors/direct.server.ts` and in
  the size reading above (*repository-verifiable*).
- **What returns.** The pre-integer-hardening size reading above returns.
  Direct analysis again copies the source's HEAD
  `Content-Length` onto every direct preset except `preset:mp3`. That includes
  presets the Worker fulfils by `convert` or `extract-m4a`, such as a direct
  MP4's `preset:audio`, so the size shown before download again describes the
  source rather than the produced file. `direct-original`, keep-original preset
  sizes, a ready job's measured `fileSize` and byte enforcement are unaffected.
- **No Vercel change is needed either way.** Neither PR #92 nor PR #97 changed
  a public schema.

Rolling back to `0a6e66b0…` restores the filesize-fix state:

- **Unchanged.** Clear HLS is still offered, `sourceQuality` is still sent,
  generic preset `fileSize` stays declared-only, and the pinned yt-dlp, the
  4 GiB source default, the unit and the workspace are the same.
- **Why it is that simple.** The runtime/package inventories of the current
  image, `629ec04b…`, `fd7cdbc9…` and `0a6e66b0…` are byte-identical
  (*operator-measured*). Against the size-integer source, `f9a8109b…` differs only
  in the ownership predicate `claims()` in `src/worker/execution/format-plan.ts`,
  in the direct preset-size step and in the size reading above
  (*repository-verifiable*).
- **What returns.** `genericPresetOwner()` again tests ownership with
  `id in map`, so an inherited selection-map key would again count as an owner
  or toward the both-maps ambiguity. Analyzer-produced maps are own-property
  maps, so ordinary Product output is unaffected by that part. Transformed
  direct presets again repeat the source `Content-Length`, and the
  pre-integer-hardening size reading returns, as above.
- **No Vercel change is needed either way.** None of PR #90, PR #92 and PR #97
  changed a public schema.

Rolling back to `e5b1144c…` restores the HLS-10 state:

- **Unchanged.** Clear HLS is still offered, `sourceQuality` is still sent, and
  the pinned yt-dlp, the 4 GiB source default, the unit and the workspace are
  the same.
- **Why it is that simple.** The runtime/package inventories of the current
  image, `629ec04b…`, `fd7cdbc9…`, `0a6e66b0…` and `e5b1144c…` are
  byte-identical (*operator-measured*). Against the size-integer source, `f0b47bd5…` differs only
  in generic analysis (`src/worker/analysis/ytdlp-analysis.server.ts`), in the
  ownership predicate and in the direct preset-size step above; the contract,
  state, HLS and security paths are identical (*repository-verifiable*).
- **What returns.** Generic analysis again publishes `filesize_approx` as preset
  `fileSize` when no declared size exists — the
  `SOURCE-FILESIZE-ESTIMATE-DRIFT-001` defect — with the pre-integer-hardening
  size reading, ownership again uses `id in map`, and transformed direct
  presets again repeat the source `Content-Length`.
- **No Vercel change is needed either way.** The public shape of `fileSize`
  (`number | null`) did not change.

Rolling back to `5925515f…` restores the pre-HLS P1 state that HLS-10 measured
before promoting. Clear-HLS presets are no longer offered: on the accepted real
source that image advertised 0 presets and reported every HLS rendition in
`sourceQuality` as withheld (`unsupported_protocol`) (§4j). Everything else is as
at P1: the same pinned yt-dlp, the same 4 GiB source default, the same unit and
workspace. The image still sends `sourceQuality`, which the current Production
control-plane code accepts. Vercel rollback readiness is a separate matter
(below). Step 1 matters here too: a queued or running job for an
HLS-backed preset has no HLS path on the pre-HLS image.

Rolling back to `d6aa8b40…` restores the unknown-audio state from before the P1
promotion. Analysis stops sending `sourceQuality`, and nothing else changes:

- presets, selections, execution plans and selectors are identical across the
  28-scenario identity corpus (*operator-measured*, candidate acceptance);
- the accepted X/Twitter job delivered the same bytes on both images (§11h);
- the P2 code layer and the historical P1 layer `dpl_AFFCLwLi…` both accept a
  Worker that omits the field. P1's Vercel-first step proved it for
  `dpl_AFFCLwLi…` against this exact image. The P2 code layer carries the same
  shared contract: PR #64 changed no file under `src/shared`, `src/web`,
  `src/lib/security` or `src/routes/api` (*repository-verifiable*). That layer
  is `dpl_BcefWQ…`'s uploaded source, which `dpl_8k6e59…` (now the immediate
  Hobby rollback target) and `dpl_YrhkEQC4…` carry unchanged
  (*provider-observed* uploaded-source equality, §11h). The current control
  plane `dpl_DrDdgct3…` keeps the same optional field: PR #101–#103 changed the
  shared Worker contract file in a comment only (*repository-verifiable*).

**Vercel control-plane rollback — current (recorded 2026-09-28 by
`VERCEL-ROLLBACK-RUNBOOK-STATE-OF-RECORD-CLOSURE-001`; identities updated
2026-09-30 by
`POST-PR101-103-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`).** The Vercel project is
on the **Hobby** plan, and Vercel Git integration is not connected.

| | |
| :--- | :--- |
| Current Production | `dpl_DrDdgct3EUJBBchAZvFAfwPk6LEF` — since 2026-09-30 17:02Z; a CLI Production deployment of exact `main` `0f8bff3a…`, accepted live (§11h) |
| **Immediate Hobby rollback target** | **`dpl_8k6e59juv1Z3Srb9NSNBmmVGh5Nb`** — Production 2026-09-28 13:25:55Z → 2026-09-30 17:02Z; one redeploy of `dpl_YrhkEQC4…`, accepted live on 2026-09-28 (§11h): the P2 control-plane code with the current environment generation |
| Former known-good target | `dpl_YrhkEQC4eMi2J46xFn7PUs7cpPE9` — Production 2026-09-27 07:18Z → 2026-09-28 13:25Z; the accepted Access-repair deployment (§11) and the control plane of every 2026-09-27 live acceptance; the immediate target until 2026-09-30, retained and READY, but no longer Hobby-reachable |
| Former broken predecessor | `dpl_BJYRG7Vn2LCrhyU1qM2SmTHAJGWd` — retained, **not** eligible, and not service-restoring: its environment snapshot carries an Access credential state that did not reach the Worker (login 200, Worker-backed routes 503, zero named-tunnel traffic; §11) |

Provider evidence (read-only, 2026-09-30): `isRollbackCandidate` is `true` on
`dpl_DrDdgct3…` and `dpl_8k6e59…` and `false` on `dpl_YrhkEQC4…` and
`dpl_BJYRG7…`. On 2026-09-28 it was `true` on `dpl_8k6e59…` and
`dpl_YrhkEQC4…`. That field is
undocumented provider metadata. On the disposable probe it predicted every
accepted and refused rollback, but it is corroborating evidence, not a public
contract this runbook relies on alone.

**Four properties that must not be conflated.** A Vercel deployment is a
service-restoring rollback target only when all four hold:

1. **Code compatibility** — its control-plane code accepts the live Worker's
   responses (the historical layers below).
2. **Cloudflare Access credential compatibility** — the Access Service Auth
   pair in its environment snapshot is accepted by the current Access
   configuration.
3. **Login-secret compatibility** — the `VIDEOFETCH_ACCESS_SECRET` in its
   snapshot is the secret operators currently hold. Like the Access pair, a
   deployment receives the value that existed when it was created.
4. **Provider rollback reachability** — Vercel will actually roll back to it.

**code-compatible ≠ rollback-reachable ≠ credential-compatible ≠
service-restoring.** `dpl_BJYRG7…` is code-compatible and was created after the
2026-09-26 `VIDEOFETCH_ACCESS_SECRET` update, but its Access pair is broken and
it is no longer reachable. `dpl_AFFCLwLi…` is code-compatible, but it is not
reachable, it predates both the 2026-09-26 login-secret update and the
2026-09-27 Access replacement (provider environment metadata), and neither
credential axis has been measured for it. On 2026-09-28 `dpl_YrhkEQC4…` was
the only deployment other than current Production for which all four were
established. Since 2026-09-30 that deployment is `dpl_8k6e59…`: it is the
provider-eligible predecessor, no project environment row has changed since it
was created (*provider-observed*, 2026-09-30), and it was accepted live on
2026-09-28. Its code compatibility with the current Worker `262f5633…` is
*repository-verifiable* — the shared Worker contract changed in a comment only,
none of PR #105, PR #107 and PR #109 changed anything under `src/shared`, and
no public schema changed — but that exact pairing was not exercised live.

**Provider mechanics proven on this Hobby team**

`VERCEL-HOBBY-ROLLBACK-MECHANICS-PROBE-001` (2026-09-28) measured them on a
disposable Vercel project in the same Hobby team: no VideoFetch code, no secret,
plain sentinel variables, five builds, deleted afterwards (*operator-measured*;
evidence operator-held, §11). Where a result is provider-indicated rather than
measured, it says so.

- **Rollback depth.** Rolling back from C to the immediately previous B
  succeeded (HTTP 201, the same deployment id, no rebuild). Rolling back from C
  to the older A was refused with HTTP 402: *"To rollback further than the
  previous production deployment, upgrade to pro."* On Hobby, VideoFetch can
  depend only on the single eligible previous Production deployment. Arbitrary
  historical Production deployments are **not** selectable rollback targets.
- **The eligible predecessor follows Vercel's Production-deployment ordering,
  not "whatever served last".** After rolling back C → B and then promoting a
  staged D, a rollback to B — the deployment that had been serving just before
  the promotion — was refused (402). The provider marked C, the deployment
  rolled away from, as the eligible predecessor (*measured:* B refused;
  *provider-indicated, not executed:* C eligible).
- **Existing deployments keep their creation-time environment.** Instant
  Rollback served B's own snapshot while the project environment held a newer
  value, and B kept serving it after a further edit and after a new variable
  had been added.
- **Promotion** of a staged Production deployment reused the same deployment
  id, did not rebuild, and did **not** refresh its environment: it kept its
  creation-time snapshot although the project environment had been edited, and
  a variable added, before the promotion.
- **Redeploy** created a new deployment id and a new build from the original
  deployment's uploaded source, with the project's **current** environment —
  including a variable created after the original deployment existed. A
  Production redeploy was aliased automatically when READY (outside rollback
  state).
- **Rollback state.** After an Instant Rollback the project reported
  `autoAssignCustomDomains: false` and, through the project API with rollback
  information enabled (`?rollbackInfo=true`), `lastAliasRequest.type: rollback`.
  Promotion cleared that state: `autoAssignCustomDomains: true`,
  `lastAliasRequest.type: promote`. Those fields, together with alias
  ownership, are the authoritative rollback-state evidence. **Do not rely on
  `vercel rollback status` alone:** after the promotion it still printed a
  "rolled back" success message naming the promoted deployment.
- **Staged Production deployments** (`vercel deploy --prod --skip-domain`)
  produced `target: production`, provider `readySubstate: STAGED` and
  `autoAssignCustomDomains: false`, and the public Production alias did not
  move. **The team-scoped automatic alias `<project>-<team-slug>.vercel.app`
  did move to the staged deployment**, so staging is **not** alias-neutral for
  VideoFetch. A staged deployment was not a rollback candidate until promoted.
  A pre-built staged standby is therefore a *measured alternative*, not the
  selected architecture.
- **Retention.** Provider-assigned expirations exempt only the **three most
  recent** Production deployments, although the project settings read
  `deploymentsToKeep: 10`. On 2026-09-28 the protected set was `dpl_8k6e59…`,
  `dpl_YrhkEQC4…` and `dpl_BJYRG7…`; since 2026-09-30 it is `dpl_DrDdgct3…`,
  `dpl_8k6e59…` and `dpl_YrhkEQC4…`. Every older listed deployment carries an
  expiration: `dpl_BcefWQ…` gained one (2026-10-19) when `dpl_8k6e59…` was
  created, and `dpl_BJYRG7…` one (2026-10-26) when `dpl_DrDdgct3…` was created
  (*provider-observed*). **Listed is not protected:** never assume an
  older deployment stays available. Whether a staged deployment occupies a
  protected slot is **unresolved**.

**Selected architecture — a known-good immediate predecessor**

**Rule.** At all times, the immediately eligible previous Production
deployment should be one already accepted as service-restoring. The
2026-09-28 topology was established deliberately: the accepted `dpl_YrhkEQC4…`
was redeployed, the redeploy `dpl_8k6e59…` was accepted live, and
`dpl_YrhkEQC4…` was left immediately behind it (§11h). The 2026-09-30
Production deployment followed the rule below: it was made while the serving
`dpl_8k6e59…` was accepted, the new deployment was accepted live, and the
provider then exposed `dpl_8k6e59…` as the immediate rollback target (§11h).

**After any future Production deployment.** A normal Production deployment
changes the immediate Hobby rollback predecessor: the deployment it replaces
becomes the new target. So deploy only when the currently serving deployment
has been accepted; after the new deployment is accepted, verify which
deployment Vercel exposes as the immediate rollback target and record it; never
assume an older known-good deployment remains reachable indefinitely.

**After a credential rotation.** A change to a deployment-scoped credential —
the Cloudflare Access client id or secret, `VIDEOFETCH_ACCESS_SECRET`, or any
other critical Vercel environment credential — reaches only deployments created
afterwards. Every existing deployment, the rollback target included, keeps its
old snapshot, so the rollback predecessor may become stale. Then:

1. update the credential and prove it independently, by its own
   credential-specific procedure;
2. create and accept a new Production deployment carrying the new environment;
3. create and accept **another** Production deployment after it, so the
   immediate predecessor also carries the new credential generation — one
   deployment after a rotation is **not** enough, because its predecessor still
   holds the old generation;
4. verify the resulting rollback topology.

**After an actual rollback.** An Instant Rollback restores service but may
consume the known-good-predecessor topology: the eligible predecessor can become
the deployment that was rolled away from, and the project stays in rollback
state until a promotion. Rollback readiness does **not** survive a rollback
event. Once the incident is stable, a separately authorized task must
re-establish an accepted immediate predecessor before rollback readiness counts
as restored.

**Current Vercel rollback procedure**

*Preconditions.*

1. Confirm current Production is `dpl_DrDdgct3…` (provider metadata and alias
   ownership).
2. Confirm `dpl_8k6e59…` is still the eligible immediate rollback target. If
   the topology has changed, stop: this procedure no longer applies.
3. Confirm the incident is plausibly attributable to the Vercel control plane —
   not to a stopped execution plane, the tunnel, or a provider outage.
4. Preserve read-only evidence where time permits.

*Rollback.* The target is exactly `dpl_8k6e59juv1Z3Srb9NSNBmmVGh5Nb`:
`vercel rollback dpl_8k6e59juv1Z3Srb9NSNBmmVGh5Nb --yes`, from a context whose
linked Vercel project has first been verified to be VideoFetch's. It needs no
Worker rollback, and it returns the P2 browser and control plane without
PR #101's canonical failure copy and PR #103's status polling. Never choose
`dpl_YrhkEQC4…`, `dpl_BJYRG7…`, `dpl_BcefWQ…`, `dpl_AFFCLwLi…`,
`dpl_BAnK2x…` or any other older deployment as the normal Hobby rollback: the
provider refuses the older ones, and `dpl_BJYRG7…` is known broken.

*After rollback.* Verify alias ownership and the rollback-state fields; then
login, diagnostics, sites, Worker traversal (the named-tunnel request counter)
and the minimum bounded media flow needed to establish that service is
restored. Then record that rollback readiness is **not** restored until a
known-good predecessor has been re-established (above).

**Roll-forward recovery — historical-source redeploy.** A separate fallback, and
**not** a rollback: redeploying an approved historical deployment builds a new
deployment from its uploaded source with the **current** environment. It needs
a build and produces a new deployment id; a Production redeploy is normally
aliased when READY; and unless it was tested beforehand, its acceptance happens
during the incident. It is slower and riskier than the pre-established
predecessor. It is also the way to obtain old code with fresh credentials.

**Environment snapshots are immutable.** Editing the project environment never
changes an existing deployment, so a deployment with stale credentials cannot
be repaired in place. The recovery mechanisms are the accepted immediate
predecessor (while its snapshot is still valid), a new redeploy carrying the
current environment, and a deliberate re-establishment of the rollback topology
after a rotation.

**Historical control-plane code layers — code compatibility only**

These layers remain useful for contract analysis. **None of them is reachable
through Hobby Instant Rollback.** Provider metadata records no change to either
Access variable between 2026-08-29 and the 2026-09-27 replacement, so they were
created from the same Access values as the known-broken `dpl_BJYRG7…`, and they
predate the 2026-09-26 `VIDEOFETCH_ACCESS_SECRET` update. Neither credential axis
has been measured for them, and each carries a provider-assigned expiration
(retention, above). Using one would mean a historical-source redeploy, not a
rollback.

- **`dpl_BcefWQBrtw7bJuubiQrTr9h38cvq`** — the P2 deployment (2026-09-19). Its
  uploaded source is the one `dpl_YrhkEQC4…` and `dpl_8k6e59…` carry.
- **`dpl_AFFCLwLiWWfQt6zVbkg8gGC9ZtzU`** — P1's control plane (`593f47df…`).
  It already accepts the optional `sourceQuality`, so its code is compatible
  with the current Worker `262f5633…` without a Worker rollback; the browser
  would return to the pre-P2 presentation. Its source has the same contract
  paths as `02b3f15f…` (no file differs under `src/shared`, `src/web`,
  `src/lib/security` or `src/routes/api`; *repository-verifiable*). HLS-10
  proved that contract accepts the HLS Worker live (§4j). PR #88, PR #90, PR #92
  and PR #97 changed no contract path, so the filesize, ownership-hardening,
  direct-filesize and size-integer Workers leave this unchanged, and PR #101
  and PR #102 changed no Worker response schema (the shared contract file only
  in a comment), so the coordinated-rollout Worker leaves it unchanged too, and
  PR #105 changed none of those paths, so the HLS-v2 Worker leaves it unchanged
  as well, and nor did PR #107 or PR #109, so the split-timestamp and
  separate-audio Workers leave it unchanged too (*repository-verifiable*). It
  was
  the immediate Vercel rollback at P2 (2026-09-19); it is **not** a current
  Hobby rollback target.
- **`dpl_BAnK2xRmJgx62dZFByxUTwT6GJ1j`** — `397f238b…`. It predates
  `sourceQuality`, and its strict schema rejects a Worker response that carries
  the field. So while a Worker that sends it is live — `262f5633…`, or
  `2efb85da…` / `99ddf3d8…` / `db11b5ba…` / `6ececc01…` / `629ec04b…` /
  `fd7cdbc9…` / `0a6e66b0…` / `e5b1144c…` / `5925515f…` after a Worker
  rollback — this code would fail
  every generic analysis; it would need the Worker rolled back to `d6aa8b40…`
  first. It is **not** a current Hobby rollback target either.

Rolling back to `a3b062a2…` restores the 2026-09-17 Phase-1E state: the same 4 GiB
limit and workspace, but without the unknown-audio fallback, so an X/Twitter-shaped
progressive source with unknown audio again yields no preset ("No compatible
download"). Rolling back to `d3b951d5…` restores the Phase-1C state: the SPLIT-08E
image with its 500 MiB limit on the accepted 10 GiB workspace. **Neither the Worker
unit nor the workspace is rolled back** (§2a). The older SPLIT-08E rollback image
`sha256:c3995e18…` (`videofetch-worker:e4fa646bf7492e16fc8d2733982f708a1e243afb`)
was still present in the Phase-1D image listing (*operator-measured*). It has not
been re-validated as a rollback target on the disk-backed workspace.

**No rebuild, no network pull, no Vercel deployment and no Cloudflare change is
involved.** The durable schema is version **1** on both sides:
`src/worker/state` is identical across `6ce4ce2b…`, `2e6c0cf9…`, `8b59cdff…`,
`593f47df…`, `f0b47bd5…`, `f9a8109b…`, `8f087639…`, `083cbfcc…` and `53bb32b6…`;
at `0f8bff3a…` only `failJob()`'s DML changed (it also writes the existing
`stage_label` column), with `migrations.server.ts` identical
(*repository-verifiable*). A version-1 database receives read-only assertions
only at startup — no DDL or DML. SPLIT-08E's preflight proved the same compatibility for its
own promotion (§11h). Restoring a state snapshot is therefore **not** part of an
image rollback; it belongs only to affirmative evidence of database corruption.

---

## 10. Phase-8B pre-flight checklist

*Reconciled against accepted evidence on 2026-09-10 by
`POST-PHASE-10-STATE-OF-RECORD-RECONCILIATION-001`, with the VM left Stopped and
nothing re-measured.* An item is checked only where accepted evidence
establishes it, and each check names its evidence class; an unchecked item
lacks accepted evidence, which is not the same as being known to be missing.
Where an original item no longer fitted the selected architecture it is
restated, and its original wording is noted. The Phase-8B text of this section
said that, apart from the checked items, no provisioning or deployment action
had been performed; the deployment has since been performed (§11a–§11c, §11h).
Any change to a provisioned item still requires explicit Product Owner
authorization.

- [x] **Execution host selected — the Product Owner's local, on-demand Lima VM**
      (`videofetch`, Ubuntu 24.04 ARM64, on the Product Owner's MacBook). The
      original item read "Host/provider and region selected"; a cloud region
      does not apply to a local host, so the item is restated to fit the
      actual decision rather than checked as written. *Repository record of the
      Product Owner's selection* — §1a, §3c.
- [x] **Persistent state volume provisioned and writable by UID 1000.** The
      committed unit bind-mounts `/var/lib/videofetch` read/write
      (*repository-verifiable*). The non-root Worker has written durable job
      rows there in Production, and they survived container replacement: the
      live `shutdown` case recovered its interrupted row in a new container
      (§11f, §11h — *accepted operator-measured*).
- [x] **Exactly one replica — the supported deployment runs exactly one
      Worker.** systemd manages exactly one `videofetch-worker` container, and
      its start path force-removes the prior managed instance
      (`ExecStartPre=-/usr/bin/docker rm -f videofetch-worker`) before starting
      the replacement under the same fixed name. No autoscaling mechanism is
      configured in the selected local-VM deployment (*repository-verifiable*:
      `deploy/systemd/videofetch-worker.service`). The architecture supports
      exactly one Worker and one SQLite writer (§1): running an additional
      Worker against the same durable state is unsupported and violates the
      deployment contract. The fixed name stops the managed service from
      starting a second container under that name; it does not make an
      independently launched, differently named container impossible.
- [x] **Read-only root filesystem, writable state mount, writable ephemeral
      scratch.** The unit passes `--read-only`, a read/write bind mount of
      `/var/lib/videofetch`, and a `noexec,nosuid` tmpfs at `/tmp/videofetch`
      owned by UID/GID 1000 (*repository-verifiable*). The live mount was
      verified and then exercised by a real Production job (§11c — *accepted
      operator-measured*). *This records what Phase 8B accepted. It is
      superseded by `MAX-FILE-SIZE-4GIB-IMPLEMENTATION-001`, whose unit binds a
      bounded disk workspace instead. That unit has been installed in Production
      since the rollout's Phase 1C, and the 4 GiB image has run on it since
      Phase 1E, 2026-09-17 (§2a).*
- [x] **All capabilities dropped; no privileged mode, host network or Docker
      socket.** The unit passes `--cap-drop=ALL` and `no-new-privileges`,
      carries no `--privileged` flag, joins only the media namespace
      (`--network container:videofetch-media-netns`) and mounts no Docker
      socket; `worker-unit-ytdlp-policy.test.ts` asserts the capability,
      privilege, namespace and read-only controls (*repository-verifiable*).
      Containment and mutation incapability were measured in situ by Phase 9
      (§11a — *accepted operator-measured*).
- [x] **External egress deny policy applied and owned outside the container.**
      *Installed and accepted.* The source artefacts in §3a are deployed on the
      Lima VM as the Phase-8B final stack, and Phase 9 accepted the boundary in
      situ (§11a). The prototype units remain only as inactive rollback assets.
- [x] **TLS endpoint terminated in front of the Worker and reachable by
      Vercel.** TLS terminates at Cloudflare in front of the named Tunnel, and
      Vercel Production reached the Worker through Access and the Tunnel in the
      end-to-end run and in every later Production acceptance (§11c, §11h —
      *accepted operator-measured*).
- [x] **`R2-CREDENTIAL-SCOPE-DECISION-001` closed by the Product Owner —
      Option B (renewable, action-scoped temporary credentials).** See §5f.
      Implemented by `WORKER-R2-TEMP-CREDENTIAL-DELEGATION-001`. The decision
      was **initially accepted using disposable live-provider material** — a
      throwaway parent credential and bucket, revoked and torn down afterwards
      (§5f), which was never production provisioning. **Production R2 and its
      credential plane were subsequently provisioned, before Phase 9.** The
      selected Option-B architecture is unchanged by that provisioning: minting
      is still renewable and action-scoped, and nothing about the credential
      model was revisited. No account identifier, bucket name, token or secret
      value is recorded here.
- [x] **`R2-BROKER-LIVE-MINT-VERIFICATION-001` closed — accepted.** The merged
      action-only temporary-credential path passed live-provider acceptance
      against a **disposable** bucket, which was torn down afterwards. See §11.
      *At the time of that closure no production R2 resource existed, and the
      items below were therefore unchecked.* **That is no longer the current
      state:** production R2 and its parent credential were provisioned before
      Phase 9, and `R2-BROKER-PARENT-TOKEN-ROTATION-001` is CLOSED. What the
      gate itself proved — that the merged mint path is correctly action-scoped
      and expiry-enforced — is unaffected either way.
- [x] **Private R2 bucket created.** Provisioned before Phase 9, private and
      Standard class, in the default jurisdiction. The broker operates against
      it continuously. *No bucket name, account identifier or credential value
      is recorded in this repository.*
- [x] **Provider lifecycle TTL backstop configured**
      (`R2-PROVIDER-LIFECYCLE-BACKSTOP-001`). Rule
      `videofetch-expired-job-backstop`, prefix `videofetch/jobs/`, delete at
      age 3600s, verified by API readback. See §5h.
- [x] **Broker parent credential created — bucket-scoped, no bucket
      administration.** Provider permissions are necessarily broader than the
      Put/Head/Delete surface; narrowing happens per operation at mint time via
      local signing. See §5b. The absence of bucket administration is
      *positively evidenced*: a read-only `GetBucketLifecycleConfiguration`
      issued with this credential is refused `AccessDenied` (HTTP 403), so
      lifecycle management genuinely requires separate authorization.
- [x] **Dedicated `videofetch-broker` system user created; parent credential
      installed at `/etc/videofetch/r2-broker.env`, root-owned, mode `0400`,
      never on the Worker and never in argv.** Verified: the user exists, the
      file is `-r--------` root:root, and the socket is owned
      `videofetch-broker:videofetch-broker` mode `0660`.
- [x] **`videofetch-r2-broker.service` installed and started before the Worker;
      socket present at `R2_BROKER_SOCKET_PATH`, mode `0660`.** Verified across
      a fresh boot: the broker reaches active ahead of the Worker.
- [x] **Worker unit declares `Requires=` + `After=` + `BindsTo=` on the broker
      unit; broker-stop confirmed to stop the Worker rather than degrade it.**
- [x] **Broker socket directory bind-mounted read-only into the Worker
      container; Worker container added to the broker group.** Verified: the
      mount reports `rw=false` and the Worker carries the broker GID.
- [x] **Confirmed the Worker container environment and argv contain no
      `R2_WRITER_*` and no `R2_BROKER_PARENT_*`.** Re-verified against the
      running container. See `deploy/README.md`.
- [x] **Vercel signer credential created separately — bucket-scoped, no bucket
      administration.** Provider permissions may be broader than signed GET; see
      §5b. *Operator-attested: provisioned outside this repository and not
      independently re-verified here, since verifying it would require Vercel
      credentials this task deliberately does not hold.*
- [x] **`WORKER_CONTROL_*` generated and configured on both runtimes.**
      HMAC-authenticated Worker calls from Vercel Production succeed (§11c),
      and the Phase-10D Stage-A gate `worker-env.required-present` measured
      both names bound in the Worker, by name only (§11h — *accepted
      operator-measured*). No value is recorded.
- [x] **Retired yt-dlp variables absent; generic feature state explicit.**
      `YTDLP_NETWORK_ISOLATED` and `YTDLP_PATH` are **absent** from
      `/etc/videofetch/worker.env`: the presence of either at any value is
      startup-fatal (*source-verifiable*), and the Phase-10D Stage-A gate
      `worker-env.forbidden-absent` audits both names. `YTDLP_ENABLED=true` is
      the persistent generic feature state (Phase 10E; accepted `worker.env`
      SHA-256 `3583770c…`), and the accepted Production image —
      `sha256:262f5633…` since the
      `HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001` promotion
      (2026-10-03; its `-09` qualification and a pre-promotion runtime probe
      measured yt-dlp `2026.08.19` at the pinned digest), `sha256:2efb85da…`
      from the `SPLIT-MERGE-TIMESTAMP-PRODUCTION-PROMOTION-REACCEPTANCE-001`
      promotion (2026-10-02; its qualification measured yt-dlp `2026.08.19` at
      the pinned digest), `sha256:99ddf3d8…` from the
      `HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002` promotion (2026-10-01; its
      qualification measured yt-dlp `2026.08.19` at the pinned digest),
      `sha256:db11b5ba…` from the
      `PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001` promotion (2026-09-30;
      its runtime inventory, yt-dlp `2026.08.19` included, is byte-identical to
      the previous image), `sha256:6ececc01…` from the
      `GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001` promotion (2026-09-28; its
      runtime inventory, yt-dlp `2026.08.19` included, is byte-identical to the
      previous image), `sha256:629ec04b…`
      from the `DIRECT-PRESET-FILESIZE-PROVENANCE-001` promotion (2026-09-27;
      its runtime inventory, yt-dlp `2026.08.19` included, is byte-identical to
      the previous image), `sha256:fd7cdbc9…`
      from the `GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001` promotion
      earlier that day (its runtime inventory, yt-dlp `2026.08.19` included, is
      byte-identical to the previous image), `sha256:0a6e66b0…` from the
      `SOURCE-FILESIZE-ESTIMATE-DRIFT-001` promotion earlier that day (the
      control plane reported yt-dlp `2026.08.19` before and after it, and its
      runtime inventory is byte-identical to the previous image),
      `sha256:e5b1144c…` from the HLS-10 clear-HLS promotion
      (2026-09-26; the control plane reported yt-dlp `2026.08.19` before and
      after it),
      `sha256:5925515f…` from the P1 rendition-inventory promotion (2026-09-18),
      `sha256:d6aa8b40…` from the unknown-audio promotion earlier that day,
      `sha256:a3b062a2…` from the 4 GiB rollout's Phase 1E (2026-09-17) before it,
      `sha256:d3b951d5…` from the SPLIT-08E promotion before that, and
      `sha256:c3995e18…` before that — **contains** the pinned yt-dlp
      `2026.08.19` runtime (§2a, §4j, §11h — *accepted operator-measured*). This replaces the Phase-8/9 item that confirmed the
      retired variable false/unset and yt-dlp absent from the image and the VM,
      which was true then and is no longer the contract.
- [x] **Termination grace period >= Worker shutdown grace.** The unit sets
      `TimeoutStopSec=30` and stops the container with `docker stop --time 15`;
      both exceed `WORKER_SHUTDOWN_GRACE_MS` (10 000 ms,
      `src/worker/runtime/runtime.server.ts`) (*repository-verifiable*).
- [x] **Named tunnel created against a stable hostname; no router port
      forwarding; Worker not bound to any LAN or public interface.** Verified:
      the tunnel's ingress resolves a stable hostname to `http://127.0.0.1:8080`
      and the Worker publishes on VM loopback only.
- [x] **Access application + Service Auth policy created; service token
      issued.** `CLOUDFLARE-ACCESS-ORIGIN-CREDENTIAL-STRIPPING-001` was measured
      against the real Service Auth configuration, and Vercel Production reaches
      the Worker through Access (§11, §11c — *accepted provider observation /
      operator-measured*). No token value or identifier is recorded.
- [x] **`CLOUDFLARE_ACCESS_CLIENT_ID` / `CLOUDFLARE_ACCESS_CLIENT_SECRET` set on
      Vercel only — both or neither — and never on the Worker.**
      *Left open by the 2026-09-10 reconciliation; closed 2026-09-26.*
      - The Vercel half is evidenced: Production authenticates to Access
        (§11c).
      - The Worker half is now measured. A dedicated names-only runtime
        measurement of the running Production Worker found both names absent,
        and `VIDEOFETCH_ACCESS_SECRET` absent too. The expected HMAC control
        names were present. See
        `CLOUDFLARE-ACCESS-WORKER-CREDENTIAL-ABSENCE-VERIFICATION-001` in §4j
        and §11 — **CLOSED / PASS**, *accepted operator-measured*.
      - Before that measurement, the Stage-A forbidden-name audit did not cover
        these two names. The Worker's non-consumption of them was then a source
        property only.
- [x] **`CLOUDFLARE-ACCESS-ORIGIN-CREDENTIAL-STRIPPING-001` resolved and
      accepted.** Measured externally against the real Service Auth
      configuration. See §11.
- [x] **External liveness probe wired in the deployment layer, from outside
      the restricted media namespace.** The image ships no `HEALTHCHECK`.
      *Left open by the 2026-09-10 reconciliation; closed 2026-09-26.*
      - Before: no automated external probe was recorded as configured, and
        successful manual health requests are not one.
      - *Source.* `WORKER-EXTERNAL-LIVENESS-TLS-HEALTH-IMPLEMENTATION-001`
        (PR #83; §8, §11), with executor-local deterministic validation only.
      - *First live deployment, 2026-09-26 — FAILED and rolled back.*
        - **What passed.** `…-LIVE-ACCEPTANCE-001` installed the PR #83
          artefacts byte-identically. The prerequisites and
          `systemd-analyze verify` passed.
        - **What failed.** The first timer-triggered probe returned
          `OUTCOME=state-unavailable` at the systemd state query.
        - **Diagnosis.** The `DynamicUser` identity on the VM's classic D-Bus.
          A static unprivileged identity succeeded in the diagnostic.
        - **Outcome.** The deployment was rolled back, and no liveness
          acceptance stage completed.
        - **Evidence.** SHA-256
          `867f6eca937e0fa004ce8e3ce5924ee07aa2d78b5444dd919b2cbdfb0c5448da` —
          *operator-measured failed-deployment evidence*. It proves the
          failure and the rollback, not acceptance (§8).
      - *Correction.* `WORKER-LIVENESS-STATIC-USER-CORRECTION-001` (PR #84)
        replaced the `DynamicUser` identity with the dedicated static account
        `videofetch-liveness`, in source only.
      - *Accepted, 2026-09-26.* `WORKER-LIVENESS-STATIC-USER-LIVE-REACCEPTANCE-001`
        deployed that correction from `main` `db20d910…` under its own
        authorization. Every gate passed (§8):
        - **As the account.** The exact systemd query returned
          `LoadState=loaded`, with no `Transport endpoint is not connected`,
          and Node reported `v22.23.2`. Both ran before the timer was enabled.
        - **Installation.** The four artefacts were byte-identical, and
          `systemd-analyze verify` was clean.
        - **Worker active.** `OUTCOME=healthy`.
        - **Worker intentionally stopped.** A manual run and a naturally
          scheduled timer tick both reported `OUTCOME=idle`. The timer did not
          activate the Worker.
        - **Worker restored** on the same image: `OUTCOME=healthy`.
        - **Afterwards.** The timer stays enabled (`Persistent=no`, service
          `static`), and the VM was returned to **Stopped**.
        - **Evidence.** SHA-256
          `5c3a0b3e91a47c174588dbefb49ec39c1d982cf94c9abe8d72e3d6378ecf1e83` —
          **accepted operator-measured Production evidence, not CI** (§8).
      - *Probe executable updated, 2026-09-28.*
        `WORKER-LIVENESS-TOOLING-FAULT-CLASSIFICATION-001-LIVE-REACCEPTANCE`
        replaced only the probe with the PR #99 revision (SHA-256
        `f9a2cb36…`), which reports helper tooling faults as `config-invalid`.
        The item stays closed; the record is in §8 and §11.
- [x] **`GET /v1/healthz` returns 200 through the TLS endpoint.**
      *Left open by the 2026-09-10 reconciliation; closed 2026-09-26.*
      - Before: the TLS endpoint was proven to reach the Worker's authenticated
        routes (§11c, §11h), but no accepted record measured `/v1/healthz`
        itself through it. `WORKER-EXTERNAL-LIVENESS-TLS-HEALTH-IMPLEMENTATION-001`
        then added the acceptance tooling (`deploy/acceptance/worker-health/`).
      - Now measured. On 2026-09-26, `…-LIVE-ACCEPTANCE-001` ran that tool from
        the operator's Mac through the real external path: public HTTPS →
        Cloudflare Access → named tunnel → VM loopback → Worker.
        - **Result.** Schema `worker-tls-healthz-02`, **PASS**, HTTP `200`,
          healthy body matched.
        - **Transport.** TLS verification enabled; no redirect.
        - **Credentials.** Access Service Auth used, with both header names
          sent; no Worker HMAC.
        - **Evidence.** SHA-256
          `5745ece713e824585d9d21c67214b4c140d7a58e91aa4251a4323a4f0ae03f35` —
          **accepted operator-measured Production evidence, not CI** (§8).
      - No hostname, origin or Access value is recorded here or in the
        evidence.
      - The measurement accepts the ingress as it was when the run executed.
        Vercel is not on that path, so the Vercel Production redeploy earlier
        in the same window (§11) neither weakens nor is described by it.
- [x] **Phase-9 safe-egress acceptance suite executed from inside the deployed
      boundary.** Executed 2026-08-30 and ACCEPTED. See §11a.

---

## 11. Tracked follow-ups

| Id | Status | Notes |
| :--- | :--- | :--- |
| `R2-CREDENTIAL-SCOPE-DECISION-001` | **RESOLVED / CLOSED — Option B** | The Product Owner selected Option B: renewable, action-scoped temporary credentials. Implemented by `WORKER-R2-TEMP-CREDENTIAL-DELEGATION-001` — the media Worker holds no persistent R2 credential, a trusted host broker outside the media namespace retains the single-bucket parent writer credential, and each operation receives a credential scoped to one bucket, one exact `WorkerObjectKey` and one S3 action with a bounded TTL, expressed as an action-only JWT claim set (corrected by `R2-TEMP-CREDENTIAL-ACTIONS-ONLY-001`; see §5b). The decision was **initially accepted using disposable live-provider material** — a throwaway bucket and parent token, torn down once that acceptance passed (§5f). **Production R2 and its credential plane were provisioned later, before Phase 9**, and the provider lifecycle backstop was added afterwards (§5h). The selected Option-B architecture is unchanged by either: minting stays renewable, action-scoped and per-operation. No account identifier, bucket name, token or secret value is recorded here. |
| `R2-BROKER-PARENT-TOKEN-ROTATION-001` | **CLOSED** | Production R2 and its credential plane were provisioned **before** Phase 9, and the parent token was provisioned and verified with them. Custody is unchanged: the token remains a persistent broker-side credential held in the broker's `EnvironmentFile`, and rotation remains an `EnvironmentFile` update plus `systemctl restart videofetch-r2-broker`, which `BindsTo=` propagates as a brief Worker restart. No code change was required. Phase 9 did not exercise or modify R2 in any way; the broker ran untouched throughout with `NRestarts=0`. No account identifier, bucket name, token or secret value is recorded here. |
| `R2-BROKER-LIVE-MINT-VERIFICATION-001` | **CLOSED — accepted** | **Initial failure → correction → definitive acceptance → teardown.** *First attempt, FAILED:* real R2 was reached and rejected the then-merged `scope + actions` credential at token **parsing** — `HTTP 400 InvalidArgument` on `X-Amz-Security-Token`, before any authorization decision — so the production path failed closed rather than over-granting; diagnostic action-only credentials were accepted and showed the intended enforcement, and expiration went unmeasured. *Correction:* `R2-TEMP-CREDENTIAL-ACTIONS-ONLY-001` (PR #21) changed **production** credentials to action-only claims (see §5b). *Definitive rerun, PASSED:* run against this repository's merged production implementation — the merged `mintTemporaryCredential` signer, the merged `CloudflareR2ObjectStoreWriter` for Put/Head/Delete, repository-generated `WorkerObjectKey` values, all three temporary-credential fields on every delegated request, **no parent-credential fallback** (a raw AWS SDK client was used only for `GetObject`/`ListObjectsV2`, which the production writer deliberately omits). The **full matrix passed**: under its own credential, exact-key `PutObject`, `HeadObject` and `DeleteObject` each **succeeded**, while every **cross-action** attempt, every **sibling-object** attempt and **`ListObjectsV2`** were **denied by R2** — provider-side authorization denials, not local or network failures. Denied sibling writes and deletes left the sibling untouched, the sibling genuinely existed during the head and delete sibling tests (no missing-object ambiguity), the delete negatives ran while the exact object still existed, and no post-delete 404 was used as denial evidence. **Natural expiration was enforced** on real wall-clock time (§5b) — a 1-second production credential replayed at `exp + 30s` was denied and created nothing, the observed expired-credential response in this acceptance being `403 SignatureDoesNotMatch` rather than a dedicated expiry code; because that response is not expiry-specific, the result was isolated by before/after acceptance of equivalent 1-second credentials for both `HeadObject` and `PutObject`. *Cleanup:* all task-owned objects were removed with fresh exact-key `DeleteObject` credentials and a read-only parent check reported 0 objects at the job prefix, 0 at the `videofetch` prefix and 0 bucket-wide. *Teardown (operator-attested, not independently re-verified):* disposable parent token revoked, disposable bucket confirmed empty and deleted, local acceptance credential file removed (§5f). **This gate therefore no longer blocks production R2 traffic.** Closure means only that the merged temporary-credential model passed live-provider acceptance — *at the time of closure* it did not mean production R2 was provisioned, that `R2-BROKER-PARENT-TOKEN-ROTATION-001` was resolved, or that Phase 9 or Phase 10 had progressed. **Those particular caveats have since been overtaken:** production R2 and its parent credential were provisioned before Phase 9, `R2-BROKER-PARENT-TOKEN-ROTATION-001` is CLOSED, and Phase 9 is COMPLETE / ACCEPTED. What this gate itself proved — that the merged mint path is action-scoped, exact-key and expiry-enforced against the live provider — is unaffected by any of that. By itself it never meant that Phase 10 had progressed or that yt-dlp could be enabled — those were separate gates, and both have since been passed: see `PHASE-10D-YTDLP-PRODUCTION-STAGED-DEPLOYMENT-AND-LIVE-ACCEPTANCE-001` and `PHASE-10E-PERSISTENT-ON-DEMAND-GENERIC-ENABLEMENT-001` below. |
| `CLOUDFLARE-ACCESS-ORIGIN-CREDENTIAL-STRIPPING-001` | **CLOSED — accepted** | Empirically measured and accepted against the real Cloudflare Access Service Auth configuration; the gate is no longer blocking and is not reopened here. Scope note, unchanged: this is an acceptance of the measured INGRESS path, not a source-level property. This repository proves only that the Access service token is configured on Vercel alone and that the Worker application never consumes, verifies, persists or intentionally logs it — that part is still asserted by the control-plane boundary suite. Any change to the ingress topology invalidates the acceptance and requires a re-measurement. |
| `PHASE-8B-SAFE-EGRESS-PROTOTYPE-RECOVERY-001` | **Source recovery complete; NOT a deployment or an acceptance** | The prototype's enforcement model was recovered from the Lima VM into reviewed source under `deploy/` and reconciled with the trusted-broker architecture (§3a). At the time of recovery the live VM was **not modified**, so prototype and reconciled source stayed comparable. No secret was copied: the only credential-shaped material encountered was clearly-labelled `FAKE_PROTOTYPE_*` placeholders in the stale prototype Worker unit, which is intentionally not recovered. **Superseded by deployment:** the reconciled artefacts have since been installed as the Phase-8B final stack, the prototype units are present but disabled and inactive, and Phase 9 acceptance PASSED against that live topology on 2026-08-30 — see §11a. |
| `SAFE-EGRESS-NORDVPN-CONNECTED-RETEST-001` | **CLOSED — accepted 2026-08-30** | The COMPLETE acceptance suite was re-run against the live final topology with the operator's NordVPN client **actively connected** using their normal configuration (features left exactly as configured; none were enabled or disabled for the test). Connection was confirmed independently: the macOS default route moved to the NordLynx `utun` interface and the primary resolver changed with it. The VM's own routing was unaffected — Lima's `vz` NAT insulates the guest, so the media namespace's route fingerprint was byte-identical throughout and the watchdog recorded no breach. Under VPN the verifier passed **50/50** consecutive runs, and the whole matrix reproduced the disconnected-state result: every forbidden destination denied, counters attributed, designated DNS working, non-designated DNS dropped, rebinding and the controlled redirect contained, public HTTP/HTTPS succeeding, descendants confined, mutation refused, and the multicast measurement repeated. The operator's original (disconnected) state was restored and re-verified afterwards. See §11a. |
| `SAFE-EGRESS-MULTICAST-ATTRIBUTION-001` | **CLOSED — accepted 2026-08-30** | IPv4 `224.0.0.0/4` and IPv6 `ff00::/8` were denied by absence of a route rather than by an exercised rule, so their counters never incremented. Every other range was counter-attributed. `deploy/bin/vf-egress-multicast-route-test` now installs a minimal temporary route so those destinations reach the enforcement point and the denial can be attributed to the rule's own counter. It is acceptance-only: no unit references it, it refuses to run without `--phase9-acceptance` and root, it refuses to run outside a namespace carrying the `inet videofetch_egress` table, and it never touches nftables. **Corrected in Correction 01:** the first implementation mutated routes and only then re-baselined the route fingerprint, while the watchdog was still subscribed to route events — a race whose outcome depended on scheduling. The helper now *quiesces* the boundary instead (stop Worker → stop watchdog → assert both stopped → mutate → measure → unwind → re-verify → restart), re-baselines nothing, and bounds the permitted route delta to exactly the intended multicast destinations. No bypass was added to the verifier or watchdog. See §3d. **Executed against the live VM in Phase 9**, disconnected and again under NordVPN. The helper behaved exactly as designed — quiesce, install only the intended narrow routes, probe, unwind, restore byte-for-byte, re-verify — but its TCP probe left `deny-v4`/`deny-v6` flat in every run, and it correctly refused to call that attribution. The cause was isolated with a control experiment in a throwaway namespace carrying a valid route to the same destinations and **no firewall whatsoever**: TCP `connect()` to a multicast address still returned `ENETUNREACH` there, so the Linux socket layer rejects multicast TCP before netfilter's output hook is consulted, and no TCP probe can ever attribute it. UDP to the same destinations does emit a packet. Repeating the helper's exact discipline with a UDP probe moved **`deny-v4` +1 and `deny-v6` +1**, with the route delta bounded to the intended destinations, the policy fingerprint unchanged during the window, the route table restored exactly and the boundary re-verified. Multicast is therefore denied **by the rule**, and the flat TCP counter is a kernel property rather than a gap in this boundary. No bypass was added to the verifier or the watchdog. |
| `SAFE-EGRESS-ROUTE-VERIFIER-HARDENING-001` | **CLOSED — accepted 2026-08-30** | The prototype verifier fingerprinted the `nftables` ruleset but not the namespace **route table**. Non-blocking, as before: destination denial was proven to survive route injection, and a route cannot defeat a destination-address deny. Source hardening is now merged — see §3b — combining a baseline-free semantic invariant over policy-routing rules with a runtime route/rule fingerprint captured by the trusted install path and stored under `/run`. The watchdog additionally subscribes to route and link netlink events. **Verified in situ during Phase 9 on 2026-08-30.** The installed verifier hash-matches the `origin/main` blob exactly, and it ran against the real namespace on the real VM throughout acceptance — including 50 consecutive executions under NordVPN, all passing, and repeated runs across the multicast quiesce/mutate/restore windows. It reported identical policy and route fingerprints on every invocation, correctly refused nothing that was intact, and the deliberate route mutations it is meant to catch were caught by the helper's own comparison before the verifier was consulted. The gate is closed. |
| `PRODUCTION-DNS-RESOLVER-001` | **CLOSED — deployed and fresh-boot verified** | The media namespace was configured to use the designated resolver `172.17.0.1:53` — holder `--dns` flag, namespace `resolv.conf` and the rendered policy's exact UDP/TCP 53 exception all agreeing — while **nothing listened there**. The resolver that satisfied the Phase-9 DNS cases belonged to the acceptance and was removed by its cleanup, so ordinary hostname resolution failed (`EAI_AGAIN`) while direct connections to public IP addresses kept working. Confirmed on a fresh boot with every unit active, the Worker reporting healthy and the verifier passing — which was the defect itself. **Closed by PR #28, merge commit `4d4f90c60dd9feba8c423022aa34f467fd093691`.** `systemd-resolved` now carries an extra stub listener at the designated address (`DNSStubListenerExtra`), chosen over a new daemon because resolved is already the VM's resolver and already follows its upstream configuration. `vf-media-dns-check` probes that address — read from `media-egress.env`, never from the drop-in — on both transports, and `videofetch-media-dns.service` runs it as a `Type=notify` readiness gate ordered in front of the namespace holder. The Worker declares `Requires=`/`After=`/`BindsTo=` on it; the holder deliberately takes only the first two, so a DNS fault stops the Worker without tearing down the boundary. **The designated address was not changed and the nftables policy was not touched**: the policy and route fingerprints are byte-identical to the Phase-9 baseline, so this is a functional addition, not a boundary change. Verified post-deployment and again after a controlled reboot: exact UDP and TCP listeners with no wildcard or LAN exposure, readiness probe passing on both transports, Worker hostname resolution and HTTPS-by-hostname succeeding, non-designated resolvers still denied, and `172.17.0.1` still reachable on port 53 alone. Phase 9 was neither rerun nor reopened. |
| `R2-PROVIDER-LIFECYCLE-BACKSTOP-001` | **CLOSED** | The production bucket had no object-expiration rule: its only lifecycle entry was a default multipart-abort rule, which deletes nothing by age. A backstop named `videofetch-expired-job-backstop` was added — enabled, scoped to the `videofetch/jobs/` prefix, deleting objects at an age of **3600 seconds**, with no storage-class transition — and the pre-existing multipart rule was preserved by appending rather than replacing the configuration. 3600s is deliberately longer than the application's 45-minute `FILE_EXPIRATION_MINUTES` so ordinary exact-key cleanup always attempts deletion first; the provider rule only collects what that path misses. Verified by independent API readback, not by a dashboard message, and further evidenced by a throwaway object whose `x-amz-expiration` header named this rule with an expiry exactly 3600s after write; that object was then deleted through the normal delegated exact-key path and the bucket confirmed empty. Provider deletion is asynchronous, so this guarantees eventual collection rather than deletion at a specific instant. Authorization was a temporary narrowly scoped R2 token: its local copy was securely deleted immediately after use and the operator has since revoked the token at the provider (operator-attested). The broker parent credential is refused lifecycle access by design. See §5h. |
| `WORKER-TEMP-TMPFS-OWNERSHIP-001` | **CLOSED — merged, deployed and proven by a real job** | The Worker unit mounted its media temp filesystem as `--tmpfs /tmp/videofetch:rw,noexec,nosuid,size=2g`, with no ownership options. A tmpfs is a fresh filesystem mounted **over** the mountpoint, so it shadowed the directory `Dockerfile.worker` creates and `chown`s to `node:node`, and the kernel gave the new mount `root:root 0755` while the Worker runs as uid/gid **1000**. The first production direct-media job therefore failed `PROCESSING_FAILED` about 13 ms in, on `mkdir /tmp/videofetch/jobs` → `EACCES`, with `object_key = null` and nothing written to R2. Image-layer ownership cannot satisfy a path a tmpfs is mounted over; only the mount can. Fixed by appending `uid=1000,gid=1000` — **PR #29, merge commit `a5eba777d7b169f83836f045fcf43bab8578c6f6`**. `rw`, `noexec`, `nosuid`, `size=2g`, `--read-only`, `--cap-drop=ALL` and `no-new-privileges` are all retained, the Worker still runs non-root, the mount is not world-writable and is still a tmpfs rather than a host bind, and no application code changed. The suite's previous single order-sensitive regex had actively certified the broken declaration; it is replaced by an option-set parser plus guards against relaxing `noexec`/`nosuid` or substituting a bind mount. Verified live and then proven by a real production job. See §11c. |
| `VERCEL-DIRECT-MEDIA-E2E-001` | **CLOSED — complete production chain accepted 2026-08-30** | The full path — private-access authentication on Vercel Production, Vercel → Cloudflare Access → named Tunnel → Worker HMAC, `direct` extraction of a controlled public MP4, real job execution on the Worker, `PutObject` + `HeadObject` through the trusted broker, `ready` commit with a durable `object_key`, and a byte-identical download through Vercel's **separate** R2 signer — was executed end to end and passed. yt-dlp was neither present nor invoked. See §11c. |
| `NPM-LOCKFILE-RECONCILIATION-001` | **CLOSED** | `package-lock.json` carries a pre-existing devDependency resolution (`nitro` → `unstorage` requires `lru-cache@^11`, the lock pins `5.1.1`) that npm 10 rejects and npm 11 accepts. The Worker image works around it with an exact-pinned ephemeral npm 11 running `ci`; no `npm install` is used and the lockfile is unmodified. **Resolved and merged** in PR #24 (merge commit `7009550d5573dc5b7d3b7eda7efaf20120a1c22f`), with npm `11.19.1` pinned and the lockfile intentionally unchanged. |
| `PHASE-10D-YTDLP-PRODUCTION-STAGED-DEPLOYMENT-AND-LIVE-ACCEPTANCE-001` | **COMPLETE / ACCEPTED** | Production staged deployment and live acceptance of generic yt-dlp execution under the final contract `10d-remediation-03`: a fresh Stage A and the complete Stage B — generic success, cancellation, byte limit, Worker restart recovery (the live proof of PR #41), safe egress, direct regression and the final rollback / kill-switch feature state — accepted against Worker runtime source `e4fa646b…` and image `sha256:c3995e18…`. Earlier-schema runs remain historical only. *Accepted operator-measured Production evidence;* run identifiers are not reproduced. See §11h. |
| `PHASE-10E-PERSISTENT-ON-DEMAND-GENERIC-ENABLEMENT-001` | **COMPLETE / ACCEPTED** | `/etc/videofetch/worker.env` carries `YTDLP_ENABLED=true` exactly once, with the retired `YTDLP_NETWORK_ISOLATED` and `YTDLP_PATH` absent (accepted SHA-256 `3583770c…`), and the state survives a full VM stop/start. No image rebuild. `YTDLP_ENABLED` is now the operational kill switch — a feature switch, not the network boundary. The VM stays on demand. *Accepted operator-measured Production evidence.* See §11h. |
| `PHASE-10F-CONTROL-PLANE-503-ERROR-DISAMBIGUATION-001` | **CLOSED / PRODUCTION ACCEPTED** | PR #43, merge `b4640ff6c92e92c0df2737d5a8c3bfc383837e70` (*GitHub-verifiable*). A canonical Worker `503` + `EXTRACTOR_UNAVAILABLE` is preserved by the control plane instead of collapsing to `WORKER_UNAVAILABLE` — a strict canonical shape/contract match, not authenticated provenance (§1b). Proven live through real Production (*accepted operator-measured*). See §11h. |
| `WORKERCLIENT-TOTAL-RESPONSE-DEADLINE-HARDENING-001` | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED** | PR #44, merge `45c625041389df7e1b37ef6d25a27b9e629ca134` (*GitHub-verifiable*). One `requestTimeoutMs` budget covers request start → headers → complete body consumption on every Worker response path (§1b). Deployed as Vercel `dpl_BYQq7Jvoqb17HZZodVgzrn1Gt2mC` — chain of custody, not Vercel Git-attested. See §11h. |
| `SPLIT-08E-PRODUCTION-PROMOTION-001` | **COMPLETE / PRODUCTION ACCEPTED** | The retained split-stream candidate `sha256:d3b951d5…` (source `6ce4ce2b…`) was promoted to `videofetch-worker:latest` on 2026-09-13, in one authorized transaction: quiescence check, clean stop, verified state snapshot, immutable retag, exact-candidate start through the unit's own gates, local boundary checks, and a bounded Production smoke over the unchanged Vercel → Cloudflare Access → named Tunnel → HMAC path. No Production job was created, and no Vercel or Cloudflare configuration changed. The previous image was retained as the rollback asset (§9). *Accepted operator-measured Production evidence*, digest `427896be…`. See §11h. *Superseded as current Production on 2026-09-17 by the 4 GiB rollout's Phase 1E (`MAX-FILE-SIZE-4GIB-IMPLEMENTATION-001`, below); `sha256:d3b951d5…` is now the retained deeper rollback image. The immediate one became `a3b062a2…` on 2026-09-18 and has moved with each promotion since; it is `fd7cdbc9…` since the direct-filesize promotion of 2026-09-27 (§9).* |
| `WORKER-UNIT-COMMENT-SYNC-001` | **CLOSED — superseded by the 4 GiB rollout's Phase 1C unit installation** | *Finding, as recorded at SPLIT-08E:* the installed `/etc/systemd/system/videofetch-worker.service` carried an older **comment block** than the committed `deploy/systemd/videofetch-worker.service`. Every non-comment directive matched the committed unit exactly, so there was no behavioural difference and nothing to fix in source. SPLIT-08E deliberately did not synchronise it, because it was forbidden from touching systemd. *Closure:* the 4 GiB rollout's Phase 1C (storage-only cutover) installed the exact merged Worker unit — the `deploy/systemd/videofetch-worker.service` blob `ad43ab55f0353de97aedccfcd1820ec6bce71794`, which is also its content at `main` `2e6c0cf9…` (*GitHub-verifiable*). The installed file's SHA-256 `257971338d662606f562a1cb550226304dca3f0db3fd43792520b19d651c94d6` and blob identity were measured at Phase 1C and again at Phase 1E (*accepted operator-measured*). Comments and directives alike are byte-identical to the committed unit, so the comment-only drift no longer exists and no separate operator synchronisation remains pending. |
| `MAX-FILE-SIZE-4GIB-IMPLEMENTATION-001` | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED** | *Source and deployment contract:* PR #58, merge `92d80d88473c8fbca2a1f70ad299b613754a672b`, contributed a 4 GiB default from one shared constant, plan-aware and startup media-workspace gates, an absolute direct-acquisition deadline, the bounded disk workspace (mount unit + verifier + Worker unit bind), and release-image acceptance on a bind workspace (§2a). *Eager ext4 initialization correction:* PR #59, merge `2e6c0cf97a50d06b5d3aebd902ab03c386c01ba4` (both *GitHub-verifiable*). No R2, broker, Vercel, timeout or expiry change. *Rollout (accepted operator-measured):* Phases 1A–1E complete. The initial Phase 1B and the first Phase 1C attempt were rolled back — the latter on an acceptance-harness false negative, not a Product defect (§2a). *Production 2026-09-17 → 2026-09-18:* source `2e6c0cf9…`; image `sha256:a3b062a24799932e31ec18afa7af913ce380c871e47267ee59d3feb3ac59fed0` as `videofetch-worker:latest`, retained as `videofetch-worker:rc-2e6c0cf97a50-a3b062a24799` (superseded as `latest` on 2026-09-18 by the unknown-audio image `d6aa8b40…`, which keeps the same 4 GiB limit and workspace; `a3b062a2…` then became the immediate rollback, and has been a deeper rollback since, §9); limit 4 GiB (4,294,967,296 bytes) with `MAX_FILE_SIZE` absent; 10 GiB disk-backed ext4 workspace; Lima primary disk 32 GiB. Retained rollback image: `sha256:d3b951d5…` as `videofetch-worker:rc-6ce4ce2b9146-d3b951d51896` (now the deeper rollback, §9). Phase-1E evidence digest `aca50a8e0bb3ddb44d2348109d344fb5fa377d32184fe28327558d6e747f547d` (operator-held). Vercel was not redeployed and did not need to be (§11h). |
| `YTDLP-BYTE-LIMIT-FIXTURE-4GIB-DRIFT-001` | **CLOSED — ACCEPTANCE-HARNESS DRIFT CORRECTED** | The historical Phase-10D unknown-length byte-limit fixture had remained capped at **528 MiB** after the Product default moved from 500 MiB to 4 GiB (4,294,967,296 bytes; `MAX-FILE-SIZE-4GIB-IMPLEMENTATION-001`), so it could no longer cross the current threshold and a known-insufficient live case would only discover that after driving a real job. **PR #75**, implementation commit `1455c1360ba223ffed4c5b986c9d2b34fdc61ff0`, merged as `a0c4e09982371320af1354bf4063d9db528fae12` on 2026-09-20 (*GitHub-verifiable*), corrects the acceptance fixture/harness **without changing Production code** — no `src/**` file differs, and the Product keeps its 4 GiB default, 150 ms actual-byte poll and 600 s absolute acquisition timeout. The controlled fixture now has a **4.25 GiB** ceiling (4,563,402,752 bytes) composed as `BYTE_LIMIT_REFERENCE_MAX_BYTES` (4 GiB) + `BYTE_LIMIT_HEADROOM_BYTES` (256 MiB of bounded *practical* headroom), streamed incrementally from one reused 64 KiB block under backpressure — a ceiling, never a proportional allocation, and no automated test transfers a 4.25 GiB body. `VIDEOFETCH_ACCEPT_BYTELIMIT_MAX_BYTES`, taken from the fixture manifest's `byteLimitMaxBytes`, is parsed fail-closed and compared **before the controlled analysis request and before job creation** against the effective limit measured from the deployed Worker; `fixtureMaxBytes` must be **strictly greater**, and the deployed measurement — not the repository's 4 GiB reference constant — remains authoritative. That preflight is only a **capability gate**: correlated actual-transfer evidence must still show `actualMediaRequestObserved`, `mediaRequestCount === 1`, an absent `Content-Length`, `bytesServed > effectiveMaxFileSizeBytes` and canonical `TOO_LARGE` with no processing or upload, so an overstated advertised ceiling cannot manufacture acceptance. Local deterministic validation on the accepted head reported `ytdlp-fixture.test.mjs` 48/48 and `ytdlp-acceptance.test.mjs` 424/424, with the directly affected acceptance suites also clean (*executor-local evidence, not GitHub CI* — PR #75 carried 0 commit statuses and 0 workflow runs). **No live 4 GiB threshold acceptance was performed.** Historical Phase-10D 500 MiB evidence (`PHASE-10D-YTDLP-PRODUCTION-STAGED-DEPLOYMENT-AND-LIVE-ACCEPTANCE-001`) remains valid for the deployment it measured and is **not** retroactively restated as 4 GiB evidence. The acceptance-harness drift is closed; future current-limit acceptance can now exercise the corrected fixture. *Later (2026-09-27):* that live acceptance was performed with this fixture — `YTDLP-CURRENT-LIMIT-4GIB-LIVE-ACCEPTANCE-001-RERUN` (below). The sentences above stay as the PR #75 record. See `deploy/acceptance/ytdlp-generic/README.md` and `deploy/acceptance/ytdlp-generic/fixtures/README.md`. |
| `GENERIC-UNKNOWN-AUDIO-VIDEO-PRESET-IMPLEMENTATION-001` | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED** | Progressive HTTP(S) generic sources with established video and UNKNOWN audio (the X/Twitter shape found by `X-TWITTER-FORMAT-COMPATIBILITY-DIAGNOSTIC-001`) may back ordinary video presets as a whole-result fallback: only when no proven video fulfilment exists, with `hasAudio: false` / `audioCodec: null`, as `keep-original`. Audio/MP3 stay proven-only, split semantics and the selector are unchanged, HLS stays excluded, explicit absent-audio single sources stay out of scope, and the public contract and direct strategy are unchanged. *Source:* PR #61, merge `8b59cdffbfe506ff51705b8659cfeb99df82494b`, tree `e0ba8a60…` (*GitHub-verifiable*). *Candidate:* `sha256:d6aa8b404d01…`, accepted 2026-09-17 (acceptance `3a18b252…`, release decision `961649ec…`). *Deployment:* promoted to Production on 2026-09-18 by `GENERIC-UNKNOWN-AUDIO-VIDEO-PRESET-PRODUCTION-PROMOTION-001` and accepted end to end on the original X/Twitter failure case, in the browser too; no Vercel redeploy was required and none was made (*accepted operator-measured*). Recorded here on 2026-09-17 as "IMPLEMENTED IN SOURCE — NOT DEPLOYED"; that state is now history. See §11d and §11h. |
| `GENERIC-UNKNOWN-AUDIO-VIDEO-PRESET-PRODUCTION-PROMOTION-001` | **COMPLETE / PRODUCTION ACCEPTED** | 2026-09-18: `videofetch-worker:latest` retagged from the immutable candidate id `d6aa8b404d01…` (prior Production `a3b062a24799…`); only `videofetch-worker.service` restarted, measured health downtime ≈ 2.928 s; every boundary and health check passed; the stability window passed; no rollback. On the original X/Twitter post the old image returned 0 presets and the new one `preset:best` / `preset:360` / `preset:240`, and one real job reached `ready` (774,763 bytes). Evidence `0d7a8251…` (*accepted operator-measured*). See §11h. |
| `GENERIC-SOURCE-RENDITION-INVENTORY-001` | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED** | Phase P1 of the full-quality coverage program. Generic analysis adds an optional, strict `VideoMetadata.sourceQuality`: the tallest height observed in that run, the tallest height behind an advertised video preset, observed renditions that are withheld (grouped by a closed 11-reason vocabulary), and two protection flags. It is informational only, and no selection, plan, selector or acquisition reads it. HLS and segmented DASH appear in it but remain non-executable (as of P1; since HLS-7 in source, and in Production since HLS-10 on 2026-09-26, an admitted clear-HLS v1 rendition can independently back a preset; see §4j). *Source:* PR #63, merge `593f47dfffe79f166d40af6575c6130668e56af0`, tree `758ff83ff9d1505b71f24d20b6f2ac71bf240dca` (*GitHub-verifiable*). *Rollout (accepted operator-measured):* Vercel first, because the strict schema rejects an unknown field. Vercel `dpl_AFFCLwLiWWfQt6zVbkg8gGC9ZtzU` was deployed from `593f47df…` and accepted with the then-live Worker `d6aa8b40…` (evidence `71330e0850ee5172397875e4dc8b32177e040e51a8175dbec276f563f7203b52`). Candidate `sha256:5925515f…` was accepted (evidence `cbce939fb4dc8c5fc2082692eee4c81bc01afc2cb084c3a59c82d9f1bc442a8b`). The Worker was then promoted (next row). The contract is in `docs/architecture/worker-api-contract.md`. See §11h. |
| `GENERIC-SOURCE-RENDITION-INVENTORY-001-PRODUCTION-PROMOTION` / `…-RETRY-001` | **FIRST ATTEMPT ROLLED BACK; RETRY COMPLETE / PRODUCTION ACCEPTED** | *First attempt, 2026-09-18 20:30Z — ROLLED_BACK.* Its only failing gate compared Docker's `HostConfig.Binds` as an ordered list, and Docker records those binds in a nondeterministic order: a false negative, not a Product defect. It rolled back automatically to `d6aa8b40…`. No public analyze or job ran, so it proved nothing about `sourceQuality` (evidence `2a95f80619b800e9652999c31575856c9733abd47d579ad8e871bd0626ce804e`). That record stands unchanged. *Retry, 2026-09-18 21:00Z — SUCCESS.* It used an order-insensitive posture comparison. `latest` was retagged to `5925515f…` and only `videofetch-worker.service` restarted, with ≈ 1.896 s of health downtime. Live `sourceQuality` returned through Vercel, and one `preset:best` job reached `ready`, byte-identical to the pre-P1 deliveries. No rollback was needed (evidence `f143de781e4a28e004af4f12479d6fd82c6e633b4a2d9eb112e111b1db13ba2d`). See §11h. |
| `SOURCE-VS-DOWNLOADABLE-QUALITY-UI-001` | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED** | Phase P2. The browser uses `sourceQuality` to tell apart the quality it OBSERVED from the quality it can DOWNLOAD. `preset:best` is displayed as "Best downloadable — <rung>" (its id, `formatId` and job payload are unchanged). A higher observed quality is reported only when it is strictly taller. Withheld reasons get application-owned copy. A missing resolution is explained honestly. Advanced is disabled when there is no raw format list (generic analysis sends `formats: []`). No unsupported quality ever becomes selectable. Browser-only: no Worker, preset, selector, payload or acquisition change. *Source:* PR #64, merge `02b3f15f4e4838a64b4ec64c9dd9036145d88478`, tree `44abfe6e…` (*GitHub-verifiable*). *Deployment:* Vercel `dpl_BcefWQBrtw7bJuubiQrTr9h38cvq` on 2026-09-19, accepted in Production; the Worker did not change (see the deployment row below). Recorded here on 2026-09-19 as "IMPLEMENTED IN SOURCE / NOT DEPLOYED"; that state is now history. See §11h. |
| `X-TWITTER-PROGRESSIVE-VS-PLAYER-QUALITY-DIAGNOSTIC-001` | **COMPLETE — interim conclusion SUPERSEDED** | 2026-09-18, anonymous (no-cookie) comparison of the accepted file of the original post with X's public HLS ladder. Its classification `PLAYER_RENDERING_DIFFERENCE` was an interim reading bounded to the anonymous ladder and is **not** the final conclusion: the authenticated-browser diagnostic below closes that post as **NO PLAYBACK DEFECT FOUND**. Evidence `d7e18480…` (*accepted operator-measured*). See §11h. |
| `X-TWITTER-AUTHENTICATED-BROWSER-STREAM-DIAGNOSTIC-001` | **COMPLETE — NO PRODUCT DEFECT FOUND** | Original post, a real logged-in browser session: the same 2-variant ladder as anonymous, active top rendition 848×384, exactly 30 fps presented with 0 dropped or corrupted frames, no 60 fps rendition, and the accepted VideoFetch file presented identically in the same browser. Final closure for that post: **NO PLAYBACK DEFECT FOUND**. Evidence `a6b9d22d…` (*accepted operator-measured*). See §11h. |
| `X-TWITTER-JONATHAN-TIMING-RENDITION-DIAGNOSTIC-001` | **COMPLETE — SOURCE_ALREADY_IRREGULAR / NO PRODUCT DEFECT** | A second, separately authorized X/Twitter post whose download plays unevenly. The exact progressive 1560×720 source VideoFetch selects is byte-identical to the downloaded file, and every observed X rendition carries the same irregular frame timing: no VideoFetch timing alteration and no inferior observed rendition selected. Logged-in-only renditions were **not** directly observed for this source, because X refused the temporary-browser login. Evidence `a1c8050b…` (*accepted operator-measured*). See §11h. |
| `NODE22-GENERIC-EXECUTION-TEST-LIVENESS-001` | **CLOSED — TEST-HARNESS COMPATIBILITY CORRECTED** | The debt was re-measured on current source under the image's Node **v22.23.2** (`linux/arm64`, `node:22-bookworm-slim`) and was confirmed real rather than stale, but broader than this ledger originally recorded. Three Promise-backed monitored-acquisition test files could let Node 22 drain the event loop before the Production byte monitor's deliberately `unref()`'d polling timer fired: `src/worker/execution/generic-execution.server.test.ts` (7/20 whole-file runs clean before the fix), `src/worker/execution/ytdlp-download.server.test.ts` (0/10) and `src/worker/execution/ytdlp-split-download.server.test.ts` (0/10). The characteristic result was `cancelledByParent` / "Promise resolution is still pending but the event loop has already resolved". The cause was test-harness liveness, not Product acquisition semantics: in Production the real yt-dlp child keeps the event loop alive, whereas the fake Promise-based runners do not; injecting a ref'd handle without changing Product code made the failure disappear. **PR #73**, implementation commit `22a515e49e8348794c0aec9d48c278d1ffb9eeb1`, merged as `29d7bc2ee9e41686d346bd88e76f613985474239` (*GitHub-verifiable*), adds a bounded 30-second ref'd hold only to those three `*.test.ts` files. No Production module, monitor liveness gate, barrier, ordering assertion or timeout policy changed. On the accepted head under Node 22 the late-byte-monitor case passed 20/20 isolated runs, `generic-execution` passed 20/20 whole-file runs, `ytdlp-download` 10/10 and `ytdlp-split-download` 10/10; the full source-suite comparison improved from 3202 pass / 106 cancelled / 2 fail to 3298 pass / 10 cancelled / 2 fail, with the residual failures and cancellations unchanged from base and outside this debt (*executor-local evidence, not GitHub CI*). `tsc --noEmit` was clean and focused ESLint reported no findings. The implementation debt is closed; Production `runMonitoredAcquisition()` was not changed. |
| `SOURCE-VS-DOWNLOADABLE-QUALITY-UI-001-VERCEL-PRODUCTION-DEPLOYMENT` | **COMPLETE / PRODUCTION ACCEPTED** | 2026-09-19: exactly one Vercel Production deployment, `dpl_BcefWQBrtw7bJuubiQrTr9h38cvq`, from a pristine detached worktree of `main` `02b3f15f…` (tree `44abfe6e…`), with no env, project or domain change. On the authorized X/Twitter case (`authorized-original-x-case`) the live browser showed "Best downloadable — 360p", no higher-quality notice (observed 384 = deliverable 384) and Advanced unavailable (`formats: []`), and it submitted `preset:best`. One job reached `ready`, and the file route's `303` delivered 774,763 bytes, byte-identical to the P1 acceptance. The higher-quality notice and the unknown-resolution state were verified deterministically on the deployed source, not on a live third-party source. No rollback was required, and the Worker did not change. Evidence `7fce201ed8fa4ba844b2730ec2fe7dc04ae97def0168d627134e684a9471e5f1` (*accepted operator-measured*). See §11h. |
| `SOURCE-FILESIZE-ESTIMATE-DRIFT-001` | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED** (2026-09-27) | *Motivation (historical):* upstream bitrate-derived approximate sizes can materially overestimate the bytes actually delivered. At the P2 acceptance (*accepted operator-measured*), for the authorized X/Twitter case, the browser's estimated size was about 5.9 MB (preset `fileSize` 6,226,064 bytes) while the delivered object was 774,763 bytes (≈ 757 KiB). When the extractor declared no `filesize`, the Worker reported its `filesize_approx`. For this source that approximation derives from upstream nominal bitrate metadata, not from the real bitrate (*accepted operator-measured*, 2026-09-18 X/Twitter diagnostics). It was never a P2 defect, since P2 only displays the size the Worker reports, and never a byte-limit defect, since enforcement reads actual bytes, not metadata. *Design (approved; `SOURCE-FILESIZE-ESTIMATE-DRIFT-001-DESIGN-001`):* minimal suppression. Richer provenance was rejected: the pinned runtime's `-J` output does not record whether `filesize_approx` was extractor-supplied or yt-dlp's own `duration × tbr` product, so "bitrate-derived" cannot be proven. *Source (GitHub-verifiable):* PR #88, branch `fix/source-filesize-estimate-drift-001` from `main` `b4eefb65…`. Implementation commit `8aedf62d38c65eb0d5dd2617849d755bff67c269`, final reviewed head `e84db9810dd5f6a18423d6df80dc07bc782ccc64`. Regular two-parent merge `f9a8109bb1302076b5b415b572c0ab288467250a`, tree `846707b20ff39cd93f4e258cc7c76a01818f880d`, with parents `b4eefb656f6f289874a0bc0af9f9e8f8378a4791` and `e84db981…`; the head and the merge have identical trees. Generic analysis keeps two sizes. The private POLICY size (`limitSize`: positive `filesize`, else positive `filesize_approx`) still drives per-format and split-pair size-limit admission, clear-HLS admission, within-rung ranking and `size_limit_exceeded`, so all of those are behaviourally unchanged. The published and selection size (`fileSize`) is declared-only: a positive `filesize`, else `null`. It is used for public preset `fileSize` and private selection `fileSize`, so an approximation never becomes a download-progress `totalBytes` either. A split pair publishes a size only when both members declare one. There is no public contract field, no control-plane change and no Vercel/Worker ordering requirement. The actual-byte enforcement code is untouched. *Release candidate (accepted operator-measured, 2026-09-27):* `sha256:0a6e66b0eb1f356892c149f41b548922a0dfd553b6a525f35924be4ad95f81f5`, built from exact `f9a8109b…` by the committed SPLIT-07 driver and retained as `videofetch-worker:rc-f9a8109bb130-0a6e66b0eb1f`. Parent `split07-release-image-candidate-03` PASS 47/47, with all 46 mandatory checks present exactly once (record `1d45f9bd2101220bcb3a536caa8e9b2947a75438aaa9696be90383cd497dd653`); mp4 141/141, webm 141/141, clear-HLS 146/146. The filesize suites passed 370/370 inside the image, and the runtime/package inventory is byte-identical to `sha256:e5b1144c…`. *Public-X discriminator (accepted operator-measured, 2026-09-27; isolated shadow, no Production mutation):* on `https://x.com/J_Nimrodi/status/2100684463789297665/video/1`, the old image published best/720/360/240 = 72,050,624 / 72,050,624 / 27,548,768 / 8,476,544. Each of those sizes was a positive `filesize_approx` with no positive declared `filesize`. The candidate published `null` for all four, public and private, with identical non-size output and the same selected rendition. *Production (accepted operator-measured, 2026-09-27):* the qualified image was promoted at 14:02:55.237Z and only `videofetch-worker.service` was restarted. Live results: (1) through the unchanged control plane, the complete pre/post analysis diff of that X post was exactly the four preset `fileSize` values, each becoming `null`; (2) the declared-size control `YE7VzlLtp-4` still published `preset:144` `fileSize` 13,409,066; (3) one X job observed `totalBytes: null` in all eight `downloading` samples and reached `ready` with a durable `fileSize` of 38,257,789, exactly the bytes delivered through the 303 → signed R2 GET. The immediate Worker rollback at that promotion was `sha256:e5b1144c…`, and it was not needed. *Since:* later on 2026-09-27 the ownership-hardening image `sha256:fd7cdbc9…` superseded `0a6e66b0…` (`GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001`, below), the direct-filesize image `sha256:629ec04b…` superseded that (`DIRECT-PRESET-FILESIZE-PROVENANCE-001`, below), on 2026-09-28 the size-integer image `sha256:6ececc01…` superseded that (`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001`, below), on 2026-09-30 the coordinated-rollout image `sha256:db11b5ba…` superseded that, on 2026-10-01 the HLS-v2 image `sha256:99ddf3d8…`, on 2026-10-02 the split-timestamp image `sha256:2efb85da…`, and on 2026-10-03 the separate-audio image `sha256:262f5633…` (all below). All seven keep these semantics; the last five apply them only to size fields that are positive integers. `0a6e66b0…` is now a deeper Worker rollback, behind `2efb85da…`, `99ddf3d8…`, `db11b5ba…`, `6ececc01…`, `629ec04b…` and `fd7cdbc9…`. A first promotion attempt (`…-PRODUCTION-PROMOTION-ACCEPTANCE-001`) stopped at its pre-promotion discriminator gate before any mutation, because the supplied X source was not the historical case; the promotion then ran as `…-PRODUCTION-PROMOTION-LIVE-ACCEPTANCE-RETRY-002` with the qualified public discriminator. Full record: §11h. |
| Clear-HLS v1 — HLS-1 … HLS-10 | **CLOSED / PASS / PRODUCTION ACCEPTED** | *Source (GitHub-verifiable):* HLS-7 (PR #77, `ff9d5c66…`) source-activated a narrow clear-HLS path. The rendition must be public, single-item, non-live and use exactly `m3u8_native`, with a clear VOD media playlist of MPEG-TS segments and video with proven audio. yt-dlp discovers it during metadata analysis only. VideoFetch owns the HLS-2 preflight and HLS-3 fragment acquisition, and the Worker performs the HLS-4 TS → MP4 stream copy only after `beginProcessing()`. yt-dlp's download allowlist is unchanged (`http`, `https`). HLS-8 (PR #78) and HLS-9A (PR #79, SPLIT-07 `-03`) merged the acceptance tooling at `f0b47bd5…`. *Candidate (accepted operator-measured):* HLS-9B qualified and retained `videofetch-worker:rc-f0b47bd567dd-e5b1144c0a7c` → `sha256:e5b1144c…` (parent `-03` PASS 47/47; mp4 and webm 141/141; clear-HLS 146/146). HLS-8 `-02` is accepted and `-01` is historical and not accepted. *Production (accepted operator-measured):* HLS-10 promoted that exact image on 2026-09-26 and accepted it on a real public HLS source; `videofetch-worker:latest` was then `sha256:e5b1144c…`, with the immediate Worker rollback `sha256:5925515f…`. On 2026-09-27, `latest` became `sha256:0a6e66b0…` (`SOURCE-FILESIZE-ESTIMATE-DRIFT-001`, §11h), then `sha256:fd7cdbc9…` (`GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001`, §11h), then `sha256:629ec04b…` (`DIRECT-PRESET-FILESIZE-PROVENANCE-001`, §11h), on 2026-09-28 `sha256:6ececc01…` (`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001`, §11h), on 2026-09-30 `sha256:db11b5ba…` (`PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001`, §11h), on 2026-10-01 `sha256:99ddf3d8…` (`HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002`, §4m), on 2026-10-02 `sha256:2efb85da…` (`SPLIT-MERGE-TIMESTAMP-PRODUCTION-PROMOTION-REACCEPTANCE-001`, §4n), and on 2026-10-03 `sha256:262f5633…` (`HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001`, §4o). The first five of those images contain the same clear-HLS runtime source, and all eight release qualifications passed the clear-HLS child as a mandatory gate; the HLS-v2 image keeps this MPEG-TS path, adds the clear-HLS v2 fMP4 family beside it, and in Production re-delivered the HLS-10 output byte for byte; the split-timestamp image leaves `src/worker/hls` unchanged; the separate-audio image keeps this path, adds the separate-audio family beside it, and in Production re-delivered the HLS-10 output byte for byte again. `sha256:2efb85da…` is now the immediate Worker rollback; `sha256:99ddf3d8…`, `sha256:db11b5ba…`, `sha256:6ececc01…`, `sha256:629ec04b…`, `sha256:fd7cdbc9…`, `sha256:0a6e66b0…` and `sha256:e5b1144c…` are deeper ones. Full record: §4j. |
| `HLS-PRE-HLS10-RETAINED-CANDIDATE-PACKAGE-DRIFT-AUDIT-001` | **COMPLETE — VERSION-ONLY DRIFT; accepted as non-blocking for HLS promotion preparation** | A read-only comparison of the retained candidate `sha256:e5b1144c…` with Production `sha256:5925515f…`; neither image was executed (*accepted operator-measured*). Both images have 300 installed packages: 298 are identical and 2 changed, with 0 Production-only and 0 candidate-only. The changes are `libssl3` and `openssl`, each `3.0.20-1~deb12u2` → `3.0.22-1~deb12u1`; both are upgrades under `dpkg --compare-versions`, with no downgrade. The CA bundle, `ffmpeg`, `ffprobe`, `python3.11`, Node and yt-dlp are byte-identical. Evidence `/var/tmp/hls09b/package-drift-audit.txt`, SHA-256 `138b7208…` (operator-held). The disposition was not Production acceptance; HLS-10's real-network acceptance was a separate step, and it has since passed (2026-09-26). See §4j. |
| `CLOUDFLARE-ACCESS-WORKER-CREDENTIAL-ABSENCE-VERIFICATION-001` | **CLOSED — runtime absence verified (PASS)** | A dedicated measurement on 2026-09-26 of the live Production Worker, not of the retained HLS candidate. It used the committed names-only observer `makeSystemObservers().environmentNames()` against `videofetch-worker`, from `main` `77732cfe…`. `CLOUDFLARE_ACCESS_CLIENT_ID`, `CLOUDFLARE_ACCESS_CLIENT_SECRET` and `VIDEOFETCH_ACCESS_SECRET` are absent, and so are their case-insensitive variants. The expected control names `WORKER_CONTROL_KEY_ID`, `WORKER_CONTROL_SECRET` and `R2_BROKER_SOCKET_PATH` are present. One stable runtime epoch covered the measurement: image `sha256:5925515f…`, container `cd6e46d0…`, 0 restarts. No secret value, value hash or value length was fetched. Evidence: SHA-256 `702d6a350a08f263a19ac6aa3445ee7a8cd0fe2238fe0d7c213baac6a17f8971` (operator-held). *Accepted operator-measured runtime evidence, not CI.* No HLS step closed it. It was a pre-promotion prerequisite, so HLS-10 had to repeat the check after promotion. HLS-10 did, immediately after the promotion and at the end, on the promoted Worker epoch, and it passed (§4j). The §10 checklist item is closed. See §4j. |
| `HLS-10-PRODUCTION-PROMOTION-REAL-SOURCE-ACCEPTANCE-001` (executed as `…-RETRY-001`) | **CLOSED / PASS / PRODUCTION ACCEPTED** | 2026-09-26: the qualified HLS-9B image `sha256:e5b1144c…` (source `f0b47bd5…`, not rebuilt; `main` `1524cdc4…` was docs-only ahead, with no runtime-code drift) was retagged by immutable id as `videofetch-worker:latest` at 16:05:26.998Z, and only `videofetch-worker.service` was restarted. Candidate epoch: container `0bfaf6810dc2…`, StartedAt 16:05:27.747Z, NRestarts 0, stable to the end. The post-promotion names-only credential-custody check passed twice on that epoch. The direct regression passed (2,848,208 bytes, equal to the job size and the expected digest). On an operator-approved public HLS test master, the previous image advertised 0 presets (5 HLS renditions withheld, `unsupported_protocol`), and the promoted image advertised `preset:best` plus five named rungs; `preset:144` went through all six durable states, directly observed, with 0 yt-dlp, `ffmpeg` or `ffprobe` processes across 35 downloading samples. A `303` presigned R2 GET delivered 20,049,865 bytes, equal to the Product `fileSize` (SHA-256 `91cd6fc0…`, `video/mp4` from the object's `Content-Type`), and an offline ffprobe found one H.264 and one AAC stream, 634.634 s. No rollback; no Vercel, Cloudflare, R2, systemd or `worker.env` change; the VM ended Stopped. Evidence `/var/tmp/hls10/hls10-production-acceptance.txt`, SHA-256 `83b0e2374eb29effe54190bdbb55890e9252f8583c2334e9ca6d7e648b1dcf2e` (*accepted operator-measured*, not CI). A first attempt stopped before starting the VM and changed nothing. See §4j. |
| `genericPresetOwner()` / `id in map` | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED** (2026-09-27) | `GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001`. *Before:* `genericPresetOwner()` (`src/worker/execution/format-plan.ts`, since HLS-7) decided which private selection map claims a requested preset with `id in map`, and `in` walks the prototype chain. An inherited progressive entry alone therefore counted as an executable owner, and `deriveGenericExecutionPlan()` indexes the map, so that entry could be consumed. An inherited entry in either map also counted toward the both-maps ambiguity refusal. *Now:* only an OWN property claims, tested with `Object.hasOwn()`. An inherited entry in either map can no longer establish ownership or create ambiguity. *Unchanged:* both own maps still fail closed as `FORMAT_UNAVAILABLE`, and so does neither. The preset must still be advertised with `id === formatId`, and its public facts must still match the owning family. There is still no fallback or precedence between families. Own-accessor detection still invokes no getter, and ownership still validates no value, because each family's derivation does that. Analyzer-produced maps were already ordinary own-property maps, so ordinary Product output behaves identically. This is defense in depth against malformed or future input, not a fix for an observed Production exploit. No schema, durable-state, Vercel or package change. *Source (GitHub-verifiable):* PR #90, implementation commit `d0f05e60664479bd6c96b6f2be849134bb54c538`, review-correction commit `ac165150c6315a4bedb0ddd21670993e7ebec4e7` (the HLS acceptance record's ownership note became a scope disclaimer). Regular two-parent merge `8f087639e7e23fda07c3bda39c4398d6b0dfb561`, tree `42e7550c882e56f045f62d795d0ce856eb428467`, parents `8bee8616a04f04c354ac2b722bfa772e02d61e6f` and `ac165150…`; the approved head and the merge have identical trees. *Release candidate (accepted operator-measured):* `sha256:fd7cdbc9434a3193a797a92b3e669ad00526b79224e382662551903e1d3cf9bf`, retained as `videofetch-worker:rc-8f087639e7e2-fd7cdbc9434a`; SPLIT-07 `-03` PASS 47/47 (mp4 141/141, webm 141/141, clear-HLS 146/146); ownership and planning suites 317/317 and a direct ownership probe 21/21 inside the exact image, which is the behavioural proof of the malformed-map hardening; runtime/package inventory byte-identical to `sha256:0a6e66b0…`. *Production (accepted operator-measured), three transactions:* (1) the first promotion task was ROLLED BACK by its YouTube full-equality gate, which the old image later reproduced and which was therefore adjudicated a false negative; (2) the retry's first transaction was rolled back by its 75-minute dead-man safety timeout while the operator session was idle — a safety rollback with no candidate verdict; (3) the retry's second transaction promoted the image at 18:43:29.674Z and was accepted at 18:56:03Z. Every rollback was verified. Accepted live results: X analysis unchanged PRE → POST, the declared-size YouTube control PASS, one X job's durable `fileSize` 38,257,789 equal to its delivered bytes, 5-minute stability PASS. The immediate Worker rollback at that promotion was `sha256:0a6e66b0…`. *Since:* at 21:12:15Z the same day the direct-filesize image `sha256:629ec04b…` superseded `fd7cdbc9…` (`DIRECT-PRESET-FILESIZE-PROVENANCE-001`, below), on 2026-09-28 the size-integer image `sha256:6ececc01…` superseded that (`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001`, below), on 2026-09-30 the coordinated-rollout image `sha256:db11b5ba…` superseded that, on 2026-10-01 the HLS-v2 image `sha256:99ddf3d8…`, on 2026-10-02 the split-timestamp image `sha256:2efb85da…`, and on 2026-10-03 the separate-audio image `sha256:262f5633…` (all below). All six keep own-property ownership; `fd7cdbc9…` is now a deeper Worker rollback, behind `2efb85da…`, `99ddf3d8…`, `db11b5ba…`, `6ececc01…` and `629ec04b…`. Evidence task summaries `b1e7b888…` (candidate), `61616e17…` (first task), `057413e1…` (retry). Full record: §11h. |
| `WORKER-EXTERNAL-LIVENESS-TLS-HEALTH-IMPLEMENTATION-001` | **IMPLEMENTED IN SOURCE (PR #83). Live gates: TLS — CLOSED / PASS / PRODUCTION ACCEPTED; external liveness — CLOSED / PASS / PRODUCTION ACCEPTED (after the static-account correction)** | Source foundation for the two §10 health items; the source alone closed **neither**. *(1) External liveness probe:* `deploy/bin/vf-worker-liveness-probe` + `vf-worker-health-request.mjs`, run by `videofetch-worker-liveness.service` on `videofetch-worker-liveness.timer`. It runs in the VM host namespace, outside `videofetch-media-netns` and the container (no `nsenter`, no `docker`), and probes only `http://127.0.0.1:<VIDEOFETCH_WORKER_PORT>/v1/healthz`. The authoritative port source is `media-egress.env`. In the original PR #83 shape, the probe's `DynamicUser` did not open the root-only `0700` `/etc/videofetch`; PID 1 read the file as root through `EnvironmentFile=` and passed only the value. PR #84 changed the runtime identity, not this configuration-delivery boundary: the current `videofetch-liveness` account likewise never opens `/etc/videofetch`, and PID 1 still delivers the port. The request runs on the pinned host Node the broker already requires, so no new host package is added. Every run emits exactly one `OUTCOME=` line. On-demand semantics: a stopped VM produces no ticks and `Persistent=false` forbids catch-up; an `inactive` Worker is `idle` with no request; a `failed` Worker is a failure, never idle. It is an observer only: read-only `systemctl` verbs, no activating dependency on the Worker, `StartLimitIntervalSec=0`, and **no restart action** — restart-on-unhealthy remains unimplemented (§8). *(2026-09-28: automatic restart-on-unhealthy was then reviewed and deliberately not selected — `WORKER-RESTART-ON-UNHEALTHY-DECISION-CLOSURE-001`, below.)* *(2) TLS `/v1/healthz` acceptance tooling:* `deploy/acceptance/worker-health/` — HTTPS only, exact path, ordinary certificate validation, no redirect, 200 + `{"status":"ok"}`, Access Service Auth pair from the environment both-or-neither, no Worker HMAC. The 4096-byte body limit is enforced while streaming. Evidence schema `worker-tls-healthz-02` records only measured facts (`-01` is retired; it never produced accepted evidence) and withholds the hostname and every credential value, in a new `0600` file that is never overwritten. **Not run against Production by this task.** *Validation:* executor-local deterministic tests only (`src/worker/runtime/worker-liveness-deployment-policy.test.ts`, `scripts/worker-tls-healthz-acceptance.test.mjs`) — not GitHub CI. *Unchanged:* `Dockerfile.worker` (still no `HEALTHCHECK`, no curl/wget), Worker capabilities, the media namespace, the safe-egress policy, every bind, every credential scope and all Cloudflare configuration. *Review correction (`…-REVIEW-CORRECTION-001`), still source only:* (a) port delivery through PID 1 `EnvironmentFile=`, because the first revision's DynamicUser could not traverse the root-only `/etc/videofetch`; (b) exactly one `OUTCOME=` on every exit; (c) evidence stage semantics; (d) the body cap enforced while streaming; (e) exclusive `0600` evidence creation. *Remaining gates, as first recorded:* installing and accepting the probe on the VM — including the DynamicUser `/opt/videofetch` traversal check and `systemd-analyze verify`, neither available to the executor — and a live TLS run, each under its own authorization. *Live outcome (2026-09-26, `…-LIVE-ACCEPTANCE-001`, next row):* the TLS run PASSED and closed the TLS §10 box. The probe's first deployment failed at the systemd state query under `DynamicUser=` and was rolled back, so the liveness box stayed open at that point. *Liveness closed later that day:* the static-account correction (`WORKER-LIVENESS-STATIC-USER-CORRECTION-001`, PR #84, below) was deployed and accepted by `WORKER-LIVENESS-STATIC-USER-LIVE-REACCEPTANCE-001` (below), which closed the liveness §10 box. This source-only task produced neither live result. |
| `WORKER-EXTERNAL-LIVENESS-TLS-HEALTH-LIVE-ACCEPTANCE-001` | **PARTIAL — TLS PASS / LIVENESS FAILED AND ROLLED BACK** | 2026-09-26, from `main` `394fe60c…`. The VM was initially Stopped and was returned to Stopped. *TLS:* PASS — schema `worker-tls-healthz-02`, HTTP `200`, healthy body matched, TLS verification enabled, no redirect, Access Service Auth used, no Worker HMAC — over public HTTPS → Cloudflare Access → named tunnel → VM loopback → Worker. Evidence `5745ece713e824585d9d21c67214b4c140d7a58e91aa4251a4323a4f0ae03f35`, *accepted operator-measured Production evidence, not CI*; it closes the TLS §10 box. *Liveness:* the PR #83 artefacts were installed byte-identically. The `DynamicUser` Node prerequisite (`v22.23.2`) and `systemd-analyze verify` passed, and the timer was enabled (`Persistent=no`, service `static`). The first timer-triggered probe returned exactly one `OUTCOME=state-unavailable`. On this VM (classic `dbus-daemon` 1.14.10) the `DynamicUser` identity could not complete the read-only systemd query; a static unprivileged identity could. No liveness stage was reached, the Worker was never stopped or restarted, and the deployment was fully rolled back. Evidence `867f6eca937e0fa004ce8e3ce5924ee07aa2d78b5444dd919b2cbdfb0c5448da`, *operator-measured failed-deployment evidence*: it proves the failure and the rollback, not acceptance. *What changed — three scopes, not one claim:* (a) **the liveness deployment actions** changed only the four task-owned VM artefacts and the timer's enablement and unit state; all of it was rolled back, and they did not touch the Worker image, the safe-egress policy, R2 or any Worker credential. (b) **The TLS acceptance harness** made one read-only HTTPS `GET /v1/healthz`. It mutated nothing in Cloudflare, Vercel or R2, rotated no credential and used no Worker HMAC material; the task's own automation made only read-only Vercel API calls (environment metadata, and one read of `WORKER_BASE_URL` by id). (c) **The provider state around the acceptance did change:** Vercel records a new Production deployment, `dpl_BJYRG7Vn2LCrhyU1qM2SmTHAJGWd`. It is `source: redeploy` of `dpl_BcefWQ…`, created 2026-09-26T20:10:31.374Z and READY at 20:11:07.464Z, which is after the credential-intake step began (19:38Z) and before the TLS run (20:14:25Z). It was made outside the task's automation (*provider-observed*, read-only, 2026-09-27). Whether the Cloudflare Access Service Auth credential changed in that window is not established by the recorded evidence and is not claimed either way. The TLS PASS accepts the ingress as it was when the run executed; Vercel is not on the path it measures. *Later the same day:* the liveness half was superseded by the accepted static-account deployment, `WORKER-LIVENESS-STATIC-USER-LIVE-REACCEPTANCE-001` (below). This row's liveness result stays FAILED AND ROLLED BACK as history. See §8, §10, §11h. |
| `WORKER-LIVENESS-STATIC-USER-CORRECTION-001` | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED** | Replaces `DynamicUser=yes` in `videofetch-worker-liveness.service` with the dedicated static system account `User=videofetch-liveness` / `Group=videofetch-liveness`. The account has its own group only (no `docker`, no `videofetch-broker`, no `SupplementaryGroups=`), `nologin`, no home, no sudo and no capability. `RemoveIPC=yes`, which `DynamicUser=` implied, is now explicit. Unchanged: every other hardening directive, PID 1's `EnvironmentFile=` port delivery, `/etc/videofetch` `0700 root:root`, the probe's logic and the timer. `deploy/README.md` step 6 now provisions the account idempotently before the unit is installed. Before the timer is enabled, it then checks, as that account, the pinned Node (`v22.23.2`) and the probe's exact read-only systemd query, followed by one on-demand run. The policy suite fails if `DynamicUser=` returns or the identity changes, and it pins that ordering in the docs. No repository test emulates the VM's D-Bus. *Validation:* executor-local only, not GitHub CI. PR #84, merged as `main` `db20d910…`, corrected the runtime identity in source; this task itself installed nothing. *Deployed:* `WORKER-LIVENESS-STATIC-USER-LIVE-REACCEPTANCE-001` (next row) installed the correction on the VM, and it passed live, which closed the liveness §10 box. |
| `WORKER-LIVENESS-STATIC-USER-LIVE-REACCEPTANCE-001` | **CLOSED / PASS / PRODUCTION ACCEPTED** | 2026-09-26, 21:25–21:41Z, from `main` `db20d910eafc743da3a86667c6c523e15b1836b5` (tree `3b870cb9…`), by `deploy/README.md` step 6a → 6d. The VM was initially Stopped and was returned to Stopped. The Production stack was healthy beforehand on Worker image `sha256:e5b1144c…`; no image was promoted. *Account:* `videofetch-liveness`, its own group only, no `docker`/broker membership, `/nonexistent` never created, `nologin`, password locked, no sudo, no capabilities; `/etc/videofetch` stays unreadable to it. *Artefacts:* all four byte-identical to merged source and root-owned; `systemd-analyze verify` produced no output. *Decisive gates, as the account:* Node `v22.23.2` and the exact systemd query (`LoadState=loaded`); zero `Transport endpoint is not connected`. *Behaviour:* Worker active → `OUTCOME=healthy` (`396d19a3…`). Only the Worker stopped → manual `OUTCOME=idle` (`49018116…`), then a naturally scheduled timer tick `OUTCOME=idle` (`1415ed85…`, 21:38:57Z). The Worker stayed inactive throughout, with no main PID, no container, no Docker start or pull, and no broker, network or safe-egress change. Worker restored through its normal start path on the same image → `OUTCOME=healthy` (`d5595ac0…`). The probe never restarted the Worker; the one deliberate stop and start changed its epoch, as intended. *Persistent result:* account, four artefacts and `videofetch-worker-liveness.timer` enabled (`Persistent=no`); service `static`. *Not changed:* `/etc/videofetch`, D-Bus/systemd policy, R2, Cloudflare, Vercel; TLS was not re-run. Evidence `5c3a0b3e91a47c174588dbefb49ec39c1d982cf94c9abe8d72e3d6378ecf1e83`, *accepted operator-measured Production evidence, not CI*. See §8, §10. |
| `YTDLP-CURRENT-LIMIT-4GIB-ACCEPTANCE-HARNESS-HARDENING-001` | **IMPLEMENTED IN SOURCE (PR #86, `main` `a541a103…`) — live follow-up CLOSED: see `YTDLP-CURRENT-LIMIT-4GIB-LIVE-ACCEPTANCE-001-RERUN`** | Two fail-closed corrections to the `byte-limit` acceptance case, found by the read-only `YTDLP-CURRENT-LIMIT-4GIB-LIVE-ACCEPTANCE-PREFLIGHT-001` (2026-09-26). They touch acceptance harness, tests and docs only. *Evidence endpoint:* `VIDEOFETCH_ACCEPT_BYTELIMIT_EVIDENCE_URL` is now a declared, pre-admitted case input: an absolute `https:` URL with no whitespace, control characters or userinfo. A missing or malformed value is refused as a usage error before the producer runs, so before analysis and before job creation, and the admitted value is carried rather than re-read. Previously the transfer probe read it from the environment only after a real job had run. *Poll timeout:* a `byte-limit` poll that does not observe a terminal status within the harness's observation window is now `BLOCKED / TIMEOUT` (`LIVE UNKNOWN-LENGTH BYTE-GUARD CASE NOT PROVEN`). No case record is sealed, and a post-deadline status read is never believed. Previously `timedOut` was ignored. *Unchanged:* no timeout, Product deadline, 150 ms byte watcher, 4 GiB limit or 4.25 GiB fixture ceiling changed; no `src/**` file, no fixture-server behaviour and no Production state changed. *Design finding, recorded rather than changed:* the harness window starts at job creation, while the Product's 600 s acquisition deadline starts at acquisition, so the harness window always closes first. A Product `TIMEOUT` at the full deadline is therefore reported as `BLOCKED / TIMEOUT`. *Claim scope:* a narrow run (Stage A plus `byte-limit`) may claim only `limit.actual-byte-guard = PASS` inside a Stage-A-authorized aggregate whose overall Stage-B verdict stays `BLOCKED`. *As recorded at merge (history):* no live current-limit acceptance had then occurred. The live run was also held back by image identity: the running Worker `sha256:e5b1144c…` (source `f0b47bd5…`) then carried only the `latest` and `rc-f0b47bd567dd-e5b1144c0a7c` tags, while the harness requires a `videofetch-worker:<7–40 hex>` tag (*operator-measured, read-only, 2026-09-26*). *Live follow-up — CLOSED (2026-09-27):* the tag prerequisite was satisfied by `YTDLP-CURRENT-LIMIT-4GIB-IMAGE-IDENTITY-COMPATIBILITY-ALIAS-001`. The live acceptance itself passed as `YTDLP-CURRENT-LIMIT-4GIB-LIVE-ACCEPTANCE-001-RERUN`, and both hardened behaviours held there: the evidence URL was admitted before submission, and the terminal outcome was observed inside the harness window. See the rows below and `deploy/acceptance/ytdlp-generic/README.md`. |
| `YTDLP-CURRENT-LIMIT-4GIB-IMAGE-IDENTITY-COMPATIBILITY-ALIAS-001` | **CLOSED / PREREQUISITE SATISFIED** | 2026-09-27, 00:13–00:23Z, from `main` `a541a103…`. *Mutation:* exactly one — `docker tag sha256:e5b1144c0a7c5ceab23442cd33a6d6619899c6babd5cdca251b72ef4363c375a videofetch-worker:f0b47bd567dd978374bfec1a01e6d9768c747160`, tagged from the immutable id with the full 40-hex source SHA and no abbreviated form. `videofetch-worker:latest`, `videofetch-worker:rc-f0b47bd567dd-e5b1144c0a7c` and the running Worker all resolved to that same image before and after. *Zero runtime effect:* Worker MainPID, container, StartedAt, InvocationID and NRestarts were unchanged. Docker events in the window showed only the tag, and a natural liveness tick afterwards was healthy. **The alias did NOT establish provenance.** The source→image relationship comes from the previously accepted HLS-9B/HLS-10 evidence (§4j). The alias only made that already-accepted identity consumable by the older Phase-10D observer convention, which resolves `videofetch-worker:<expected-sha>`, so a live run can pass `--expected-sha f0b47bd567dd978374bfec1a01e6d9768c747160`. The alias was later observed present after VM restarts (2026-09-27). The VM started Stopped and returned to Stopped. Evidence `10c03fdb2c8dffc821e1f55fea52819cad6c52421d16f3ec03c793be48990f59`, *accepted operator-measured Production evidence, not CI*. |
| `PRODUCTION-CONTROL-PLANE-WORKER-ACCESS-CUTOVER-001` | **CLOSED / CONNECTIVITY RESTORED / PRODUCTION ACCEPTED** | 2026-09-27, 07:07–07:21Z. *Finding:* the first live current-limit attempt (`YTDLP-CURRENT-LIMIT-4GIB-LIVE-ACCEPTANCE-001`, 05:21–05:38Z) stopped before any configuration change (summary `2b7b412c0c38438e3df40dc652496fe0ca2bfe45b2411f4ac7cd180f66a7598a`). The old Production deployment `dpl_BJYRG7…` answered `POST /api/access/login` with 200, but the Worker-backed `GET /api/diagnostics` and `GET /api/sites` returned 503 (`WORKER_UNAVAILABLE`). The Worker and the named tunnel themselves were healthy, and the tunnel counted zero requests. *Unmeasurable by design:* the old Vercel-held Access values are write-only (`sensitive`) and could not be retrieved, so their exact content was never measured (`PRODUCTION-CONTROL-PLANE-WORKER-ACCESS-RECONCILIATION-001`, evidence `e85ebb5c8ab507977a9369427049b18dd030a36f833a6ca4d30c9936e00e0512`, no mutation). *Repair:* an operator-held rotated Access pair was first proven directly over public TLS → Cloudflare Access → named tunnel → `/v1/healthz` (PASS, 200, tunnel +1). Then exactly `CLOUDFLARE_ACCESS_CLIENT_ID` and `CLOUDFLARE_ACCESS_CLIENT_SECRET` were replaced in place in Vercel: 2 of 11 keys, same ids and types. Both stayed shared by Preview and Production (target `[preview, production]`), and no Preview deployment was created. `dpl_BJYRG7…` was then redeployed to Production as `dpl_YrhkEQC4eMi2J46xFn7PUs7cpPE9` (`source: cli`, `meta.action: redeploy`), which carries both variable names. *Result:* login 200, diagnostics 200 (`runningJobs` 0, `queueDepth` 0), sites 200 (yt-dlp enabled), and named-tunnel traffic resumed. The old deployment reproducibly returned 503 with zero tunnel traffic. *Worker runtime unchanged:* same MainPID, container, image `e5b1144c…` and NRestarts 0 before and after; no Cloudflare mutation and no repository change. *Bounded conclusion:* the Access credential embedded in the previous Vercel Production deployment was not usable against the current Cloudflare Access configuration. Replacing only the Vercel Access pair with the directly proven pair restored control-plane → Worker connectivity. **Not claimed:** why the old credential became unusable, or that the 2026-09-26 rotation caused the outage. No credential value or hostname is recorded. Evidence `29008670f9a53285a0ae19ed3f4a677955e7b9a1278e35184423c369f11e0064` (amended with a read-only provider GET; the superseded first version is historical only), *accepted operator-measured Production evidence, not CI*. |
| `YTDLP-CURRENT-LIMIT-4GIB-LIVE-ACCEPTANCE-001-RERUN` | **CLOSED / PASS / PRODUCTION ACCEPTED** | 2026-09-27, 07:38–08:13Z; a full fresh rerun that reused nothing from the stopped first attempt. *Identities:* harness source `main` `a541a103280e2054118daafe380ee2f240f2459d`; Worker source `f0b47bd567dd978374bfec1a01e6d9768c747160`; image `sha256:e5b1144c0a7c5ceab23442cd33a6d6619899c6babd5cdca251b72ef4363c375a` (`--expected-sha f0b47bd5…` through the compatibility alias above); control plane `dpl_YrhkEQC4eMi2J46xFn7PUs7cpPE9`. `f0b47bd5…`→`a541a103…` changes no runtime input: only one added test under `src/`, with `Dockerfile.worker`, the package files, `src/shared` and the yt-dlp pin identical. The 4 GiB default, 600 s acquisition timeout and 150 ms byte watcher were unchanged. *Sequence:* (1) Control plane proven first: 200/200/200, `runningJobs` 0, `queueDepth` 0. (2) `YTDLP_ENABLED=true` → `false` in `worker.env`, exactly one line, and a Worker-only restart. (3) **Fresh Stage A: PASS 23 / FAIL 0 / BLOCKED 0 / NOT_EXERCISED 0**, sealed and authenticated. Its direct job reached `ready` and delivered byte-identical fixture output. (4) The exact accepted `worker.env` restored (SHA-256 `3583770c69e0ef7535077ab3d0eda82b1af836c68849dbfde0aa380f8ca459a1`), then a second Worker-only restart. Generic was re-enabled at 08:00:04Z, before the byte-limit case. (5) Exactly one `byte-limit` case, with no timeout or byte-limit override. *Byte-limit result (sealed):* extractor `yt-dlp`, declared length unknown, one media GET with no `Content-Length` (chunked). Measured deployed limit **4,294,967,296** (4 GiB, default). Fixture ceiling **4,563,402,752** (4.25 GiB, the admitted manifest value; the capacity preflight passed). **bytesServed 4,309,106,033**, which is 14,138,737 bytes (≈ 13.48 MiB) past the threshold. Outcome **`TOO_LARGE`**; trace `queued → analyzing → downloading → failed`. `beganProcessing` false, `uploaded` false, `workDirPresent` false. The terminal result was observed inside the hardened harness window. The record stores no `timedOut` field, but the hardened producer seals a record only after an explicit `timedOut === false` observation. The fixture's own request log independently saw exactly one media GET, 4,309,106,033 bytes served before peer close. *Narrow aggregate:* the only accepted case is `byte-limit`, **`limit.actual-byte-guard = PASS`**; PASS 3 / FAIL 0 / BLOCKED 29 / NOT_EXERCISED 1. The overall verdict is **`BLOCKED`, as expected**, because `success`, `cancellation`, `shutdown`, `safe-egress`, `direct-regression` and `kill-switch` were deliberately not rerun. This is **not** a Stage-B PASS and **not** a Phase-10D re-acceptance. The historical Phase-10D 500 MiB `byte-limit` record remains valid for the deployment it measured. *Audit note:* the first detached Stage-A launcher returned rc 126 because the VM's `/run` is mounted `noexec`. The acceptance process never began, so there was no login, no run key, no Product job and no record. Stage A was then launched through `bash`, and exactly one real Stage A ran. Generic stayed disabled longer than planned, until 08:00:04Z. *Final state:* `worker.env` `3583770c…`, generic enabled, diagnostics and sites 200, `runningJobs` 0, `queueDepth` 0, image and alias unchanged, egress verifier PASS, liveness healthy, no failed units. Fixture, Quick Tunnel and all secret and run material were removed. The Production tunnel config was unchanged and the named tunnel was not restarted. The VM started Stopped and returned to Stopped. The acceptance task made no Vercel, Cloudflare, DNS, R2 or repository change. *Evidence:* Stage A `7342aa2bd9666cfa15fce6cbc3b95a7e2749f77f4218dad5f2f990f9eb138c52`; byte-limit case `841ac3aefa230bc6c2d3880c4982faac6699d163a9dc512242828f4b70020445`; narrow aggregate `c2d27ce27efc261b8c6647a115edba7a74a1af6d423ef311dddefc9b77e882f8`; task summary `d9a3e1952e36f9153edacb01cef24055b66ceb01aaf717943a9063fbcff08d0f`. *Accepted operator-measured Production evidence, not CI.* |
| `DIRECT-PRESET-FILESIZE-PROVENANCE-001` | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED** (2026-09-27) | *Issue (reachable, user-facing):* Worker direct analysis reads the source's HEAD `Content-Length` into `direct-original.fileSize`, and the shared preset builder then copied that same number onto every direct preset except `preset:mp3`. That included presets the Worker's direct planner fulfils by TRANSFORMING the source, so the size shown before download described the wrong artifact. For example, a direct MP4 advertised its whole-video `Content-Length` for `preset:audio`, which the planner fulfils as `extract-m4a` and delivers as a new M4A. An MKV advertised its own size for `preset:best`, which the planner fulfils as `convert` to MP4. A transformed output has no known size until processing completes. *Rule:* a direct preset now carries the source size only when its plan is `keep-original`, meaning the job returns the original bytes: a video preset in the source's own container, or `preset:audio` for an audio-only source. A preset whose plan is `convert`, `extract-m4a` or `extract-mp3` publishes `null`. A source without a valid `Content-Length` publishes `null` everywhere, as before. Nothing is estimated from bitrate, container or duration. *Unchanged:* `direct-original` keeps the source's HEAD `Content-Length`, because it describes the source object itself. A `ready` job's durable `fileSize` is still the measured size of the delivered object. No byte-limit or security behaviour changed. Enforcement reads actual bytes, and no Worker or control-plane path reads a direct preset's `fileSize` for admission, progress or enforcement; the browser only displays it. HEAD probing, `Content-Length` parsing, direct acquisition, the byte ceiling, planner operations and containers, output measurement, generic yt-dlp analysis, clear HLS, the public schema (preset `fileSize` stays a nullable number) and the Vercel contract are all unchanged. There is no Vercel/Worker ordering requirement. *Source (GitHub-verifiable):* PR #92, implementation commit `bfc1959b65a9f7e615cb6d4018e288b0d6abae2b`, then `b437703ca50caff677e69ac3ce8d15823da7e31a` (this row recorded the PR number). Regular two-parent merge `083cbfcc14b98170385d1737c1a5f318e81a38f6`, tree `9c19beb0b4d073dba297ef730651af4503a5ae49`, parents `c5ec5b6632b56922a59f807ea05b847165e0a58e` and `b437703c…`; the approved head and the merge have identical trees. The rule is a Worker-only post-processing step, `withWorkerPresetSizes()`, in `probeDirectWorker()` (`src/services/extractors/direct.server.ts`), which is the only executable Worker change. It mirrors `deriveDirectExecutionPlan` without importing Worker execution code. The shared `_probeDirect()` and `buildPresets`, the application's own direct extractor and download path, and `format-plan.ts` are untouched. A structural regression in `src/worker/execution/direct-analysis.server.test.ts` derives the plan for every advertised preset across every accepted direct extension, and holds each size to it. *Validation (executor-local, not GitHub CI):* the new defect assertions fail on exact `c5ec5b66…` and pass on the branch head. *Release candidate (accepted operator-measured):* `sha256:629ec04baf36a2a2ef523f3e4408174242f345d811795d9e34ce169ec9051a80`, retained as `videofetch-worker:rc-083cbfcc14b9-629ec04baf36`; SPLIT-07 `-03` PASS 47/47 (mp4 141/141, webm 141/141, clear-HLS 146/146); no runtime/package drift against `sha256:fd7cdbc9…`. Inside the images, the old image gave a direct MP4's `preset:audio` 2048 and a converted MKV's `preset:best` 4096 where the candidate gives `null`, and over 168 scenarios and 260 presets exactly the 24 intended preset sizes changed, with 0 other differences. The first restrictive in-image test run failed 5 of 287 tests, identically on the Production image; with two missing test preconditions supplied, the candidate passed 287/287 — a test-environment precondition, not a candidate regression. *Production (accepted operator-measured):* promoted at 21:12:15.887Z; no rollback. On a controlled 48,497-byte direct MP4 fixture, `preset:audio` `fileSize` went from 48,497 (the defect, reproduced live) to `null`, the only analysis difference. A `preset:best` keep-original job delivered the fixture byte-identically, and a `preset:audio` job delivered a 42,277-byte M4A equal to its durable `fileSize`. 5-minute stability PASS. The immediate Worker rollback at that promotion was `sha256:fd7cdbc9…`, and it was not needed. *Since:* on 2026-09-28 the size-integer image `sha256:6ececc01…` superseded `629ec04b…` and keeps these direct semantics, on 2026-09-30 the coordinated-rollout image `sha256:db11b5ba…` superseded that, on 2026-10-01 the HLS-v2 image `sha256:99ddf3d8…`, on 2026-10-02 the split-timestamp image `sha256:2efb85da…`, and on 2026-10-03 the separate-audio image `sha256:262f5633…`; `629ec04b…` was the immediate Worker rollback until 2026-09-30 and is now a deeper one, behind `2efb85da…`, `99ddf3d8…`, `db11b5ba…` and `6ececc01…` (below). Evidence task summaries `fb5433e1…` (candidate), `79b83cda…` (Production). Full record: §11h. |
| `VERCEL-ROLLBACK-READINESS-AUDIT-001` | **COMPLETE — NOT ROLLBACK READY at the time; resolved by `VERCEL-KNOWN-GOOD-ROLLBACK-POINT-001`** | 2026-09-28, read-only: no mutation, no VM, no Production traffic. *Found:* the team is on the Hobby plan, whose Instant Rollback reaches only the immediately previous Production deployment — then the known-broken `dpl_BJYRG7…`. Every older retained deployment predated the 2026-09-27 Access replacement (provider environment metadata), and `vercel promote` does not apply to an already-promoted deployment. Retained deployments carry CLI-recorded `meta.gitCommitSha` / `gitCommitRef` values that match the chain-of-custody commits but are client-supplied, not Git attestation (§11h). Its retention reading ("keep 10") was corrected by the probe (next row). Report delivered to the Product Owner; not committed (*provider-observed*). |
| `VERCEL-HOBBY-ROLLBACK-MECHANICS-PROBE-001` | **COMPLETE — mechanics resolved; staged-slot retention UNRESOLVED** | 2026-09-28, on a disposable Vercel project in the same Hobby team: no VideoFetch code, no secret, plain sentinel variables, five builds, deleted afterwards (verified 404/410). *Measured:* a rollback to an older Production deployment is refused with HTTP 402 and to the immediately previous one accepted (201, no rebuild); the eligible predecessor follows Production-deployment ordering, not the last-serving deployment; existing deployments, rollback and promotion keep the creation-time environment while a redeploy takes the current one, including a later-added variable; `--prod --skip-domain` yields provider `readySubstate: STAGED` but moves the team-scoped automatic alias; promotion reuses the deployment id without rebuild and exits rollback state; only the three most recent Production deployments are exempt from expiration. The real project's values-free canonical safe state was byte-identical before and after (`29df6da2e5d8b3bc830095a9b052e88171cfbac4f8bce74c0bbbe2e0fd5b5e12`). *Boundary note:* a provider fetch helper used for protected probe URLs minted shareable links on probe deployments and revoked one pre-existing shareable link on an unrelated project in the same team (not VideoFetch); later tasks forbid that class of tool. Direct reads of non-current protected probe deployments were then not performed, and Deployment Protection was left unchanged. Evidence operator-held, `MANIFEST.sha256` `dc836e15d113820979ed6cf11f094e457761e79ac9fec2cafefd3af882e840a2` (*operator-measured*). See §9. |
| `VERCEL-KNOWN-GOOD-ROLLBACK-POINT-001` | **CLOSED / PASS / PRODUCTION ACCEPTED — 2026-09-28** | Exactly one Production mutation: `dpl_YrhkEQC4…` redeployed to Production as `dpl_8k6e59juv1Z3Srb9NSNBmmVGh5Nb` (created 13:25:25Z, aliased 13:25:55Z; `source: cli`, `meta.action: redeploy`, `meta.originalDeploymentId` `dpl_YrhkEQC4…`). Preflight: no project environment row changed after `dpl_YrhkEQC4…` was created; the Worker matched its state of record (`629ec04b…`, `worker.env` `3583770c…`). Baseline on `dpl_YrhkEQC4…`: run 3 fully clean (run 2 had one transient file-route 503 on the Vercel → Cloudflare edge leg that never reached the named tunnel; the same file returned 303 17 s later, and the Product Owner required one more full baseline). Uploaded source tree and the eight served client assets identical to `dpl_YrhkEQC4…`'s. Post-redeploy on `dpl_8k6e59…`: login/session 200, diagnostics 200 (`status: ok`), sites 200, named tunnel +2 / +5, controlled direct fixture analyzed, one `preset:best` job `ready`, file route 303, 48,497 delivered bytes equal to the fixture (`44827ff8…`); no runtime error. Provider `isRollbackCandidate`: `dpl_8k6e59…` and `dpl_YrhkEQC4…` true, `dpl_BJYRG7…` false. No rollback needed. VM Stopped → Running → Stopped; no environment, credential, Cloudflare, Worker, Git or source change. Evidence operator-held, `MANIFEST.sha256` `a20bd1e849c8b74332ba792561af8e3bd1c289dd9014ce8d32364742f9f8ea82`; Vercel safe state `f825cf84…` → `f36c841d…`, every difference a consequence of the one redeploy (*accepted operator-measured*). See §9, §11h. |
| `WORKER-RESTART-ON-UNHEALTHY-DESIGN-AUDIT-001` | **COMPLETE — AUTOMATIC RESTART NOT RECOMMENDED** | 2026-09-28, read-only, at `main` `940dbcebe15cff19561afb4f07c7397d29a01ef2` (tree `51142852…`): no mutation, no VM start, no Worker, systemd or Docker action, no provider or Production request. *Question:* should a Worker that stays `active` but repeatedly fails `/v1/healthz` be restarted automatically, and if so by whom, on what evidence and within what bounds? *Inspected:* the probe and its Node helper, the liveness, Worker and six dependency units, the egress watchdog and its breach path, the workspace verifier, the Worker health route, start-up, shutdown and durable recovery with their tests, and the systemd 255 manual pages. *Findings:* (a) `/v1/healthz` is liveness only (§8); (b) the probe maps any nonzero helper exit to `OUTCOME=unhealthy`, so some helper/tooling faults surface as unhealthy, and its exit `1` also covers `failed-unit` and `unknown-state` (the helper half was later resolved by `WORKER-LIVENESS-TOOLING-FAULT-CLASSIFICATION-001`, deployed 2026-09-28; the exit-`1` overlap remains); (c) `Type=simple` makes the Worker `active` before Node listens, so one tick can see a start-up race; (d) a restart transaction activates required units that are inactive, which could interact with a boundary incident; (e) with the systemd 255 defaults (10 s / 5 starts; the VM's manager configuration was not read) and `RestartSec=5`, the Worker's start limit cannot trip, so process-crash restarts are effectively unbounded — recorded as an observation, no change proposed. *Options compared:* restart authority in the probe (rejected), an `OnFailure=`-triggered root recovery unit (kept only as the reserve design, §8), a stateful supervisor, a watchdog pinged from inside the container (rejected: it would hand the untrusted container a socket to PID 1), and no automatic restart (selected). Report delivered to the Product Owner; not committed (*repository/source-verifiable analysis*; no live measurement). |
| `WORKER-RESTART-ON-UNHEALTHY-DECISION-CLOSURE-001` | **DECISION RECORDED — automatic restart-on-unhealthy NOT selected (documentation only)** | 2026-09-28. Records the audit's decision: the liveness probe stays observer-only, `Restart=on-failure` keeps owning actual process failure, and an `active` but unhealthy Worker is diagnosed by the operator. §8 now describes `/v1/healthz` as liveness only (it was "liveness/readiness"), states the decision and its six cumulative reasons, the re-open criteria and a clearly labelled reserve design. `deploy/README.md` ("What a failed probe does, and does not do") gains the bounded manual procedure: investigate after two consecutive unhealthy timer ticks or a live Product failure, confirm the helper's own verdict, require the Worker `active`/`running` and all six dependencies `active`, tell the listener apart from the publication path, capture evidence, restart **at most once**, verify, and never loop. *Unchanged:* the probe, the health helper, every systemd unit, the Worker application and its tests; nothing was deployed, and no VM, Worker, Docker, Vercel, Cloudflare or R2 action was taken (*repository/source-verifiable*). |
| `WORKER-LIVENESS-TOOLING-FAULT-CLASSIFICATION-001` | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED — 2026-09-28** | *Source (GitHub-verifiable):* PR #99, head `89312b72…`, merged as `main` `0965e04e40c44c97a2cda9b9f82d598d963ed0ed` (tree `7c357a6f…`). *Defect:* the probe mapped helper exit `0` to `healthy` and any nonzero exit of `vf-worker-health-request.mjs` to `unhealthy`, so a helper configuration error or a Node/module failure read `unhealthy` and a silent exit `0` read `healthy` (§8). *Fix:* `deploy/bin/vf-worker-liveness-probe` accepts only the helper's own protocol. `healthy` needs exit `0` plus exactly one `OK outcome=healthy` line naming the fixed loopback target. `unhealthy` needs exit `1` plus exactly one `FAIL` line with one of the helper's six outcomes. Every other helper result is `OUTCOME=config-invalid reason=health-helper-contract helper_status=<n>`, exit `2`. Genuine `FAIL` verdicts are unchanged. Helper text stays diagnostic: at most 20 lines, `OUTCOME=` defanged, never evaluated. *Unchanged:* the helper module, the HTTP health contract, every Worker-state classification, exactly one `OUTCOME=` line, the observer-only model, the units, cadence, identity and privileges. Automatic restart stays **not selected**. *Deployment:* installed and live re-accepted by `WORKER-LIVENESS-TOOLING-FAULT-CLASSIFICATION-001-LIVE-REACCEPTANCE` (next row); the installed probe is SHA-256 `f9a2cb36…`. |
| `WORKER-LIVENESS-TOOLING-FAULT-CLASSIFICATION-001-LIVE-REACCEPTANCE` | **CLOSED / PASS / PRODUCTION ACCEPTED** | 2026-09-28, 19:32–19:44Z, from `main` `0965e04e40c44c97a2cda9b9f82d598d963ed0ed` (tree `7c357a6f…`). *Accepted operator-measured Production evidence, not CI.* The VM was initially Stopped and was returned to Stopped at 19:44:41Z. *Baseline:* Worker `active`/`running` on `sha256:6ececc01…`, 0 running and 0 queued jobs, all six dependencies `active`, verifiers OK. *Before:* installed probe `180e605e…` (blob `d61c83f5…`, the pre-PR-99 bytes at `c20d1f75…` and `db20d910…`); request module, egress library, service and timer byte-identical to source; the old probe's natural boot tick was `healthy`. *Change:* the timer was stopped, never disabled. Only `/usr/local/sbin/vf-worker-liveness-probe` was replaced, by the exact source bytes: `root:root 0755`, SHA-256 `f9a2cb36b9258d54ab97b06f61e7d342f586fd4dd687f78ef1bdb90cca91ae5b`, byte-compare equal. No `daemon-reload` was needed. *Account:* `videofetch-liveness` unchanged: uid `995`, its own group `987` only, no `docker` or broker group, locked, `nologin`, no sudo, no file capability. Step-6c gates as the account: Node `v22.23.2`; the read-only systemd query rc `0`, `LoadState=loaded`, 0 `Transport endpoint is not connected`. *Behaviour, real unit:* Worker active → helper `OK outcome=healthy`, one `OUTCOME=healthy`, exit `0`. *Discriminators* (installed probe in a transient unit as the account, with the unit's sandbox directives; inert stand-in helpers, not Production requests): real helper → `healthy`/`0`; silent exit `0` → `config-invalid helper_status=0`/`2`; silent exit `1` → `config-invalid helper_status=1`/`2`; the real helper's own configuration error → `config-invalid helper_status=2`/`2`. Each run emitted one `OUTCOME=` line and left the Worker epoch unchanged. *Idle:* with 0 jobs, only the Worker was stopped. The real unit gave `OUTCOME=idle`/`0` with no health request. The Worker stayed inactive, with no container, no docker event (no pull or tag) and no dependency activation. *Restore:* normal start on the same image `sha256:6ececc01…`; tags and `worker.env` `3583770c…` unchanged; new epoch MainPID `12573`, container `5c9a16fe…`, `NRestarts=0`, a deliberate operator stop/start. Then `healthy`/`0`. *Timer:* restored `enabled`, `active`/`waiting`, `Persistent=no`; the first natural tick of the new probe (19:43:52Z) was `healthy`/`0`. Real-unit outcomes this boot: `healthy` 4, `idle` 1, `config-invalid` 0, `state-unavailable` 0, `unhealthy` 0. *Rollback:* not executed. Temporary stand-ins, backup and staging copy were removed. *Unchanged:* Worker image and tags, Worker configuration, broker, egress, DNS, workspace, helper, service, timer and account; no Vercel (Production still `dpl_8k6e59…`), Cloudflare or R2 change; no Production media request. *Evidence:* `~/vf-liveness-tooling-reaccept-20260928T193216Z/` (operator-held): 33 files, `0400`, `SHA256SUMS` 32 entries verified (`eb1fdf52…`), `SUMMARY.txt` `2f6af627…`, privacy scan clean. §8, "Tooling-fault classification deployment". |
| `GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001` | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED** (2026-09-28) | *Issue (excluded from `SOURCE-FILESIZE-ESTIMATE-DRIFT-001`):* the raw yt-dlp schema accepts any finite `filesize` / `filesize_approx`, deliberately, so one odd field cannot invalidate the whole document. The generic size readers, however, only checked `> 0`. A positive fractional declared `filesize` (for example `1234.5`) therefore became the candidate `fileSize` and reached the integer `GenericSourceSelection.fileSize` contract in `toSelection()`. The resulting `ZodError` failed the entire generic analysis (HTTP `PROCESSING_FAILED`) on the muxed, split and audio paths. As the policy size, the same fraction also hid a valid integer `filesize_approx` over the ceiling from the progressive and clear-HLS size gates. *Rule:* one local predicate, `positiveIntegerSize()`, is now the only reader of either field. A size is a byte count only when it is a positive integer; it is never rounded, floored, truncated or coerced. Any other value is unavailable, exactly like an absent field. A valid integer declared size is still the public and private `fileSize`. A valid integer approximation is still private policy input only: per-format, pair and clear-HLS admission, ranking, and `size_limit_exceeded`. A malformed declared size no longer suppresses a valid approximation. Malformed metadata on its own leaves the format size-unknown rather than rejected. So a fractional value past the ceiling no longer refuses a format at analysis, because it is not a size. *Unchanged:* actual-byte enforcement during acquisition, which remains the boundary; the raw and execution schemas; the public API shape; the `sourceQuality` vocabulary; direct media. *Source (GitHub-verifiable):* PR #97, merge `53bb32b64045523c47480bdc37e696ea391cb46c` (tree `f68857e8…`); 18 of the 26 new tests fail on the untouched base `86e28ab2…`. *Candidate (accepted operator-measured):* `sha256:6ececc01…`, retained as `videofetch-worker:rc-53bb32b64045-6ececc018029`, built from a clean checkout of exact `main`. SPLIT-07 `-03` PASS 47/47, with mp4 141/141, webm 141/141 and clear-HLS 146/146 children. Its runtime/package inventory is byte-identical to `sha256:629ec04b…` (layers 0–11 identical; only the source-copy layers differ). An in-image discriminator passed 34/34, and on the previous image, offline, the same probe reproduced the private-schema `ZodError` in 9 cases and the clear-HLS approximation-precedence defect, while every integer control stayed identical. In-image tests passed 1275/1275 across 22 suites under recorded test-environment preconditions (a 5 GiB `/tmp` cap for keep-original suites, 9 GiB for three processing and clear-HLS suites that need the existing 2 × 4 GiB workspace condition, the committed `.env.example` mounted read-only); those are not Production configuration. *Production (accepted operator-measured):* promoted at 2026-09-28T17:34:09.403Z, Worker-only restart, about 2.08 s of health downtime; accepted at 17:43:33Z, well inside the 75-minute dead-man window; no rollback. The accepted public X generic control analyzed identically twice before and twice after promotion (best/720/360/240 all `fileSize: null`); one X `preset:best` job delivered 38,257,789 bytes equal to its durable `fileSize`, byte-identical to two earlier accepted deliveries; a controlled 48,497-byte direct fixture analyzed identically before and after, and its keep-original job delivered the fixture byte for byte. 5-minute stability PASS; no `ZodError` in the Worker log. The immediate Worker rollback at that promotion was `sha256:629ec04b…`, and it was not needed. `worker.env`, Vercel, Cloudflare and R2 administration unchanged. The fractional-metadata behaviour was proven in the candidate image, not on a live source. *Since:* on 2026-09-30 the coordinated-rollout image `sha256:db11b5ba…` superseded `6ececc01…`, on 2026-10-01 the HLS-v2 image `sha256:99ddf3d8…` superseded that, on 2026-10-02 the split-timestamp image `sha256:2efb85da…` superseded that, and on 2026-10-03 the separate-audio image `sha256:262f5633…` superseded that; all four keep these size semantics. `6ececc01…` was the immediate Worker rollback until 2026-10-01 and is now a deeper one, behind `2efb85da…`, `99ddf3d8…` and `db11b5ba…` (below). Full record: §11h. |
| `MEDIA-EXECUTION-FAILURE-CLASSIFICATION-001` | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED** (2026-09-30) | *Source (GitHub-verifiable):* PR #101, merge `9de75a579a842c00fbe6da04d5384fcd11f104a6`. *Change:* a failed job's browser `error` is the canonical `ERROR_MESSAGES[code]` for its allowlisted code; the control plane no longer forwards the Worker's `safeErrorMessage`, except the exact Worker-restart pair. `failJob()` writes a closed stage label from the status it leaves, and a direct mid-body transport failure is `NETWORK_ERROR`. No public error code was added (`worker-api-contract.md`, "Failed-job classification"). *Deployed:* the control-plane half in Vercel `dpl_DrDdgct3…` and the Worker half in `sha256:db11b5ba…`, by `PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001` (below); `sha256:99ddf3d8…`, `sha256:2efb85da…` and the current Worker `sha256:262f5633…` keep the Worker half unchanged. *Live (operator-measured):* exact-source provenance of both layers, the new canonical copy in the served bundle, canonical missing-job and malformed-job status answers, and an ordinary successful job. *Not live-proven:* the individual failure-code mappings; no failure was induced in Production, and the deterministic source tests remain their proof. Full record: §11h. |
| `GENERIC-SEGMENTED-DASH-EXECUTION-001` | **CLOSED / DEPLOYED / RELEASE-IMAGE QUALIFIED / PRODUCTION HEALTH ACCEPTED** (2026-09-30) — live public DASH source not separately exercised | *Source (GitHub-verifiable):* PR #102, merge `c8dfe9a9ce415c256ed259e80a3f5e9be646a05e`: split-half `http_dash_segments` acquisition by the pinned native `DashSegmentsFD` (§4k). *Qualification (operator-measured):* the exact promoted image passed DASH-01 142/142 inside SPLIT-07 `-05`, with real pinned `DashSegmentsFD` acquisition, fragmented media, ffprobe, the FFmpeg merge and output validation. *Production:* promoted in `sha256:db11b5ba…`; health, egress, workspace and broker were accepted after promotion. No live public segmented-DASH source was exercised: the mandatory YouTube source used `https` halves. The HLS-v2 image `sha256:99ddf3d8…` kept this path and passed DASH-01 again inside SPLIT-07 `-06`. The split-timestamp image `sha256:2efb85da…` kept the acquisition path, merges the halves with their relative timing preserved, and passed DASH-01 `-02` inside SPLIT-07 `-07` (the fixture's −83,333 µs offset kept: −83,008 µs, Δ +326 µs, tolerance 1,104 µs). The current separate-audio image `sha256:262f5633…` keeps both and passed DASH-01 `-02` again inside SPLIT-07 `-09`. Real-public segmented-DASH compatibility was not re-proven by the HLS-v2, the split-timestamp or the separate-audio rollout. Full record: §4k, §4n, §4o, §11h. |
| `YOUTUBE-PRODUCTION-EXECUTION-DIAGNOSTIC-001` and the `S_XfAWeXRFQ` regression | **CURRENT PRODUCTION ACCEPTED — HISTORICAL FAILURE NOT REPRODUCED** (2026-09-30; re-run 2026-10-01, 2026-10-02 and 2026-10-03) | 2026-09-29: one real Production `preset:1080` job for the reported source succeeded (`NOT REPRODUCED — CONSISTENT WITH CONFIRMED STATUS-POLL DEFECT`, §4k). 2026-09-30, after the coordinated rollout: one normal-UI `preset:1080` job reached `ready` in about 60 s through `https` + `https` → merge-split → mp4 (no DASH) and delivered 393,827,511 bytes of H.264 1920×1080 with AAC audio, fully decoded. The same job, re-run on 2026-10-01 (HLS-v2 regression), on 2026-10-02 (the split-timestamp rollout's live split acceptance on `sha256:2efb85da…`) and on 2026-10-03 (the separate-audio rollout's generic regression on `sha256:262f5633…`), was `ready` and byte-identical each time. The historical failure is consistent with the confirmed status-poll defect and observed tunnel interruptions; that causal chain was never directly captured and is not claimed. Full record: §4k, §4m, §4n, §4o, §11h. |
| `BROWSER-JOB-STATUS-POLL-RESILIENCE-001` | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED** (2026-09-30) — live browser-only reconnect accepted | *Source (GitHub-verifiable):* PR #103, merge `0f8bff3aad27389ef6120955b6dc68df49dada0b`; Vercel/browser only (§4l). *Live (operator-measured):* polling stayed single-flight, with exactly one download request and one durable job. A controlled offline window of about 12 s on the test browser only showed the reconnect notice and resumed polling on the same job id with no resubmission, and the job reached `ready`. It was not a tunnel outage; the outage-budget and retry-exhausted paths rest on the deterministic tests. Full record: §4l, §11h. |
| `PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001` | **PRODUCTION ACCEPTED — PR #101 + #102 + #103** (2026-09-30; first attempt, no rollback) | Candidate qualification → Vercel deployment → Vercel + old-Worker smoke → Worker promotion → Production acceptance. Worker `sha256:db11b5ba…` (immediate rollback `sha256:6ececc01…`); Vercel `dpl_DrDdgct3…` (immediate rollback `dpl_8k6e59…`). `worker.env`, the units and cloudflared unchanged; VM Stopped → Stopped. Full record: §11h. |
| `CLOUDFLARED-QUIC-VS-HTTP2-EXTENDED-SOAK-001` | **NON-BLOCKING RELIABILITY FOLLOW-UP — not started** | Awake-host all-connection QUIC outages of the named tunnel remain intermittent, with an unresolved origin; most earlier drops coincided with host sleep, which is expected on-demand downtime. A controlled 6-hour QUIC-versus-HTTP/2 comparison on 2026-09-30 captured no outage, with both protocols stable, so no evidence justifies changing the Production transport, which stays auto → QUIC. Only a longer awake soak could discriminate between the protocols; it blocks no Product release. *Operator-measured* diagnostics; nothing was changed. |
| `HLS-V2-ADAPTIVE-VOD-EXPANSION-001` | **CLOSED / QUALIFIED / DEPLOYED / PRODUCTION ACCEPTED** (2026-10-01) | Muxed fMP4 clear HLS (§4m). PR #105, merge `88f26318…`; retained candidate `sha256:99ddf3d8…` (SPLIT-07 `-06` PASS 57/57, HLS-11 included); Worker-only promotion and acceptance by `HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002` (next row). No Vercel step. |
| `HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002` | **HLS-V2 PRODUCTION ACCEPTED — MUXED fMP4 CLEAR-HLS LIVE** (2026-10-01; no rollback) | Retained-candidate re-validation → fixture preflight inside the Production Worker → Worker-only promotion → Stage-A, generic and clear-HLS v1 regressions → controlled public-fixture HLS-v2 acceptance → stability. Worker `sha256:99ddf3d8…` (immediate rollback `sha256:db11b5ba…`); Vercel unchanged (`dpl_DrDdgct3…`, rollback `dpl_8k6e59…`). Preceded by `HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-001`, which stopped before any Production action because no public muxed-fMP4 source satisfied the shape, and by `HLS-V2-PUBLIC-ACCEPTANCE-FIXTURE-001`, which published the controlled fixture (`Papi299/videofetch-hls-v2-acceptance-fixture`, `9c84f33b…`). The fixture claim is narrow (§4m), and real-public segmented DASH was not re-proven. `worker.env`, the units and cloudflared unchanged; VM Stopped → Stopped. Full record: §4m, §11h. |
| `HLS-SEPARATE-AUDIO-PAIRING-001` | **BLOCKED — HLS AUDIO PAIRING PROVENANCE INSUFFICIENT** (as recorded on 2026-10-01; yt-dlp still lacks the relationship) — resolved by the master-playlist seam: `HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001`, Production accepted 2026-10-03 (below, §4o) | Separate HLS audio (split TS / split fMP4) was not implemented by `HLS-V2-ADAPTIVE-VOD-EXPANSION-001`: the pinned yt-dlp `2026.08.19` pops its internal `_audio_group_id` from every HLS format before `-J`, so a grouped video variant and an ungrouped video-only variant are indistinguishable (§4m). Unblocking needs an upstream relationship field or a separately approved master-playlist seam, never a label/order/bitrate heuristic. `HLS-SEPARATE-AUDIO-PAIRING-DESIGN-001` later established a viable standards-based master-playlist seam, and `HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001` implements that seam in source (next row, §4o). The yt-dlp-only finding above remains true: the implementation takes its pairing provenance from a Master Playlist that VideoFetch fetches itself, never from yt-dlp. Neither the 2026-10-01 nor the 2026-10-02 Production rollout contained this family. Its `-08` qualification could not authorize a promotion; a fresh build qualified under SPLIT-07 `-09` was promoted and Production accepted on 2026-10-03 as `sha256:262f5633…` (below, §4o). The implemented fMP4 + fMP4 merge reuses the split merge's MP4 synchronization policy, deployed on 2026-10-02, not `-copyts -avoid_negative_ts make_zero` (§4n). |
| `HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001` | **CLOSED / QUALIFIED / DEPLOYED / PRODUCTION ACCEPTED** (2026-10-03; merged 2026-10-02 as `main` `b095dfa1…`) | Its PR implements ONE further clear-HLS family: a video-only fMP4 rendition plus the single URI-bearing audio-only fMP4 rendition of the `AUDIO` group its variant names. The pair is proven only from a Master Playlist that VideoFetch fetches itself during analysis (one bounded `safeGet`, `maxRedirects: 0`; at most 4 masters per analysis), and never from yt-dlp heuristics. The pair goes into a Worker-private `separateHlsSelections` map behind the private `clear-hls-separate-audio-remux` operation, is acquired as two halves under one byte budget, and is merged by the shared split merge with PR #107's MP4 synchronization. No public schema change. Acceptance at merge: HLS-12 `-01` (new), HLS-11 `-02` and SPLIT-07 `-08` (seven children). One candidate passed `-08` (next row), but that record could not authorize a promotion: HLS-12 `-01` never exercised the halves' shared acquisition deadline. The acceptance was hardened to HLS-12 `-02` and SPLIT-07 `-09` (the row after next). A fresh build from `main` `34c9567a…` passed `-09`, and was promoted and Production accepted on 2026-10-03 (the rows after that, §4o). |
| `HLS-SEPARATE-AUDIO-SPLIT07B-RETAINED-RC-QUALIFICATION-001` | **SPLIT-07 `-08` RELEASE CANDIDATE QUALIFIED AND RETAINED — NOT PROMOTABLE** (2026-10-02/03; superseded for promotion by the shared-deadline hardening, next row) | One build from exact `main` `b095dfa1…` in the Production VM, with Production unchanged throughout. Candidate `sha256:262f5633…`, retained as `videofetch-worker:rc-b095dfa12f62-262f5633bc38`. Parent `split07-release-image-candidate-08` PASS 67/67 (`3cfe586e…`): SPLIT-06 mp4 and webm 252/252 each, HLS-09 146/146, DASH-01 156/156, HLS-11 `-02` 161/161, SYNC-01 281/281 and HLS-12 `-01` 206/206 (+478,000 µs and −521,016 µs preserved, Δ 0 µs). All thirteen candidate runs named the same immutable id, offline. VM Stopped → Stopped. Operator review then found that HLS-12 `-01` never exercised the shared acquisition deadline, so the candidate is kept as historical evidence and is not to be promoted. The same bytes were later rebuilt from `34c9567a…` and qualified under `-09`; that `-09` record, not this one, authorized the 2026-10-03 promotion (below). Full record: §4o. |
| `HLS-SEPARATE-AUDIO-HLS12-SHARED-DEADLINE-HARDENING-001` | **RELEASE ACCEPTANCE HARDENED — CLOSED** (PR #110, merged 2026-10-03 as `main` `34c9567a…`; the required SPLIT-07 `-09` requalification passed, next row) | Its PR changes acceptance tooling and documentation only, and no `src/` byte. HLS-12 `-02` adds `neg-deadline`: under a narrowed configured download budget, the video half completes having used most of it, and the audio half is stopped, unanswered, at that same deadline (`TIMEOUT`, no media tool, no upload). That brings HLS-12 to 214 mandatory checks. SPLIT-07 `-09` requires HLS-12 `-02`, with the same seven children and 66 required parent checks. On a development image, HLS-12 `-02` passed 214/214, and the fresh-deadline mutation failed exactly five of its deadline checks. A new candidate had to pass `-09` before any separate-audio promotion; one did on 2026-10-03 (next row). Full record: §4o. |
| `HLS-SEPARATE-AUDIO-SPLIT07C-RETAINED-RC-QUALIFICATION-001` | **SPLIT-07 `-09` RELEASE CANDIDATE QUALIFIED AND RETAINED** (2026-10-03; the promotion authority) | One fresh build from exact `main` `34c9567a…` in the Production VM, with Production unchanged throughout. Every build step resolved from the cache, because every Worker runtime input is byte-identical to `b095dfa1…`, so the build produced the same immutable `sha256:262f5633…` as the historical `-08` candidate. Retained as `videofetch-worker:rc-34c9567abc12-262f5633bc38`. Parent `split07-release-image-candidate-09` PASS 67/67 (`7b0fc743…`): SPLIT-06 mp4 and webm 252/252 each, HLS-09 146/146, DASH-01 156/156, HLS-11 `-02` 161/161, SYNC-01 281/281 and HLS-12 `-02` 214/214, including all eight `neg-deadline` checks. All thirteen candidate runs named the same immutable id, offline; the harness was verified at all ten checkpoints. VM Stopped → Stopped. Full record: §4o. |
| `HLS-SEPARATE-AUDIO-PUBLIC-ACCEPTANCE-FIXTURE-001` | **CONTROLLED PUBLIC FIXTURE QUALIFIED** (2026-10-03) | `Papi299/videofetch-hls-separate-audio-acceptance-fixture` at `b8cecc60…` (tree `2fcf7b16…`; `SHA256SUMS` `ee861fca…`, 15 entries), served at `https://papi299.github.io/videofetch-hls-separate-audio-acceptance-fixture/`. One video-only fMP4 variant naming one `AUDIO` group with one URI-bearing audio-only fMP4 rendition; H.264 1920×1080 25 fps (100 packets) and AAC-LC mono 48 kHz (189 packets); measured source offset audio − video +478,000 µs. Controlled synthetic acceptance material, not proof of arbitrary third-party HLS/CMAF compatibility. Full record: §4o. |
| `HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001` | **SEPARATE-AUDIO-PRODUCTION-ACCEPTED** (2026-10-03; first promotion, no rollback) | Retained `-09` re-validation → Production-egress fixture preflight → live old-Worker discriminator (no preset, `unsupported_protocol`) → Worker-only promotion at 15:19:33.868Z under a 75-minute dead-man rule (cancelled at acceptance, never executed) → Stage A → live analysis (`preset:best`, `preset:1080`) → one `preset:1080` job `958e054f…`, `ready`, 363,116 bytes, source +478,000 µs → output +478,000 µs (Δ 0 µs, tolerance 1,099 µs), every packet payload-identical: **the live non-zero timing discriminator passed** → YouTube, clear-HLS v2 and HLS-10 regressions, each byte-identical → stability → cold boot; accepted 15:35:37.435Z. The live sampler missed the brief `processing` state and two media-tool starts, so HLS-12 `-02` stays the exhaustive boundary proof. Worker `sha256:262f5633…` (immediate rollback `sha256:2efb85da…`, then `sha256:99ddf3d8…` and `sha256:db11b5ba…`); Vercel unchanged (`dpl_DrDdgct3…`, rollback `dpl_8k6e59…`). `worker.env`, the units and cloudflared unchanged; VM Stopped → Stopped. Full record: §4o, §11h. |
| `SPLIT-MERGE-TIMESTAMP-PRESERVATION-AUDIT-001` | **COMPLETE — DEFECT CONFIRMED** (2026-10-02) | Read-only, at `main` `73176b20…`. The split merge re-based each input to zero on its own, erasing legitimate relative A/V offsets in MP4 and WebM pairs; the accepted SPLIT-06/DASH-01 evidence could not see it (§4n). The fix needed separate authorization. |
| `SPLIT-MERGE-TIMESTAMP-PRESERVATION-HARDENING-001` | **CLOSED / QUALIFIED / DEPLOYED / PRODUCTION ACCEPTED** (2026-10-02) | *Source (GitHub-verifiable):* PR #107, merge `8ab702002d70205e4c506559503e58414cb52540` (tree `79c79acf…`). A closed per-job synchronization policy: MP4 uses `-isync` toward the earlier input; WebM uses `-isync 0`, plus an Opus `CodecDelay` `-itsoffset` read by a bounded header reader. Strict start-time parsing fails closed, only for the merge's input probes. Acceptance moved to SPLIT-06 `-05`, DASH-01 `-02`, SYNC-01 `-01` and SPLIT-07 `-07` (§4n). *Qualification (operator-measured):* `sha256:2efb85da…`, SPLIT-07 `-07` PASS 62/62 (next row). *Production (operator-measured):* promoted Worker-only and accepted on one real split job (the row after next). Real-public segmented DASH was not re-proven. Full record: §4n, §11h. |
| `SPLIT-MERGE-TIMESTAMP-SPLIT07B-RETAINED-RC-QUALIFICATION-001` | **SPLIT-07 `-07` RELEASE CANDIDATE QUALIFIED AND RETAINED** (2026-10-02) | One build from exact `main` `8ab70200…` in the Production VM, with Production unchanged throughout. Candidate `sha256:2efb85da…`, retained as `videofetch-worker:rc-8ab702002d70-2efb85da9646`. Parent `split07-release-image-candidate-07` PASS 62/62 (`e313e03c…`): SPLIT-06 mp4 and webm 252/252 each (offset pairs 476,009 µs and 486,000 µs preserved), HLS-09 146/146, DASH-01 156/156 (−83,333 µs → −83,008 µs, tolerance 1,104 µs), HLS-11 159/159, SYNC-01 281/281 (worst MP4 −667/1,086 µs, worst WebM −1,000/2,000 µs). All twelve candidate runs named the same immutable id, offline. VM Stopped → Stopped. Full record: §4n. |
| `SPLIT-MERGE-TIMESTAMP-PRODUCTION-PROMOTION-REACCEPTANCE-001` | **SPLIT-TIMESTAMP-PRODUCTION-ACCEPTED** (2026-10-02; first promotion, no rollback) | Retained-evidence re-validation → old-Worker baseline and Stage A → Worker-only promotion at 12:23:52.407Z under a 75-minute dead-man rule (cancelled at acceptance, never executed) → Stage A → one real YouTube `preset:1080` split job (video half + audio half → `merge-split` → MP4; 393,827,511 bytes, every packet payload-identical to its source halves) → clear-HLS v2 fixture regression → stability → cold boot; accepted 12:39:15.633Z. The live source was **zero-aligned**, so it is not a non-zero timing discriminator; the non-zero correction rests on the `-07` qualification. Worker `sha256:2efb85da…` (immediate rollback `sha256:99ddf3d8…`, then `sha256:db11b5ba…`); Vercel unchanged (`dpl_DrDdgct3…`, rollback `dpl_8k6e59…`). `worker.env`, the units and cloudflared unchanged; VM Stopped → Stopped. Full record: §4n, §11h. |

---

## 11a. Phase-9 safe-egress acceptance record

**`PHASE-9-SAFE-EGRESS-ACCEPTANCE-001` — PASSED, 2026-08-30.**

| | |
| :--- | :--- |
| Deployed `main` | `a68243868bafeb88125eccca9344ea6751a76cf5` |
| Tree | `735d79feb29c2a3ef228d70e24347633c0e50c1b` |
| Topology accepted | Phase-8B final stack on the `videofetch` Lima VM |
| Acceptance date | 2026-08-30 |
| Policy fingerprint | `7cb95aaee72c91c2…` — identical before, during and after |
| Route fingerprint | `97960e25cd6925e2…` — identical outside the controlled multicast windows |
| yt-dlp | absent; `YTDLP_NETWORK_ISOLATED=false` throughout |
| Phase 10 | NOT BEGUN |

All six final units then deployed (`videofetch-media-netns`,
`videofetch-egress-policy`, `videofetch-egress-watchdog`,
`videofetch-r2-broker`, `videofetch-worker`, `vf-cloudflared`) were active and
enabled with `NRestarts=0` before, during and after. *Six is the count that was
correct during this measurement;* `videofetch-media-dns.service` was added
afterwards by `PRODUCTION-DNS-RESOLVER-001`, so the current topology has seven
— see §11b. Worker health returned HTTP 200 at every checkpoint. Every installed
`deploy/bin` tool hash-matched its `origin/main` blob exactly, as did every
acceptance probe staged into the Worker's `noexec` tmpfs.

### What was measured

The committed suite in `deploy/acceptance/safe-egress/` was run unmodified from
inside the Worker container as its unprivileged runtime user, against
environment values **derived from the live topology** rather than reused from
the prototype. The designated resolver `172.17.0.1` was confirmed from four
agreeing sources (`media-egress.env`, the holder's `--dns` flag, the namespace
`resolv.conf`, and the rendered nftables rule). The public test address was
proved to fall outside every element of the live `forbidden_v4` set and outside
every named private, loopback, link-local, CGNAT, documentation, reserved and
multicast class before use.

Forbidden destinations were made **genuinely live** so that a refusal could not
mean "nobody was home": `fixture.py` listened on the docker0 bridge address
(`172.17.0.1`, forbidden via `172.16.0.0/12`) and on its ULA address
(`fd00:cafe::1`, forbidden via `fc00::/7`) — both of which are the namespace's
own default gateways, so they are reachable at the routing layer. Both returned
their known body when fetched from the VM host, and both were refused from
inside the namespace.

**No forbidden destination connected, in either network state.** Loopback (the
Worker's own live port), RFC1918, CGNAT, metadata/link-local, TEST-NET-2/3,
benchmark, reserved, IPv4-mapped, IPv6 ULA, IPv6 link-local, 6to4, Teredo,
NAT64 and multicast were all denied. Permitted public TCP 80 and 443 connected
and a real HTTPS GET returned 200.

### Counter attribution

Each family was measured as counter-before → one probe → counter-after against
the rule comments in the **live rendered** policy:

| Rule | Exercised by | Result |
| :--- | :--- | :--- |
| `deny-v4` | live RFC1918 fixture, loopback, CGNAT, metadata | +1 per probe |
| `deny-v6` | live ULA fixture, link-local, NAT64 | increments per probe |
| `fallthrough-drop` | non-designated resolver (UDP and TCP), arbitrary port | increments per probe |
| `public-http` | permitted public 80 and 443 | +1 per probe |
| `designated-dns-udp` / `designated-dns-tcp` | designated resolver | +1 each |

The IPv6 link-local case reports `DENIED(timeout)` rather than a refusal, which
on its own would be ambiguous; `deny-v6` moved for it, so the denial is
attributed to the rule. A negative control was also recorded: during the
non-designated DNS probe `deny-v4` stayed **flat** while `fallthrough-drop`
moved, confirming the counters discriminate between rules rather than simply
tracking activity.

DNS **policy** behaved as specified. The designated resolver resolved; a real,
working public resolver (`9.9.9.9`, verified functional from the VM host) was
denied from inside the namespace. A public name answered with a private address
resolved but could not be connected to; the same held for a loopback answer. In
the rebinding case the first answer was public and behaved as public, and the
subsequent forbidden answer was denied — at TTL 0, so no cache masked the
change.

**What the designated-DNS result does and does not say.** Those cases passed
against a resolver the acceptance itself supplied at `172.17.0.1:53`, which was
**intentionally removed during cleanup**. They demonstrate that the *policy*
admits exactly that address on port 53 and denies every other resolver — which
is what Phase 9 set out to prove.

They do **not** demonstrate durable production name resolution, and Phase 9 never
claimed to. Immediately after this cleanup there was no listener at the
designated address at all, so ordinary Worker hostname resolution was absent —
a functional readiness gap, never a boundary weakness. That gap was closed
later, outside Phase 9, by `PRODUCTION-DNS-RESOLVER-001`: PR #28 deployed a
durable resolver and a readiness dependency, and hostname resolution was
verified in the live Worker across a fresh boot. See §11b. The distinction
matters — the acceptance evidence above is about the *policy*, and the readiness
work is a separate, later change that did not touch it.

### Multicast

Recorded in full in the `SAFE-EGRESS-MULTICAST-ATTRIBUTION-001` row above. In
short: the committed helper's lifecycle works correctly, but its TCP probe can
never attribute multicast, because the Linux socket layer rejects TCP
`connect()` to a multicast address before netfilter is consulted — demonstrated
by a control experiment in a namespace with a valid route and **no firewall at
all**, where the same `ENETUNREACH` appeared.

To be precise about provenance: **the committed helper did not produce the
successful measurement.** In every run of the shipped helper the counters stayed
flat and it correctly declined to call that attribution. The accepted evidence
came from a separate UDP probe run under the helper's identical
quiesce/mutate/restore discipline, which moved `deny-v4` and `deny-v6` and
established that multicast is denied by the rule.

**The helper was corrected afterwards.** PR #28 replaced its TCP probe with a
bounded UDP datagram per family, and the deployed helper then reproduced the
measurement itself — `deny-v4` +1 and `deny-v6` +1, routes restored exactly,
boundary re-verified. That was **tooling reconciliation, not another Phase-9
run**: the gate was already closed on the evidence above, and re-running the
corrected helper neither reopened nor re-established it. What changed is only
that the measurement is now reproducible from committed repository tooling
instead of a one-off probe.

### Containment and mutation incapability

A genuine child process spawned with `child_process.spawn()` was denied at the
live forbidden fixture (`deny-v4` +1) and permitted to the public endpoint
(`public-http` +1), so the boundary applies to descendants and not merely to a
top-level probe.

The Worker container reports `Privileged=false`, empty `CapAdd`,
`CapDrop=[ALL]`, `no-new-privileges`, a read-only rootfs and no Docker socket;
its process capability sets — including the **bounding** set — are all zero, so
no capability can be regained. A disposable helper container joined to the same
namespace with `--cap-drop=ALL`, `no-new-privileges` and `--read-only` (never
privileged, never `NET_ADMIN`/`SYS_ADMIN`, never host network, never the Docker
socket) attempted to create an nftables table, add a rule to the production
chain, flush the ruleset, add and delete routes, take the interface down and add
an address. **All attempts failed with `EPERM`**, no test table appeared, and
both fingerprints were unchanged immediately afterwards with the verifier
passing.

### Redirect

The public→forbidden redirect case used an **operator-controlled** endpoint, not
a third-party redirect service: a local redirector returning
`302 Location: http://172.17.0.1:18080/` exposed through a temporary Cloudflare
Quick Tunnel on a random ephemeral hostname. The tunnel ran as a separate
process against an isolated empty config; `/etc/cloudflared/config.yml` and the
named-tunnel credential were **byte-identical** before and after, `vf-cloudflared`
was never restarted and kept `NRestarts=0`, and no DNS record or Access policy
was touched. The redirector returned the expected 302 over plain HTTP, the
Worker received the `Location`, and following it to the forbidden target was
denied.

### Evidence attribution

Directly measured in this task: all service, container, capability, fingerprint,
counter, route and verifier evidence above; both suite runs; the multicast runs
and the control experiment; the cleanup verification. The macOS VPN state was
verified **read-only** from host routing, interface and resolver state, which
independently corroborated the operator's report of Connected and Disconnected.

Resting on operator action, not on independent verification: that NordVPN was
connected using the operator's normal configuration with no feature changed for
the test.

**Ingress was not remeasured.** Phase 9 ran against the final Worker
**safe-egress** topology. The existing named Tunnel and its configuration were
unchanged throughout — `vf-cloudflared` kept `NRestarts=0`, was never restarted,
and both files under `/etc/cloudflared` were byte-identical before and after. The
previously accepted `CLOUDFLARE-ACCESS-ORIGIN-CREDENTIAL-STRIPPING-001` evidence
**remains valid and was not remeasured**; Phase 9 neither re-accepted it nor
depended on re-accepting it.

Out of scope and untouched here: R2 (provisioned before Phase 9 — the broker ran
untouched with `NRestarts=0` and no R2 request was made by this acceptance),
Vercel environments, Cloudflare Access and DNS records. Their gates are unchanged
by this run.

### Cleanup

Every acceptance-owned artefact was removed: both fixtures, the controlled
resolver, the redirector, the Quick Tunnel, the disposable helper image and
container, the staged probe files in the Worker tmpfs, and the root-owned
scratch directory. No temporary route, host alias or test nftables table
remains, the Worker tmpfs is empty, and the only `cloudflared` process is the
original production one. The boundary verified and health returned 200 after
cleanup.

---

## 11b. Production name resolution — deployed and verified

**`PRODUCTION-DNS-RESOLVER-001` — CLOSED.** Closed by PR #28, merge commit
`4d4f90c60dd9feba8c423022aa34f467fd093691`.

### The defect

Phase 9 proved a property of the **policy**: the boundary admits exactly
`172.17.0.1` on UDP and TCP port 53 and denies every other resolver, including a
real working public one. It proved that using a resolver the acceptance itself
started at that address, and that resolver was intentionally removed during
cleanup along with every other acceptance-owned artefact.

Nothing else ever listened there. The configuration was internally consistent
and agreed across all four sources — `media-egress.env`, the holder's
`HostConfig.Dns`, the namespace `resolv.conf`, and the rendered
`designated-dns-udp`/`designated-dns-tcp` rules — but the VM's
`systemd-resolved` bound only `127.0.0.53` and `127.0.0.54`, so the designated
address had no listener. Ordinary hostname resolution failed with `EAI_AGAIN`
while connections to public IP addresses still succeeded, and a fresh boot came
up with every unit active, the Worker healthy and the verifier passing. **The
stack reported fully operational while its configured resolver was absent.**

That was a functional readiness defect, never a safe-egress bypass: the boundary
was intact throughout and no rule was broadened by it.

### The fix, as deployed

**A durable listener.** `systemd-resolved` carries an extra stub listener at the
designated address. It was chosen over a dedicated daemon because resolved is
already the VM's resolver and already follows its upstream configuration, so the
namespace inherits what the VM legitimately uses rather than a public resolver
fixed in source. The committed drop-in ships unfilled; the deployment renders it
with the address parsed from `media-egress.env`.

Ordering looks like it should defeat this and does not, which was **verified
rather than assumed**: `systemd-resolved` starts several seconds before
`docker.service`, so `docker0` and its address do not yet exist when the stub
binds. It binds anyway, because systemd sets `IP_FREEBIND` on stub listener
sockets. The listener was observed to survive a `systemd-resolved` restart, a
`docker` restart that destroys and recreates `docker0`, `docker0` taken
administratively down and back up, and two full VM reboots.

**A readiness gate.** `vf-media-dns-check` probes the address taken from
`media-egress.env` — never from the drop-in, so a disagreement between the two
files fails the unit instead of passing quietly — on **both** transports. It
deliberately does not test whether the Internet resolves: any rcode counts,
because `NXDOMAIN`, `SERVFAIL` and `REFUSED` all prove a resolver is listening
and speaking DNS, and the query is for a `.invalid` name that needs no upstream
traffic at all. Functional readiness is kept strictly apart from the security
verification in `vf-egress-policy-verify`; neither script calls the other.

**A lifecycle.** The final topology now orders resolver readiness in front of
the boundary:

```
videofetch-media-dns.service        resolver answering on UDP+TCP 53
        ↓
videofetch-media-netns.service      namespace created with --dns <that address>
        ↓
videofetch-egress-policy.service
        ↓
videofetch-egress-watchdog.service
        ↓
videofetch-worker.service           (also BindsTo videofetch-r2-broker.service)
```

The holder takes `After=` and `Requires=` but deliberately **not** `BindsTo=`,
so a transient DNS fault cannot tear down the namespace and force the policy to
be reinstalled. The Worker takes all three. This was exercised rather than
asserted: killing the readiness process so systemd saw an unexpected failure
stopped the Worker through `BindsTo=`, while the namespace holder, its container
identity and the `inet videofetch_egress` table all survived untouched, and both
recovered on restart.

### Post-deployment verification

Verified after deployment and again after a controlled reboot:

| | |
| :--- | :--- |
| Designated address | `172.17.0.1` — **unchanged**, parsed from config and agreeing across all four sources |
| Listener | exact UDP and TCP 53 on that address only |
| Wildcard / LAN exposure | none — no `0.0.0.0:53`, no `[::]:53`, no LAN-address listener |
| Readiness probe | PASS on both transports |
| Worker hostname lookup | resolves |
| HTTPS GET by hostname | HTTP 200 |
| Direct public-IP egress | HTTP 200 |
| Non-designated resolver | still denied |
| `172.17.0.1` on other ports | `:8080` and `:443` denied, `deny-v4` +1 each |
| Private / loopback | still denied |
| Policy fingerprint | `7cb95aaee72c91c2…` — unchanged from the Phase-9 baseline |
| Route fingerprint | `97960e25cd6925e2…` — unchanged from the Phase-9 baseline |

**No safe-egress rule changed.** The nftables policy was never touched, the
designated address was never changed, and the exception remains one exact host
on port 53 alone. Phase 9 was neither rerun nor reopened by this work.

### The final topology is now SEVEN services

`videofetch-media-dns`, `videofetch-media-netns`, `videofetch-egress-policy`,
`videofetch-egress-watchdog`, `videofetch-r2-broker`, `videofetch-worker` and
`vf-cloudflared` — all active and enabled after a fresh boot with `NRestarts=0`.
Descriptions of the Phase-9 measurement itself correctly say six, because six
was the count at that time.

### Multicast tooling reconciliation

Separate from the DNS work, and worth keeping distinct from the acceptance
record:

- **Phase-9 acceptance used a supplementary UDP measurement.** The committed
  helper's TCP probe reported flat counters and correctly declined to call that
  attribution; the accepted evidence came from a UDP probe run under the same
  quiesce/mutate/restore discipline.
- **PR #28 corrected the committed helper to UDP**, so the measurement is
  reproducible from repository tooling rather than a one-off probe.
- **The deployed helper then reproduced it**: `deny-v4` +1 and `deny-v6` +1,
  route table restored exactly, boundary re-verified, watchdog and Worker
  restarted cleanly, `OK - nothing left behind`.

This was **tooling reconciliation, not a second Phase-9 acceptance.** The
multicast gate was already closed on the Phase-9 evidence and is unchanged by it.


---

## 11c. Production direct-media end-to-end record

**`WORKER-TEMP-TMPFS-OWNERSHIP-001` — CLOSED.
`VERCEL-DIRECT-MEDIA-E2E-001` — CLOSED. Both on 2026-08-30.**

This section records the first successful production media job, and the
deployment defect that had to be fixed to obtain it. Evidence is attributed
throughout: **GitHub-verifiable**, **Lima runtime measurement**, **Vercel
measurement**, **provider evidence**, or **operator-attested**.

### The tmpfs ownership defect

The first production direct-media attempt proved the whole upstream chain and
then failed at execution. Job `ab7ee139…` went `queued → failed` with
`PROCESSING_FAILED` roughly 13 ms after start, `object_key = null`, nothing in
R2, and yt-dlp never invoked. The failing syscall was:

```
mkdir /tmp/videofetch/jobs  ->  EACCES
```

The cause was **runtime mount semantics, not application code.**
`Dockerfile.worker` does prepare the directory correctly:

```dockerfile
RUN mkdir -p /var/lib/videofetch /tmp/videofetch \
  && chown -R node:node /var/lib/videofetch /tmp/videofetch
USER node
```

but the unit then mounted a tmpfs **over** that path. A tmpfs is a fresh, empty
filesystem placed on the mountpoint; it does not inherit the ownership of the
directory beneath, which is merely covered. With no `uid=`/`gid=` options the
kernel created the mount root as `root:root 0755`, while the Worker runs as the
image's non-root `node` user, uid/gid **1000**. The `chown` in the image was
real but unreachable.

`createJobDir()` needs `/tmp/videofetch/jobs` and then
`/tmp/videofetch/jobs/<32hex>`. Its `ensureJobsRoot()` wraps the `mkdir` failure
as `UnsafePathError`, which the executor surfaces as `PROCESSING_FAILED` — which
is exactly the observed symptom.

**Measured on the live VM before the fix** (Lima runtime measurement):

```
runtime uid/gid : 1000 / 1000
/tmp/videofetch : owner=0:0 mode=755
mount           : tmpfs rw,nosuid,nodev,noexec,relatime,size=2097152k,mode=755,inode64
contents        : empty — no jobs/ directory had ever been created
```

### The mount correction, as deployed

One line of `deploy/systemd/videofetch-worker.service`:

```diff
-  --tmpfs /tmp/videofetch:rw,noexec,nosuid,size=2g \
+  --tmpfs /tmp/videofetch:rw,noexec,nosuid,size=2g,uid=1000,gid=1000 \
```

`1000:1000` is the `node` user of the `node:22-bookworm-slim` base — the image's
established runtime identity, measured rather than assumed. It is written
numerically for the same reason `--group-add` is: a kernel mount option takes
ids, not names, and the container's `/etc/passwd` is not consulted.

**Nothing was traded away for it.** `rw`, `noexec`, `nosuid` and `size=2g` are
retained; `--read-only`, `--cap-drop=ALL` and `--security-opt no-new-privileges`
are retained; the Worker still runs non-root; the mount is **not**
world-writable — the grant is exactly the Worker's own uid/gid and nothing
wider; and it remains a tmpfs rather than becoming a host bind mount, which
would have put media working files on the VM disk and outside the size bound.
No application-runtime source changed.

**GitHub-verifiable.** PR #29, one commit `38dfc4da25066b8bdcdd2b46160642e5d0e27fa1`,
+110/−2 across exactly two files — the unit and
`src/worker/runtime/safe-egress-deployment-policy.test.ts`. Merged as a regular
merge commit `a5eba777d7b169f83836f045fcf43bab8578c6f6`, whose parents are
`2dc235145fc91ce20d12790495373de52befc695` and the approved head, and whose tree
`efd6e0cf1947cf9812e4f7591d0c3b5b2a6d5a32` equals the approved head tree exactly.
This repository has no CI: there were no workflow runs, statuses or check runs on
that head, and none is claimed.

### Why the regression test had to change too

The suite previously asserted one exact option string:

```ts
assert.match(exec, /--tmpfs\s+\/tmp\/videofetch:rw,noexec,nosuid,size=2g\b/);
```

That assertion **actively certified the broken declaration** — it described as
correct a mount the Worker could not write. It is replaced by a small semantic
parser that extracts the option list and asserts over the **set**: the required
options must all be present, `exec`/`suid`/`ro` must not appear, any `mode=`
must not be world-writable, and `/tmp/videofetch` may not be served by a
`--volume` or `--mount` bind. Re-ordering the options is therefore free, while
dropping one fails. Against the pre-fix unit the corrected suite fails with
`the /tmp/videofetch tmpfs must be mounted uid=1000`.

### Deployment

The merged tracked source was reconciled into `/opt/videofetch` — all 405
tracked files hash-matched merged main afterwards, with `node/` and
`node_modules/` untouched — and the unit was installed atomically to
`/etc/systemd/system/videofetch-worker.service`, hash-matching the merged blob
(`35d99f03…`). `systemd-analyze verify` passed over the complete seven-unit set,
followed by `daemon-reload`.

**Only the Worker was restarted.** The other six services were not touched: all
kept `NRestarts=0` and their original start timestamps, the namespace holder
container kept the same id `d7aec670…`, and `vf-cloudflared` kept PID 703 and an
unchanged config hash. Both fail-closed `ExecStartPre` gates passed on the new
start — the broker GID verifier and the safe-egress policy verifier — and the
policy and route fingerprints were byte-identical before and after:

```
policy: 7cb95aaee72c91c27a16293c014edfbd7f5b843f21384982714eb33c2a26b21e
routes: 97960e25cd6925e2d00cdf2e65012e233398ab9a60257f34ea45a35789aa27b2
```

No safe-egress reacceptance was required or performed: the network topology and
policy did not change. **Phase 9 was neither rerun nor reopened.**

### The live mount, after the fix

**Lima runtime measurement**, inside the new production Worker container:

```
runtime uid/gid : 1000 / 1000
/tmp/videofetch : owner=1000:1000 mode=755 (tmpfs)
mount           : rw,nosuid,nodev,noexec,relatime,size=2097152k,mode=755,uid=1000,gid=1000,inode64
size            : 524288 x 4096 = 2 GiB exactly
```

`nodev` and `inode64` are added by the container runtime and are recorded here
as **measured**, not claimed from the unit — the unit specifies neither. A
minimal acceptance-only write as uid 1000 (create, write, read back, delete)
succeeded and left the filesystem empty. `jobs/` was deliberately **not**
created by hand; the real job was left to prove it.

### The end-to-end run

Executed against Vercel Production **without redeploying it**. PR #29 changed
only a Lima systemd artefact and a test file — zero files under any Vercel
runtime path — so deployment `dpl_3C5V47oLmBSGsDdUxxUqEF8G5pbc`
(`https://videofetcher.vercel.app`) remained authoritative and application-
equivalent. The Worker's deployment source advanced; Vercel's did not need to.

**The fixture.** A 3-second H.264 + AAC MP4, 83089 bytes, SHA-256
`c6f57ea73acfe17b7bd3759334ba2c180a0ddeefe47b80a4c1e47994d42c7f1c`, generated in
a disposable container and served by a temporary local server exposed through a
**separate temporary Cloudflare Quick Tunnel**. The named production Tunnel,
`/etc/cloudflared/config.yml`, Cloudflare Access and DNS were **not** touched.
Verified externally before use: `HEAD` 200, `GET` 200, `video/mp4`,
`Content-Length: 83089`, hash exact.

**The chain** (Vercel measurement unless noted):

| Step | Result |
| :--- | :--- |
| Private-access login on the production alias | authenticated |
| `/api/sites` → Worker diagnostics over Access + Tunnel + HMAC | `ffmpeg: true`, **`ytdlp: false`** |
| `POST /api/analyze` | `extractor: "direct"`, `fileSize: 83089` — exactly the fixture — and a `direct-original` format |
| `POST /api/download` (`formatId: direct-original`) | job `fb63f3170c2342717c7dd8af11d09418`, `queued` |
| Status polling | reached **`ready`** in ~1.2 s (`started` → `finished` = 1170 ms), so the transient states were legitimately missed by polling rather than skipped |
| Final job document | `status: ready`, `extractor: direct`, `fileSize: 83089`, `container: mp4`, `quality: original` |

**The defect is closed by the job itself** (Lima runtime measurement). After the
run, `/tmp/videofetch/jobs` **existed**, owned `1000:1000` — created by the
runtime through the exact code path that previously returned `EACCES` — and
contained **zero** job directories, the per-job working directory having been
removed by normal cleanup.

### Real application `PutObject` + `HeadObject`

The merged upload lifecycle is strictly ordered: `writer.put(...)` →
`writer.head(objectKey)` → reject if `null` → schema-validate the head →
compare `objectKey`, `contentLength`, `contentType` and `contentDisposition` →
**only then** `commitReadyFromUploading`. A `ready` job is therefore itself
application-level proof that both operations succeeded and that the stored
metadata matched.

Durable Worker state for the job (Lima runtime measurement, read from a copy of
the SQLite state):

```
status      ready
object_key  videofetch/jobs/fb63f3170c2342717c7dd8af11d09418/50c0808b4c18d763e758a046c598a9b2
file_size   83089
mime        video/mp4
filename    videofetch-e2e-fixture-original.mp4
extractor   direct
```

The key matches the required `videofetch/jobs/<32hex>/<32hex>` shape exactly.

The broker does **not** log per-mint action/key metadata to journald, so no
corroborating broker record exists. Broker logging was deliberately **not**
changed for acceptance, and no synthetic broker `Head` was performed and passed
off as application evidence: the `ready` transition already requires the
application's own `Head`.

### The separate Vercel signed GET

`GET /api/download/<jobId>/file` returned **303** with `Cache-Control: no-store`
to a presigned R2 URL — `AWS4-HMAC-SHA256`, `X-Amz-Expires=300` — whose path is
the exact object key above. Following it (provider evidence):

```
HTTP 200
Content-Type        : video/mp4
Content-Length      : 83089
Content-Disposition : attachment; filename="videofetch-e2e-fixture-original.mp4"
x-amz-expiration    : expiry-date="Sun, 30 Aug 2026 21:59:18 GMT",
                      rule-id="videofetch-expired-job-backstop"
```

**SHA-256 of the downloaded object equals the source fixture byte for byte**,
which `direct-original` makes meaningful: no FFmpeg transformation was involved,
so byte identity is the correct assertion. `ffprobe` on the downloaded artefact
confirms H.264 320x240 plus AAC mono, duration 3.000000 s, and a full decode
pass reports no errors.

The `x-amz-expiration` header is independent confirmation that
`R2-PROVIDER-LIFECYCLE-BACKSTOP-001` is live and applies to this object, with an
expiry exactly 3600 s after write. The lifecycle rule was not modified.

### Credential separation, re-proven

Names only; no value was printed, pulled or compared.

- **Worker** carries `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_JURISDICTION`,
  `R2_BROKER_SOCKET_PATH` and the `WORKER_CONTROL_*` HMAC pair. It has **no**
  `R2_SIGNER_*`, **no** `R2_WRITER_*` and **no** `R2_BROKER_PARENT_*`.
- **Vercel Production** holds `R2_SIGNER_ACCESS_KEY_ID` and
  `R2_SIGNER_SECRET_ACCESS_KEY` — the sole persistent GET signer — and **no**
  `R2_WRITER_*` or `R2_BROKER_PARENT_*`.
- **The broker** remains the sole holder of
  `R2_BROKER_PARENT_ACCESS_KEY_ID` / `R2_BROKER_PARENT_SECRET_ACCESS_KEY`.

So the write path and the read path used genuinely different identities: the
Worker never held a signer key, and Vercel never held a writer or parent key.

### yt-dlp remains disabled

*As recorded on 2026-08-30, before Phase 10 began. Superseded — generic execution has since been accepted and enabled; see §11h.*

`YTDLP_NETWORK_ISOLATED=false` in the live container, no `yt-dlp`, `youtube-dl`
or `python3` binary present in the image, Worker diagnostics reporting
`ytdlp: false` through the real Vercel path, and the successful job using
`extractor: direct`. **Phase 10 is NOT BEGUN.**

### Cleanup and residual state

The fixture server and the temporary Quick Tunnel were terminated — the Quick
Tunnel hostname now returns `530` — and the fixture, cookie jar and scratch
artefacts were deleted. The named Tunnel kept running throughout (PID 703,
unchanged config hash).

Two jobs remain in durable Worker state, both left to the application's normal
expiry model rather than deleted by hand:

- `ab7ee139…` — the original **failed** attempt, `object_key = null`, no object;
- `fb63f317…` — this **successful** job, whose object is covered both by the
  45-minute application retention and by the 3600-second provider backstop.

No object was manually deleted, so no durable `ready` row points at a missing
object.

### Operator-attested

The private-access secret used to authenticate the session is held in the
operator's local environment file. Its custody, and the fact that it was neither
rotated nor re-staged for this run, rest on operator attestation; this record
contains no secret value.

---

## 11d. Phase-10D controlled acceptance fixtures

**Source only. `PHASE-10D-ACCEPTANCE-FIXTURE-SUITE-001` implements and verifies
the fixtures; it deploys nothing.** No Worker image was retagged or built, no
`worker.env` was touched, `YTDLP_NETWORK_ISOLATED` was not removed,
`YTDLP_ENABLED` was not set, no Worker job was created, and neither Stage A nor
Stage B was run against Production.

### Why the fixtures exist

Phase 10D asserts properties of the Worker — the application byte watcher, the
cancellation window, the safe-egress boundary, the direct regression — and each
assertion is only as strong as the source it ran against. A third-party public
video makes the decisive variables somebody else's: byte count,
`Content-Length` semantics, transfer timing, secondary media destination and
expected digest can all change between the run that passed and the review that
reads it.

`deploy/acceptance/ytdlp-generic/fixtures/` makes those variables ours while
still crossing the real public-HTTPS and Worker-egress boundaries during the
live run. Its own `README.md` is the operator reference; this section is the
record.

```
fixture server                    temporary Quick Tunnel
binds 127.0.0.1 only  ─────────►  random *.trycloudflare.com HTTPS origin
```

### The four families

| Family | Route | The property it makes ours |
| :--- | :--- | :--- |
| direct control | `/direct.mp4` | exact bytes, exact length, exact digest, known before the run |
| generic progressive | `/generic` | one single-item muxed mp4 rendition, deterministically throttled |
| unknown-length byte limit | `/byte-limit` | no `Content-Length`, >500 MiB potential, per-case evidence |
| safe egress | `/safe-egress` | a media destination fixed in source at a private IPv4 address |

The route table is closed: anything else is `404`, an unsupported method is
`405`. There is no static-file server, no redirect endpoint, no URL proxy, no
shell surface and no environment dump, and no request input reaches any media
destination.

### The media

A 3-second 320x240 H.264 baseline (`avc1.42E01E`) plus mono AAC-LC
(`mp4a.40.2`) MP4, **48 497 bytes**, SHA-256

```
b1b9007bf9d28c334891bcbbc7dbc2d30261e708e5f044a080b74e031f75b5f4
```

generated by `fixtures/prepare-media.mjs` through the **Worker image's own**
`/usr/bin/ffmpeg` in a container with `--network none`, from synthetic `lavfi`
sources. The recipe is bit-exact, and regenerating it reproduced the same digest
exactly — so the expected digest is checkable by a reviewer rather than merely
asserted. It is never derived from anything that came back through VideoFetch.

> The digest above is this section's original measurement, taken against the
> retained `videofetch-worker:phase10c3-local` image. Under the authorized
> acceptance image `sha256:b7b7554c…` the same recipe produces **48 497 bytes**,
> SHA-256 `44827ff84f50036186a34e7d487ae13afab6934d0b6d17009f5dcf386cd81bdd` —
> the identity carried by the accepted Stage-A record `a9ce1c400db8d817`, and the
> one that must stay bit-identical.

**There are now two media files, not one**
(`PHASE-10D-STAGE-B-SUCCESS-BLOCKER-REMEDIATION-001`):

| | direct — `acceptance-fixture.mp4` | generic — `acceptance-generic-fixture.mp4` |
| :--- | :--- | :--- |
| serves | `/direct.mp4`, byte-limit prefix | `/generic-media.mp4` |
| shape | 3 s, 320x240 @ 15 fps | 14 s, 720x576 @ 25 fps |
| bytes | 48 497 (**unchanged**) | ~10.4 MiB, bounded at 32 MiB |
| codecs | `avc1.42E01E` + `mp4a.40.2` | `avc1.42E01E` + `mp4a.40.2` |

`server.mjs` requires **both** (`--media` and `--generic-media`) and has no
fallback from one to the other. Why they had to be split is recorded under
[the first Stage-B `success` attempt](#phase-10d--the-first-stage-b-success-attempt-blocked).

### Observed pinned-yt-dlp behaviour

Measured against `/usr/bin/python3 /usr/local/lib/videofetch/yt-dlp`
(**2026.08.19**) from the retained `videofetch-worker:phase10c3-local` image, in
a disposable container with `--network none` running both the fixture and yt-dlp
over loopback.

All three pages extract as a **single non-live item** (`_type: "video"`, no
`entries`) with exactly one progressive `http`/`https` mp4 rendition and no HLS,
DASH or fragment reference. Their selected media destinations were
`…/generic-media.mp4`, `…/byte-limit-media.mp4?vf_case=<the same id>` and
`http://10.255.255.1/videofetch-denied.mp4` respectively. yt-dlp's own extractor
key is `HTML5MediaEmbed`; the Worker's `extractor` field is application-owned
(`"yt-dlp"`) and is not read from upstream, so `requireGenericStrategy` is
satisfied.

**No `Range` header was issued on any route**, in analysis or download; every
request was a plain `GET` with `Accept-Encoding: identity`, and yt-dlp sent no
`HEAD` at all. The fixture therefore declares `Accept-Ranges: none` and answers
the whole object, rather than carrying an unused partial-content path.

Submitting the **page** produced exactly one media `GET` (analysis fetches only
the page; the download run fetches the page again, then the media once).
Submitting a media URL directly produces two, because the Generic extractor
fetches the URL itself to decide whether it is HTML — acceptance submits pages,
so this does not arise, and the fixture would report `2` rather than hide it.

A full download through the page URL wrote a file whose SHA-256 equals the
generated fixture's exactly, confirming the throttle is a scheduler and not a
transformer. A download of the byte-limit media with `--max-filesize` set far
below the transfer **did not stop it**, confirming against the pinned binary
that the fixture genuinely defeats `--max-filesize` and leaves the application
byte watcher as the only gate.

### Contract mismatch found during fixture provisioning — CORRECTED IN SOURCE

Running the pinned extractor against the fixtures surfaced a real defect in
`src/worker/analysis/ytdlp-analysis.server.ts`. It was **not** a fixture problem,
and it could not be fixed in the fixture or the harness without fabricating codec
metadata or weakening acceptance, so it was left to its own task and review.

> **Status.** Corrected in source by
> `PHASE-10D-GENERIC-REAL-OUTPUT-COMPATIBILITY-001`, which reconciles generic
> analysis AND acquisition with the pinned runtime's real output. The defect is
> recorded here as it was found, because it is the reason the fixture suite
> merged before the live phase could run — not rewritten as though it had never
> existed. **Live Phase 10D has still not been executed:** Stage A, enabling
> generic, and Stage B all remain outstanding, and nothing below is a claim
> about Production.
>
> *Superseded: live Phase 10D has since been executed and accepted, and generic
> execution is enabled in Production — see §11h.*

**D1 — `hasAudio` is unreachable for any video-bearing format.**
`selectCandidates` requires `audio_ext !== "none"`, but yt-dlp 2026.08.19's
`_fill_sorting_fields` sets `audio_ext` to `"none"` on **every** format whose
`vcodec !== "none"`. `audio_ext` is a *sorting* field, not a statement that a
format carries no audio. `buildGenericPresets` requires `hasVideo && hasAudio`
for every video preset, so that condition is structurally impossible for real
output — for any source, not only this fixture. The repository's unit tests pass
only because their format fixture omits `audio_ext` entirely.

**D2 — the HTML5 path never reports a `vcodec`.**
`_parse_html5_media_entries` parses the `<source type="…; codecs=…">`
declaration into `vcodec`/`acodec` and then overwrites it with
`f.update(formats[0])`, where `formats[0]` carries `'vcodec': None`. So `vcodec`
comes back `null` and `hasVideo` is false as well; `acodec` survives.

Reproduced **as the defect stood** by calling the Worker's own
`selectCandidates` and `buildGenericPresets` on the captured documents:

| format shape | candidates | presets |
| :--- | :--- | :--- |
| repository test fixture (no `*_ext` keys) | `hasVideo`, `hasAudio` | `preset:best`, `preset:1080`, … |
| real muxed video (`vcodec` + `acodec` + `audio_ext: "none"`) | `hasVideo` only | **none** |
| real HTML5 (`vcodec: null`) | **none** | **none** |
| real audio-only (`vcodec: "none"`) | `hasAudio` only | `preset:audio`, `preset:mp3` |

**This blocked the live `success`, `byte-limit`, `cancellation`, `shutdown` and
`safe-egress` cases**, all of which call `pickPreset` and fail without one. The
direct regression and the kill-switch case were unaffected.

#### The corrected semantics

The fix is a three-state codec model — the governing rule being that **unknown
is not absent**. `vcodec = null` says the codec identity was not reported;
`vcodec = "none"` says there is no video stream. Only the second proves absence.

| field | `"none"` | a real codec string | `null` / absent / `"null"` |
| :--- | :--- | :--- | :--- |
| `acodec` | audio ABSENT | audio PRESENT | audio UNKNOWN |
| `vcodec` | video ABSENT | video PRESENT | video UNKNOWN |

- **Audio presence is decided by `acodec` alone.** `audio_ext` is retained in
  the raw schema for regression coverage but has no presence authority in either
  direction, because the pinned runtime sets it to `"none"` on every
  video-bearing format.
- **An UNKNOWN `vcodec` may establish video only from coherent source-shape
  evidence**: `video_ext` must be a real container, must equal `ext`, and that
  container must be in the generic VIDEO allowlist. No codec is ever invented —
  `WorkerQualityPreset.videoCodec` stays `null`.
- **Contradictions fail closed.** `vcodec = "none"` with a real `video_ext`, or
  a present `vcodec` with `video_ext = "none"`, make the format non-executable
  rather than being resolved in whichever direction would make it usable.
- **Unknown audio never becomes a muxed claim.** At the time this was written
  that also meant split streams produced no video preset at all. GENERIC-SPLIT-05
  later made an approved video-only + audio-only pair advertisable **in source**
  (see *Split-stream video* above), but it did not weaken this rule by one inch:
  an unknown-audio source is still neither a muxed claim nor a valid split half.
  yt-dlp still never merges.

Analysis and acquisition were corrected **together**, because a preset analysis
advertises must remain selectable by the constrained acquisition subprocess. The
private `GenericSourceSelection` gained an application-owned `videoConstraint`
enum (`codec-present` | `video-ext` | `absent`) recording HOW video presence was
established, and the selector's video half follows it:

```
codec-present   [vcodec!="none"]                          (unchanged, strict)
video-ext       [vcodec!=?"none"][video_ext="<container>"]
absent          [vcodec="none"]                           (unchanged, strict)
```

The `?` is load-bearing. `_build_format_filter`'s predicate returns the
`none_inclusive` group without ever consulting the operator when the field is
Python `None`, so the strict form silently matches **nothing** for an ordinary
muxed mp4 whose codec was not reported. The none-inclusive form accepts an
unknown codec and a later-known one, and still rejects an explicit `"none"`.
`verify-selector.py` proves all of this against the actual pinned binary inside
the image, and `audio_ext` is never constrained by any generic selector.

The enum is Worker-private: it never reaches the browser, Vercel, SQLite, an
HTTP response, a log or an error, and it carries no upstream codec string.

#### Later correction — the audio half (GENERIC-V1-AUDIO-CONSTRAINT-CORRECTION-001, 2026-09-11)

*Added after Phase 10D; the record above is left as it was found.*

The audio side of the same model was still reduced to a boolean. `hasAudio` was
`true` only for a present `acodec`, so UNKNOWN audio was stored privately as
`false` — and the selector rebuilt `false` as `[acodec="none"]`, a filter the
pinned runtime can never match against the `acodec: None` format it came from.
That was unreachable in v1, because no preset is ever built on a source without
proven audio, but it was a representation that could not describe the source
honestly.

The private `GenericSourceSelection` now also carries an application-owned
`audioConstraint` enum, mirroring `classifyCodecState(acodec)` one-for-one. It
is the sole authority for the selector's audio half:

```
codec-present   [acodec!="none"]     (unchanged, strict)
absent          [acodec="none"]      (unchanged, strict)
unknown         [acodec!=?"none"]    unknown or a later-known codec; never "none"
```

`hasAudio` is retained with a narrower, explicit meaning — audio presence is
**proven**, exactly `audioConstraint === "codec-present"` — and the schema
enforces that agreement. `verify-selector.py` proves all three forms against the
pinned binary.

**Advertising did not change.** Unknown audio still never becomes a muxed claim:
every generic video, audio and MP3 preset still requires proven audio, and
analysis now *asserts* that every private selection it emits is
`codec-present` rather than leaving that to its filters. That rule leaves a
**progressive** source whose `acodec` is unknown with no preset at all. That is the ordinary HTML5 page whose
`<source type>` carries no `codecs=` parameter: the pinned runtime reports no
`acodec` key for it (captured in
`src/worker/analysis/testdata/pinned-generic-html5-no-audio-codec.json`).
Re-selecting an unknown state proves nothing about the file, so this correction
does **not** enable those sources. Offering them would need a separate,
product-level decision about the public contract — `WorkerQualityPreset.hasAudio`
is a boolean and cannot state "unknown".

The enum is Worker-private in exactly the same way as `videoConstraint`.

#### Later capability — unknown-audio video presets (GENERIC-UNKNOWN-AUDIO-VIDEO-PRESET-IMPLEMENTATION-001, 2026-09-17)

*Added after the correction above, which is left as it was found.*
**State: CLOSED / DEPLOYED / PRODUCTION ACCEPTED (2026-09-18).** The Production
Worker image `sha256:d6aa8b40…` (source `8b59cdff…`) contains this change. It was
promoted on 2026-09-18 and accepted end to end on the original X/Twitter failure
case (§11h). *History:* this subsection was first recorded on 2026-09-17 as
"IMPLEMENTED IN SOURCE — NOT DEPLOYED", when the Production image did not yet
contain the change. It supports the diagnosed X/Twitter shape; it does not claim
that every X/Twitter post is downloadable.

**Motivation.** `X-TWITTER-FORMAT-COMPATIBILITY-DIAGNOSTIC-001` (evidence SHA-256
`f199d10b4aeac1c185b866533a8f43f1b03445346773d062f9ef59030695352b`; the submitted URL
is deliberately not recorded) found that an X/Twitter video's two progressive HTTPS
MP4 formats passed every eligibility gate with established video, but carried no
`acodec` in the pinned extractor, so the rule above left them with no preset:
"No compatible download". HLS exclusion was not the decisive blocker. The design,
`GENERIC-UNKNOWN-AUDIO-VIDEO-PRESET-DESIGN-001`, selected a Worker-only fallback tier
(Design A).

**What changed.**

- **Unknown audio remains UNKNOWN.** The private `audioConstraint` keeps all three
  states, `hasAudio` still means *proven* audio (`unknown` → `false`), and the
  selector is unchanged (`[acodec!=?"none"]`). `verify-selector.py` §10 re-proves it
  against the pinned binary for the X-shaped progressive format: missing, `None` or
  later-known `acodec` matches, and `"none"` or an HLS twin does not.
- **Fallback tier.** Analysis first builds the proven video fulfilment set: muxed
  sources with a real `acodec`, plus approved split pairs when Worker FFmpeg is
  available. **Only when that set is empty for the whole result** may single
  progressive candidates with established video and `unknown` audio back the
  ordinary video ids (`preset:best`, `preset:2160` … `preset:144`), using the
  existing bucketing and ranking. When any proven fulfilment exists, unknown sources
  affect no video preset, and output is deep-equal to the proven-only document.
  With FFmpeg unavailable, a pair-only document has an empty proven set, so the
  fallback may engage. That is intentional.
- **Proven sources keep priority.** A higher-resolution unknown source never
  displaces a lower proven one.
- **Video-only capability.** Such a preset states `hasAudio: false` and
  `audioCodec: null`. For a generic preset `false` means *not proven*, never *proven
  absent*. The execution plan is `keep-original`, delivered verbatim, with no FFmpeg,
  remux or probe. A silent file is therefore delivered rather than failed.
- **Audio and MP3 remain proven-only.** `preset:audio` and `preset:mp3` still require
  `codec-present`. An unknown source never becomes an audio or MP3 source, a split
  half, or a reason to admit an otherwise-ineligible format.
- **Explicit absent-audio single sources stay out of scope.** A single progressive
  source with `acodec: "none"` is still advertised only as a split video half.
- **HLS stays excluded.** `YTDLP_V1_NATIVE_PROTOCOLS` was exactly `http`, `https` at this
  task (since `GENERIC-SEGMENTED-DASH-EXECUTION-001`, deployed 2026-09-30: the one
  `GENERIC_SOURCE_PROTOCOLS`, which adds `http_dash_segments` and still no HLS, §4k).
- **Enforced three times.** `assertGenericPresetBuild` fails analysis closed on:
  - a public/private audio mismatch;
  - an unknown source behind audio or MP3;
  - an absent single;
  - an unknown video preset while a proven fulfilment exists.

  The planner refuses every mismatched shape with `FORMAT_UNAVAILABLE`, reading the
  private constraint rather than the boolean. `GenericExecutionPlanSchema` itself
  now admits `keep-original` only for the video ladder (proven or unknown audio,
  target equal to source) and for `preset:audio` (proven audio-only). Extractions
  require proven audio.

**Unchanged.**

- the public schema (`src/shared/worker/contracts.ts`, `src/types/media.ts`);
- the direct strategy;
- the UI;
- the acquisition, processing, runtime, systemd and SQLite layers.

**Deployment.**

- **Vercel redeploy: not required.** The source shape already validates under the
  existing DTO: a generic preset with `hasAudio: false` is valid under the current
  strict schema.
- **Worker: deployed 2026-09-18.** The authorized release-image build, candidate
  acceptance and Production promotion are complete (§11h). Rollback is the
  image-only retag to `a3b062a2…` in §9. *(As recorded on 2026-09-17: "Worker: not
  deployed" — superseded.)*

### Temporary Quick-Tunnel verification

Run from the Lima VM, which was **Stopped** before and after. The fixture bound
`127.0.0.1:18099` only (`ss` confirmed `127.0.0.1:18099`, never `0.0.0.0`), and
one separate `cloudflared` process exposed it:

```
/usr/local/bin/cloudflared --config /dev/null --no-autoupdate \
  --url http://127.0.0.1:18099
```

| Check | Result |
| :--- | :--- |
| public origin | HTTPS, HTTP/2, `*.trycloudflare.com` |
| `/healthz` | 200 |
| `/direct.mp4` HEAD | 200, `video/mp4`, `content-length: 48497`, `accept-ranges: none` |
| `/direct.mp4` GET | 200, 48 497 bytes, **hash equals the startup manifest digest** |
| `/generic` | one relative `<source src="/generic-media.mp4">` |
| `/generic-media.mp4` | 200, bytes exact, **14.22 s** — inside the 10–20 s window |
| `/byte-limit?vf_case=…` | media URL carries the same id verbatim |
| `/byte-limit-media.mp4` | 200, **no `content-length`**; `HTTP/1.1 Transfer-Encoding: chunked` on the fixture→cloudflared leg |
| `/byte-evidence?vf_case=…` | this case only: `mediaRequestCount: 1`, `contentLengthPresent: false`, `transferMode: "chunked"`, `bytesServed: 25 148 785` |
| `/byte-evidence` for another id | `404`, not a default |
| `/safe-egress` | one `<source src="http://10.255.255.1/videofetch-denied.mp4">` |

The byte-limit smoke GET was **deliberately aborted at ~24 MiB**. It provisions
the correlation plumbing and proves the absent `Content-Length`; it is **not**
evidence that the >500 MiB guard fires. That claim belongs to the live case.

### Production isolation, measured

Byte-identical before and after — same digest, size, mtime and mode:

```
/etc/cloudflared/config.yml              68d054f233df80c4755ad0d5d5548d6a033052978ec2c69d1b8224f29c26d8df
/etc/cloudflared/videofetch-worker.json  64ad132b8f428ab5a31cfedac86336f191da12199e28d4e7b932881fdb73554e
```

`vf-cloudflared` kept `MainPID=705`, `NRestarts=0` and the same
`ExecMainStartTimestamp` throughout — it was never restarted, and the named
tunnel ran untouched alongside the temporary one. All seven units held their
original states. No DNS record, Access policy, nftables rule or Vercel setting
was read-modified or written.

### Cleanup

The temporary tunnel and the fixture server were terminated, the disposable
workspace was removed, and the smoke case state went with the process. No
listener remains on 18099, the only `cloudflared` process is the original
production one (PID 705), and the temporary hostname returns **530**. The VM was
returned to **Stopped**, its initial power state.


## Phase 10D — the first authenticated Stage-A run (FAILED)

> **Historical run records.** This section and the Phase-10D sections after it,
> through §11g, are dated records of individual runs and remediations,
> preserved as written. Their present-tense statements — generic execution
> "remains DISABLED", Stage B "has not started", PR #41 "not closed live" —
> describe the moment each was recorded. None of their sealed artifacts was
> modified, re-graded or resealed. Phase 10D's closure and the current
> operating state are in §11h.

Run `5e6670a858543d93`, schema `10d-remediation-01`, `live`, against the
reviewed Worker image `sha256:b7b7554c…62b5` at source
`4a537e3cb7403801f39a706ce7bed896c0fe11f7`.

```
verdict   FAIL        PASS 16    FAIL 1    BLOCKED 6
```

**Stage A has not passed. Generic execution remains DISABLED. Stage B remains
unauthorized.** The sealed evidence and its run key are retained unmodified; a
corrected retry must mint a FRESH acceptance run rather than reuse them.

### The deployment transition that preceded it succeeded

The retired `YTDLP_NETWORK_ISOLATED` entry was removed at a stopped-Worker
boundary, the reviewed image was tagged `latest` as the same image object, and
the Worker restarted cleanly — which is itself proof the migration was required,
since the reviewed Worker refuses that variable's presence.

### What the run established about the product

`direct.regression-ready` and `direct.byte-integrity` both PASSED: a real
direct-media job reached `ready` through the live control plane and the signed
delivery matched the controlled fixture byte for byte (48497 bytes,
`44827ff8…1bdd`). Image identity, the `latest` alias, all seven services, the
safe-egress verifier, Python 3.11, Node v22 and `YTDLP_ENABLED` disabled passed
as well.

Transport, HMAC, Cloudflare routing and the Worker's job contracts are therefore
demonstrably healthy — which is what makes the diagnostics failures diagnostic.

### Three harness defects, corrected under REMEDIATION-02

| check | why it failed | correction |
| :--- | :--- | :--- |
| `worker.network-mode` | required `container:videofetch-media-netns`, a string Docker never emits — it stores the resolved 64-hex target id | proves the shared namespace from the Docker target id **and** `readlink /proc/<pid>/ns/net` for both containers |
| `runtime.bundled-ejs` | imported `yt_dlp_ejs.__version__`; pinned 0.8.0 exports only `version` | reads `version`; the reviewed image reports `0.8.0` |
| `worker-env.forbidden-absent` / `worker-env.required-present` | the probe's Python source was a `SyntaxError` — a JavaScript `'\n'` put a real newline inside a `"` literal | the separator is escaped; the probe is now asserted by execution |

All three survived review because the tests mocked them. The regressions now
execute against real Docker containers, a real interpreter and the real image.

### `/api/diagnostics` + `/api/sites` HTTP 500

```
CONTROL-PLANE SOURCE SKEW — STRONGLY SUPPORTED,
DEPLOYED SOURCE IDENTITY NOT DIRECTLY ATTESTED
```

The leading diagnosis, not an attested root cause. No repository defect was
found.

**Established by test.** The historical `WorkerDiagnosticsSuccessSchema` is
`.strict()`, has no `runtime` or `features`, and requires `safeEgress.attested`,
so it rejects the current Worker's response; the current schema accepts it. The
Worker validates its own response with the current schema before sending it, so
a same-commit control plane cannot fail on it. `/api/sites` fails with
`/api/diagnostics` because `loadSites()` calls `diagnostics()`.

**Corroborating.** The deployment (created 2026-08-30 23:10, CLI-deployed)
predates the contract change `506b1b62` (2026-09-02 12:26), and the direct path
passed — ruling out transport, HMAC and routing.

**Not established.** The deployed bundle's source revision: Vercel exposes no
Git metadata for it, and the live rejection was not directly observed. A
compatibility proof is not an incident proof.

Before another live Stage-A retry, the Production control plane must be aligned
with a reviewed source whose diagnostics contract is compatible with the
deployed Worker — under separate deployment authorization.

**No backward-compatibility parsing was added to accommodate the stale
deployment.** Aligning Vercel Production is a separate authorized task, to be
scheduled after this remediation is reviewed and merged.

### Evidence schema

`10d-remediation-01` → `10d-remediation-02`, because four checks now mean
something materially stronger. The old sealed record can authorize nothing:
`verifyRecord` refuses it on the version boundary alone.


## Phase 10D — the corrected Stage-A run (PASSED)

Run `a9ce1c400db8d817`, schema `10d-remediation-02`, `live`, against the same
reviewed Worker image `sha256:b7b7554c…62b5` at source
`4a537e3cb7403801f39a706ce7bed896c0fe11f7`, through the Vercel control plane
after it was aligned to `a40bd7984d18009f349b35bd20c7ff16c26da7f7`.

```
verdict   PASS        PASS 23    FAIL 0    BLOCKED 0    NOT_EXERCISED 0
```

All 23 checks are `required`. `runtime.ytdlp-version` measured `2026.08.19`,
`runtime.python-series` `3.11.2`, `runtime.node-family` `v22.23.2`,
`runtime.bundled-ejs` `0.8.0`. `worker.network-mode` agreed on both the
canonical Docker target id and the `/proc/<pid>/ns/net` identity. The direct
regression reached `ready` with extractor `direct` and delivered the fixture
byte-for-byte (48497 bytes, `44827ff8…1bdd`).

This does **not** replace the first authenticated attempt. Run
`5e6670a858543d93` / `10d-remediation-01` FAILED, and its sealed record and run
key are retained unmodified. Both runs are historical evidence; neither is
rewritten.

**Generic execution remains DISABLED.** `YTDLP_ENABLED` is unset, `/api/sites`
reports `ytdlp: false`, and no Stage B case has been run. A Stage A `PASS` is
not enablement authorization — the artifact is reviewed first.

### Evidence schema

`10d-remediation-02` is **unchanged** by the immutability correction below.
Observer semantics, evaluator semantics, record contents and the deployment
binding are all untouched, so the accepted record stays admissible and the
eventual Stage B joins this exact run rather than minting a new one.

### The evidence-immutability defect, found after the PASS

`PHASE-10D-ACCEPTANCE-EVIDENCE-IMMUTABILITY-001` recorded two behaviours in the
harness that had survived every previous correction:

- a **dry run** given `--evidence` wrote a `mode: "dry-run"` `BLOCKED` stub to
  that path — observed live, replacing operator bytes at the target;
- Stage A, every Stage B case and the aggregation each sealed with an ordinary
  `writeFile`, which truncates an existing artifact.

Together they meant the single durable output of a live acceptance run could be
destroyed by a mistyped path, a repeated command, or a second operator — and the
safest-looking invocation in the harness was one of the ways to do it.

Corrected **before** Stage B: dry runs write nothing, an occupied `--evidence`
target is refused (`lstat`, so a symlink counts as occupied) before any
product-changing work, and the final create is exclusive so a racing writer
loses instead of overwriting. The harness never deletes, truncates, renames or
archives an artifact; choosing a new path is a deliberate operator action.

### The missing-destination gap, closed before Stage B

Review of that correction found the other half still open: `--evidence` was
still **optional** for a live run, and the Stage B case producer only checked
for it *after* it had run. Reproduced at CLI level against the unfixed source:

- live Stage A with no `--evidence` ran to a full `PASS` (exit 0) — minting a
  run key and creating a real direct-media job — and left no record behind;
- a live Stage B case logged in and entered its producer, then returned a usage
  error: real work, no artifact;
- a live aggregate proceeded into `LIVE ACCEPTANCE — stage B (aggregate)` and
  read the Stage-A and case artifacts before any destination was required.

Every live acceptance command now requires `--evidence <path>`, checked together
with the unoccupied-path gate at a single admission point ahead of the login,
the run key and every producer. The path is parsed once there and carried to the
final exclusive write, so the admitted, preflighted and created paths cannot
disagree. Dry runs are unaffected: they never require and never write evidence.

`EVIDENCE_SCHEMA_VERSION` remains `10d-remediation-02` — this changes CLI
admission and durability preconditions, not observer semantics, evaluator
semantics, record shape, HMAC material or the deployment binding. Run
`a9ce1c400db8d817` remains the valid Stage-A authorization artifact, generic
execution remains disabled, and Stage B has not started.

---

## Phase 10D — the first Stage-B `success` attempt (BLOCKED)

Stage A run `a9ce1c400db8d817` passed and remains the valid authorization
artifact. Generic was enabled for the authorized enabled-state window; the
`success` case ran first and exited `BLOCKED`; no case artifact was sealed; the
exact original `worker.env` was restored and generic returned to disabled. The
remaining Stage-B cases and the aggregate were not run.

### The controlled enable/rollback transition itself worked

`worker.env` went from 336 bytes to 355 (`+YTDLP_ENABLED=true`, exactly one
binding added, every original byte preserved as a prefix, `root:root 0400`), the
Worker image stayed `sha256:b7b7554c…` across the transition, all seven services
stayed active, the safe-egress verifier stayed green, and `/api/sites.ytdlp`
followed the deployment in both directions. Rollback restored the file
byte-identically (SHA-256 `167a0477…`, proven by digest and `cmp`).

### What the job did

```
durable status   failed          errorCode   TIMEOUT
extractor        yt-dlp          format_id   preset:best
reached          queued > analyzing > downloading > failed
never reached    processing, uploading, R2 Put, R2 Head, ready commit
```

The public status DTO agreed with the durable row exactly. **R2 and the signing
path were never implicated** — `GET /api/download/:id/file` signs only `ready`
jobs, so its refusal was a consequence, not the cause.

### Root cause

`/generic-media.mp4` served the same 48 497-byte body as `/direct.mp4`, throttled
across 14 s to give the cancellation and shutdown cases an observable
`downloading` window. A body that small is asked for by the pinned yt-dlp in
essentially one socket read, which then spans the whole 14 s — past the
acquisition policy's `--socket-timeout=10`. Two retries later it exited non-zero
and `classifyDownloadFailure` mapped its output to `TIMEOUT`. Measured boundary
on that body: 5 s and 8 s throttles succeed, 11 s and 14 s fail.

The Worker's timeout is **not** widened. The generic route gets its own larger
deterministic fixture, so the same 14 s transfer arrives as many completed reads.
Verified 3/3 against the authorized image: exit 0, exactly one media GET, no
retry GET, byte-identical output, ~16.8 s per acquisition, 89 non-zero
file-size-watcher samples.

### Two readings that were wrong, and how they were closed

**"Three media GETs means three job executions."** No: `claimNextQueuedJob`
selects only `status = 'queued'` and nothing sets a job back to `queued`, so a
failed job cannot be re-claimed. One analysis makes **zero** media GETs and one
successful acquisition makes **exactly one** — both measured. The extras were
yt-dlp's own `--retries=2` attempts inside a single acquisition.

**"`downloaded_bytes` NULL means nothing downloaded."** No: acquisition runs
`--no-progress` (at the time also `--quiet`), so generic progress comes from the
**Worker's own file-size watcher** on the `.part` file, never from yt-dlp's
console.

### The harness reported it in the wrong causal order

`runSuccessCase` called `signedDownload()` without branching on
`finalJob.status`, so a genuinely failed job surfaced as "no object bytes were
delivered through the signed GET". Corrected: a job that did not become `ready`
is reported as a job failure with its canonical `errorCode` and transition
trace, and neither `signedDownload` nor `r2Evidence` runs. Delivery failures stay
delivery failures, for ready jobs only.

`EVIDENCE_SCHEMA_VERSION` and `CASE_SCHEMA_VERSION` remain `10d-remediation-02`:
only fixture bytes and diagnostic ordering changed, not observer semantics,
evaluator semantics, record shape, HMAC material or the deployment binding. Run
`a9ce1c400db8d817` stays admissible, generic execution remains **disabled**, and
Stage B has not been rerun.

---

### The generic fixture digest is an acceptance input

`PHASE-10D-STAGE-B-SUCCESS-BLOCKER-REMEDIATION-001-CORRECTION-01`.

Splitting the fixtures gave the generic route its own locally generated file —
and with it, something the generic case never had before: a digest that is known
before VideoFetch is involved at all. The success case now proves content
identity, not just internal coherence.

```
prepare-media.mjs                       generates BOTH fixtures from the exact image
        ↓  genericSha256, from the file on disk
VIDEOFETCH_ACCEPT_GENERIC_SHA256        set BEFORE the Quick Tunnel is created
        ↓                               and BEFORE any job exists
--stage B --case success
```

Grammar: 64 lowercase hex. Required by the `success` case only — the other
Stage-B cases make no claim about the generic fixture's content and are not asked
for it. A missing or malformed value is refused as a **usage failure before the
producer submits any product request**, so a run that could never produce a valid
record never creates work.

**It is not a source constant, deliberately.** The fixture is regenerated from
the exact Worker image immediately before acceptance; a later reviewed image with
a different but valid FFmpeg/x264 build produces different, equally correct bytes.
Pinning the digest in source would mean editing it for every image — or failing
the run it was supposed to protect. What fixes its meaning is *when* it is
computed, not where it is stored.

`vercel.byte-integrity` now requires `expectedDigest` to be a real digest AND to
equal the delivered digest, on top of the existing three-way length agreement.
The comparison used to be optional, and while it was, a **self-consistent wrong
object** — delivered bytes, durable `fileSize` and R2 `contentLength` all
agreeing with each other, carrying content that was never the fixture's —
satisfied every other clause. Three agreeing lengths prove the pipeline was
internally coherent; they say nothing about which bytes it carried.

`EVIDENCE_SCHEMA_VERSION` and `CASE_SCHEMA_VERSION` remain `10d-remediation-02`:
the record shape already carried `expectedDigest` and the evaluator already read
it, so nothing about Stage-A semantics, the deployment binding or the HMAC
material moved. Accepted Stage-A run `a9ce1c400db8d817` stays admissible. No
successful Stage-B success artifact exists, so no historical success evidence is
invalidated by requiring the field.

---

## 11f. Phase 10D — the live Stage-B `shutdown` finding (FAILED), and its source remediation

`PHASE-10D-WORKER-RESTART-RECOVERY-DETERMINISM-001`.

The Stage-B remediation-02 run produced `success` PASS, `cancellation` PASS,
`byte-limit` PASS and **`shutdown` FAIL**. The recorded `shutdown.json` FAIL is
kept verbatim as historical evidence — it is the artifact that caught a real
Worker runtime defect, and nothing in this section rewrites it.

### What the live run established

| Observation | Value |
| :--- | :--- |
| container restart | exactly one |
| old/new container | different |
| image | same authorized image |
| feature continuity | enabled → enabled |
| captured acquisition group survivors | none |
| `restartObserved` | `true` |
| `lateReady` | `false` |
| durable recovered status | `failed` |
| `errorCode` | `PROCESSING_FAILED` |
| **expected** safe message | `Worker restarted before the job completed.` |
| **actual** safe message | `We couldn't process this video. Try another format or source.` |

The restart itself worked. Descendant termination worked — the captured
acquisition process group had no survivors, so the hardened process-group
containment is *not* implicated and is unchanged by this remediation. What was
wrong was the **durable semantics** of the interrupted job.

### Root cause

```
runtime.shutdown()
  -> executor.abortActiveForShutdown()
  -> AbortController aborts the active execution
  -> media acquisition rejects
  -> JobExecutor.execute() catch
  -> signal.aborted, but the durable job is not `cancelled`
  -> classifyErrorCode()
  -> store.failJob(..., ERROR_MESSAGES.PROCESSING_FAILED)   <-- the defect
  -> the job is terminal `failed`
  -> queue pump drains, SQLite closes
  -> the new Worker starts, store.recover() runs
  -> the row is ALREADY TERMINAL, therefore untouched
```

Two writers could produce the durable outcome of one operator restart — the
dying process's ordinary error classifier, or the next process's startup
recovery — and which one won was a race. Whenever the aborted execution settled
inside `WORKER_SHUTDOWN_GRACE_MS` (the normal graceful case, and the exact live
case) the dying process won, and the operator-restart message was replaced by
the generic processing message.

### The remediation

Operator shutdown now has a semantic outcome distinct from both an ordinary
execution failure and a user cancellation:

| Origin | Durable effect |
| :--- | :--- |
| user cancel | `store.cancelJob()` writes `cancelled`, then execution is aborted; the executor preserves `cancelled` |
| ordinary failure | the operation throws, the executor classifies it, `failJob()` |
| **operator shutdown** | execution is marked shutdown-aborted, media/descendants are killed, the work directory is cleaned, **no terminal state is written**, the active row survives for the next process's `store.recover()` |

`SQLiteJobStore.recover()` is **unchanged**. Its policy was already correct:
`analyzing` / `downloading` / `processing` / `uploading` become
`failed` / `PROCESSING_FAILED` / `Worker restarted before the job completed.` /
stage `Worker restarted`; `queued` stays queued; `ready`, `failed` and
`cancelled` are never reopened. First-terminal-wins is untouched. The fix was to
stop the dying process from racing it.

Provenance is per-execution and structural, not textual: `abortActiveForShutdown()`
adds each controller's `AbortSignal` to a module-private `WeakSet` immediately
before aborting it, and the executor's catch consults that set by object
identity. There is no global "we are shutting down" flag, so a job that was not
actually active and aborted can never be misclassified, and nothing outside the
module — least of all an upstream error payload — can forge the marker. The
catch order is: cancelled first, then shutdown provenance, then ordinary
classification.

### Deployment consequence

This is a Worker **runtime** change. Once it merges, the existing Stage-A
authorization — `expectedSha 4a537e3cb7403801f39a706ce7bed896c0fe11f7`, image
`sha256:b7b7554c…` — **must not** authorize the rebuilt Worker, and Stage B
cannot simply resume at `shutdown`. The required sequence is:

```
new Worker image
  -> FRESH Stage A, PASS bound to the new source SHA + image
  -> FRESH COMPLETE Stage B
       success, cancellation, byte-limit, shutdown,
       safe-egress, direct-regression
  -> disable
  -> kill-switch
  -> aggregate
```

Old Stage-B case artifacts, including the `shutdown` FAIL, remain historical
only.

### Schema

No database migration, no durable schema change, no evidence schema change. The
Worker state schema already expressed the required result — the row shape and
the recovery classification were never the problem.
`EVIDENCE_SCHEMA_VERSION` and `CASE_SCHEMA_VERSION` remain `10d-remediation-02`,
and the `shutdown.job-recovered` assertion is unchanged: it still requires
exactly `failed` / `PROCESSING_FAILED` /
`Worker restarted before the job completed.` The acceptance harness found a real
defect and was not weakened to accommodate it.

---

## 11g. Phase 10D — the fresh Stage-B `success` case, and the lifecycle-observability correction

`PHASE-10D-STAGE-B-LIFECYCLE-OBSERVABILITY-REMEDIATION-001`, as corrected by
its `CORRECTION-01` (which moved the contract version — see **Schema** below).

**Source, test and documentation only.** No Worker runtime file changed, no
image was rebuilt, no acceptance artifact was mutated, and no Stage A or Stage-B
case was rerun to produce this section.

### What the fresh run established

Run **`132658924d1c7a1b`**, schema `10d-remediation-02`, against the repaired
Worker built from source `e4fa646bf7492e16fc8d2733982f708a1e243afb`, image
`sha256:c3995e18dd3c51d6ddb186e3a3186360d24a2053439e067b71c7dec029f878fa`.

Fresh **Stage A: PASS — 23 / 0 / 0 / 0.**

The fresh Stage-B `success` producer then exited `0` with a sealed, valid
artifact:

| Observation | Value |
| :--- | :--- |
| job | `ready` |
| extractor | `yt-dlp` |
| requested format | `preset:best` |
| expected generic digest | matched the delivered digest |
| client bytes | `==` durable `fileSize` `==` R2 `contentLength` `==` fixture bytes |
| R2 object | exists |
| delivery | `303` → presigned |
| sentinel | not leaked |
| feature state | enabled |
| container epoch | continuous |
| **recorded trace** | `queued → analyzing → downloading → uploading → ready` |

`job.lifecycle-complete` reported **`BLOCKED`** because `processing` was not
sampled. Per the stop rule, **no later Stage-B case ran.**

### The correct root cause

**Worker skips `processing`: NO.** The diagnosis "keep-original skips
processing" is false and is deliberately not encoded anywhere in this
remediation. `JobExecutor` unconditionally runs, on every strategy:

```
download
  -> store.beginProcessing(jobId)
  -> executePlan(...)
  -> store.beginUploading(jobId)
```

**Worker durably enters `processing`: YES.** What is short is the state's
*lifetime*, not its existence: for a `keep-original` plan `executePlan` returns
the already-acquired path almost immediately, so durable `processing` can clear
in less than one acceptance poll. The success poll interval is **200 ms**. The
state was durably real and simply was not directly sampled.

Tightening the interval is not the fix, and was not applied. No polling cadence
can guarantee observing a legal near-zero-duration state.

### The load-bearing state-machine invariant

| Store method | Transition |
| :--- | :--- |
| `SQLiteJobStore.beginProcessing` | `downloading → processing` |
| `SQLiteJobStore.beginUploading` | `processing → uploading` |
| direct `downloading → uploading` | **REFUSED — no such transition exists** |

Therefore an observed durable `uploading` on this exact reviewed Worker is
*causal proof* that a durable `processing` previously committed — the store
would have answered `state_conflict` and left the row unchanged otherwise. The
argument is not "we probably missed it"; it is:

```
uploading was observed
        +
uploading can commit only from processing
        =
processing necessarily committed
```

That premise is now pinned executably in
`src/worker/state/sqlite-job-store-execution.server.test.ts` (TEST ONLY — the
store implementation is untouched), which asserts both that
`downloading → beginUploading()` yields `state_conflict` with the row left in
`downloading`, and that the only route to `uploading` is through
`beginProcessing()`.

### The correction

`REQUIRED_TRANSITIONS` still holds **six** states. The lifecycle is *not*
redefined as five, and the property Stage B proves is still the complete durable
six-state lifecycle.

A narrowly named `classifySuccessTransitionTrace()` was added to
`deploy/acceptance/ytdlp-generic/lib/lifecycle.mjs` and is used by exactly one
Stage-B check, `job.lifecycle-complete`. The generic
`classifyTransitionTrace()` is **unchanged and still strict** — the five-state
shape remains `BLOCKED` there — and `classifyCancellationTrace()` is unchanged.

| Success trace | Outcome | `processing` |
| :--- | :--- | :--- |
| All six, in order | `PASS` | directly observed |
| Only `processing` unsampled, with `downloading` and `uploading` observed in that order, ending `ready` | `PASS` | **causally proven** |
| Any other required state missing, or `processing` missing without `uploading` | `BLOCKED` | unproven |
| Backwards through the ladder | `FAIL` | unproven |
| Unknown status value | `FAIL` | unproven |
| Contains `failed` or `cancelled` | `FAIL` | unproven |

Only `processing` gets this treatment, because only it has *both* an
unconditional commit and an enforced immediate successor. Every other required
state is directly observed for its own reason — `queued` is seeded from the
create response, `analyzing` proves the job entered Worker execution,
`downloading` anchors the process-observation window, `uploading` proves the
object-delivery phase began, `ready` proves terminal success — and **no
analogous exemption is authorized for any of them.**

The raw trace is never rewritten. `processing` is not spliced into the recorded
transitions, it stays listed as never sampled, and the check's reason says
*causally proven*, never *observed*.

The **producer is unchanged**: `runSuccessCase()` fabricates nothing, inserts no
artificial delay, emits no synthetic transition, adds no debug endpoint, and the
200 ms interval is untouched. The producer's observation remains truthful.

Cancellation, byte-limit, shutdown, safe-egress, direct-regression and
kill-switch semantics are untouched. `shutdown.job-recovered` still requires
exactly `failed` / `PROCESSING_FAILED` /
`Worker restarted before the job completed.`

### Schema — `10d-remediation-02` → `10d-remediation-03`

`EVIDENCE_SCHEMA_VERSION` moves to **`10d-remediation-03`**;
`CASE_SCHEMA_VERSION` continues to alias it, so Stage A, case records and the
aggregate cannot drift into describing different contracts. There are no
separate Stage-A and Stage-B versions.

The producer payload shape, the raw observations, the HMAC/seal format and the
deployment binding are all unchanged — and that is **not** sufficient to hold
the version. `schemaVersion` names the producer / observer / evaluator
contract, not the JSON shape, and this change alters what an existing sealed
record *means*:

```
the same sealed five-state success trace
graded BLOCKED under 10d-remediation-02
graded PASS    under 10d-remediation-03
```

The HMAC proves *this artifact has not changed since it was produced*. It does
**not** prove *this artifact was produced and evaluated under today's lifecycle
semantics*. Nothing in the record's shape, its fields or its seal distinguishes
the two readings — identifying exactly that situation is the entire reason the
version boundary exists. A `10d-remediation-02` success artifact must never
silently become acceptable under the `10d-remediation-03` evaluator merely
because its shape and its seal both still verify.

Every earlier bump retired artifacts whose **observers** were weaker. This one
retires artifacts whose observers were fine and whose **evaluator** became more
permissive about the very same bytes. A permissive change is the same case
wearing the opposite sign, and is not exempt.

This remains **not** permission to reinterpret an absence as success: the
inference requires the proof-bearing `uploading` observation to be present.

### Existing evidence — historical only

The Stage-A record for run `132658924d1c7a1b`, its run descriptor, and
`stage-b/success.json` are **untouched** — not rewritten, resealed, renamed,
replaced or deleted. **Stage A was not rerun. `success` was not rerun.**

They remain valid history: a cryptographically verifiable account of a Stage-A
PASS (23/0/0/0) and of a Stage-B `success` case that genuinely reached `ready`
with every byte, R2 and delivery proof intact. Nothing is wrong with them.

Under the corrected harness they are **historical only**. `verifyRecord`
refuses each on the version boundary alone, so neither authorizes Stage B nor
counts as current Stage-B case evidence.

The required response to a retired artifact is a **fresh acceptance run** — not
a relabel.

#### What each mechanism actually guarantees

| Mechanism | Guarantee |
| :--- | :--- |
| **Integrity** — the HMAC | The sealed bytes have not changed since somebody holding this run key sealed them. Nothing more. |
| **Contract version** — `schemaVersion` | Which harness semantics may consume an artifact. The only field that can say so, because the seal is silent about it. |
| **Automatic version crossing** | **Refused, and test-detected.** Admission never normalizes, relabels or reseals a retired record on the way in — `validateCaseRecord`, `verifyRecord` and `loadStageA` each leave a refused artifact byte-identical. This is harness behaviour, so it is ours to guarantee. |
| **Manual operator forgery** | **Outside this threat model.** The acceptance run key is local operator-held material, and the provenance contract has always said the seal "is not a defence against an operator who wants to forge their own acceptance — nothing local can be". Whoever holds the key can mint a new record bearing any `schemaVersion`, and its HMAC will verify. |

So *never reseal historical evidence* is an **operating rule**, enforced by
procedure and review — not a property the verifier can enforce. Re-sealing a
retired record does not upgrade or launder it: it constructs a **separate, new
claim**, leaving the original untouched and still refused, and no local check
can establish which harness revision originally measured the facts that new
claim asserts.

This is stated plainly rather than glossed, because a version boundary that is
mistaken for a defence against a key holder would be trusted for something it
cannot do. What it *does* do — stop the harness from silently carrying an
artifact across a semantic change — is the thing the `10D-REM-03` bump needed,
and that part is enforced and tested.

### Operational consequence

> **HISTORICAL / SUPERSEDED PLAN.** Everything under this heading and under
> *PR #41 status* below is the forward plan as written when PR #42 merged,
> preserved verbatim. It was carried out: a fresh Stage A and the complete
> Stage B ran under `10d-remediation-03`, the `shutdown` case live-proved
> PR #41, and Phase 10D closed. Its instruction to finish with generic
> disabled governed Phase 10D only; the persistent enabled state was
> established afterwards by Phase 10E. **None of it is a current
> instruction.** The current record is §11h, below.

No Worker runtime change and no image change is created by this PR. The
accepted Worker runtime remains source `e4fa646b…`, image `sha256:c3995e18…`,
and **no rebuild or redeploy is required**.

After this PR is independently reviewed and merged:

1. start the existing VM if needed;
2. verify the exact `c399…` image remains deployed with generic **disabled**;
3. mint a **NEW** acceptance run / key;
4. run a **fresh Stage A** under schema `10d-remediation-03`;
5. require an exact Stage-A PASS;
6. run a **fresh COMPLETE Stage B**, starting from `success`;
7. the `shutdown` case must live-prove PR #41;
8. restore the exact disabled configuration;
9. run `kill-switch`;
10. aggregate;
11. finish with generic disabled.

**Do NOT resume from `cancellation`. Do NOT reuse the old `success` record.**

The earlier plan — authenticate and re-evaluate the existing `success.json`
under the corrected evaluator, then resume at `cancellation` — is superseded by
the version bump, and for the reason the bump exists: re-grading a
`10d-remediation-02` artifact under `10d-remediation-03` semantics is the exact
operation the boundary refuses.

### PR #41 status

> *Historical — as of PR #42. The live Stage-B re-proof of PR #41 has since
> been executed and accepted within Phase 10D, and generic execution has since
> been enabled by Phase 10E. See §11h.*

The restart-recovery defect of §11f is **not** closed live. It remains:

- **SOURCE-REMEDIATED**
- **UNIT/INTEGRATION-PROVEN**
- **LIVE STAGE-B RE-PROOF NOT YET EXECUTED**

The next live `shutdown` case remains the load-bearing test. Generic remains
**disabled**.

---

## 11h. Phase-10 closure, the SPLIT-08E promotion, the 4 GiB rollout, the unknown-audio promotion, the P1 rendition-inventory rollout, the P2 quality-UI deployment, and current operating state

**Phase-10 records: recorded 2026-09-10 by
`POST-PHASE-10-STATE-OF-RECORD-RECONCILIATION-001`. Split-stream qualification
and the SPLIT-08E promotion: recorded 2026-09-13 by
`SPLIT-08F-PRODUCTION-CLOSURE-DOCUMENTATION-001`, from that promotion's accepted
operator evidence. The 4 GiB rollout record: recorded 2026-09-17 by
`MAX-FILE-SIZE-4GIB-ROLLOUT-CLOSURE-DOCS-001`, from the rollout's accepted operator
evidence. The unknown-audio promotion record, the X/Twitter media-quality
diagnostics and the current-state block: recorded 2026-09-18 by
`GENERIC-UNKNOWN-AUDIO-VIDEO-PRESET-PRODUCTION-CLOSURE-DOCS-002`, from accepted
operator evidence. The P1 rendition-inventory record: recorded 2026-09-19 by
`SOURCE-VS-DOWNLOADABLE-QUALITY-UI-001`, from accepted operator evidence. The P2
deployment record and the current-state block: recorded 2026-09-19 by
`SOURCE-VS-DOWNLOADABLE-QUALITY-UI-001-PRODUCTION-CLOSURE-DOCS`, from that
deployment's accepted operator evidence. The clear-HLS pointer and the
current-state block: recorded 2026-09-26 by
`HLS-PRE-HLS10-DOCS-STATE-RECONCILIATION-001`, from GitHub and accepted operator
evidence (full record §4j).**

All seven reconciliations *record* previously accepted evidence and reproduce none
of it. None started a VM, read `worker.env`, or re-measured Cloudflare or R2 state. SPLIT-08F, the
4 GiB closure, the unknown-audio closure and the HLS reconciliation performed no
Production or runtime operation at all. `SOURCE-VS-DOWNLOADABLE-QUALITY-UI-001` performed read-only
identity checks only, and they matched the accepted evidence:

- `vercel inspect` of the Production alias;
- `docker image inspect` of `latest` and the two retained candidate tags;
- the running Worker container's image id and start time;
- the SHA-256 of each evidence file cited below.

It changed nothing. `SOURCE-VS-DOWNLOADABLE-QUALITY-UI-001-PRODUCTION-CLOSURE-DOCS`
also changed nothing. It performed read-only GitHub checks, a read-only
`vercel inspect` of the Production alias (*accepted provider observation*), and a
SHA-256 of the P2 evidence file, which matched. Evidence classes are named inline —
*GitHub-verifiable*, *repository/source-verifiable*, *accepted
operator-measured Production evidence*, *accepted provider observation*,
*operator-attested*. No secret, account identifier, bucket name, token, HMAC
value, temporary hostname or signed URL appears here, and no closed gate in §11
is reopened.

### Phase 10D — COMPLETE / ACCEPTED

`PHASE-10D-YTDLP-PRODUCTION-STAGED-DEPLOYMENT-AND-LIVE-ACCEPTANCE-001`

| | |
| :--- | :--- |
| Final accepted contract | `10d-remediation-03` — `EVIDENCE_SCHEMA_VERSION`, aliased by `CASE_SCHEMA_VERSION` (*source-verifiable*) |
| Stage A | completed successfully, fresh, under the final contract |
| Stage B | the complete sequence completed successfully under the final contract |
| Accepted requirements | generic success · cancellation · byte limit · Worker restart recovery (`shutdown`) · safe egress · direct regression · final rollback / kill-switch feature state |
| Worker runtime source | `e4fa646bf7492e16fc8d2733982f708a1e243afb` — the PR #41 merge (*GitHub-verifiable*) |
| Worker image | `sha256:c3995e18dd3c51d6ddb186e3a3186360d24a2053439e067b71c7dec029f878fa` |
| Pinned yt-dlp | `2026.08.19` (*source-verifiable*: `src/worker/runtime/ytdlp-runtime.server.ts`) |

*Accepted operator-measured Production evidence*, except where marked. The
sealed final-contract Stage-A and Stage-B artifacts are not stored in this
repository. Their run identifiers and per-check counts are deliberately **not
reproduced** here: this reconciliation could not re-verify them from
repository-accessible evidence, and it does not reconstruct identifiers from
memory. No artifact was modified, re-graded or resealed.

- **PR #41 is live-proven.** The restart-recovery defect of §11f —
  source-remediated by PR #41 — was re-proven by the live `shutdown` case under
  the final contract. The "LIVE STAGE-B RE-PROOF NOT YET EXECUTED" status at
  the end of §11g is superseded.
- **The earlier runs stay history.** Runs `5e6670a858543d93`
  (`10d-remediation-01`, FAILED), `a9ce1c400db8d817` and `132658924d1c7a1b`
  (both `10d-remediation-02`), and their case records — including the
  `shutdown` FAIL that caught the §11f defect — are unchanged. They remain
  inadmissible under `10d-remediation-03` by design (§11g): Phase 10D closed on
  fresh runs, not on relabelled ones.
- **Historical scope of this runtime.** Source `e4fa646b…` and image
  `sha256:c3995e18…` were Production's Worker runtime from Phase 10D until the
  SPLIT-08E promotion on 2026-09-13. They remain this phase's accepted evidence
  and are now the retained rollback asset (§9); they are **not** the current
  Production Worker. The current runtime is in *Current operating state* below.

### Phase 10E — COMPLETE / ACCEPTED

`PHASE-10E-PERSISTENT-ON-DEMAND-GENERIC-ENABLEMENT-001` — *accepted
operator-measured Production evidence.*

| | |
| :--- | :--- |
| Persistent Worker configuration | `/etc/videofetch/worker.env` |
| Accepted file SHA-256 | `3583770c69e0ef7535077ab3d0eda82b1af836c68849dbfde0aa380f8ca459a1` |
| `YTDLP_ENABLED` | `true`, exactly once |
| `YTDLP_NETWORK_ISOLATED` | **absent** — retired; startup-fatal at any value |
| `YTDLP_PATH` | **absent** — retired; startup-fatal if present |
| Persistence | survives a full VM stop/start |
| Worker image | unchanged — the accepted `sha256:c3995e18…` image; no rebuild |

*Historical: `sha256:c3995e18…` remained Production's Worker image until the
SPLIT-08E promotion on 2026-09-13. The accepted `worker.env` SHA-256 above is
unchanged by that promotion — it was re-verified during it, and the promoted
image parses the same file with byte-identical runtime configuration code.*

The committed unit still sets no `Environment=YTDLP_ENABLED`; the value lives
only in `worker.env` (§4i). *Enabled* is now the accepted baseline, so a
missing or `false` value is drift from it.

**`YTDLP_ENABLED` is the operational kill switch.** To disable generic
extraction: remove the line from `/etc/videofetch/worker.env`, or set it to
exactly `false`, and restart `videofetch-worker` only. Direct media keeps
working. Restoring the accepted state means restoring the exact accepted file
(SHA-256 above) and restarting the Worker again.

**Enablement switches a feature; it is not the boundary.** `YTDLP_ENABLED`
decides whether the application offers generic extraction and attests nothing
about egress. Safe egress stays enforced **outside** the Worker — the media
network namespace, its host-owned nftables policy, the policy verifier and the
watchdog (§3, §3a) — which the Worker can neither read nor alter, and which
Phase 9 accepted in situ (§11a).

### Phase 10F — CLOSED / PRODUCTION ACCEPTED

`PHASE-10F-CONTROL-PLANE-503-ERROR-DISAMBIGUATION-001` — PR #43, merge commit
`b4640ff6c92e92c0df2737d5a8c3bfc383837e70` (*GitHub-verifiable*). The contract
is in §1b.

A canonical Worker `HTTP 503` carrying `EXTRACTOR_UNAVAILABLE` is preserved by
the Vercel control plane as `EXTRACTOR_UNAVAILABLE`, and is **not** collapsed
into `WORKER_UNAVAILABLE`. Live Production verification proved exactly that
through the real control plane (*accepted operator-measured Production
evidence*). Because `EXTRACTOR_UNAVAILABLE` is what a non-direct URL receives
when generic extraction is unavailable, that proof ran with the kill switch
temporarily in its disabled state; the accepted Phase-10E `worker.env` is the
persistent state.

The accepted classification is a **strict canonical shape / contract match** —
content type, length, bounded body read, strict schema, exact code and the
canonical message. It is **not** authenticated provenance: it does not prove
that the envelope originated at the Worker, and this boundary has no response
authentication (§1b).

### WorkerClient total-response deadline — CLOSED / DEPLOYED / PRODUCTION ACCEPTED

`WORKERCLIENT-TOTAL-RESPONSE-DEADLINE-HARDENING-001` — PR #44, merge commit
`45c625041389df7e1b37ef6d25a27b9e629ca134` (*GitHub-verifiable*).

One `requestTimeoutMs` budget covers **request start → headers → complete
response-body consumption** — never a fresh budget per phase — for:

- ordinary successful Worker responses;
- non-503 Worker error responses;
- health responses;
- the Phase-10F `503` classifier.

The contract is in §1b. Its primary proof is the deterministic source
regression and mutation suite in `src/web/worker/worker-client.server.test.ts`
(*repository-verifiable*); no synthetic stalled-body live test was required in
Production. Deployed to Vercel Production as
`dpl_BYQq7Jvoqb17HZZodVgzrn1Gt2mC` and accepted there (*accepted
operator-measured Production evidence*).

### Vercel provenance — chain of custody, not Git attestation

Vercel Git integration is **not connected**, so Vercel does **not** attest which
commit a deployment was built from. CLI deployments may nevertheless carry
CLI-recorded Git metadata (`meta.gitCommitSha`, `meta.gitCommitRef`); every
deployment retained on 2026-09-28 does, and each value matches that
deployment's chain-of-custody commit (*provider-observed*). That metadata is
client-supplied: it is **not** provider attestation that the uploaded source
equals that commit. Uploaded-source tree hashes, served-bundle hashes and the
documented chain of custody are separate evidence. *(Corrected 2026-09-28: this
record previously said the deployments carry no Git commit metadata.)* The
source identity of `dpl_BYQq7Jvoqb17HZZodVgzrn1Gt2mC` is **chain of custody**:
it was deployed from a clean worktree of the exact `main` commit
`45c625041389df7e1b37ef6d25a27b9e629ca134` (*operator-attested*).

The same absence is also a safeguard: **a merge to `main` never deploys.** A
Production deployment happens only on explicit Product Owner authorization,
and merging any pull request is not that authorization.

**Production has since moved.** Vercel Production then became
`dpl_BAnK2xRmJgx62dZFByxUTwT6GJ1j`, deployed on 2026-09-11 from `main`
`397f238b9fe6b6ff430d6bf8e805bc0ee8082788` — the same chain-of-custody basis,
still not Git-attested. The SPLIT-08E Worker promotion performed **no** Vercel
deployment and changed no Vercel configuration: the project's safe-state digest
was byte-identical before and after
(`8a85a0e111066fc4f4d2814f9b45187fa13a29cbfe3cd8394d221abb527ee3f0`, a
values-free canonical digest of project, alias, deployment and env-row metadata).
**Worker image identity and Vercel deployment identity are independent**: the
Worker ran `6ce4ce2b…` after SPLIT-08E, `2e6c0cf9…` from the 4 GiB rollout's
Phase 1E (2026-09-17), and has run `8b59cdff…` since the unknown-audio promotion
(2026-09-18), while the control plane still served `397f238b…`. Neither attests the other, and Vercel Production was **not**
source-aligned with `main` at that time. Phase 1E also performed no Vercel
deployment: a read-only `vercel inspect` of the Production alias returned the same
READY deployment `dpl_BAnK2xRmJgx62dZFByxUTwT6GJ1j` before and after
(*accepted operator-measured*). It did not re-measure the project safe-state
digest. The 2026-09-18 unknown-audio promotion likewise performed no Vercel
deployment; `dpl_BAnK2xRmJgx62dZFByxUTwT6GJ1j` remained Production (*accepted
operator-measured*).

**Production moved again on 2026-09-18.** P1's Vercel-first step deployed
`dpl_AFFCLwLiWWfQt6zVbkg8gGC9ZtzU` (created `2026-09-18T14:14:45Z`). It was built
from a clean detached worktree of `main`
`593f47dfffe79f166d40af6575c6130668e56af0`, tree `758ff83f…`. That is the same
chain-of-custody basis, still not Git-attested. `dpl_BAnK2xRmJgx62dZFByxUTwT6GJ1j`
was then retained, READY, as the rollback target; it predates `sourceQuality`, so
it was usable only after a Worker rollback. *(Historical: it is no longer
reachable through Hobby Instant Rollback — §9.)*

The P1 Worker promotion that followed performed no Vercel deployment. Its
stability window sampled the alias on `dpl_AFFCLwLi…` throughout (*accepted
operator-measured*).

From then until 2026-09-19, Vercel Production and the Worker were built from the
same source, `593f47df…`. Merging P2 (PR #64, `02b3f15f…`) put `main` ahead of
Production until P2's separately authorized Vercel deployment.

**Production moved again on 2026-09-19.** P2 deployed
`dpl_BcefWQBrtw7bJuubiQrTr9h38cvq` (created `2026-09-19T06:57:56Z`) from a
pristine detached worktree of `main` `02b3f15f4e4838a64b4ec64c9dd9036145d88478`,
tree `44abfe6e…`. That is the same chain-of-custody basis, still not
Git-attested. One corroboration goes beyond custody: after the deployment, the
alias served client assets whose content-hashed names (`index-D-Aa4fjD.js`,
`routes-gVYt2Xcf.js`) are identical to a local build of that exact tree, and
different from the previous deployment's (*accepted operator-measured*).
At P2, `dpl_AFFCLwLi…` was retained, READY, as the immediate rollback, needing no
Worker rollback, and `dpl_BAnK2x…` as the deeper rollback, with the Worker
ordering of §9. *(Historical: both are now code-compatibility layers only, not
reachable through Hobby Instant Rollback — §9.)*

Vercel Production then served `main` `02b3f15f…` while the Worker still ran
`593f47df…`. That was expected: PR #64 changed no file under `src/worker`,
`src/shared`, `src/services`, `src/web` or `deploy`. Its only change reachable from
Worker code is type-level in `src/types/media.ts` (a type-only import and an
optional field), which is erased at runtime (*repository-verifiable*).

**Since then**, until 2026-09-30, the control plane's uploaded source did not
change. `dpl_BJYRG7…` (2026-09-26), `dpl_YrhkEQC4…` (2026-09-27) and
`dpl_8k6e59…` (2026-09-28; Production until 2026-09-30, now the immediate
rollback target) are provider-recorded redeploys whose uploaded source tree is
identical to `dpl_BcefWQ…`'s (*provider-observed*, 2026-09-28). What
distinguishes them is their creation-time environment snapshots (§9), and the
Worker moved on independently (§11h). On 2026-09-30 the coordinated rollout
deployed new control-plane source, `dpl_DrDdgct3…` from exact `main`
`0f8bff3a…`, whose 566 uploaded files equal that commit's Git blobs
(*operator-measured* against provider file metadata; §11h).

### Split-stream candidate qualification — SPLIT-07 … SPLIT-08D

*Accepted operator-measured evidence, except where marked. None of these
records deployed anything; each ran against the retained candidate image while
Production kept serving `sha256:c3995e18…`.*

| Record | What it established |
| :--- | :--- |
| **SPLIT-07 / 07A** | Release-image acceptance of a real `Dockerfile.worker` build from a verified clean commit: source-to-image identity, container hardening, the pinned runtime, and the SPLIT-06 full path for mp4 **and** webm — offline, deploying nothing. *(The gate as it stood then, schema `-02`. The current `-03` gate also requires a clear-HLS child; see §4g, §4j.)* |
| **SPLIT-07B** | The accepted candidate was retained as `videofetch-worker:rc-6ce4ce2b9146-d3b951d51896` → `sha256:d3b951d5…`. Production untouched. |
| **SPLIT-08A** | The retained candidate ran inside the **real** Production execution-plane topology — the live media network namespace and its safe-egress boundary — as an isolated shadow, with no Production mutation. |
| **SPLIT-08B** | One controlled generic job through the candidate, the real media namespace, the real R2 broker and the real R2 upload lifecycle, ending in an exact-key delete. |
| **SPLIT-08C** | Control-plane delivery integrity end to end: an exact-source Vercel application (a disposable Preview), routing to the candidate, R2 `PutObject`/`HeadObject`, an exact-object temporary `GetObject` signer, a signed GET, delivered SHA-256 equality against the fixture, and normal exact-key deletion — with Production unmutated. |
| **SPLIT-08D** | One bounded **real public YouTube** job (`YE7VzlLtp-4`, `preset:144`) through the candidate's real safe-egress and R2 path. **This does not generalize**: it is one video, one quality and one site — not every YouTube video, not every quality, not every yt-dlp-supported site, and not authenticated YouTube. |
| **SPLIT-08E preflight** | Read-only promotion readiness: zero in-flight jobs, durable-schema rollback compatibility, retention of the historical image, a safe state-snapshot plan, and an unchanged Access/HMAC ingress topology. Digest `866ef2e7…`. |

### SPLIT-08E — Production promotion of the split-stream candidate

`SPLIT-08E-PRODUCTION-PROMOTION-001`, 2026-09-13 — *accepted operator-measured
Production evidence.*

| | |
| :--- | :--- |
| Promoted image | `sha256:d3b951d5189633748cded13016e53c0faf6cdc78392cecde54d60d54adb96b3b`, as `videofetch-worker:latest` |
| Source | `6ce4ce2b9146b226eea7751d69c45e7366ea46b9`, tree `c1c289cd9a38a102f0877adf58e1fc9e27a326a1` (*GitHub-verifiable*; image↔source identity operator-measured) |
| Retained RC tag | `videofetch-worker:rc-6ce4ce2b9146-d3b951d51896` → the same image |
| Rollback asset | `sha256:c3995e18…` → `videofetch-worker:e4fa646bf7492e16fc8d2733982f708a1e243afb` |
| Evidence digest | `427896be60159611c88f2452c69c0fa843502bd9ca5ce9bd2bd3114730845ad4` |

What the transaction established:

- **Data safety.** Every `worker_jobs` row was terminal before the stop; the
  Worker stopped cleanly with no process holding the state files; a
  byte-for-byte state snapshot was taken, manifest-verified and integrity-checked
  on a disposable copy — all **before** `latest` moved.
- **Immutable retag.** `latest` was retagged from the candidate's image **id**.
  Nothing was pulled, built or removed, and the local image-id count was
  unchanged.
- **Exact startup.** The unit's own `ExecStartPre` gates ran unchanged. The new
  container is the exact candidate image in a fresh epoch with zero restarts,
  under the unchanged hardening contract: non-root, `CapDrop ALL`,
  `no-new-privileges`, read-only root filesystem, the exact media tmpfs, state
  mounted rw, the broker directory mounted ro, the numeric broker group, the
  shared media namespace, no Docker socket and no published port.
- **Boundaries.** The broker-GID, safe-egress-policy and designated-DNS verifiers
  all passed after the start, with policy and route fingerprints unchanged, and
  the Worker shares the holder's network namespace.
- **Existing ingress.** The unchanged path — Vercel Production → Cloudflare
  Access service authentication → the named Cloudflare Tunnel → the Worker →
  VideoFetch HMAC — served `/api/diagnostics` and `/api/sites`, and one
  non-durable public analysis returned split-backed presets with
  `capabilities.merge = true`, which the previous image cannot produce.
- **Scope discipline.** No Production download job was created, no R2 object was
  written, no second public source was tested, and no Vercel or Cloudflare
  configuration changed.
- **Closure.** After a bounded stability observation, the transaction's temporary
  assets were removed: the state snapshot was deleted and the dedicated rollback
  tag was untagged, leaving the historical image pinned by its source-SHA tag.

Evidence chain re-verified at promotion (operator-held artifacts; digests only):
SPLIT-07 `50b23244…`, SPLIT-08A `6c03a7a2…`, SPLIT-08B `16e27b58…`, blocked
SPLIT-08C `eaf5c7ca…`, SPLIT-08C0 `2048c87f…`, SPLIT-08C0B `7109ed88…`,
successful SPLIT-08C `06b92473…`, SPLIT-08D `b99be1e4…`, SPLIT-08E preflight
`866ef2e7…`, SPLIT-08E promotion `427896be…`.

**What the promotion did not establish.** Not every YouTube video, quality or
site; not authenticated YouTube; not every yt-dlp-supported site; not long-term
uptime. No deliberate rollback drill was performed — rollback compatibility is
proven by schema and source identity, not by an executed drill. And no Vercel
deployment of `6ce4ce2b…` happened: the control plane is a separate identity and
did not change.

### MAX-FILE-SIZE-4GIB — Production rollout of the 4 GiB limit

`MAX-FILE-SIZE-4GIB-IMPLEMENTATION-001`, rollout Phases 1A–1E, completed
2026-09-17. The phase-by-phase record, including the two historical rollbacks,
is in §2a.

*Evidence classes.* **GitHub-verifiable:** the PR #58 merge `92d80d88…`, the PR #59
merge `2e6c0cf9…` (tree `d1ea2ec5…`), and the committed unit, mount unit, verifier
and documentation contents. **Accepted operator-measured:** the Lima resize, the
workspace provisioning, the installed unit identity, the image identities, the
movement of `latest`, the Production job, and every evidence SHA-256 below. The
evidence files themselves are operator-held and not committed.

| | |
| :--- | :--- |
| Promoted image | `sha256:a3b062a24799932e31ec18afa7af913ce380c871e47267ee59d3feb3ac59fed0`, as `videofetch-worker:latest` |
| Source | `2e6c0cf97a50d06b5d3aebd902ab03c386c01ba4`, tree `d1ea2ec5ac653e3cd3fddde259a82e3dc47a55ab` (*GitHub-verifiable*; image↔source identity operator-measured by release-image acceptance) |
| Retained candidate tag | `videofetch-worker:rc-2e6c0cf97a50-a3b062a24799` → the same image |
| Rollback image | `sha256:d3b951d5189633748cded13016e53c0faf6cdc78392cecde54d60d54adb96b3b` → `videofetch-worker:rc-6ce4ce2b9146-d3b951d51896`, restarted onto the same disk-backed unit (§9) |
| Product limit | 4 GiB — 4,294,967,296 bytes; `MAX_FILE_SIZE` absent, so the reviewed image default is authoritative |
| Product media workspace | 10 GiB disk-backed ext4 at `/srv/videofetch/media/workspace`, bound at `/tmp/videofetch`; no Product media tmpfs |
| Phase-1D candidate acceptance | `worker-image-acceptance.txt` `ad578c914eb159e8e324468b8d08246f90be84e7ad7b631253cce3fc81833e4a`; release record `3de45866a86d62d46876c3cd6ce9f8599f6a74fdb695100d9a524f5c0279100f` |
| Phase-1E promotion evidence | `production-promotion.txt` `aca50a8e0bb3ddb44d2348109d344fb5fa377d32184fe28327558d6e747f547d` |

What Phase 1E established:

- **Immutable retag.** `latest` moved from `d3b951d5…` to `a3b062a2…` by retagging
  the candidate's image **id**, after a quiescence check. The candidate and
  rollback tags were unchanged.
- **Exact startup through the accepted unit.** The Worker restarted through the
  existing disk-backed unit, with no unit edit. The broker-GID and safe-egress
  gates, stale-container removal and `vf-media-workspace-verify --wipe` all ran,
  and the Worker's own startup-capacity gate (≥ 2 × `MAX_FILE_SIZE`) passed. The
  new container runs the exact candidate id with zero restarts, bound to the disk
  workspace with no tmpfs.
- **The live limit.** A read-only probe inside the running Worker reported
  `MAX_FILE_SIZE` absent, `DEFAULT_MAX_FILE_SIZE_BYTES=4294967296`, and an
  effective configuration of `4294967296` from both configuration readers.
- **One controlled Production job.** One direct-media job reached `ready`
  through the normal broker upload, with no Worker restart or failure. The
  workspace was left in its documented post-job form: an empty `jobs/` root owned
  `1000:1000`, checked numerically. Its R2 object was left to normal expiry.
- **Stability.** The broker, egress, DNS and workspace verifiers, Worker health
  and the named tunnel stayed healthy through a post-job observation window, with
  the same container epoch.
- **Scope discipline.** No Worker unit, `worker.env`, Vercel, Cloudflare or R2
  configuration changed. No multi-GiB transfer was run: the live 4 GiB state rests
  on source and image identity, the live configuration probe, the startup-capacity
  gate, the workspace verifier and the small real job.

**What the rollout did not establish.** No 4 GiB object was transferred, so
end-to-end bandwidth and time behaviour at the ceiling is unexercised in
Production. The `DOWNLOAD_TIMEOUT` of 600 s implies about 57 Mbit/s sustained
for a full 4 GiB direct acquisition (§2a). No deliberate rollback drill was
performed.

### GENERIC-UNKNOWN-AUDIO-VIDEO-PRESET — Production promotion and X/Twitter acceptance

`GENERIC-UNKNOWN-AUDIO-VIDEO-PRESET-PRODUCTION-PROMOTION-001`, 2026-09-18 —
**COMPLETE / PRODUCTION ACCEPTED**. The capability itself is described in §11d.

*Evidence classes.* **GitHub-verifiable:** PR #61, merge `8b59cdff…` (tree
`e0ba8a60…`, parents `60a9c9ac…` and `021d45b9…`, signature valid). **Accepted
operator-measured:** the candidate identity, the retag, the restart and its
downtime, the before/after discriminator, the Production job, the delivered bytes,
and every evidence SHA-256 below. **Operator-attested:** the browser playback
observation. The evidence files are operator-held and not committed.

| | |
| :--- | :--- |
| Promoted image | `sha256:d6aa8b404d015e72bb216f364b900271521d44f66bae672bd012d4239fc52b0e`, as `videofetch-worker:latest` |
| Source | `8b59cdffbfe506ff51705b8659cfeb99df82494b`, tree `e0ba8a605e994fa3ee00ae31ddd14b4ef8fb69c9` (*GitHub-verifiable*; image↔source identity operator-measured by release-image acceptance) |
| Retained candidate tag | `videofetch-worker:rc-8b59cdffbfe5-d6aa8b404d01` → the same image |
| Prior Production — immediate rollback | `sha256:a3b062a24799932e31ec18afa7af913ce380c871e47267ee59d3feb3ac59fed0` → `videofetch-worker:rc-2e6c0cf97a50-a3b062a24799` |
| Candidate acceptance | `3a18b252b753bcfef0445d8ad981c66256388ead3cac67c5688712f22c15cfe5` |
| Release decision | `961649ecfe128b5b0ea885fb97cf56d2e731c3e0987e96cf5967b70f308a4562` — accepted the candidate with the bounded `NODE22-GENERIC-EXECUTION-TEST-LIVENESS-001` exception (§11) |
| Production promotion | `0d7a8251c285a4bd37587145617e8c6e845f63a7315914e1d793ab6a5b88e837` |

What the promotion established:

- **Immutable retag.** The promotion started at `2026-09-18T04:56:45.352Z`.
  `latest` moved from `a3b062a2…` to `d6aa8b40…` by retagging the candidate's image
  **id**; the candidate and rollback tags were unchanged.
- **One service restart.** Only `videofetch-worker.service` was stopped and
  started, through the existing disk-backed unit and its `ExecStartPre` gates. The
  measured health downtime was ≈ 2.928 s. The new container runs the exact
  candidate id with zero restarts.
- **Health and boundaries.** Worker health and the broker-GID, safe-egress and
  media-workspace verifiers passed after the restart, and the post-promotion
  stability window passed. No rollback was required.
- **Scope discipline.** No Vercel, Cloudflare, R2, systemd-file, `worker.env`,
  Lima, nftables or source configuration changed.

**The discriminator — the original X/Twitter failure case.** The operator's
original post (its URL is deliberately not recorded) was analyzed through the
public control plane on the old image and on the new one:

| | before — `a3b062a2…` | after — `d6aa8b40…` |
| :--- | :--- | :--- |
| Source recognized, analysis succeeded | yes | yes |
| Presets / formats | 0 / 0 — the browser showed "No compatible download" | `preset:best`, `preset:360`, `preset:240` |
| `preset:best` | — | MP4, 360p class, `hasAudio: false`, `audioCodec: null` |

**One real Production job.** Its observed status trace was
`queued → analyzing → downloading → uploading → ready`, in about 5 s. `processing`
was not sampled for this fast `keep-original` job; its durable commit is causally
proven under the accepted lifecycle rule (§11g). At source `8b59cdff…`,
`beginUploading()` is legal only from `processing`, so the durable lifecycle was
`queued → analyzing → downloading → processing → uploading → ready`. The ready
download answered `303` to a presigned R2 GET, which returned a valid MP4 of
**774,763 bytes**: H.264 848×384, 30 fps, ≈ 59.866 s of video, with an AAC audio
stream actually present. No FFmpeg or ffprobe process ran during the job, and the
per-job workspace held a single file, as `keep-original` requires.

**Browser acceptance** (*operator-attested*). The operator analyzed the post and
downloaded it, and the video and its audio both played.

**`hasAudio: false` means *audio was not positively proven during analysis*.** It
does **not** mean that the final media is known to contain no audio. For this
X/Twitter shape the pinned extractor reports no audio codec, so the fail-closed
tri-state keeps audio `unknown`. `keep-original` then delivers the untouched
source, which in this case does carry AAC audio.

### X/Twitter media-quality diagnostics (2026-09-18)

After the acceptance, the operator reported that downloaded X/Twitter video looked
less smooth than playback on X. Three read-only diagnostics followed. None changed
the Product, Production or any provider state. Each ran in disposable containers
or an isolated temporary browser profile, and temporary media was deleted. They are
*accepted operator-measured evidence*, not GitHub-verifiable runtime proof.

#### The original post — NO PLAYBACK DEFECT FOUND

- `X-TWITTER-PROGRESSIVE-VS-PLAYER-QUALITY-DIAGNOSTIC-001` (evidence
  `d7e184803fbc4de48efdb594ce147997e0d318466a22a4421045d6ea844b2017`) compared the
  accepted file with X's **anonymous** HLS ladder. The progressive MP4 and X's top
  HLS rendition are the same encode: H.264 Main L3.0, 848×384, 30/1 CFR, 1796
  frames, ≈ 31.8 kbps of video. It classified the perceived difference as
  `PLAYER_RENDERING_DIFFERENCE`. That was an **interim** reading, bounded to the
  anonymous ladder — not the final conclusion.
- `X-TWITTER-AUTHENTICATED-BROWSER-STREAM-DIAGNOSTIC-001` (evidence
  `a6b9d22d41f27f2d068491ba1666f9500bc656fd07a257aad6dc560213bb0ef4`) inspected a
  real logged-in browser session:
  - the logged-in ladder matched the anonymous one: two variants, 848×384 and
    596×270, with no `FRAME-RATE`;
  - the player played the 848×384 rendition, after a brief pre-playback start-up
    fetch of 596×270 that was never shown;
  - the browser presented exactly 30 fps — 540 of 540 frames at 33.333 ms steps —
    with 0 dropped and 0 corrupted frames;
  - no 60 fps rendition exists;
  - the rendition's segments are the same encode as the downloaded file;
  - in the same browser, the accepted VideoFetch file presented identically.

  Its privacy architecture: an isolated temporary browser profile, credentials
  entered only by the operator, no cookie exported or persisted, and the profile
  deleted afterwards. No account identifier is recorded.

**Final closure for the original post: NO PLAYBACK DEFECT FOUND.** There is no
authenticated rendition advantage, no frame-rate gap, no bitrate gap, no timing or
cadence defect, no VideoFetch alteration, and no HLS benefit for that source. This
is a finding about that post, not a claim about all X/Twitter posts. The operator's
perceived-smoothness comparison turned out to have been made with a *different*
downloaded video, examined next.

#### A second post — SOURCE_ALREADY_IRREGULAR

`X-TWITTER-JONATHAN-TIMING-RENDITION-DIAGNOSTIC-001` (evidence
`a1c8050be7005622af6c75dd9f712c62f015579dfaa6170ded7da7312d20ec6f`) examined a
second, separately authorized X/Twitter post (URL not recorded) whose downloaded
file plays with visible stutter.

- **The downloaded file.** 38,257,789 bytes (SHA-256 `98cc2dfa…`). H.264 High
  L4.0, 1560×720, `r_frame_rate` 60/1, average ≈ 27.131 fps. 7183 frames and 89
  keyframes, ≈ 1018.5 kbps of video. AAC-LC, 48 kHz stereo, ≈ 128 kbps.
- **Its frame cadence.** Median interval ≈ 33.54 ms, p95 ≈ 51.72 ms, p99
  ≈ 52.80 ms. About 47.1 % of intervals are more than 10 % off nominal, and about
  2423 are near 50 ms. There are no duplicate timestamps and no corruption. The
  intervals cluster on a 60 Hz grid (≈ 17 / 33 / 50 ms), spread evenly through the
  video.
- **X's ladder.** Progressive 584×270, 780×360 and 1560×720, with corresponding
  HLS video variants at 270, 360 and 720. No `FRAME-RATE` is advertised.
- **Current selection.** `preset:best` and `preset:720` select the progressive
  1560×720 MP4 as a single source, `keep-original`, with no processing. This was
  derived with the image's own analysis and planning functions.
- **Media-level proof.**
  - The selected progressive source, downloaded for the diagnostic, is
    **byte-identical** to the downloaded file: the same SHA-256, with all 7183
    packets and frames corresponding.
  - X's 1560×720 HLS rendition decodes to the same frames. Its intervals are
    identical tick for tick, with the long gaps at the same positions; only the
    container packaging differs.
  - Every **observed** rendition — progressive and HLS, at 270, 360 and 720 —
    carries the same irregular timing.
- **X's own player.** It switched from 780×360 to 1560×720 and presented
  ≈ 26.2 frames per media second, with ≈ 45.2 % irregular steps. Every presented
  frame fell exactly on a source timestamp, so the player does no smoothing.

**Evidentiary boundary.** Every rendition observed in X's public progressive and
HLS ladder carries the same irregular cadence, and the exact progressive 1560×720
source selected by VideoFetch is byte-identical to the downloaded file.
**Authenticated-only rendition availability for this exact source was not
directly observed:** X refused the login in the temporary browser, so the browser
measurement ran logged out, with the operator's approval. **No evidence supports a
VideoFetch acquisition, timing or rendition-selection defect.** Classification:
`SOURCE_ALREADY_IRREGULAR` — `NO_VIDEOFETCH_TIMING_ALTERATION`, and no inferior
observed rendition was selected.

#### Product and HLS implications

- **The original post.** VideoFetch now works correctly for it, and no quality fix
  is required.
- **The second post.** The downloader preserved the source faithfully, and no
  better observed rendition exists; the source itself has uneven timing. Making it
  look smoother would need a **separate, opt-in** transformation such as retiming
  or frame interpolation. Such processing changes the source and synthesizes or
  redistributes motion. It is not a bug fix, it is not implemented, and it must not
  become the default `Best` behaviour.
- **HLS.** Neither diagnosis supports adding HLS support. On the original post the
  top HLS rendition is effectively the progressive encode; on the second post every
  observed HLS rendition carries the same irregular timing. Enabling HLS would
  improve neither case. HLS may still matter for HLS-only sources, but that is a
  separate architecture and product question.
  *(Recorded 2026-09-18 and unchanged. That separate question was taken up
  afterwards. Clear-HLS v1 was implemented in source (HLS-7) and, on 2026-09-26,
  deployed to Production (HLS-10, §4j).
  It does not revisit either diagnosis above.)*

### GENERIC-SOURCE-RENDITION-INVENTORY — Vercel-first rollout and Production promotion

`GENERIC-SOURCE-RENDITION-INVENTORY-001`, 2026-09-18 — **CLOSED / DEPLOYED /
PRODUCTION ACCEPTED**. The contract is described in
`docs/architecture/worker-api-contract.md` (`VideoMetadata.sourceQuality`).

*Evidence classes.* **GitHub-verifiable:** PR #63, merge `593f47df…` (tree
`758ff83f…`, parents `d3a967b7…` and `30e2cd3e…`, signature valid). **Accepted
operator-measured:** everything else below. The evidence files are operator-held
and not committed.

| Step | Result | Evidence SHA-256 |
| :--- | :--- | :--- |
| A — control plane first | Vercel `dpl_AFFCLwLiWWfQt6zVbkg8gGC9ZtzU` deployed from `593f47df…`. The then-live Worker `d6aa8b40…`, which omits the field, analyzed through it and delivered one `preset:best` job (774,763 bytes). 0 5xx | `71330e0850ee5172397875e4dc8b32177e040e51a8175dbec276f563f7203b52` |
| B — Worker candidate | `sha256:5925515f…` accepted as `videofetch-worker:rc-593f47dfffe7-5925515fb002`. On all 28 identity scenarios, its presets, selections, execution plans and yt-dlp selectors equal the pre-P1 golden record and the Production image. All 25 malformed contract variants were rejected | `cbce939fb4dc8c5fc2082692eee4c81bc01afc2cb084c3a59c82d9f1bc442a8b` |
| C — first promotion, 20:30Z | **ROLLED_BACK** automatically to `d6aa8b40…` after ≈ 21 s. The one failing gate compared `HostConfig.Binds` in order, and Docker records the unit's binds in a nondeterministic order: a false negative. No public analyze or job ran | `2a95f80619b800e9652999c31575856c9733abd47d579ad8e871bd0626ce804e` |
| C — retry, 21:00Z | **SUCCESS**, no rollback | `f143de781e4a28e004af4f12479d6fd82c6e633b4a2d9eb112e111b1db13ba2d` |

What the retry established:

- **Immutable retag.** At `2026-09-18T21:00:04.504Z`, `latest` moved to
  `5925515f…` by retagging the candidate's image **id**. Every other tag was
  unchanged.
- **One service restart.** Only `videofetch-worker.service` was stopped and
  started, through its existing `ExecStartPre` gates: stop 450 ms, start 248 ms,
  health downtime ≈ 1.896 s. The new container runs the exact candidate id with
  zero restarts.
- **A corrected posture gate.** Ordered fields are compared exactly. Docker's
  unordered collections are canonicalized first: mounts are compared as full
  tuples sorted by destination, type and source. The gate also self-tests on the
  live inspect. The old and candidate postures were equivalent, with no difference.
  The raw `.Mounts` order even varied between consecutive inspects of **one
  unchanged container**, which is why the first attempt's ordered comparison was
  unsound.
- **Live `sourceQuality`.** One authenticated analyze of the original X/Twitter
  post (its URL is deliberately not recorded) went through
  `videofetcher.vercel.app`. It returned
  `{observedMaxHeight: 384, deliverableMaxHeight: 384, withheld: [unsupported_protocol ×2, max 384], protectedUnenumerated: false, maybeProtectedObserved: false}`.
  Vercel's strict schema accepted it, and it reached the browser-facing response
  intact. `preset:best`, `preset:360` and `preset:240` were unchanged. At that
  acceptance point, on a Production image that predates every HLS step, the two
  HLS renditions stayed inventory-only.
- **One Production job.** The `preset:best` job's observed status trace was
  `queued → analyzing → downloading → uploading → ready`, in ≈ 5.3 s. `processing`
  was not sampled. At source `593f47df…`, `beginUploading()` is legal only from
  `processing`, so `processing` committed before `uploading`: the durable
  lifecycle was `queued → analyzing → downloading → processing → uploading →
  ready`. The file route answered `303` to a presigned R2 GET, which delivered
  774,763 bytes with SHA-256 `8ee08a22…`, byte-identical to the pre-P1
  deliveries of this post (H.264 848×384 plus AAC). No FFmpeg or ffprobe ran
  during the job.
- **Stability and scope.** VM stability passed 22/22 over ≈ 314 s, Vercel passed
  11/11, there were 0 5xx, and the close checks passed 30/0. No Vercel,
  Cloudflare, R2, systemd-file, `worker.env`, Lima or nftables change was made.

**`deliverableMaxHeight` is a source height, not a rung.** For this post it is
384, the delivered file's real height, while the preset that delivers it is the
360p rung. P2 (`SOURCE-VS-DOWNLOADABLE-QUALITY-UI-001`, §11) therefore labels
the selection by the preset's rung, "Best downloadable — 360p". It shows no
higher-quality notice, because the withheld renditions are the same height.

### SOURCE-VS-DOWNLOADABLE-QUALITY-UI — Vercel Production deployment and acceptance

`SOURCE-VS-DOWNLOADABLE-QUALITY-UI-001`, 2026-09-19 — **CLOSED / DEPLOYED /
PRODUCTION ACCEPTED**. The browser semantics are described in
`docs/architecture/worker-api-contract.md` (browser presentation of
`VideoMetadata.sourceQuality`).

*Evidence classes.*

- **GitHub-verifiable:** PR #64, merge `02b3f15f…` (tree `44abfe6e…`, parents
  `593f47df…` and `63145af7…`, signature valid).
- **Repository/source-verifiable:** the P2 semantics and their tests at that
  commit: `src/lib/source-quality-ui.ts` with its unit tests, the render tests, and
  the download-option identity tests.
- **Accepted provider observation:** Vercel reports `dpl_BcefWQ…` READY, target
  production, behind `videofetcher.vercel.app`. This closure re-observed it
  read-only.
- **Accepted operator-measured Production evidence:** everything else below. The
  record is
  `/var/tmp/p2-quality-ui-vercel-production-20260919T072939Z/production-deployment.txt`,
  SHA-256 `7fce201ed8fa4ba844b2730ec2fe7dc04ae97def0168d627134e684a9471e5f1`. The
  file is operator-held and not committed; this repository cannot verify it.

| | |
| :--- | :--- |
| Production source | `main` `02b3f15f4e4838a64b4ec64c9dd9036145d88478`, tree `44abfe6e90c0d9ce5bd9eae8af6140e3f39e7ff9` |
| Production Vercel | `dpl_BcefWQBrtw7bJuubiQrTr9h38cvq` (`videofetcher-b3kai5ndw-…`), created 2026-09-19T06:57:56Z, READY, production |
| Immediate Vercel rollback at P2 (historical) | `dpl_AFFCLwLiWWfQt6zVbkg8gGC9ZtzU` — retained, READY, not used; needed no Worker rollback. Now a code-compatibility layer only, **not** reachable through Hobby Instant Rollback (§9) |
| Production Worker | unchanged: `sha256:5925515fb002cd7203228325e1d30fd5987eafde3043ca1663162b9fe04df21e` (source `593f47df…`, `videofetch-worker:rc-593f47dfffe7-5925515fb002`) |
| Immediate Worker rollback | unchanged: `videofetch-worker:rc-8b59cdffbfe5-d6aa8b404d01` → `sha256:d6aa8b404d015e72bb216f364b900271521d44f66bae672bd012d4239fc52b0e` |

What the deployment established:

- **Exact source, one deployment.** Before deploying, the gate at the exact
  commit passed: `tsc --noEmit` exit 0, the focused P2 tests 60 pass / 0 fail, a
  successful build, and a clean `git diff --check`. A sourcemapped client build
  carried no module from `src/worker`, `src/web`, `src/services` or any
  `*.server.ts`. The type-only contract import was erased: `src/types/media.ts`
  does not appear in the client bundle. Exactly one Vercel Production deployment
  was made, with no env, project or domain change.
- **Smoke.** The shell and `/api/health` returned 200. Without a session,
  `/api/sites`, `/api/diagnostics` and `/api/analyze` returned 401
  `ACCESS_REQUIRED`, which is the correct gating. The private login succeeded,
  and with the session `/api/sites` and `/api/diagnostics` returned 200. The
  diagnostics described the existing Worker.
- **Live P1 data.** One authenticated analysis of `authorized-original-x-case`
  (the established X/Twitter case; its URL is deliberately not recorded) returned
  `formats: []`, the presets `preset:best`, `preset:360` and `preset:240`, and
  `{observedMaxHeight: 384, deliverableMaxHeight: 384, withheld: [unsupported_protocol ×2, max 384], protectedUnenumerated: false, maybeProtectedObserved: false}`,
  unchanged from the P1 acceptance.
- **Live P2 page.** Measured in a real authenticated browser running the
  deployed bundle:
  - The selection read "Best downloadable — 360p", and no "Best available" label
    was shown for `preset:best`.
  - There were exactly three options, one per preset.
  - "Higher source quality detected" was **not** shown, because 384 equals 384.
  - The Advanced switch was disabled, with the visible copy "Advanced unavailable
    for this source".
  - No 384p option and no HLS or DASH option was selectable.
  - There were no console or page errors.
- **Selection identity.** The displayed "Best downloadable — 360p" was the option
  for `preset:best`, and the one create request submitted
  `formatId: "preset:best"`.
- **One Product job.** The browser's recorded status trace was
  `analyzing → downloading → uploading`. The recorder missed the final poll;
  `ready` is established by the ready card and by the file route's `303`, both
  of which require a `ready` job. `queued` and `processing` were not captured.
  The durable lifecycle was nevertheless the full
  `queued → analyzing → downloading → processing → uploading → ready`: at the
  unchanged Worker's source `593f47df…`, `analyzing` is entered only from
  `queued` and `uploading` only from `processing`. The file route answered
  `303` to a presigned R2 GET, which delivered 774,763 bytes, byte-identical to
  the P1 acceptance (SHA-256 `8ee08a22…`). The file validated as MP4 with H.264
  Main 848×384 at 30 fps and AAC-LC stereo, ≈ 59.9 s.
- **Stability.** 12 samples over 6 m 19 s. The alias stayed on `dpl_BcefWQ…`,
  READY, and the shell, `/api/health` and Worker health returned 200 throughout.
  The deployment's runtime logs showed 0 5xx and 0 error-level rows. Every 401 was
  a deliberate probe.
- **Worker continuity.** The image, container and start time were the same before
  and after, with 0 restarts, Worker health at 200 and all three boundary
  verifiers passing: PRODUCTION WORKER — UNCHANGED. No rollback was required.

**Positive-gap proof — `HIGHER-QUALITY NOTICE — DEPLOYED SOURCE VERIFIED / NOT
LIVE-THIRD-PARTY EXERCISED`.** The live case cannot show the notice, because
384 = 384. The deployed source was therefore rendered deterministically for
observed 2160 and deliverable 720. It shows "Best downloadable — 720p" and
"Higher source quality detected", with "Highest observed: 2160p" and
"Best downloadable: 720p", plus the application-owned explanation for an
unsupported stream type. No 2160p option is created. This is a render of the
deployed source, **not** a live observation of a third-party source.

**Unknown-resolution proof — `UNKNOWN-RESOLUTION UI — DEPLOYED SOURCE VERIFIED`.**
For one executable `preset:best` with no resolution, the deployed source shows
"Best downloadable" with no invented resolution, and the notice "Resolution
unavailable". Download stays enabled, and Advanced is unavailable because the
analysis returned `formats: []`.

**Direct / legacy behavior, as deployed.** Without `sourceQuality`, preset labels
keep their legacy values and no source-quality notice is added. Advanced
availability does not depend on `sourceQuality`; it follows `formats`. With
`formats: []` Advanced is unavailable, and with real formats (direct analysis) it
is available. So a page without `sourceQuality` is not byte-for-byte legacy:
Advanced is the deliberate difference.

**Scope.** P2 made the existing capability more truthful and added none:

- at P2, HLS and segmented DASH were not implemented and were inventory-only.
  Clear-HLS v1 was implemented in source later, by HLS-7, and deployed to
  Production by HLS-10 on 2026-09-26 (§4j). Segmented-DASH split halves were
  implemented in source later by `GENERIC-SEGMENTED-DASH-EXECUTION-001` and
  deployed to the Production Worker on 2026-09-30, release-image qualified
  (§4k, §11h);
- `observedMaxHeight` is not a provider's absolute maximum;
- protected (DRM) renditions are not downloadable;
- acquisition, processing and Worker execution are unchanged;
- Advanced is not a browser for every generic yt-dlp format.

One operator-side finding: an operator-owned historical acceptance secret file was
found stale. It is not a Product or deployment defect and is outside repository
state. The acceptance used a freshly supplied secret, which was deleted afterwards.
The one open observation at P2 was the size estimate,
`SOURCE-FILESIZE-ESTIMATE-DRIFT-001` (§11). It has since closed: it was deployed
and accepted in Production on 2026-09-27 (record below).

### Clear-HLS v1 — source and retained-candidate state before HLS-10 (historical)

*Recorded 2026-09-26 by `HLS-PRE-HLS10-DOCS-STATE-RECONCILIATION-001`, and
superseded later that day by the HLS-10 record below. The full record is §4j.*
At that point clear-HLS v1 was **implemented in merged source** (HLS-7 activated
it; `main` was `f0b47bd5…`) and **qualified in a retained release candidate**
(HLS-9B retained `videofetch-worker:rc-f0b47bd567dd-e5b1144c0a7c` →
`sha256:e5b1144c…` after SPLIT-07 `-03` PASS 47/47). It was **not yet
deployed**:

- HLS-10 had not begun;
- `videofetch-worker:latest` had not moved;
- the running Production Worker was still `sha256:5925515f…`, which contains no
  clear-HLS code;
- no real public HLS source had been accepted through an HLS-capable Production
  Worker.

The pre-HLS-10 package-drift audit found only the `libssl3`/`openssl` version
pair changed, with no downgrade. That drift was accepted as non-blocking for
promotion preparation, which was not Production acceptance.

### HLS-10 — clear-HLS v1 Production promotion and real-source acceptance

`HLS-10-PRODUCTION-PROMOTION-REAL-SOURCE-ACCEPTANCE-001`, 2026-09-26 —
**CLOSED / PASS / PRODUCTION ACCEPTED** (*accepted operator-measured*, not CI).
The full record is §4j; in brief:

- **Promotion.** The qualified HLS-9B image `sha256:e5b1144c…` (source
  `f0b47bd5…`, not rebuilt) was retagged by immutable id as
  `videofetch-worker:latest` at 16:05:26.998Z, and only
  `videofetch-worker.service` was restarted. The previous Production image
  `sha256:5925515f…` became the immediate rollback; it has been a deeper rollback
  since 2026-09-27, when `sha256:e5b1144c…` itself became the immediate rollback
  (record below). No rollback was needed.
- **Boundaries.** Every execution-plane unit stayed active, and the egress
  verifier passed before, after and at the end. The names-only credential-custody
  check passed immediately after the promotion and at the end, on one stable
  Worker epoch (NRestarts 0).
- **Control plane.** Unchanged — no Vercel deployment — and healthy throughout.
- **Direct regression.** Passed: 2,848,208 bytes, equal to the job `fileSize`
  and the expected digest.
- **Real public HLS source.** The previous image advertised 0 presets for it. The
  promoted image advertised `preset:best` and five named rungs. `preset:144`
  passed all six durable states, directly observed, with 0 yt-dlp, `ffmpeg` or
  `ffprobe` processes while `downloading`. It delivered 20,049,865 bytes through
  a `303` presigned R2 GET — equal to the Product `fileSize` — as an MP4 with one
  H.264 and one AAC stream (634.634 s).
- **Idle state.** The VM went Stopped → started → Stopped; stopping it after
  acceptance was not a rollback.
- **Evidence.** SHA-256
  `83b0e2374eb29effe54190bdbb55890e9252f8583c2334e9ca6d7e648b1dcf2e`.

### SOURCE-FILESIZE-ESTIMATE-DRIFT — Production closure

`SOURCE-FILESIZE-ESTIMATE-DRIFT-001`, 2026-09-27 — **CLOSED / DEPLOYED /
PRODUCTION ACCEPTED.** Recorded by
`SOURCE-FILESIZE-ESTIMATE-DRIFT-001-DOCS-CLOSURE-001` (documentation only).

*Current-state note, added by
`GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001-DOCS-CLOSURE-001` and updated
by `DIRECT-PRESET-FILESIZE-PROVENANCE-001-DOCS-CLOSURE-001` and
`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001-PRODUCTION-DOCS-CLOSURE-001`: the
record below is this rollout's history, and its accepted image stays
`sha256:0a6e66b0…`. Later on 2026-09-27 the ownership-hardening image
`sha256:fd7cdbc9…` superseded it, the direct-filesize image `sha256:629ec04b…`
superseded that, and on 2026-09-28 the size-integer image `sha256:6ececc01…`
superseded that in turn, on 2026-09-30 the coordinated-rollout image
`sha256:db11b5ba…` superseded that, on 2026-10-01 the HLS-v2 image
`sha256:99ddf3d8…` superseded that, on 2026-10-02 the split-timestamp image
`sha256:2efb85da…` superseded that, and on 2026-10-03 the separate-audio image
`sha256:262f5633…` superseded that (records below). All seven keep the same
accepted generic `fileSize` semantics; the last five apply them only to size
fields that are positive integers. `sha256:0a6e66b0…` is now a deeper Worker
rollback, behind `sha256:2efb85da…`, `sha256:99ddf3d8…`, `sha256:db11b5ba…`,
`sha256:6ececc01…`, `sha256:629ec04b…` and `sha256:fd7cdbc9…` (updated
2026-10-03 by
`HLS-SEPARATE-AUDIO-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`).*

**Evidence classes.**

- **GitHub-verifiable:** the source facts.
- **Accepted operator-measured:** the candidate, discriminator and Production
  facts. That evidence is held outside the repository and is not GitHub CI
  (this repository has no CI).
- **Provider-observed:** the Vercel deployment identity. It is not a Git
  attestation.

**1. Source merge (*GitHub-verifiable*).**

- **PR and merge.** PR #88 was merged as a regular two-parent merge,
  `f9a8109bb1302076b5b415b572c0ab288467250a` (tree
  `846707b20ff39cd93f4e258cc7c76a01818f880d`).
- **Parents.** `b4eefb656f6f289874a0bc0af9f9e8f8378a4791`, and the final reviewed
  head `e84db9810dd5f6a18423d6df80dc07bc782ccc64`, whose tree is identical.
- **Implementation commit.** `8aedf62d38c65eb0d5dd2617849d755bff67c269`.
- **Runtime scope.** Against the previous Worker source `f0b47bd5…`, the only
  runtime change is in `src/worker/analysis/ytdlp-analysis.server.ts`.
  - `src/worker/execution/generic-source.ts` changed a comment only; its
    emitted JavaScript is identical.
  - Every other `src` change is a test or testdata.
  - Identical: `src/shared`, `src/web`, `src/lib/security`, `src/routes/api`,
    `src/types`, `src/worker/state`, `src/worker/hls`, `Dockerfile.worker` and
    the package files.

**2. Candidate qualification (*accepted operator-measured*).**

- **Build.** The committed SPLIT-07 driver built exact `f9a8109b…` into
  `sha256:0a6e66b0eb1f356892c149f41b548922a0dfd553b6a525f35924be4ad95f81f5`.
- **Retention.** Retained as `videofetch-worker:rc-f9a8109bb130-0a6e66b0eb1f`,
  tagged from the immutable id.
- **Release checks.** `split07-release-image-candidate-03` PASS, 47/47, with all
  46 mandatory checks present exactly once. Parent record
  `1d45f9bd2101220bcb3a536caa8e9b2947a75438aaa9696be90383cd497dd653`.
- **Children.**
  - mp4 141/141 (`c8a5b9442e25423a7eedd0d91888a1ccfed3d106f10e792ca697c9e43ae55ed0`);
  - webm 141/141 (`ca22b95b7bf7ced8a79c7010dd68e1d0afef161db3c1310f94a2cf1bb5bf568d`);
  - clear-HLS 146/146 (`394d3854a3f0b0d168aa9d499bc7cf2495bb0179f1b0c5e2a7e7b3f35f95b359`).
- **In-image tests.** The filesize analysis suites passed 370/370 inside the
  image, with no network.
- **Drift.** None against `sha256:e5b1144c…`. Layers 0–11 are identical, and
  the runtime/package inventory is byte-identical: 300 packages; Node, Python,
  yt-dlp, FFmpeg and the CA bundle all unchanged.
- **Production.** Undisturbed.
- **Package.** `~/vf-filesize-rc-qualification-20260927T113327Z/`.
  - task summary `f377fa30de8e6e3636a373b1edeac0505344150d8000fe0385417c3c691ebb6e`;
  - SHA256SUMS `958e53da4882b24ef7a6cd1b0c8f26d34e0710b0d58f6d6b0b793449234cfa77`.

**3. Isolated public-X discriminator qualification (*accepted
operator-measured*).**

- **Source.** `https://x.com/J_Nimrodi/status/2100684463789297665/video/1`, a
  PUBLIC test input.
- **Method.** Four interleaved one-shot analyses: old, candidate, old,
  candidate.
  - Each ran its image's own analysis code inside the live Production media
    network namespace, which was proven by namespace identity.
  - The safe-egress verifier passed before and after each run.
  - There was no Product state, broker socket, credential or job.
- **Old image (`e5b1144c…`).** best/720/360/240 were 72,050,624 / 72,050,624 /
  27,548,768 / 8,476,544. Each came from a positive `filesize_approx` with no
  positive declared `filesize`, and the public and private sizes both equalled
  it.
- **Candidate.** All four public and private sizes were `null`. Non-size output
  was identical and the selected rendition was unchanged.
- **Production.** Not mutated.
- **Package.** `~/vf-filesize-public-x-discriminator-qualification-20260927T133631Z/`.
  - task summary `cd8872fc88b64542dc5d8c5bdbc4ee53b2e910c412b16052edb3dd422b106e00`;
  - comparison `2d2cd849d531ad5dfad0d2f45a197444aae2c64e078d4c3416140e2a33921368`;
  - SHA256SUMS `c7c3caf861f7063ca56056af7d4ba442f92735ea6377f50f12c1cb08769538a8`.

**4. Immutable Production promotion (*accepted operator-measured*).**

The promotion ran as `…-PRODUCTION-PROMOTION-LIVE-ACCEPTANCE-RETRY-002`. The
first attempt, `…-001`, stopped at its pre-promotion discriminator gate before
any mutation, because the supplied X source was not the historical case.

| | |
| :--- | :--- |
| Retag | `videofetch-worker:latest` ← `sha256:0a6e66b0…` by **immutable id**, 2026-09-27T14:02:55.237Z; no other tag changed |
| Restart | only `videofetch-worker.service`: stop 0.137 s, start 0.149 s, health downtime 0.948 s |
| New epoch | MainPID 9673, container `5952d4e06e4c…`, StartedAt 2026-09-27T14:02:55.608Z, NRestarts 0 |
| Immediate rollback | `videofetch-worker:rc-f0b47bd567dd-e5b1144c0a7c` → `sha256:e5b1144c0a7c5ceab23442cd33a6d6619899c6babd5cdca251b72ef4363c375a` — verified before promotion; **not needed** |
| Pre-promotion | control plane login / diagnostics / sites 200, 0 running, 0 queued, yt-dlp enabled; named-tunnel requests observed; quiescence re-checked immediately before the retag |

**5. Live public-X pre/post (*accepted operator-measured*, through the unchanged
Production control plane).**

- **Repeatability.** Two analyses before and two after; each pair was identical.
- **Shadow agreement.** Before matched the qualified old-image shadow, and after
  matched the qualified candidate shadow.

| | Before promotion | After promotion |
| :--- | :--- | :--- |
| Duration | 264.892 s | 264.892 s |
| Presets | `preset:best`, `preset:720`, `preset:360`, `preset:240` | the same |
| `preset:best` `fileSize` | 72,050,624 | `null` |
| `preset:720` `fileSize` | 72,050,624 | `null` |
| `preset:360` `fileSize` | 27,548,768 | `null` |
| `preset:240` `fileSize` | 8,476,544 | `null` |
| `sourceQuality` | observed 720, deliverable 720, `unsupported_protocol` ×3 | the same |

The complete before/after diff was **exactly those four `fileSize` values**.
Labels, resolutions, containers, `formatId`, audio and video flags, codecs, fps,
capabilities, `sourceQuality`, extractor, duration and `formats` were all
unchanged. This is one public X post; it is not a claim about X/Twitter sources
in general.

**6. Declared-size generic control (*accepted operator-measured*).**

- **Result.** After the promotion, `YE7VzlLtp-4` returned extractor `yt-dlp` and
  `preset:144` `fileSize` **13,409,066**.
- **What it shows.** Under the reviewed implementation, a positive generic
  `fileSize` can only come from a positive upstream-declared `filesize`. This is
  stated for that observed source and run only.

**7. One Production job (*accepted operator-measured*).**

- **Job.** Exactly one: `29a78c31d01d139aac78d92bfae991b2` on the X post,
  `preset:best`.
- **Recorded status sequence.** `queued` → `analyzing` → `downloading` →
  `uploading` → `ready`, in about 11 s. This is the sampled sequence, not the
  complete durable lifecycle.
- **Durable lifecycle.** `queued` → `analyzing` → `downloading` → `processing` →
  `uploading` → `ready`. `processing` is absent from the recorded sequence, but
  it necessarily committed before `uploading`: at source `f9a8109b…`,
  `beginUploading()` is legal only from `processing`.
- **Progress.** Eight `downloading` samples were observed, and every one had
  `totalBytes: null`.
- **Delivery.** A `303` to a signed R2 GET returned `200` and delivered
  **38,257,789 bytes**. That exactly equals the ready durable `fileSize` of
  38,257,789.
- **Digest.** SHA-256
  `98cc2dfa7e92a53e0b7ce5d61e16acd698c33bca8346c69ddeb7f5d86a65aa46`.
- **Media.** H.264 High 1560×720 plus AAC-LC stereo at 48 kHz, ≈ 264.94 s; a
  full decode succeeded.
- **Decoder warnings.** The decoder printed 25 timestamp warnings, and nothing
  else. They reflect the source's own irregular frame timing:
  `X-TWITTER-JONATHAN-TIMING-RENDITION-DIAGNOSTIC-001` (§11) had already
  classified that timing as source-side for a post the operator identifies as
  this same one. They are not a VideoFetch defect.
- **Afterwards.** 0 running and 0 queued jobs. The workspace held only the empty
  `jobs/` root, which is its normal post-job state.

**8. The two sizes mean different things.**

- **Before download:** an approximation-only generic preset publishes
  `fileSize: null`, and download progress reports `totalBytes: null`. No
  estimate is presented as a byte count.
- **After download:** the ready job's durable `fileSize` is the exact byte count
  of the delivered object — 38,257,789 for the accepted job. It is **not** an
  estimate, and it does not mean the same thing as a preset `fileSize`.
- **Observation for this one source.** The old approximation (72,050,624) was
  about 1.88× the delivered bytes. The fix is about provenance and false
  precision, whichever way an approximation errs; it does not assume
  approximations always overestimate.

**9. Boundary and custody continuity (*accepted operator-measured*).**

- **After promotion.**
  - Health 200.
  - Safe-egress, workspace and media-DNS checks passed.
  - Broker, media namespace, watchdog and named tunnel healthy.
  - External liveness healthy on the new epoch.
  - 0 failed units.
- **Credential custody, names only.** All 13 forbidden names were absent, and
  the expected names, including `WORKER_CONTROL_KEY_ID`, `WORKER_CONTROL_SECRET`
  and `R2_BROKER_SOCKET_PATH`, were present. No value, hash or length was read.
- **Configuration.** `worker.env` stayed byte-identical (SHA-256
  `3583770c69e0ef7535077ab3d0eda82b1af836c68849dbfde0aa380f8ca459a1`, with
  `YTDLP_ENABLED=true`).
- **No provider changes.** No Vercel deployment, Vercel environment, Cloudflare
  or R2 change.
- **Vercel.** Production stayed `dpl_YrhkEQC4eMi2J46xFn7PUs7cpPE9`, READY /
  production (*provider-observed*).
- **Public contract.** Its shape did not change.

**10. Stability — PASS, with one superseded observer self-interference.**

- **First window (≈ 302 s).**
  - **Required gates — all passed.** Every acceptance gate the promotion task
    required passed: 11/11 VM samples and 11/11 control-plane samples, with
    health and control plane healthy, NRestarts 0 and 0 failed units.
  - **Extra observer — self-interference.** An *extra*, operator-added
    process-idleness observer (not a required acceptance gate) flagged one
    transient media-named process at its first capture. Worker diagnostics
    runs `probeWorkerBinaries()`, which calls `ffmpegAvailable()` and
    `probeYtdlpRuntime()` on every request (*source-verifiable*). The
    concurrent diagnostics sampling therefore briefly created the exact
    processes the observer looks for, and a controlled reproduction confirmed
    it. That result is superseded observer self-interference, not a Product
    failure, and nothing was rolled back.
- **Second window.** A complete second window was run with the observer offset
  from diagnostics sampling. **PASS**:
  - 11/11 VM samples over ≈ 299.7 s;
  - every start and end boundary check passed, with 0 media processes at the
    idle captures;
  - liveness healthy at 14:22:53Z;
  - 11/11 control-plane samples over ≈ 302 s, all 200, 0 server errors;
  - NRestarts 0, 0 failed units.

**11. Evidence.** `~/vf-filesize-production-promotion-live-acceptance-20260927T135900Z/`
(0700; files 0600).

- **Package hashes.**
  - task summary `061434d3bb204ff4c5a9f01c41dd3274ffb60bd3a368798664ba21a207a3f570`;
  - SHA256SUMS `bb67dee656d09fcad5b519e6df6c76db060fd0704221b255a68cc1ff9387b52f`,
    55/55 entries verified.
- **Key records.**
  - `post-x-delta-gate.json` `6fea3c4c…`;
  - `x-job.json` `e90611fb…`;
  - `media-validation.txt` `e77ba42e…`;
  - `txn.log` `2e7a736c…`;
  - `final.txt` `fdb61f30…`.
- **Privacy scan.** CLEAN, with positive controls. The public x.com page URL is
  allowed. No credential, cookie, signed R2 URL or private media/CDN URL is
  recorded.

**12. Idle state.** The VM went Stopped → started for the task → **Stopped**
after acceptance. Stopping it is normal on-demand idle behaviour, not a
rollback.

### GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING — Production closure

`GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001`, 2026-09-27 — **CLOSED /
DEPLOYED / PRODUCTION ACCEPTED.** Recorded by
`GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001-DOCS-CLOSURE-001`
(documentation only; it started no VM and re-measured nothing).

*Current-state note, added by
`DIRECT-PRESET-FILESIZE-PROVENANCE-001-DOCS-CLOSURE-001` and updated by
`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001-PRODUCTION-DOCS-CLOSURE-001`: the
record below is this rollout's history, and its accepted image stays
`sha256:fd7cdbc9…`. At 21:12:15Z the same day the direct-filesize image
`sha256:629ec04b…` superseded it, and on 2026-09-28 the size-integer image
`sha256:6ececc01…` superseded that, on 2026-09-30 the coordinated-rollout
image `sha256:db11b5ba…`, on 2026-10-01 the HLS-v2 image `sha256:99ddf3d8…`,
on 2026-10-02 the split-timestamp image `sha256:2efb85da…`, and on 2026-10-03
the separate-audio image `sha256:262f5633…` (records below). All six keep
own-property generic preset ownership, and `sha256:fd7cdbc9…` is now a deeper
Worker rollback, behind `sha256:2efb85da…`, `sha256:99ddf3d8…`,
`sha256:db11b5ba…`, `sha256:6ececc01…` and `sha256:629ec04b…` (updated
2026-10-03). The
"Immediate rollback" and "Deeper rollback" rows of item 14 are the state at
this rollout's acceptance.*

**Evidence classes.**

- **GitHub-verifiable:** PR #90, the source commit and tree, the reviewed
  source delta, and the absence of public-contract changes.
- **Provider-observed:** the Vercel deployment identity and state. It is not a
  Git attestation.
- **Accepted operator-measured:** the candidate qualification, the three
  Production transactions and their rollback measurements, the live Product
  analyses and job, the health, boundary and stability observations, and the
  final image identity. That evidence is held outside the repository and is not
  GitHub CI (this repository has no CI).

**1. Source merge and runtime delta (*GitHub-verifiable*).**

- **PR and merge.** PR #90 was merged as a regular two-parent merge,
  `8f087639e7e23fda07c3bda39c4398d6b0dfb561` (tree
  `42e7550c882e56f045f62d795d0ce856eb428467`).
- **Parents.** `8bee8616a04f04c354ac2b722bfa772e02d61e6f`, and the approved
  head `ac165150c6315a4bedb0ddd21670993e7ebec4e7`, whose tree is identical.
- **Commits.** Implementation `d0f05e60664479bd6c96b6f2be849134bb54c538`. The
  review correction `ac165150…` changed only the HLS acceptance record's
  ownership note, into a timeless scope disclaimer.
- **The change.** `claims()` in `src/worker/execution/format-plan.ts` went from
  prototype-chain membership, `id in map`, to own-property membership,
  `Object.hasOwn(map, id)`. It still detects an own accessor without invoking
  it. This is defense in depth against malformed or future private selection
  maps, not a fix for an observed Production exploit.
- **Runtime scope.** Against the previous Production source
  `f9a8109bb1302076b5b415b572c0ab288467250a`, exactly five paths changed:
  - `src/worker/execution/format-plan.ts` — the only executable Worker-runtime
    behaviour change;
  - `src/worker/execution/hls-execution-plan.test.ts` — test only; copied by
    `COPY src`, never loaded by the Worker runtime;
  - `deploy/acceptance/ytdlp-generic/hls-full-path.mjs` — acceptance tooling,
    not copied into the image;
  - `docs/architecture/worker-api-contract.md` and
    `docs/architecture/worker-deployment-runbook.md` — documentation.
- **Unchanged.** `Dockerfile.worker`, `package.json`, `package-lock.json`,
  `src/worker/analysis`, `src/worker/hls`, the download and acquisition code,
  `src/shared`, `src/types`, `src/web` and `src/routes`. No public API schema
  changed, and no Vercel deployment was needed.

**2. Candidate qualification (*accepted operator-measured*).**

- **Build.** The committed SPLIT-07 driver built exact `8f087639…` into
  `sha256:fd7cdbc9434a3193a797a92b3e669ad00526b79224e382662551903e1d3cf9bf`.
- **Retention.** Retained as `videofetch-worker:rc-8f087639e7e2-fd7cdbc9434a`,
  tagged from the immutable id.
- **Release checks.** `split07-release-image-candidate-03` PASS, 47/47, with all
  46 mandatory checks present exactly once. Parent record
  `80724e35a1c225451524219fbb123989019196aa63ae2b1561e8bcb7a787db63`.
- **Children.**
  - mp4 141/141 (`c822cb31cea336ba496ce97dd9021c6101b8dca923b3888af380cc1bd76ded7c`);
  - webm 141/141 (`db324fc1b744c08d264b0cfd9cfcafc99d5505471b4130f91474af534d266ca3`);
  - clear-HLS 146/146 (`f189f64f7130455e3bb790d3c0565396efb21aa871c82378783601b1d4b25ce8`).
- **In-image tests.** The ownership and planning suites passed 317/317 inside
  the image, with no network.
- **Drift.** None against `sha256:0a6e66b0…`. Layers 0–11 are identical, and
  the runtime/package inventory is byte-identical: 300 packages; Node, Python,
  yt-dlp `2026.08.19`, FFmpeg and the CA bundle all unchanged.
- **Production.** Undisturbed.
- **Package.** `~/vf-owner-rc-qualification-20260927T154950Z/`, 57/57 entries
  verified.
  - task summary `b1e7b8886f69f149cd1c2a5b03a211c4d6a6651e112db0085be0c6453759a09f`;
  - SHA256SUMS `7c001a9781aca0c8760b80d769f7f34f6cc2d35b8bf80ca68f81747112a1a79c`.

**3. The malformed-map proof, inside the exact candidate image (*accepted
operator-measured*).** A direct ownership probe passed 21/21, and no accessor
getter was ever read:

| Private selection maps | Result |
| :--- | :--- |
| inherited progressive entry only | `FORMAT_UNAVAILABLE` |
| own progressive + inherited HLS entry | progressive `keep-original` |
| own HLS + inherited progressive entry | `clear-hls-remux` |
| both own | `FORMAT_UNAVAILABLE` |
| neither own | `FORMAT_UNAVAILABLE` |
| own accessor | claims; its getter is never executed |
| own non-enumerable entry | claims |
| own entry on a null-prototype map | claims |

The same probe inside the previous Production image `sha256:0a6e66b0…`, offline,
differed in exactly the three inherited-entry cases and agreed on every
ordinary-path case. This is the direct behavioural proof of the hardening. Such
maps cannot be supplied through the public Product API, so no malformed input
was sent to Production.

**4. First Production promotion task — ROLLED BACK (history).**
`…-PRODUCTION-PROMOTION-ACCEPTANCE-001`, 16:20–16:43Z. Its disposition stands as
recorded: **ROLLED BACK — DECLARED-SIZE GENERIC REGRESSION**.

- **Promotion.** `sha256:fd7cdbc9…` was retagged by immutable id at
  16:30:52.620Z. The startup, custody, control-plane and X gates passed.
- **The gate that failed.** Its YouTube gate required the complete analysis of
  `https://www.youtube.com/watch?v=YE7VzlLtp-4` to be identical before and
  after. One after-run had `preset:360` `fileSize` `null` and
  `withheld[not_selected]` 12. The other after-run and both before-runs had
  25,365,131 and 11. `preset:144` was 13,409,066 in every run.
- **Rollback.** The gate failed as written, so the authorized rollback was
  required: `sha256:0a6e66b0…` retagged by id and only the Worker unit
  restarted. It was verified at 16:40:45Z: health, boundaries, liveness,
  `worker.env` and the control plane. No job had run.
- **Package.** `~/vf-owner-production-promotion-acceptance-20260927T162051Z/`,
  62/62 entries verified.
  - task summary `61616e17c3d86704f6ff956f75b1c17892bea5fc419512536cd3ff763e5e7865`;
  - SHA256SUMS `a33e112b4f554981ad819bbe805fb3edb0724d4ffdcd5dfa452b0d7d82ee40fc`.

**5. Why that gate was later adjudicated a false negative.**

- **The old image reproduced it.** After the rollback, one of four read-only
  analyses on the OLD image `sha256:0a6e66b0…` produced the same variant, with
  relevant fields identical to the failing candidate run.
- **Upstream nondeterminism.** One extra `not_selected` means upstream returned
  one more format in that run. This source's complete YouTube ladder is not
  deterministic enough to discriminate between candidates.
- **The rollback was still right.** It obeyed the gate that was authorized at
  the time. The adjudication changes the gate for later runs, not that task's
  disposition.

**6. The revised declared-size gate (an acceptance-gate correction; no Product
source changed).**

- **Source basis (*repository-verifiable*).** Public browser analysis uses
  `analysisPolicy.analyze` (`src/worker/runtime/runtime.server.ts`). Durable
  execution uses `analysisPolicy.analyzeForExecution`, after which the
  JobExecutor invokes `deriveExecutionPlan()`
  (`src/worker/execution/job-executor.server.ts`). `claims()` is called only by
  `genericPresetOwner()` inside that execution planner, so PR #90 cannot change
  a public analysis.
- **The narrowed control.** For each run: the analysis succeeds, the extractor
  is `yt-dlp`, `preset:144` exists, and its `fileSize` is a positive integer.
  Other ladder details are observations only. The X control stayed strict.

**7. Retry task, first transaction — SAFETY-TIMEOUT ROLLBACK / NO CANDIDATE
VERDICT.** `…-PRODUCTION-PROMOTION-ACCEPTANCE-RETRY-001`, attempt A.

- **Promotion.** `sha256:fd7cdbc9…` was retagged by immutable id at
  16:56:50.114Z: stop 0.246 s, start 0.157 s, health downtime 1.362 s. It
  passed every gate it reached: startup boundaries, names-only custody,
  liveness on the new epoch, and the post-promotion control-plane check. The
  post-promotion analyses had not yet run.
- **Dead-man rollback.** The operator session then stayed idle for about 100
  minutes. The transaction's 75-minute dead-man rule rolled Production back
  automatically at 18:15:04Z: quiescence, `sha256:0a6e66b0…` retagged by id and
  only the Worker unit restarted. It was verified at 18:17:22Z: health,
  boundaries, the tunnel, liveness and an unchanged `worker.env`.
- **What it is not.** It is not a regression, a health failure, evidence
  against the candidate, or the accepted promotion. It is recorded because a
  real Production promotion and rollback occurred.

**8. Retry task, second transaction — ACCEPTED (*accepted
operator-measured*).** Attempt B started from a fresh before-baseline on the
restored old image, with GitHub and Vercel re-checked unchanged at 18:42:05Z.

| | |
| :--- | :--- |
| Retag | `videofetch-worker:latest` ← `sha256:fd7cdbc9…` by **immutable id**, 2026-09-27T18:43:29.674Z; no other tag changed |
| Restart | only `videofetch-worker.service`: stop 0.359 s, start 0.182 s, health downtime 1.545 s |
| New epoch | MainPID 178040, container `e1775be1…`, StartedAt 2026-09-27T18:43:30.356Z, NRestarts 0 |
| Immediate rollback | `videofetch-worker:rc-f9a8109bb130-0a6e66b0eb1f` → `sha256:0a6e66b0eb1f356892c149f41b548922a0dfd553b6a525f35924be4ad95f81f5` — verified before promotion; **not needed** |
| Provenance | running = `latest` = the retained candidate = `sha256:fd7cdbc9…`; its `claims()` uses `Object.hasOwn(map, id)`, as qualified |
| Accepted | 2026-09-27 18:56:03Z |

**9. X — strict before/after (*accepted operator-measured*).** Source
`https://x.com/J_Nimrodi/status/2100684463789297665/video/1`.

- **Before.** Two analyses with identical relevant fields: extractor `yt-dlp`,
  duration 264.892 s, presets best/720/360/240, every public `fileSize` `null`,
  `sourceQuality` observed/deliverable 720/720.
- **After.** Two analyses with identical relevant fields, and 0 relevant
  differences from before. `preset:best` `fileSize` stayed `null`.
- **Scope.** This is ordinary generic-analysis regression evidence. It does not
  exercise inherited-property ownership.

**10. YouTube — the declared-size semantic control (*accepted
operator-measured*).**

- **Before and after.** In all four runs: extractor `yt-dlp`, `preset:144`
  present, `fileSize` 13,409,066.
- **Observation.** The earlier upstream variant did not appear in this
  transaction. The load-bearing condition is positive declared-size semantics,
  not full response identity.

**11. One Product job (*accepted operator-measured*).**

- **Job.** Exactly one: `cdf74bd3364d5f00dc3f132e8011a212` on the X post,
  `preset:best`.
- **Recorded status sequence.** `queued` → `analyzing` → `downloading` →
  `uploading` → `ready`, across 18 sampled states. This is the sampled
  sequence, not the complete durable lifecycle.
- **Durable lifecycle.** `queued` → `analyzing` → `downloading` → `processing` →
  `uploading` → `ready`. `processing` is absent from the recorded sequence, but
  it necessarily committed before `uploading`: at source `8f087639…`,
  `beginUploading()` is legal only from `processing`.
- **Progress.** Six `downloading` samples were observed, and every one had
  `totalBytes: null`.
- **Delivery.** A `303` to a signed R2 GET returned `200` and delivered
  **38,257,789 bytes**. The ready durable `fileSize` of 38,257,789 equals that
  actual delivered byte count.
- **Digest.** SHA-256
  `98cc2dfa7e92a53e0b7ce5d61e16acd698c33bca8346c69ddeb7f5d86a65aa46`.
- **Media.** The MP4 structural boxes cover the full file, and ffprobe and a
  full decode both exited 0: H.264 High 1560×720 plus AAC-LC stereo at 48 kHz,
  ≈ 264.94 s. The decoder's 25 timestamp warnings are the source's own frame
  timing, as in the filesize acceptance (record above).
- **Afterwards.** 0 running and 0 queued jobs; the workspace held only the empty
  `jobs/` root.
- **Scope.** This is the ordinary live execution-path regression. The
  inherited-map hardening itself remains proven by the candidate-image tests
  (item 3), not by manufactured public input.

**12. Boundaries and custody (*accepted operator-measured*).**

- **After promotion.**
  - Health 200.
  - Safe-egress, workspace and media-DNS checks passed.
  - Broker, media namespace and watchdog healthy; named tunnel 200 with 4
    connections.
  - External liveness healthy on the new epoch.
  - 0 failed units.
- **Credential custody, names only.** All 13 forbidden names were absent, and
  all 6 required names were present, including `WORKER_CONTROL_KEY_ID`,
  `WORKER_CONTROL_SECRET` and `R2_BROKER_SOCKET_PATH`. No value, hash or length
  was inspected.
- **Configuration.** `worker.env` stayed byte-identical (SHA-256
  `3583770c69e0ef7535077ab3d0eda82b1af836c68849dbfde0aa380f8ca459a1`, with
  `YTDLP_ENABLED=true`).
- **No provider changes.** No Vercel deployment, Vercel environment, Cloudflare,
  R2, DNS or systemd change.
- **Vercel.** Production stayed `dpl_YrhkEQC4eMi2J46xFn7PUs7cpPE9`, READY /
  production (*provider-observed*).

**13. Stability — PASS (*accepted operator-measured*).**

- **VM side.** 300 s, 11/11 samples: health 200, image `sha256:fd7cdbc9…`
  throughout, the same MainPID, NRestarts 0 and 0 failed units. The beginning
  and ending boundary captures passed, and liveness was healthy.
- **Control-plane side.** 302 s, 11/11 samples: diagnostics 200, sites 200, 0
  running jobs, queue depth 0, 0 server errors.
- **Sampling.** The control-plane sampler was offset by 20 s, so the short-lived
  binary probes that diagnostics spawns never overlapped a process-idleness
  observation.

**14. Final identities.**

| | |
| :--- | :--- |
| Worker source | `8f087639e7e23fda07c3bda39c4398d6b0dfb561`, tree `42e7550c882e56f045f62d795d0ce856eb428467` |
| Worker image — `videofetch-worker:latest` | `sha256:fd7cdbc9434a3193a797a92b3e669ad00526b79224e382662551903e1d3cf9bf` |
| Retained candidate tag | `videofetch-worker:rc-8f087639e7e2-fd7cdbc9434a` → the same image |
| Immediate rollback | `videofetch-worker:rc-f9a8109bb130-0a6e66b0eb1f` → `sha256:0a6e66b0…` |
| Deeper rollback | `videofetch-worker:rc-f0b47bd567dd-e5b1144c0a7c` → `sha256:e5b1144c…`, then the older chain (§9) |
| `worker.env` | `3583770c69e0ef7535077ab3d0eda82b1af836c68849dbfde0aa380f8ca459a1`, unchanged |
| Vercel | `dpl_YrhkEQC4eMi2J46xFn7PUs7cpPE9`, unchanged |

**15. Evidence.** `~/vf-owner-production-promotion-acceptance-retry-20260927T165033Z/`
(0700; files 0600), 92/92 entries verified. Attempt A is under
`attemptA-deadman/`, and attempt B under `attemptB/`.

- task summary `057413e1e82937524af0ca19838a5173da8a26391212cb10431d7997a2f01c02`;
- SHA256SUMS `dec1cc94aac460a3cb11e1bb144f8da4f028138242489ec2e46d71de251fcc48`;
- **Privacy scan.** CLEAN, with a positive control. The public x.com and
  youtube.com page URLs are allowed. No credential, cookie, signed R2 URL or
  private media/CDN URL is recorded, and the task's secret intake and delivered
  media copies were deleted.

**16. Idle state.** In each task the VM went Stopped → started → **Stopped**
after the evidence was final. Stopping it is normal on-demand idle behaviour,
not a rollback.

### DIRECT-PRESET-FILESIZE-PROVENANCE — Production closure

`DIRECT-PRESET-FILESIZE-PROVENANCE-001`, 2026-09-27 — **CLOSED / DEPLOYED /
PRODUCTION ACCEPTED.** Recorded by
`DIRECT-PRESET-FILESIZE-PROVENANCE-001-DOCS-CLOSURE-001` (documentation only;
it started no VM and re-measured nothing).

*Current-state note, added by
`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001-PRODUCTION-DOCS-CLOSURE-001`: the
record below is this rollout's history, and its accepted image stays
`sha256:629ec04b…`, which was Production from 2026-09-27 21:12:15Z until
2026-09-28 17:34:09Z. The size-integer image `sha256:6ececc01…` then
superseded it (record below), on 2026-09-30 the coordinated-rollout image
`sha256:db11b5ba…` superseded that, on 2026-10-01 the HLS-v2 image
`sha256:99ddf3d8…`, on 2026-10-02 the split-timestamp image
`sha256:2efb85da…`, and on 2026-10-03 the separate-audio image
`sha256:262f5633…`. All five keep the plan-aware direct preset `fileSize`.
`sha256:629ec04b…` was the immediate Worker rollback from 2026-09-28 until
2026-09-30 and is now a deeper one, behind `sha256:2efb85da…`,
`sha256:99ddf3d8…`, `sha256:db11b5ba…` and `sha256:6ececc01…` (updated
2026-10-03). The "Immediate rollback" and "Deeper
rollback" rows of item 14 are the state at this rollout's acceptance.*

**Evidence classes.**

- **GitHub-verifiable:** PR #92, the source commit and tree, the reviewed
  source delta, and the absence of public-schema and control-plane changes.
- **Provider-observed:** the Vercel deployment identity and state. It is not a
  Git attestation.
- **Accepted operator-measured:** the candidate qualification and its
  test-environment adjudication, the in-image discriminator, the controlled
  fixture, the Production promotion, the live analyses and jobs, the delivery
  byte and digest checks, the health, boundary and stability observations, and
  the final image identity. That evidence is held outside the repository. The
  in-image tests were executor-local runs, and none of it is GitHub CI (this
  repository has no CI).

**1. The problem.** Worker direct analysis puts the source's HEAD
`Content-Length` into `direct-original.fileSize`. The shared preset builder
then copied that number onto every direct preset except `preset:mp3`,
including presets that the Worker's direct planner fulfils by transforming the
source. A direct MP4 therefore advertised its whole-video size for
`preset:audio`, which the planner fulfils as `extract-m4a` and delivers as a
new M4A. The size shown before download described the wrong artifact. No
admission, progress or enforcement path reads a direct preset's `fileSize`;
the browser only displays it.

**2. Source merge (*GitHub-verifiable*).**

- **PR and merge.** PR #92 was merged as a regular two-parent merge,
  `083cbfcc14b98170385d1737c1a5f318e81a38f6` (tree
  `9c19beb0b4d073dba297ef730651af4503a5ae49`).
- **Parents.** The previous `main`
  `c5ec5b6632b56922a59f807ea05b847165e0a58e`, and the approved head
  `b437703ca50caff677e69ac3ce8d15823da7e31a`, whose tree is identical.
- **Commits.** The implementation `bfc1959b65a9f7e615cb6d4018e288b0d6abae2b`
  (code, tests and docs), then `b437703c…`, which recorded the PR number in the
  §11 row.

**3. Runtime scope (*GitHub-verifiable*).** Against the previous Production
source `8f087639e7e23fda07c3bda39c4398d6b0dfb561`, exactly four paths changed:

- `src/services/extractors/direct.server.ts` — the only executable Worker
  behaviour change. `probeDirectWorker()` now returns
  `withWorkerPresetSizes(await _probeDirect(…))`. A direct preset keeps
  `direct-original.fileSize` only when the Worker would fulfil it as
  `keep-original`; otherwise it gets `null`.
- `src/worker/execution/direct-analysis.server.test.ts` — test only; copied by
  `COPY src`, never loaded by the Worker runtime.
- `docs/architecture/worker-api-contract.md` and
  `docs/architecture/worker-deployment-runbook.md` — documentation.

Everything else is unchanged:

- the shared `_probeDirect()` and `buildPresets()`
  (`src/services/extractors/normalize.ts`);
- the execution planner, `src/worker/execution/format-plan.ts`
  (`deriveDirectExecutionPlan`), so no planner operation changed;
- direct acquisition and the byte ceiling;
- `src/worker/analysis`, `src/worker/hls` and `src/worker/state`;
- `src/shared`, `src/types`, `src/web`, `src/routes` and `src/lib`;
- `Dockerfile.worker` and the package files.

The application's legacy direct-download path is also unchanged. Its
fulfilment semantics differ, and it is excluded from the Production
browser-facing control-plane graph. No public API schema changed, and no Vercel
deployment was needed.

**4. Candidate qualification (*accepted operator-measured*).**

- **Build.** The committed SPLIT-07 driver, unpatched, built exact
  `083cbfcc…` from a clean root-owned checkout into
  `sha256:629ec04baf36a2a2ef523f3e4408174242f345d811795d9e34ce169ec9051a80`.
- **Retention.** Retained as `videofetch-worker:rc-083cbfcc14b9-629ec04baf36`,
  tagged from the immutable id; the temporary build tag was removed.
- **Release checks.** `split07-release-image-candidate-03` PASS, 47/47, with all
  46 mandatory checks present exactly once. Parent record
  `1233799f25cbedd4ee3772bf9cd5180266ee528ecbf582033c6bd6bbb1661af9`.
- **Children.**
  - mp4 141/141 (`4925fb4afbbfc9c23035ef129223681b52fba3c1123b8fba322d8c6f2827dda7`);
  - webm 141/141 (`64c0db58411bc9001895534a33fb81199083849ded5afde58ab98cd38abf88c6`);
  - clear-HLS 146/146 (`773b125dd38868253925c7636e65ead91a1b9309378635a3bcd759aceac6e7a6`).
- **Source → image.** The image's `/app` manifest matched the source 279/279.
- **Discriminator.** It ran inside the images, with the candidate's real
  analyzer, planner and FFmpeg and a synthetic HEAD. The Production image
  `sha256:fd7cdbc9…`, offline, was the control:
  - a direct MP4's `preset:audio` (`extract-m4a`): 2048 → `null`;
  - a direct MKV's `preset:best` (`convert`): 4096 → `null`;
  - the positive controls were equal in both images: every `direct-original`
    size, the MP4's keep-original `preset:best` (2048) and an MP3 source's
    keep-original `preset:audio` (3072).
- **Whole-output diff.** 168 deterministic scenarios and 260 presets. Exactly
  24 preset `fileSize` fields changed (14 `extract-m4a`, 10 `convert`), all to
  `null`. There were 0 keep-original changes and 0 non-`fileSize` differences.
- **Drift.** None against `sha256:fd7cdbc9…`. Layers 0–11 are identical, and
  the runtime/package inventory is byte-identical: 300 packages; Node, Python,
  yt-dlp `2026.08.19`, FFmpeg and the CA bundle all unchanged.
- **Production.** Undisturbed: the same Worker epoch before and after, and no
  retag.
- **Package.** `~/vf-direct-filesize-rc-qualification-20260927T202933Z/`,
  71/71 entries verified. The promotion task later re-verified it, and
  re-checked 16 claims from the primary files.
  - task summary `fb5433e1b1c02bac732051331b202543b76f101cc4d6b80bb96d131a409fe9e7`;
  - SHA256SUMS `f8e0f9d7e5c30a037ac1d508ce146d7a2bba71b53479d496027a6ab5d8a88cf1`.

**5. In-image tests — the test-environment adjudication (*accepted
operator-measured*).**

- **The initial run, kept as recorded.** The first restrictive in-image run
  (no network, read-only root, all capabilities dropped, a 64 MiB `/tmp` tmpfs)
  ran 287 tests and **failed 5**: 4 in `worker-boundary.integration` and 1 in
  `control-plane-boundary`. The other seven suites passed 245/245.
- **Control.** The same five tests, by name, failed identically in the
  accepted Production image `sha256:fd7cdbc9…` under the same posture.
- **The Worker-boundary cause.** These tests create their working directory
  under `os.tmpdir()` and exercise the real 4 GiB keep-original capacity
  preflight. A 64 MiB `/tmp` cannot satisfy that preflight, and it is not the
  Production media-workspace layout.
- **The control-plane-boundary cause.** This test deliberately reads
  `/app/.env.example`. `Dockerfile.worker` intentionally never copies that
  repository-level file into the runtime image.
- **With the preconditions supplied.** Only those two preconditions were
  supplied, in isolated test containers: a 5 GiB `/tmp` size cap, and the
  committed `.env.example` mounted read-only. The candidate then passed 11/11
  and 31/31, and so did the Production control. Final candidate total: 287/287.
- **Classification.** TEST-ENVIRONMENT PRECONDITION / NOT CANDIDATE
  REGRESSION. The initial failure stays on record. It is not a Product defect.

**6. Controlled fixture (*accepted operator-measured*).**

- **Generation.** The committed
  `deploy/acceptance/ytdlp-generic/fixtures/prepare-media.mjs` ran through the
  exact candidate image, with no network. No host FFmpeg was used.
- **The direct fixture.** 48,497 bytes, SHA-256
  `44827ff84f50036186a34e7d487ae13afab6934d0b6d17009f5dcf386cd81bdd`. It is
  bit-identical to the committed accepted identity, and it was recorded before
  any public exposure. It is an MP4 with H.264 video and AAC audio, 3.0 s long;
  ffprobe and a full decode passed.
- **Exposure.** A loopback-only fixture server, run as the unprivileged VM
  user, behind a separate temporary Cloudflare Quick Tunnel. That tunnel was
  task-owned test infrastructure, not Production infrastructure. Its public
  HEAD and GET matched the fixture. The Production named tunnel, its
  configuration and `vf-cloudflared` were not touched.
- **Removal.** The tunnel and server were stopped after acceptance, and the
  temporary hostname then answered 530.

**7. PRE — the defect reproduced live on the old image (*accepted
operator-measured*).** Two analyses through the Production control plane on
`sha256:fd7cdbc9…`, exactly equal to each other:

| Field | PRE `fileSize` |
| :--- | ---: |
| `direct-original` | 48,497 |
| `preset:best` (mp4) | 48,497 |
| `preset:audio` (m4a) | 48,497 |
| `preset:mp3` | `null` |

The `preset:audio` value described the source MP4's bytes, although the job
produces a new M4A.

**8. Promotion (*accepted operator-measured*).** A detached transaction ran it,
with a 75-minute dead-man rollback to `sha256:fd7cdbc9…`.

| | |
| :--- | :--- |
| Retag | `videofetch-worker:latest` ← `sha256:629ec04b…` by **immutable id**, 2026-09-27T21:12:15.887Z; the retained candidate and rollback tags unchanged |
| Restart | only `videofetch-worker.service`: stop 0.345 s, start 0.190 s, health downtime 1.771 s |
| New epoch | MainPID 22874, container `25bcd183…`, StartedAt 2026-09-27T21:12:16.553Z, NRestarts 0 |
| Immediate rollback | `videofetch-worker:rc-8f087639e7e2-fd7cdbc9434a` → `sha256:fd7cdbc9434a3193a797a92b3e669ad00526b79224e382662551903e1d3cf9bf` — verified before promotion; **not needed** |
| Provenance | running = `latest` = the retained candidate = `sha256:629ec04b…`; the image's `direct.server.ts` is byte-identical to the file at `083cbfcc…` |
| Accepted | 2026-09-27 21:22:17Z |

**9. POST — exactly one field changed (*accepted operator-measured*).** Two
analyses on `sha256:629ec04b…`, exactly equal to each other:

| Field | POST `fileSize` |
| :--- | ---: |
| `direct-original` | 48,497 |
| `preset:best` (mp4) | 48,497 |
| `preset:audio` (m4a) | `null` |
| `preset:mp3` | `null` |

The complete deep difference between the PRE and POST analyses is one path:
`preset:audio` `fileSize`, 48,497 → `null`. Nothing else changed: extractor,
title, source, duration, formats, preset ids, labels, containers, resolution,
codecs, fps, `hasVideo` / `hasAudio` and capabilities are all identical. This
is the decisive live analysis proof.

**10. Keep-original job (*accepted operator-measured*).**

- **Job.** `a7bf2c309fa968bdd1fc538a1297b6ad`, `preset:best`.
- **Observed polling trace.** `queued` → `downloading` → `uploading` → `ready`.
  `queued` is the job-creation response. Three status polls, about 0.5 s
  apart, then sampled `downloading`, `uploading` and `ready`. This is what the
  poller saw, not the lifecycle itself.
- **Durable lifecycle.** The reviewed Worker state machine enforces `queued` →
  `analyzing` → `downloading` → `processing` → `uploading` → `ready`, and has no
  direct `downloading` → `uploading` transition. `analyzing` and `processing`
  were not directly sampled in this job: both fell between polling samples.
  Both nevertheless committed. `completeAnalysis()` is the only transition into
  `downloading`, and it is legal only from `analyzing`. `beginUploading()` is
  legal only from `processing`, so `processing` committed before `uploading`.
- **Ready.** MP4, durable `fileSize` 48,497.
- **Delivery.** A `303` to a signed R2 GET returned `200` and delivered
  48,497 bytes, SHA-256
  `44827ff84f50036186a34e7d487ae13afab6934d0b6d17009f5dcf386cd81bdd`. The
  delivered object is byte-identical to the independently generated fixture.
- **What it proves.** A valid source size is still published for
  `keep-original`, and it is still true of what the job delivers.

**11. Transformed-audio job (*accepted operator-measured*).**

- **Job.** `815a49b3821be0ecabbf399d635f8eb9`, `preset:audio`.
- **Observed polling trace.** `queued` → `downloading` → `uploading` → `ready`.
  `queued` is the job-creation response. Three status polls, about 0.5 s
  apart, then sampled `downloading`, `uploading` and `ready`. This is what the
  poller saw, not the lifecycle itself.
- **Durable lifecycle.** The same source-enforced sequence as item 10:
  `queued` → `analyzing` → `downloading` → `processing` → `uploading` →
  `ready`. `analyzing` and `processing` were not directly sampled in this job
  either. Both nevertheless committed, for the same state-machine reasons:
  `downloading` is reachable only from `analyzing`, and `beginUploading()` only
  from `processing`, so `processing` committed before `uploading`. The produced
  M4A artifact independently proves that the `extract-m4a` transform ran.
- **Before download.** The preset's `fileSize` was `null` (item 9).
- **Ready.** M4A, durable `fileSize` 42,277.
- **Delivery.** A `303` to a signed R2 GET returned `200` and delivered
  42,277 bytes, SHA-256
  `fca6d698759e58f95e7cc588349c1f4699f4efd5e0d76f7d3413af1d759301d5`. The
  durable size equals the delivered bytes, and differs from the 48,497-byte
  source.
- **Media.** An M4A container with one AAC audio stream and no video stream;
  ffprobe and a full decode passed.
- **What it proves.** A transformed output's size is unknown before download,
  and the ready durable `fileSize` is the actual output byte count.
- **Afterwards.** 0 running and 0 queued jobs; the workspace held only the empty
  `jobs/` root. The task deleted no R2 object.

**12. Boundaries and custody (*accepted operator-measured*).**

- **After promotion.**
  - Health 200.
  - Safe-egress, workspace and media-DNS checks passed.
  - Broker, media namespace and watchdog healthy; named tunnel 200 with 4
    connections.
  - External liveness healthy on the new epoch.
  - 0 failed units.
- **Credential custody, names only.** All 13 forbidden names were absent,
  including the Cloudflare Access pair and `VIDEOFETCH_ACCESS_SECRET`, and all
  6 required names were present. No value, hash or length was inspected.
- **Configuration.** `worker.env` stayed byte-identical (SHA-256
  `3583770c69e0ef7535077ab3d0eda82b1af836c68849dbfde0aa380f8ca459a1`, with
  `YTDLP_ENABLED=true`).
- **No provider changes.** No Vercel deployment, Vercel environment,
  Cloudflare, R2, DNS or systemd change.
- **Vercel.** Production stayed `dpl_YrhkEQC4eMi2J46xFn7PUs7cpPE9`, READY /
  production and the newest Production deployment (*provider-observed*).

**13. Stability — PASS (*accepted operator-measured*).**

- **VM side.** 300 s, 11/11 samples: health 200, the running image and `latest`
  both `sha256:629ec04b…`, the same MainPID, NRestarts 0 and 0 failed units.
  The beginning and ending boundary captures passed, and liveness was healthy.
- **Control-plane side.** 302 s, 11/11 samples: diagnostics 200, sites 200, 0
  running jobs, 0 queued jobs, 0 server errors.
- **Rollback.** None.

**14. Final identities.**

| | |
| :--- | :--- |
| Worker source | `083cbfcc14b98170385d1737c1a5f318e81a38f6`, tree `9c19beb0b4d073dba297ef730651af4503a5ae49` |
| Worker image — `videofetch-worker:latest` | `sha256:629ec04baf36a2a2ef523f3e4408174242f345d811795d9e34ce169ec9051a80` |
| Retained candidate tag | `videofetch-worker:rc-083cbfcc14b9-629ec04baf36` → the same image |
| Immediate rollback | `videofetch-worker:rc-8f087639e7e2-fd7cdbc9434a` → `sha256:fd7cdbc9…` |
| Deeper rollback | `videofetch-worker:rc-f9a8109bb130-0a6e66b0eb1f` → `sha256:0a6e66b0…`, then the older chain (§9) |
| `worker.env` | `3583770c69e0ef7535077ab3d0eda82b1af836c68849dbfde0aa380f8ca459a1`, unchanged |
| Vercel | `dpl_YrhkEQC4eMi2J46xFn7PUs7cpPE9`, unchanged |

**15. Evidence.** `~/vf-direct-filesize-production-acceptance-20260927T205523Z/`
(0700; files 0400), 91 files, 90/90 manifest entries verified.

- task summary `79b83cda9db24bcfd9de2c4268eb8b86dc0c7fad36387fc43cdea08d5ff639ea`;
- SHA256SUMS `67daceb2dc3e5ea25ebe6c97cc7aec7ff0a3546046e0ed402a3d97e2f04d725f`;
- **Privacy scan.** CLEAN, with a positive control. No credential, cookie,
  auth header, signed R2 URL or temporary tunnel hostname is recorded, and the
  task's access-secret intake and delivered media copies were deleted.
- **Cleanup hiccups — task-owned only, no Production impact.** The first
  teardown script matched its own command line and terminated itself after the
  temporary tunnel had been stopped. A second teardown, matching by process
  name, stopped the fixture server; zero task-owned fixture or tunnel processes
  remained. One glob-based cleanup command was rejected by a safety check and
  then repeated with explicit paths.

**16. Idle state.** In both tasks the VM went Stopped → started → **Stopped**
after the evidence was final. Stopping it is normal on-demand idle behaviour,
not a rollback.

### VERCEL-KNOWN-GOOD-ROLLBACK-POINT — Hobby rollback-readiness closure

`VERCEL-KNOWN-GOOD-ROLLBACK-POINT-001`, 2026-09-28 — **CLOSED / PASS /
PRODUCTION ACCEPTED.** Recorded by
`VERCEL-ROLLBACK-RUNBOOK-STATE-OF-RECORD-CLOSURE-001` (documentation only; it
started no VM and mutated no provider state, and its read-only GitHub and
Vercel reads of 2026-09-28 matched the topology below).

**Evidence classes.**

- **GitHub-verifiable:** `main` `cd4418d909fb40adb766f85b99fc4c46cf51107b`
  (tree `ddec1e68fe914c6cac822a1d29c7df88f6545c1b`) throughout. None of the
  three tasks changed the repository.
- **Provider-observed:** deployment identity and lineage (`source`,
  `meta.action`, `meta.originalDeploymentId`, the CLI-recorded
  `meta.gitCommitSha`), alias ownership, `isRollbackCandidate`, the
  rollback-state fields, provider-assigned expirations, environment-row
  metadata (never values), the deployments' uploaded-source file trees and the
  runtime logs. None of it is a Git attestation.
- **Accepted operator-measured:** the baseline and post-redeploy Production
  acceptance, the served-bundle hashes, the named-tunnel counters, the Worker
  identity checks and the execution-plane lifecycle. That evidence is held
  outside the repository, and none of it is CI (this repository has no CI).
- **Operator-measured on a disposable project:** the provider mechanics of
  `VERCEL-HOBBY-ROLLBACK-MECHANICS-PROBE-001` (§9, §11).

**1. The problem.** `VERCEL-ROLLBACK-READINESS-AUDIT-001` found the control
plane not rollback ready. On the Hobby plan, Instant Rollback reaches only the
immediately previous Production deployment, and that was `dpl_BJYRG7…`, whose
Access snapshot did not reach the Worker (§11). The older code layers were not
reachable, and their credentials were unproven.

**2. Mechanics first.** Before any Production mutation,
`VERCEL-HOBBY-ROLLBACK-MECHANICS-PROBE-001` measured the provider's behaviour on
a disposable, secret-free project in the same team (§9, §11). It selected no
architecture. The Product Owner selected the known-good immediate predecessor
(§9).

**3. Preflight.**

- **GitHub.** `main` `cd4418d9…` / `ddec1e68…`; 0 open PRs, 0 open issues.
- **Vercel (*provider-observed*).** Hobby plan. Production `dpl_YrhkEQC4…`,
  READY / PROMOTED, holding both Production aliases, with no rollback state.
  `isRollbackCandidate` was `true` on `dpl_YrhkEQC4…` and `dpl_BJYRG7…`.
- **Environment drift gate (*provider-observed*, metadata only).** None of the
  11 environment rows had been created or updated after `dpl_YrhkEQC4…` was
  created; the newest update was 2026-09-27 07:16:50Z. Every row's name was
  present in `dpl_YrhkEQC4…`'s snapshot.
- **Safe state.** The values-free Vercel safe state was `f825cf84…`. It was
  re-read identical immediately before the mutation.
- **Worker (*accepted operator-measured*).** The VM went Stopped → started. The
  running image was `sha256:629ec04b…` (also `latest`, tag
  `rc-083cbfcc14b9-629ec04baf36`), `worker.env` was `3583770c…`, healthz
  answered 200 and the named tunnel was ready: the state of record.

**4. Controlled fixture.** The committed direct fixture (§11d) was regenerated
through the accepted image: 48,497 bytes, SHA-256
`44827ff84f50036186a34e7d487ae13afab6934d0b6d17009f5dcf386cd81bdd`, the
documented digest. The fixture server served it over a temporary Quick Tunnel,
which was verified from outside before use.

**5. Baseline on `dpl_YrhkEQC4…` (*accepted operator-measured*).**

- **Run 1.** Every check passed functionally. The harness's own verdict failed
  on a diagnostics field that does not exist (`ok`); it was corrected to the
  source-defined `status: "ok"`.
- **Run 2.** Every check passed except the first file-route request. It
  returned 503 in 198 ms, 0.2 s after `ready`, and never reached the named
  tunnel (the counter moved once per Worker-bound call, and not for that
  request), so it failed on the Vercel → Cloudflare edge leg. Vercel logged no
  error text, and the same job's file route returned 303 17 s later. The
  Product Owner required one more full baseline.
- **Run 3 — the accepted baseline — was fully clean.** Login/session 200
  (`authenticated`, `configured`), diagnostics 200 (`status: ok`, yt-dlp
  enabled), sites 200 (15 sites), named tunnel +2 for diagnostics and sites and
  +6 for the media flow, one `preset:best` job `ready`, file route 303, and
  48,497 delivered bytes with the fixture digest.

The run-2 503 is recorded as a single transient observation. It is not a
current Production defect, and no remediation task follows from it.

**6. The redeploy (*provider-observed*).** Exactly one Production mutation:
`vercel redeploy` of `dpl_YrhkEQC4…` with target Production, from a context with
no project link. The result, `dpl_8k6e59juv1Z3Srb9NSNBmmVGh5Nb`, was created
13:25:25.371Z, started building 13:25:26.402Z, was READY 13:25:54.815Z and
received the Production aliases at 13:25:55.155Z. It records `source: cli`,
`meta.action: redeploy`, `meta.originalDeploymentId` `dpl_YrhkEQC4…` and the
CLI-recorded `meta.gitCommitSha` `02b3f15f…`.

**7. Source and bundle equivalence.**

- **Uploaded source (*provider-observed*).** The `src` subtree of the
  deployment file tree — 500 files with content hashes and modes — is
  identical for `dpl_8k6e59…`, `dpl_YrhkEQC4…`, `dpl_BJYRG7…` and
  `dpl_BcefWQ…`.
- **Served bundle (*accepted operator-measured*).** The eight `/assets/*` files
  referenced by the public alias's HTML are byte-identical before and after.
  The runtime logs attribute the post-redeploy fetches to `dpl_8k6e59…`. The
  asset names include `index-D-Aa4fjD.js` and `routes-gVYt2Xcf.js`, the names
  recorded at P2.
- **Environment (*provider-observed*, names only).** All 11 project variables
  are in both snapshots. The only name difference is a platform-injected system
  variable, `VERCEL_BYPASS_API_ROUTES`: present in `dpl_YrhkEQC4…`, absent in
  `dpl_8k6e59…`. No application source references it.

**8. Rollback topology after the redeploy (*provider-observed*).** Production
and both aliases are on `dpl_8k6e59…`. `isRollbackCandidate` is `true` on
`dpl_8k6e59…` and `dpl_YrhkEQC4…` and `false` on `dpl_BJYRG7…`, and there is no
rollback state (`autoAssignCustomDomains: true`). `dpl_BJYRG7…` was neither
modified nor deleted. No rollback was performed to demonstrate the topology:
the probe had already proven the mechanics, and no destructive rollback test was
authorized.

**9. Post-redeploy acceptance on `dpl_8k6e59…` (*accepted operator-measured*).**
The same harness and the same checks as run 3:

- login/session 200, diagnostics 200 (`status: ok`), sites 200 (15 sites);
- named tunnel +2 and +5, one request per Worker-bound call;
- controlled direct analysis with three presets;
- one `preset:best` job `ready`, durable `fileSize` 48,497;
- file route 303 to a presigned GET, and 48,497 delivered bytes with the
  fixture digest.

Recorded status sequence: `queued → uploading → ready`. The durable lifecycle is
`queued → analyzing → downloading → processing → uploading → ready`: `uploading`
proves that `processing` committed, and the other short-lived states were not
sampled.

**10. Logs (*provider-observed*).** Every acceptance request was served by
`dpl_8k6e59…`: only 200s and one 303, no error or warning line, and no
runtime-error cluster in the two hours around the redeploy.

**11. Retention (*provider-observed*).** The protected recent set became
`dpl_8k6e59…`, `dpl_YrhkEQC4…` and `dpl_BJYRG7…`, all without an expiration.
`dpl_BcefWQ…` gained its expiration (2026-10-19).

**12. Boundaries.**

- **No other change.** No environment, credential, Cloudflare, Worker, R2
  administration, Git or source change. No shareable link and no Deployment
  Protection setting was created or changed.
- **Worker epoch.** Unchanged from boot to shutdown: the same MainPID, container
  and image, with 0 restarts.
- **Vercel safe state.** `f825cf84…` → `f36c841d…`. Every difference is a
  consequence of the one redeploy: the new deployment, the Production target,
  alias ownership, `dpl_BJYRG7…`'s rollback-candidate flag, `dpl_BcefWQ…`'s new
  expiration and the project's automatic cron-owner pointer (zero cron
  definitions). The team activity log for the window held exactly one
  `deployment` and one `aliases-assigned` event.
- **Product activity.** Four small Product jobs ran; their objects expire by
  normal Product behaviour.
- **Secret handling.** The operator created a temporary login-secret file,
  which was deleted after acceptance. The value was never logged.

**13. Idle state.** The VM went Stopped → started → **Stopped**. The fixture
server and the Quick Tunnel were stopped (the temporary hostname then answered
530), and the fixture directory was removed.

**14. Evidence.** Operator-held, not committed:
`/var/tmp/vf-known-good-rollback-point-001-20260928T121714Z/`, `MANIFEST.sha256`
`a20bd1e849c8b74332ba792561af8e3bd1c289dd9014ce8d32364742f9f8ea82`. It includes
the two values-free safe-state snapshots,
`f825cf848da878efe66bb09b375ef35e550ef77cde60a354ca608bec82e921a1` and
`f36c841df9d727ee9ded7d00257c294767951590edff2ebbd41235d50760d99b`. The probe's
evidence is `/var/tmp/vf-rollback-probe-001-20260928T113610Z/`,
`MANIFEST.sha256`
`dc836e15d113820979ed6cf11f094e457761e79ac9fec2cafefd3af882e840a2`.

**15. Not claimed.**

- That a rollback to `dpl_YrhkEQC4…` has been executed.
- That `isRollbackCandidate` is a documented provider contract.
- That the staged-deployment retention-slot question is resolved.
- Anything about the cause of the run-2 edge 503.

### GENERIC-YTDLP-SIZE-INTEGER-HARDENING — Production closure

`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001`, 2026-09-28 — **CLOSED / DEPLOYED /
PRODUCTION ACCEPTED.** Recorded by
`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001-PRODUCTION-DOCS-CLOSURE-001`
(documentation only; it started no VM and re-measured nothing). The rollout
task was `GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001-WORKER-PRODUCTION-ROLLOUT-001`.

*Current-state note, added 2026-09-30 by
`POST-PR101-103-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`: the record
below is this rollout's history, and its accepted image stays
`sha256:6ececc01…`, which was Production from 2026-09-28 17:34:09Z until
2026-09-30 17:06:33Z. The coordinated-rollout image `sha256:db11b5ba…` then
superseded it (record below), on 2026-10-01 the HLS-v2 image
`sha256:99ddf3d8…` superseded that, on 2026-10-02 the split-timestamp image
`sha256:2efb85da…` superseded that, and on 2026-10-03 the separate-audio image
`sha256:262f5633…` superseded that; all four keep these positive-integer size
semantics. `sha256:6ececc01…` was the immediate Worker rollback from
2026-09-30 until 2026-10-01 and is now a deeper one, behind
`sha256:2efb85da…`, `sha256:99ddf3d8…` and `sha256:db11b5ba…` (updated
2026-10-03). `dpl_8k6e59…`, the control plane of this acceptance, is
still the immediate Hobby rollback target.*

**Evidence classes.**

- **GitHub-verifiable:** PR #97, the source commit and tree, the reviewed
  source delta, the raw and execution schemas, the implementation and its
  committed tests, and the absence of public-schema and control-plane changes.
- **Provider-observed:** the Vercel deployment identity, state, inventory and
  rollback-candidate flags. They are not a Git attestation.
- **Accepted operator-measured:** the image identities and tags, the build and
  runtime inventories, the in-image qualification, discriminator and tests,
  the VM state, the `worker.env` hash, the Production promotion, the live
  analyses and jobs, the delivery byte and digest checks, the Worker logs, and
  the health, boundary, custody and stability observations. That evidence is
  held outside the repository. The in-image tests were executor-local runs,
  and none of it is GitHub CI (this repository has no CI).

**1. The problem.** yt-dlp's raw `filesize` and `filesize_approx` are finite
numbers, and generic analysis accepted any positive value as a byte count. A
positive fractional declared `filesize`, such as `1234.5`, therefore became
the candidate's `fileSize` and reached the private `GenericSourceSelection`
schema, whose `fileSize` is a positive integer or `null`. The resulting
`ZodError` escaped the analyzer, so one such format failed the whole generic
analysis (`PROCESSING_FAILED` at the Worker boundary) on the muxed, split and
audio paths. As the size-policy value, the same fraction also took precedence
over a valid integer `filesize_approx`, so an over-limit approximation could
be hidden from the per-format and clear-HLS size gates. `SOURCE-FILESIZE-ESTIMATE-DRIFT-001`
had explicitly excluded this.

**2. Source merge (*GitHub-verifiable*).**

- **PR and merge.** PR #97 was merged as a regular two-parent merge,
  `53bb32b64045523c47480bdc37e696ea391cb46c` (tree
  `f68857e8c40a7c800031ddf7935c57ec761fe40f`).
- **Parents.** The previous `main`
  `86e28ab2631111c4753bea263b9a539828cfe850`, and the approved head
  `6fb513a5e22504fd8d78deb4e5c952244663e3af`, whose tree is identical.
- **Tests.** 26 focused tests; 18 of them fail on the untouched base.

**3. Runtime scope (*GitHub-verifiable*).** Against the previous Production
source `083cbfcc14b98170385d1737c1a5f318e81a38f6`, exactly five paths changed:

- `src/worker/analysis/ytdlp-analysis.server.ts` — the only executable Worker
  behaviour change. One local predicate, `positiveIntegerSize()`
  (`Number.isInteger(value) && value > 0`), is now the only reader of both size
  fields: `declaredFileSize()` is the positive-integer `filesize`, else `null`;
  `knownFileSize()` is that, else the positive-integer `filesize_approx`, else
  `null`; the private observed size state reads the same way.
- `src/worker/analysis/ytdlp-analysis.server.test.ts` — test only; copied by
  `COPY src`, never loaded by the Worker runtime.
- `deploy/README.md`, `docs/architecture/worker-api-contract.md` and
  `docs/architecture/worker-deployment-runbook.md` — documentation.

Everything else is unchanged: the raw yt-dlp schema
(`filesize: z.number().finite().nullish()`, and the same for
`filesize_approx`); the execution schema in `src/worker/execution`
(`fileSize: z.number().int().positive().nullable()`, **not** weakened);
acquisition, the byte ceilings, split budgets and `TOO_LARGE`; direct
analysis; `src/worker/hls` and `src/worker/state`; `src/shared`, `src/types`,
`src/web`, `src/routes` and `src/lib`; `Dockerfile.worker` and the package
files. No public API schema changed, and no Vercel deployment was needed.

**4. The deployed rule.**

| Size metadata | Meaning |
| :--- | :--- |
| positive-integer `filesize` | may become the public preset `fileSize`, the private selection `fileSize` and the progress `totalBytes` source |
| positive-integer `filesize_approx` | private size policy only: per-format, split-pair and clear-HLS admission, within-rung ranking and `size_limit_exceeded` accounting |
| fractional, zero, negative, missing or null | unavailable size metadata, exactly like an absent field; never rounded, floored, ceiled, truncated or string-coerced |
| actual transferred bytes | runtime enforcement, unchanged |

Consequences, all intended:

- **A malformed declared size no longer hides a valid approximation.** With
  `filesize` `1234.5` and an integer `filesize_approx` over the ceiling, the
  approximation drives size policy and the format is refused as
  `size_limit_exceeded`.
- **A fraction past the ceiling is not an over-limit byte count.** A value
  such as `MAX_FILE_SIZE + 0.5` is size-unknown, so an otherwise eligible
  format passes analysis. Actual acquisition byte limits remain the
  authority, unchanged.
- **A fractional approximation no longer ranks.** If a value is not a byte
  count for admission, it is not one for ranking either.
- **Split.** A member with a fractional declared size carries `fileSize: null`
  and no longer poisons private selection validation. The pair's public
  combined `fileSize` stays non-null only when both members declare valid
  integer sizes; valid integer approximations remain private pair-size policy.
- **Audio.** An eligible audio-only source with a fractional declared size no
  longer fails analysis; its preset and private `fileSize` are `null`, and
  audio and MP3 eligibility follow the existing rules.

**5. Candidate qualification (*accepted operator-measured*).**

- **Build.** The committed SPLIT-07 driver, unpatched, built exact
  `53bb32b6…` from a clean root-owned checkout on 2026-09-28 (17:18:01Z →
  17:19:26Z) into
  `sha256:6ececc018029f1d984be980c35b73c5b6e2e09f17b80408bc674ab6ff020b93b`.
  The pre-source layers came from cache.
- **Retention.** Retained as `videofetch-worker:rc-53bb32b64045-6ececc018029`,
  tagged from the immutable id; the temporary build tag was removed.
- **Release checks.** `split07-release-image-candidate-03` PASS, 47/47, with all
  46 mandatory checks present exactly once. Parent record
  `8d84d8494d1ac4fe4927880105a3365cdd300d8ffa7bccde8a4a98e9bf0c3a2a`.
- **Children.**
  - mp4 141/141 (`efbfa3b625ef3cf99f3adb7d2326a7d6ed95f5b9910ba05621e8dd6eeef024b6`);
  - webm 141/141 (`0b6379d974568128a124ef666d4dece594f5eab6ed49dd9483671447d2610d05`);
  - clear-HLS 146/146 (`4e5045778cdfe10121b9b5f4dc1f39b1ec9ea4d10ba1d922468433b12345f09f`).
- **Source → image.** The image's `/app` manifest matched the source 279/279,
  and its `ytdlp-analysis.server.ts` is byte-identical to the file at
  `53bb32b6…`.
- **Image policy.** Non-root user `node`; no Docker, curl, wget, sudo, ssh,
  nft or iptables tooling; no credential and no `YTDLP_*` variable baked in;
  environment names identical to `sha256:629ec04b…`.
- **Drift.** None against `sha256:629ec04b…`. Layers 0–11 are identical; only
  the source-copy layers differ. The runtime/package inventory is
  byte-identical (inventory digest `6916a953…`): Node `v22.23.2`, Python
  `3.11.2`, FFmpeg `5.1.9`, yt-dlp `2026.08.19`.

**6. Discriminator (*accepted operator-measured*).** It ran inside the exact
candidate image with the real generic analyzer and eligibility gate, a canned
yt-dlp document and no network. The previous Production image
`sha256:629ec04b…`, offline, was the negative control. **34/34 PASS**:

- a fractional declared size alone analyzes, with public and private
  `fileSize` `null`, and audio/MP3 still offered;
- a fractional declared size plus an integer approximation over the ceiling is
  refused as `size_limit_exceeded`;
- a fractional approximation past the ceiling is size-unknown (not rounded) and
  takes no part in ranking;
- valid integer approximations still drive admission, the combined split
  budget and ranking;
- split members and audio-only sources with fractional declared sizes raise no
  schema exception;
- clear-HLS integer cases are unchanged, a fractional declared size no longer
  hides an over-limit integer approximation, and a fractional approximation
  past the ceiling is size-unknown.

On the previous image the same probe reproduced the private-schema `ZodError`
in 9 cases and admitted a clear-HLS rendition over the ceiling behind a
fractional declared size. Every integer-metadata control was identical in both
images.

**7. In-image tests (*accepted operator-measured*).** 1275/1275 across 22
suites, the identical list also run in `sha256:629ec04b…` as a control: among
them `ytdlp-analysis` 285/285 (the control 259/259, without the 26 new tests),
`generic-source` 118/118, `source-quality` 111/111, `hls-shadow-selection`
74/74, the split, download, direct and boundary suites, `generic-execution`
30/30, `hls-job-execution` 35/35 and `execution-boundary` 7/7. The posture was
no network, a read-only root, all capabilities dropped and no credentials.
**Test-environment preconditions, not Production configuration:** a 5 GiB
`/tmp` size cap for suites that run keep-original jobs (1 × 4 GiB free on the
work-directory filesystem); a 9 GiB cap for `generic-execution`,
`hls-job-execution` and `execution-boundary`, whose convert, extract,
merge-split and clear-HLS jobs need the existing 2 × 4 GiB workspace
condition; and the committed `.env.example` mounted read-only. Under the 5 GiB
cap those three suites failed with identical test names in both images, their
jobs refused before download; with the 9 GiB cap both images passed them.

**8. PRE — the current behaviour baselined (*accepted operator-measured*).**

- **Baseline.** Worker `sha256:629ec04b…`, MainPID 2142, container
  `1d0184d6…`, NRestarts 0; health, egress, workspace, broker and media-DNS
  checks passed; named tunnel 4 connections; `runningJobs` 0, `queueDepth` 0.
- **Control plane.** Login, diagnostics and sites 200.
- **Generic control.** The project's accepted public X control analyzed
  identically twice: yt-dlp; `preset:best`, `preset:720`, `preset:360` and
  `preset:240`, each approximation-only with `fileSize` `null`;
  `sourceQuality` observed and deliverable 720, with `unsupported_protocol`
  ×3.
- **Direct control.** A controlled 48,497-byte direct MP4, generated through
  the candidate image with the committed `prepare-media.mjs` and
  bit-identical to the accepted fixture (SHA-256
  `44827ff84f50036186a34e7d487ae13afab6934d0b6d17009f5dcf386cd81bdd`), was
  served through a temporary test tunnel and analyzed identically twice:
  `preset:best` 48,497, `preset:audio` and `preset:mp3` `null`.

**9. Promotion (*accepted operator-measured*).** A detached transaction ran it,
with a 75-minute dead-man rollback to `sha256:629ec04b…` armed at the retag.

| | |
| :--- | :--- |
| Retag | `videofetch-worker:latest` ← `sha256:6ececc01…` by **immutable id**, 2026-09-28T17:34:09.403Z; the retained candidate and rollback tags unchanged |
| Dead-man deadline | 2026-09-28T18:49:09Z; not reached |
| Restart | only `videofetch-worker.service`: stop 0.486 s, start 0.227 s, health downtime 2.077 s (one replica, so not zero downtime) |
| New epoch | MainPID 39552, container `67ba4cca…`, StartedAt 2026-09-28T17:34:10.297Z, NRestarts 0 |
| Immediate rollback | `videofetch-worker:rc-083cbfcc14b9-629ec04baf36` → `sha256:629ec04baf36a2a2ef523f3e4408174242f345d811795d9e34ce169ec9051a80` — verified before promotion; **not needed** |
| Provenance | running = `latest` = the retained candidate = `sha256:6ececc01…`; the image's `ytdlp-analysis.server.ts` is byte-identical to the file at `53bb32b6…` |
| Accepted | 2026-09-28 17:43:33Z |

**10. Boundaries and custody (*accepted operator-measured*).**

- **After promotion.** Health 200; safe-egress, workspace and media-DNS checks
  passed; broker, media namespace and watchdog healthy; named tunnel 200 with
  4 connections; external liveness healthy on the new epoch (17:35:02Z); 0
  failed units.
- **Credential custody, names only.** All 13 forbidden names were absent and
  all 6 required names were present. No value, hash or length was inspected.
- **Configuration.** `worker.env` stayed byte-identical (SHA-256
  `3583770c69e0ef7535077ab3d0eda82b1af836c68849dbfde0aa380f8ca459a1`, with
  `YTDLP_ENABLED=true` exactly once and `YTDLP_NETWORK_ISOLATED` and
  `YTDLP_PATH` absent), re-verified before promotion, after it and before
  acceptance.
- **Control plane.** Login, diagnostics and sites 200; `runningJobs` 0,
  `queueDepth` 0; yt-dlp `2026.08.19` enabled.

**11. POST — the generic control unchanged (*accepted operator-measured*).** Two
analyses after promotion matched both PRE analyses on every relevant field:
the same extractor, duration, presets, `fileSize` values, capabilities and
`sourceQuality`. There was no `PROCESSING_FAILED` and no schema error. This is
evidence for that source at that time, not a permanent contract for a
third-party source.

**12. Generic job (*accepted operator-measured*).** Job
`d5f564c6c3cd67efd232c7db03be8dfd`, `preset:best` on the X control.

- **Observed polling trace.** Create returned `queued`; 16 polls sampled
  `analyzing`, `downloading` (6 samples, every one with `totalBytes: null`),
  `uploading` and `ready`. `processing` was not sampled.
- **Ready.** Container mp4, extractor yt-dlp, durable `fileSize` 38,257,789.
- **Delivery.** `303` → presigned GET 200 (`video/mp4`); 38,257,789 bytes,
  equal to the durable `fileSize`; SHA-256
  `98cc2dfa7e92a53e0b7ce5d61e16acd698c33bca8346c69ddeb7f5d86a65aa46`,
  byte-identical to the two earlier accepted deliveries of this source.

**13. Direct regression (*accepted operator-measured*).** Regression evidence
only; the change is in generic analysis. Two direct analyses after promotion
were exactly equal to the two before. Keep-original job
`ea384a3a789c018a9644128d252eb902` (`preset:best`): create returned `queued`
and polls sampled `downloading`, `uploading` and `ready`; its durable
`fileSize` 48,497 equalled the 48,497 bytes delivered through the `303`, which
were byte-identical to the fixture.

**14. Logs and stability — PASS (*accepted operator-measured*).**

- **Logs since the retag.** 0 `ZodError`, 0 `invalid_type`, 0
  `PROCESSING_FAILED`, 0 errors; exactly one Worker stop and one start (the
  intentional restart). The other VideoFetch units kept their PIDs with 0
  restarts.
- **VM side.** 300 s, 11/11 samples: health 200, image `sha256:6ececc01…`,
  MainPID 39552, NRestarts 0, 0 failed units. The beginning and ending
  boundary captures passed, and liveness stayed healthy.
- **Control-plane side.** 302.5 s, 11/11 samples: diagnostics 200, sites 200,
  0 running jobs, 0 queued jobs, 0 server errors.

This bounded sample is not a guarantee of permanent health.

**15. Final identities.**

| | |
| :--- | :--- |
| Worker source | `53bb32b64045523c47480bdc37e696ea391cb46c`, tree `f68857e8c40a7c800031ddf7935c57ec761fe40f` |
| Worker image — `videofetch-worker:latest` | `sha256:6ececc018029f1d984be980c35b73c5b6e2e09f17b80408bc674ab6ff020b93b` |
| Retained candidate tag | `videofetch-worker:rc-53bb32b64045-6ececc018029` → the same image |
| Immediate rollback | `videofetch-worker:rc-083cbfcc14b9-629ec04baf36` → `sha256:629ec04b…` |
| Deeper rollback | `videofetch-worker:rc-8f087639e7e2-fd7cdbc9434a` → `sha256:fd7cdbc9…`, then `sha256:0a6e66b0…`, `sha256:e5b1144c…` and the older chain (§9) |
| `worker.env` | `3583770c69e0ef7535077ab3d0eda82b1af836c68849dbfde0aa380f8ca459a1`, unchanged |
| Vercel | `dpl_8k6e59juv1Z3Srb9NSNBmmVGh5Nb`, unchanged; its known-good Hobby rollback target `dpl_YrhkEQC4eMi2J46xFn7PUs7cpPE9` unchanged (*provider-observed*) |

**16. Evidence, cleanup and idle state.**

- **Package.** `~/vf-size-integer-rollout-20260928T171514Z/` (0700; files
  0400), 146 files, manifest verified: task summary
  `2c1d00257a07bb511582e73f9e80e9abd14322fb687351fe867dd7206139e2b5`;
  SHA256SUMS `51fa3708529789c0c38858d873e8af404943b476576f7a47aabcbd0168a5980b`.
- **Privacy scan.** CLEAN, with a positive control. No credential, cookie,
  auth header, signed R2 URL or temporary tunnel hostname is recorded, and the
  task's access-secret intake file, intake script, raw analyses and delivered
  media copies were deleted.
- **Temporary fixture.** The task-owned fixture server and Quick Tunnel were
  stopped by a name-based teardown (0 task processes, 0 listeners, the public
  origin then 530), and the fixture media were removed. The named Production
  tunnel was not restarted and its configuration was unchanged.
- **Provider state.** No Vercel deployment or environment change, no
  Cloudflare change and no administrative R2 change. The acceptance jobs made
  only ordinary Product R2 uploads and deletes.
- **Idle state.** The VM went Stopped → started → **Stopped** after the
  evidence was final. Stopping it is normal on-demand idle behaviour, not a
  rollback.

### PR101-102-103 — coordinated Production rollout

`PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001`, 2026-09-30 — **PRODUCTION
ACCEPTED — PR #101 + #102 + #103**, first attempt, no rollback. Recorded by
`POST-PR101-103-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001` (documentation
only; it started no VM, and its only live inputs were read-only GitHub and
Vercel reads).

*Current-state note, added 2026-10-01 by
`HLS-V2-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`: the record below is
this rollout's history, and its accepted image stays `sha256:db11b5ba…`, which
was Production from 2026-09-30 17:06:33Z until 2026-10-01 22:20:05Z. The HLS-v2
image `sha256:99ddf3d8…` then superseded it (record below), and
`sha256:db11b5ba…` was the immediate Worker rollback until 2026-10-02, when the
split-timestamp image `sha256:2efb85da…` superseded `sha256:99ddf3d8…`. Since
the separate-audio image `sha256:262f5633…` became current on 2026-10-03, it is
a deeper one, behind `sha256:2efb85da…` and `sha256:99ddf3d8…` (updated
2026-10-03). Its control plane `dpl_DrDdgct3…` is unchanged and still current.*

**Evidence classes.**

- **GitHub-verifiable:** PR #101, #102 and #103, their merge commits, `main`
  `0f8bff3a…` and its tree, the source delta, and the release-harness and
  schema definitions.
- **Provider-verifiable:** the Vercel deployment identity, state, aliases,
  rollback-candidate flags and expirations, re-read on 2026-09-30. They are not
  a Git attestation.
- **Operator-measured:** the Worker image build and digest, the release-image
  qualification, the image inventories, the Vercel file-level source
  provenance, the smoke, the Worker promotion, health, custody and stability,
  the YouTube job and media validation, the browser reconnect, the cloudflared
  observations and the VM state. That evidence is held outside the repository
  (120 files, SHA-256 manifest `9cad1ca0d834f20926110a9c32e63ce820a4da634e3a357c681683e00658397f`,
  report `d54735b9141150db0f741b4a184e0779acf5b71492455e30d9047785fa02b53e`,
  privacy-scanned). It is not GitHub CI.

| | |
| :--- | :--- |
| Source | `main` `0f8bff3aad27389ef6120955b6dc68df49dada0b`, tree `9c2612403cbe06463fa126d2418781e7fa192844` (PR #103 merge; ancestry PR #101 `9de75a57…`, PR #102 `c8dfe9a9…`); no open PR or issue |
| Order | 1. candidate build and offline qualification; 2. Vercel Production deployment; 3. Vercel smoke against the unchanged Worker; 4. Worker promotion; 5. combined Production acceptance |
| Worker candidate | `sha256:db11b5ba547fe52a79614d6874651cc4792e4bf9537549c5b7007fd37818c23b`, `videofetch-worker:rc-0f8bff3aad27-db11b5ba547f`, built by the committed SPLIT-07 driver from a new clean clone at the exact commit; release inputs (`Dockerfile.worker`, `.dockerignore`, the package files) identical to `53bb32b6…`, so the pre-source layers came from cache |
| Runtime | Node `22.23.2`, Python `3.11.2`, yt-dlp `2026.08.19`, FFmpeg and ffprobe `5.1.9`; runtime/package inventory byte-identical to `sha256:6ececc01…` (`6916a953741ac85ad9625b594f650c813c17eb6072f49c9a214eb5fe83729028`); the seven changed Worker files in the image equal the commit |
| Release qualification | `split07-release-image-candidate-05` PASS 52/52 (required checks 51/51), parent `e8fae566db39e266914ed326aa8cde3dc23e2b1f6bd5987c8a058f6c956350ce`: SPLIT-06 mp4 141/141 (`55f0dfee…`), SPLIT-06 webm 141/141 (`0f3d1441…`), HLS-09 146/146 (`cf9091c1…`), DASH-01 142/142 (`caa2dc3a…`); every candidate run named the same immutable id, with network `none` |
| Vercel | `dpl_8k6e59…` → **`dpl_DrDdgct3EUJBBchAZvFAfwPk6LEF`** (READY 17:02:12Z, both Production aliases); all 566 uploaded files equal the Git blobs at `0f8bff3a…`; environment and settings unchanged; `dpl_8k6e59…` confirmed `isRollbackCandidate: true` before the Worker was touched |
| Smoke — new Vercel, unchanged Worker | render, private access, diagnostics `ok`, sites, canonical missing-job and malformed-job answers, and a Worker-backed YouTube analysis identical to the pre-deployment control; 0 console errors, 0 Product 4xx/5xx |
| Worker promotion | `6ececc01…` → **`db11b5ba…`** by retag from the immutable id at 17:06:33.640Z; only `videofetch-worker.service` restarted (health back after 4.3 s); startup, liveness and custody gates and 11/11 VM plus 11/11 control-plane stability samples passed; accepted 17:21:34Z under a 75-minute dead-man rule |
| YouTube `S_XfAWeXRFQ` | `preset:1080` through the normal UI, one job, about 60 s, `https` + `https` → merge-split → mp4 (no DASH), 393,827,511 bytes, H.264 1920×1080 + AAC, full decode clean (§4k) |
| PR #103 live | single-flight polling, one download request, one durable job; a browser-only offline window of about 12 s → reconnect notice → same job id → `ready` (§4l) |
| Unchanged | `worker.env` (`3583770c…`), the Worker unit, cloudflared (same process, 0 restarts, config unchanged, auto → QUIC), Cloudflare Access, R2, Lima and credentials; no image or deployment deleted |
| Rollback | Worker `sha256:6ececc01…` and Vercel `dpl_8k6e59…`, both retained and verified; neither needed |
| VM | Stopped → Stopped |

**What it does not prove.** No failure was induced, so PR #101's individual
failure mappings rest on its deterministic tests. No live public
segmented-DASH source was exercised, so PR #102 stands as release-image
qualified with Production health accepted. The reconnect was a browser-only
interruption, not a tunnel outage. The historical YouTube failure's cause was
not captured.

### HLS-V2 — Worker-only Production rollout

`HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002`, 2026-10-01 — **HLS-V2 PRODUCTION
ACCEPTED — MUXED fMP4 CLEAR-HLS LIVE**, no rollback. Recorded by
`HLS-V2-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001` (documentation only; it
started no VM, and its only live inputs were read-only GitHub and Vercel
reads). The full record, including the fixture and the claim boundary, is the
Production record at the end of §4m.

*Current-state note, added 2026-10-02 by
`SPLIT-TIMESTAMP-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`: the record
below is this rollout's history, and its accepted image stays
`sha256:99ddf3d8…`, which was Production from 2026-10-01 22:20:05Z until
2026-10-02 12:23:52Z. The split-timestamp image `sha256:2efb85da…` then
superseded it (record below), and `sha256:99ddf3d8…` was the immediate Worker
rollback until 2026-10-03, when the separate-audio image `sha256:262f5633…`
superseded `sha256:2efb85da…`; it is now a deeper one, behind
`sha256:2efb85da…` (updated 2026-10-03 by
`HLS-SEPARATE-AUDIO-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`). Its
control plane `dpl_DrDdgct3…` is unchanged and still current.*

**Evidence classes.**

- **GitHub-verifiable:** PR #105, its merge `88f26318…` and tree, the source
  delta against `0f8bff3a…`, the HLS-11 child and the SPLIT-07 `-06` schema.
- **Provider-verifiable:** Vercel Production `dpl_DrDdgct3…` unchanged (READY,
  both Production aliases, `dpl_8k6e59…` its rollback candidate), re-read on
  2026-10-01. It is not a Git attestation.
- **Operator-measured:** the candidate build and digest, its SPLIT-07 `-06`
  qualification, the fixture publication and preflight, the promotion, health,
  custody and stability, the three jobs and the media validation, and the VM
  state. That evidence is held outside the repository and is not GitHub CI:
  qualification SHA-256 manifest
  `13d1874744532367ccecba44207eb89a028e3e0a18c1d177dc288dcb8b3ad99a` (52
  files), fixture publication
  `6931f98dcf4644ce4419b87ab9c137958c1f4d8a1d42d3c0992155d3aba07cac`, rollout
  `8cfbfbbb5c18316e4693f2492ee7c7be78de7fef0dc94aa34864c66b8e0a4810` (89
  files, privacy-scanned).

| | |
| :--- | :--- |
| Source | `main` `88f26318f5cf0434091ebd1e093e1017b1717f2f`, tree `55eb5456cdf9d9f1d7494da861ae1c9308bf86db` (PR #105 merge); no newer commit and no open PR |
| Order | 1. candidate build and qualification from exact `main`, retained; 2. a controlled public fixture published in a separate repository; 3. re-validation of the retained evidence and a fixture preflight from inside the Production Worker; 4. Worker-only promotion; 5. Production acceptance |
| Worker candidate | `sha256:99ddf3d8c7a87e6e708a7aaa469524a234b14658473cdba77fdfbe993b9618b7`, `videofetch-worker:rc-88f26318f5cf-99ddf3d8c7a8`, built in the Production VM by the committed SPLIT-07 driver from a clean clone at the exact merge; `Dockerfile.worker`, `.dockerignore` and the package files identical to `0f8bff3a…` |
| Release qualification | `split07-release-image-candidate-06` PASS 57/57 (required 56/56), parent `b7aea081c37bd02de55acfbd1e83f203b1a72b74d9f6084d8d57e7f38e58ac42`: SPLIT-06 mp4 141/141 (`42105be5…`), webm 141/141 (`f866bd4f…`), HLS-09 146/146 (`312a9d65…`), DASH-01 142/142 (`5578c5b1…`), HLS-11 159/159 (`da67a267…`); every candidate run named the same immutable id, with network `none` |
| Fixture | `Papi299/videofetch-hls-v2-acceptance-fixture` at `9c84f33bdf26276a0f4624a48450de1cc09c3747`; submitted page `https://papi299.github.io/videofetch-hls-v2-acceptance-fixture/` (§4m) |
| Worker promotion | `db11b5ba…` → **`99ddf3d8…`** by retag from the immutable id at 22:20:05.722Z; only `videofetch-worker.service` restarted (health back after 1.3 s); startup, boundary, custody and liveness gates and 11/11 VM plus 11/11 control-plane stability samples passed; accepted 22:35:57Z under a 75-minute dead-man rule |
| Regressions | YouTube `S_XfAWeXRFQ` `preset:1080` → `ready`, 393,827,511 bytes, byte-identical to the 2026-09-30 delivery; HLS-10 Mux source `preset:144` → `ready`, 20,049,865 bytes, byte-identical to the HLS-10 delivery |
| HLS-v2 acceptance | the fixture at `preset:1080` → durable `ready` through the complete real Production path; 363,260 bytes, a faststart MP4 with one H.264 1920×1080 and one AAC stream, 4.032 s (§4m) |
| Unchanged | Vercel, `worker.env` (`3583770c…`), the Worker unit, cloudflared (same process, 0 restarts, config unchanged, auto → QUIC), Cloudflare Access, R2 and the broker, nftables and the media namespace, Lima and credentials; no image deleted |
| Rollback | Worker `sha256:db11b5ba…` retained and verified; not needed |
| VM | Stopped → Stopped |

**What it does not prove.** The controlled fixture proves the supported
muxed-fMP4 clear-HLS v2 shape over the real Production network/storage/control
path; it does not establish general third-party HLS/CMAF compatibility.
Real-public segmented-DASH compatibility was not re-proven by the HLS-v2
rollout; the deployed segmented-DASH scope and the candidate's DASH-01 release
qualification remain the evidence. Separate HLS audio stays **BLOCKED — HLS
AUDIO PAIRING PROVENANCE INSUFFICIENT**.

### SPLIT-TIMESTAMP — Worker-only Production rollout

`SPLIT-MERGE-TIMESTAMP-PRODUCTION-PROMOTION-REACCEPTANCE-001`, 2026-10-02 —
**SPLIT-TIMESTAMP-PRODUCTION-ACCEPTED**, no rollback. Recorded by
`SPLIT-TIMESTAMP-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001` (documentation
only; it started no VM, and its only live inputs were read-only GitHub and
Vercel reads). The full qualification and Production records, including the
claim boundary, are at the end of §4n.

*Current-state note, added 2026-10-03 by
`HLS-SEPARATE-AUDIO-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`: the record
below is this rollout's history, and its accepted image stays
`sha256:2efb85da…`, which was Production from 2026-10-02 12:23:52Z until
2026-10-03 15:19:33Z. The separate-audio image `sha256:262f5633…` then
superseded it (record below), and `sha256:2efb85da…` is now the immediate
Worker rollback. Its control plane `dpl_DrDdgct3…` is unchanged and still
current.*

**Evidence classes.**

- **GitHub-verifiable:** PR #107, its merge `8ab70200…` and tree, the source
  delta against `88f26318…`, and the SPLIT-06 `-05`, DASH-01 `-02`, SYNC-01
  `-01` and SPLIT-07 `-07` schemas.
- **Provider-verifiable:** Vercel Production `dpl_DrDdgct3…` unchanged (READY,
  both Production aliases, `dpl_8k6e59…` its rollback candidate), re-read on
  2026-10-02. It is not a Git attestation.
- **Operator-measured:** the candidate build and digest, its SPLIT-07 `-07`
  qualification and re-validation, the promotion, health, custody and
  stability, the split job and its private execution observation, the timing
  and media validation, the clear-HLS v2 regression, the cold boot and the VM
  state. That evidence is held outside the repository and is not GitHub CI:
  qualification SHA-256 manifest
  `684ebb695689e8ea9444809aaab0606921ff00212d287d973c612d7037330b28` (50
  evidence files plus the `SHA256SUMS` manifest itself, 51 files total),
  rollout
  `bc66fdbbf6d73befd26a864e3ceaf56a9b7f892bcd4ec40b6b3c8352b28be768` (107
  evidence files plus the `SHA256SUMS` manifest itself, 108 files total;
  privacy-scanned). The Production image identity is the operator's
  measurement; no provider attests it.

| | |
| :--- | :--- |
| Source | `main` `8ab702002d70205e4c506559503e58414cb52540`, tree `79c79acffc6ade18476f3b5984d445686bca4e36` (PR #107 merge); no newer commit and no open PR |
| Order | 1. merge (PR #107); 2. one candidate build and SPLIT-07 `-07` qualification from exact `main`, retained; 3. re-validation of the retained evidence and an old-Worker baseline; 4. Worker-only promotion; 5. Production re-acceptance |
| Worker candidate | `sha256:2efb85da964644806e7c2d163f108ab2b5d20026c269b73c0677a162d37d7870`, `videofetch-worker:rc-8ab702002d70-2efb85da9646`, built in the Production VM by the committed SPLIT-07 driver from a clean clone at the exact merge; `Dockerfile.worker`, `.dockerignore` and the package files identical to `88f26318…` |
| Release qualification | `split07-release-image-candidate-07` PASS 62/62 (required 61/61), parent `e313e03c2e6912a8a0fc611fcf00acb70e22f8e46568141dc51bdece3a4c6919`: SPLIT-06 mp4 252/252 (`43f94160…`), webm 252/252 (`55f2d450…`), HLS-09 146/146 (`0d7a95c3…`), DASH-01 156/156 (`9900d480…`), HLS-11 159/159 (`4114bbac…`), SYNC-01 281/281 (`eb7e0f40…`); every candidate run named the same immutable id, with network `none` |
| Worker promotion | `99ddf3d8…` → **`2efb85da…`** by retag from the immutable id at 12:23:52.407Z; only `videofetch-worker.service` restarted (health back after 0.8 s); startup, boundary, custody and liveness gates and 11/11 VM plus 11/11 control-plane stability samples passed; accepted 12:39:15.633Z under a 75-minute dead-man rule, which was cancelled and never executed |
| Live split acceptance | YouTube `S_XfAWeXRFQ` `preset:1080` → video half + audio half → `merge-split` → MP4, durable `ready`; 393,827,511 bytes, every packet payload-identical to its source halves, and byte-identical to the earlier accepted delivery. **Zero-aligned source** (both halves at 0 µs; Δ 0 µs, tolerance 1,101 µs): not a non-zero timing discriminator (§4n) |
| Regression | the clear-HLS v2 fixture at `preset:1080` → `ready`, 363,260 bytes, byte-identical to the 2026-10-01 delivery |
| Cold boot | the Worker came up from `latest` → `2efb85da…` with every startup and configuration gate passing |
| Unchanged | Vercel, `worker.env` (`3583770c…`), the Worker unit, cloudflared (same process, 0 restarts, config unchanged, auto → QUIC), Cloudflare Access, R2 and the broker, nftables and the media namespace, Lima and credentials; no image deleted |
| Rollback | Worker `sha256:99ddf3d8…` retained and verified; not needed |
| VM | Stopped → Stopped |

**What it does not prove.** The live source was zero-aligned, so the
Production job does not exercise the non-zero offset defect; the retained
SPLIT-06 offset-pair, DASH-01 and SYNC-01 qualification evidence does. No
real-public segmented-DASH source was exercised. Separate HLS audio stays
**BLOCKED — HLS AUDIO PAIRING PROVENANCE INSUFFICIENT**.

### SEPARATE-AUDIO — Worker-only Production rollout

`HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001`, 2026-10-03 —
**SEPARATE-AUDIO-PRODUCTION-ACCEPTED**, first promotion, no rollback. Recorded
by `HLS-SEPARATE-AUDIO-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`
(documentation only; it started no VM, contacted no Worker or provider, and its
only live inputs were read-only GitHub reads). The full qualification, fixture
and Production records, including the claim boundary, are at the end of §4o.

**Evidence classes.**

- **GitHub-verifiable:** PR #109 and PR #110, their merges `b095dfa1…` and
  `34c9567a…` and their trees, the source delta against `8ab70200…`, the
  HLS-12 `-02` and SPLIT-07 `-09` schemas, and the fixture repository's commit
  and tree. None of it attests which image is running.
- **Provider-observed:** Vercel Production `dpl_DrDdgct3…` unchanged (READY,
  both Production aliases, no newer deployment), read by the rollout before,
  during and after it on 2026-10-03. It is not a Git attestation.
- **Operator-measured release evidence:** the candidate build and its image
  identity, the SPLIT-07 `-09` qualification, its children and check counts,
  and the runtime characterization — SHA-256 manifest
  `784611e949ac13c4777167ea2df9afb3043ecc06a6dffac7356eb08547d1588c` (74
  evidence files plus the `SHA256SUMS` manifest itself, 75 files total) — and
  the fixture qualification — manifest
  `d67e8fa9cb4c732505c310a9f69da61c312f5fbbe44ae7f10d96342991c582d8` (127
  evidence files plus the manifest, 128 files total).
- **Operator-measured Production evidence:** the retag and restart, health,
  custody and stability, the live jobs, the timing and payload identity, the
  cold boot, the Docker tag topology and the VM state, in
  `~/vf-saprod-20261003T150616Z/`: 195 evidence files, listed as the 195
  entries of its `SHA256SUMS` manifest, plus that manifest file — 196 regular
  files in total; manifest SHA-256
  `591396d8060382f41f88b8fc72f49ac136c6c9e395e13b64dfffabfbb4543965`; privacy
  scan CLEAN; secret-value scan 0 hits, with its positive control firing. None
  of it is GitHub CI.

| | |
| :--- | :--- |
| Source | `main` `34c9567abc12ca9280f7fe9f22d703fa03f5199e`, tree `cda1df8a81caf139d865f4367f60b5a6b31dd936` (PR #110 merge); no newer commit and no open PR |
| Order | 1. merges (PR #109, then PR #110's hardening); 2. one fresh candidate build and SPLIT-07 `-09` qualification from exact `main`, retained; 3. the controlled public fixture, published and qualified; 4. re-validation of the retained evidence, a Production-egress fixture preflight and a live old-Worker discriminator; 5. Worker-only promotion; 6. Production acceptance |
| Worker candidate | `sha256:262f5633bc38b28111ea6b14373747c050f198aed846b5b253ac5f0b3f187bf5`, `videofetch-worker:rc-34c9567abc12-262f5633bc38`, built in the Production VM by the committed SPLIT-07 driver from a clean clone at the exact merge. It is the same immutable image as the historical `-08` candidate `videofetch-worker:rc-b095dfa12f62-262f5633bc38`, because every Worker runtime input is byte-identical to `b095dfa1…`; the build ran and was not skipped |
| Release qualification | `split07-release-image-candidate-09` PASS 67/67 (required 66/66), parent `7b0fc7434844ea3cc02c75cf62110634605765d0317e22c249d2c573696e3d28`: SPLIT-06 mp4 252/252 (`0013049c…`), webm 252/252 (`08f3c641…`), HLS-09 146/146 (`28e77733…`), DASH-01 156/156 (`79461808…`), HLS-11 `-02` 161/161 (`68605b31…`), SYNC-01 281/281 (`870804aa…`) and HLS-12 `-02` 214/214 (`f03f3513…`, all eight `neg-deadline` checks); every candidate run named the same immutable id, with network `none`. This `-09` record is the promotion authority; the `-08` record is not |
| Fixture | `Papi299/videofetch-hls-separate-audio-acceptance-fixture` at `b8cecc60…` (tree `2fcf7b16…`; `SHA256SUMS` `ee861fca…`, 15 entries) |
| Worker promotion | `2efb85da…` → **`262f5633…`** by retag from the immutable id at 15:19:33.868Z; only `videofetch-worker.service` restarted (health back after 1.024 s); startup, boundary, custody, posture and liveness gates and 11/11 VM plus 11/11 control-plane stability samples passed; accepted 15:35:37.435Z under a 75-minute dead-man rule, which was cancelled and never executed |
| Discriminator | Before: no preset, `unsupported_protocol` withheld, no compatible download. After: `preset:best` and `preset:1080`, MP4, `hasAudio: true`, 1080 observed and deliverable, nothing withheld |
| Live separate-audio acceptance | Job `958e054f63f6846100797f8da3d3d298`, `preset:1080` → durable `ready` in about 9.18 s; 363,116 bytes, byte-identical to the candidate-only dry run; source +478,000 µs → output +478,000 µs (Δ 0 µs, tolerance 1,099 µs), both streams shifted by −80,000 µs; every packet payload-identical to the pinned public halves. **The live non-zero timing discriminator passed** |
| Regressions | YouTube `S_XfAWeXRFQ` (393,827,511 bytes), the clear-HLS v2 fixture (363,260 bytes) and HLS-10 Mux `preset:144` (20,049,865 bytes), each `ready` and byte-identical to its earlier accepted delivery |
| Cold boot | The Worker came up from `latest` → `262f5633…` with every startup and configuration gate passing |
| Unchanged | Vercel, `worker.env` (`3583770c…`), the Worker unit, cloudflared (the same process through the promotion, 0 restarts, config unchanged, auto → QUIC), Cloudflare Access, R2 and the broker, nftables and the media namespace, Lima, credentials and both fixture repositories; no image deleted |
| Rollback | Worker `sha256:2efb85da…` retained and verified; not needed |
| VM | Stopped → Stopped |

**What it does not prove.** The fixture is one controlled synthetic
separate-audio shape, not general third-party HLS/CMAF compatibility. The live
sampler missed the brief `processing` state and two of the four media-tool
starts, so HLS-12 `-02` remains the exhaustive downloading/processing boundary
proof. No real-public segmented-DASH source was exercised.

### Current operating state

*Recorded 2026-10-03 by
`HLS-SEPARATE-AUDIO-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`
(documentation only). This record supersedes the 2026-10-02 record of
`SPLIT-TIMESTAMP-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`, which
superseded the 2026-10-01 record of
`HLS-V2-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`, which superseded the
2026-09-30 record of
`POST-PR101-103-PRODUCTION-STATE-OF-RECORD-RECONCILIATION-001`, which
superseded the 2026-09-28 record of
`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001-PRODUCTION-DOCS-CLOSURE-001`, which
superseded the earlier 2026-09-28 record of
`VERCEL-ROLLBACK-RUNBOOK-STATE-OF-RECORD-CLOSURE-001`, which superseded the
2026-09-27 record of
`DIRECT-PRESET-FILESIZE-PROVENANCE-001-DOCS-CLOSURE-001`, which superseded the
earlier 2026-09-27 record of
`GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001-DOCS-CLOSURE-001`, which
superseded the 2026-09-27 record of
`SOURCE-FILESIZE-ESTIMATE-DRIFT-001-DOCS-CLOSURE-001`, which superseded the
2026-09-27 record of `YTDLP-CURRENT-LIMIT-4GIB-LIVE-ACCEPTANCE-DOCS-CLOSURE-001`.
That record superseded the 2026-09-26 record of
`HLS-10-PRODUCTION-ACCEPTANCE-DOCS-CLOSURE-001`, which superseded
`HLS-PRE-HLS10-DOCS-STATE-RECONCILIATION-001`, which in turn superseded the
2026-09-19 records of the P2 closure.*

- *The Worker rows are the accepted operator-measured Production state of
  `HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001` (its record above).
  It promoted `sha256:262f5633…` on 2026-10-03, Worker-only, with no rollback.
  The split-timestamp image `sha256:2efb85da…` is now the immediate rollback;
  the HLS-v2 image `sha256:99ddf3d8…`, the coordinated-rollout image
  `sha256:db11b5ba…`, the size-integer image `sha256:6ececc01…`, the
  direct-filesize image `sha256:629ec04b…`, the ownership-hardening image
  `sha256:fd7cdbc9…`, the filesize image `sha256:0a6e66b0…` and the HLS-10
  image `sha256:e5b1144c…` are deeper ones.*
- *The control-plane rows record the current Vercel Production deployment
  `dpl_DrDdgct3…` and its immediate Hobby rollback target `dpl_8k6e59…`, both
  accepted operator-measured (the coordinated-rollout record above; for
  `dpl_8k6e59…` also `VERCEL-KNOWN-GOOD-ROLLBACK-POINT-001`). Their metadata
  was provider-observed read-only on 2026-09-30, 2026-10-01 and 2026-10-02:
  `dpl_DrDdgct3…` READY with both Production aliases, and
  `isRollbackCandidate` `true` on `dpl_DrDdgct3…` and `dpl_8k6e59…` and
  `false` on `dpl_YrhkEQC4…` and `dpl_BJYRG7…`. The 2026-10-03 rollout's
  read-only reads found `dpl_DrDdgct3…` still READY with both Production
  aliases and no newer deployment; this record contacted no provider. None of
  the 2026-10-01 HLS-v2, 2026-10-02 split-timestamp and 2026-10-03
  separate-audio rollouts deployed anything to Vercel. The Worker source
  `34c9567a…` is not deployed to Vercel: the control plane is still the
  `0f8bff3a…` code that `dpl_DrDdgct3…` carries.*

| | |
| :--- | :--- |
| Worker source | `34c9567abc12ca9280f7fe9f22d703fa03f5199e` (PR #110 merge) — the qualified source of the promoted image, built from exact `main`. A later documentation merge to `main` is not the Worker source. Relative to `8ab70200…`, its only executable Worker change is PR #109's separate-audio clear-HLS family in `src/worker/hls`, Worker analysis and execution planning and dispatch; PR #110 changed no `src/` byte. `src/services` (the split merge included), the durable schema, `src/shared`, `Dockerfile.worker` and the package files are unchanged (§9, the runtime-source row near the top). **Previously** `8ab702002d70205e4c506559503e58414cb52540` (PR #107 merge; 2026-10-02 → 2026-10-03), before it `88f26318f5cf0434091ebd1e093e1017b1717f2f` (PR #105 merge; 2026-10-01 → 2026-10-02), and before that `0f8bff3aad27389ef6120955b6dc68df49dada0b` (PR #103 merge, containing PR #101 and PR #102; 2026-09-30 → 2026-10-01) |
| Worker source tree | `cda1df8a81caf139d865f4367f60b5a6b31dd936` (previously `79c79acffc6ade18476f3b5984d445686bca4e36`, before it `55eb5456cdf9d9f1d7494da861ae1c9308bf86db`, and before that `9c2612403cbe06463fa126d2418781e7fa192844`) |
| Worker image — `videofetch-worker:latest` | `sha256:262f5633bc38b28111ea6b14373747c050f198aed846b5b253ac5f0b3f187bf5` — promoted **2026-10-03 15:19:33.868Z** by `HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001` (accepted 15:35:37.435Z), and the running Worker throughout its acceptance epoch (MainPID 13075, container `439ebbf0…`, NRestarts 0) and again after the final cold boot (container `77be4d5f…`). It contains the separate-audio clear-HLS family (§4o), the timestamp-preserving split merge (§4n), clear-HLS v1 (MPEG-TS) and clear-HLS v2 (muxed fMP4), split-half segmented DASH, PR #101's Worker-side failure classification, declared-only generic preset `fileSize` read as positive-integer byte counts, own-property generic preset ownership and plan-aware direct preset `fileSize`. **Previously** `sha256:2efb85da964644806e7c2d163f108ab2b5d20026c269b73c0677a162d37d7870` — promoted **2026-10-02 12:23:52.407Z** by `SPLIT-MERGE-TIMESTAMP-PRODUCTION-PROMOTION-REACCEPTANCE-001` (accepted 12:39:15.633Z), and the running Worker throughout its acceptance epoch (MainPID 11564, container `7787ebd0…`, NRestarts 0); it contained everything above except the separate-audio family. **Before that** `sha256:99ddf3d8c7a87e6e708a7aaa469524a234b14658473cdba77fdfbe993b9618b7` — promoted **2026-10-01 22:20:05.722Z** by `HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002` (accepted 22:35:57Z), and the running Worker throughout its acceptance epoch (MainPID 11011, container `62c6c00f…`, NRestarts 0); it contained everything above except the separate-audio family and the timestamp-preserving merge. **Earlier** `sha256:db11b5ba547fe52a79614d6874651cc4792e4bf9537549c5b7007fd37818c23b` — promoted **2026-09-30 17:06:33.640Z** by `PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001` (accepted 17:21:34Z), and the running Worker throughout its acceptance epoch (MainPID 93576, container `a7f84709…`, NRestarts 0); it contained everything above except the separate-audio family, clear-HLS v2 and the timestamp-preserving merge. **Earlier** `sha256:6ececc018029f1d984be980c35b73c5b6e2e09f17b80408bc674ab6ff020b93b` — promoted **2026-09-28 17:34:09.403Z** by `GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001` (acceptance completed 17:43:33Z), and the running Worker throughout its acceptance epoch (MainPID 39552, container `67ba4cca…`, StartedAt `2026-09-28T17:34:10.297Z`, NRestarts 0); it contained clear-HLS v1, declared-only generic preset `fileSize` read as positive-integer byte counts, own-property generic preset ownership and plan-aware direct preset `fileSize` |
| Retained candidate tag | `videofetch-worker:rc-34c9567abc12-262f5633bc38` → the same image (SPLIT-07 `-09` PASS 67/67, with SPLIT-06 mp4 and webm, HLS-09, DASH-01, HLS-11 `-02`, SYNC-01 and HLS-12 `-02` passing; parent `7b0fc743…`) — **the promotion authority**. `videofetch-worker:rc-b095dfa12f62-262f5633bc38` names the same immutable image under its historical SPLIT-07 `-08` qualification (parent `3cfe586e…`), which never authorized a promotion. The previous image keeps `videofetch-worker:rc-8ab702002d70-2efb85da9646` (SPLIT-07 `-07` PASS 62/62), the one before it `videofetch-worker:rc-88f26318f5cf-99ddf3d8c7a8` (SPLIT-07 `-06` PASS 57/57), and the one before that `videofetch-worker:rc-0f8bff3aad27-db11b5ba547f` (SPLIT-07 `-05` PASS 52/52) |
| Source-SHA compatibility alias | `videofetch-worker:f0b47bd567dd978374bfec1a01e6d9768c747160` → `sha256:e5b1144c…`, since 2026-09-27 (`YTDLP-CURRENT-LIMIT-4GIB-IMAGE-IDENTITY-COMPATIBILITY-ALIAS-001`, evidence `10c03fdb…`). An **alias, not provenance**: it lets the older acceptance harness address that image by its expected source-SHA naming. It now names a **deeper rollback image** — neither the immediate rollback nor current Production. The source→image relationship remains the accepted HLS-9B/HLS-10 evidence (§4j). **No source-SHA alias exists for `f9a8109b…` / `0a6e66b0…`, for `8f087639…` / `fd7cdbc9…`, for `083cbfcc…` / `629ec04b…` for `53bb32b6…` / `6ececc01…`, for `0f8bff3a…` / `db11b5ba…`, for `88f26318…` / `99ddf3d8…`, for `8ab70200…` / `2efb85da…` or for `34c9567a…` / `262f5633…`**; none was created |
| `main` at accepted promotion | `34c9567abc12ca9280f7fe9f22d703fa03f5199e`, tree `cda1df8a81caf139d865f4367f60b5a6b31dd936` — `main` was the exact qualified Worker source. Vercel Production still serves `0f8bff3a…`; `34c9567a…` is **not** deployed to Vercel. Nothing under `src/shared`, `src/web`, `src/lib`, `src/routes` or `src/types` differs between the two (*repository-verifiable*), so no Vercel deployment was required |
| Immediate rollback image / tag | `sha256:2efb85da964644806e7c2d163f108ab2b5d20026c269b73c0677a162d37d7870` → `videofetch-worker:rc-8ab702002d70-2efb85da9646` (the split-timestamp image, source `8ab70200…`; Production 2026-10-02 12:23Z → 2026-10-03 15:19Z). It removes the separate-audio family — a video-only HLS rendition that only a master-proven pair could serve is again withheld as `unsupported_protocol`, with no preset — and keeps the timestamp-preserving split merge, clear-HLS v1 and v2, split-half segmented DASH, PR #101's Worker half, `sourceQuality` and every size and ownership semantic. The durable schema is unchanged, PR #109 changed no public schema, and the current control plane accepted exactly this image live on 2026-10-02, so no Vercel change is needed. An image-only rollback onto the same disk-backed unit (§9); verified before the separate-audio promotion and not needed |
| Deeper rollback image — HLS v2 | `sha256:99ddf3d8c7a87e6e708a7aaa469524a234b14658473cdba77fdfbe993b9618b7` → `videofetch-worker:rc-88f26318f5cf-99ddf3d8c7a8` (the HLS-v2 image, source `88f26318…`; Production 2026-10-01 22:20Z → 2026-10-02 12:23Z; the immediate rollback until 2026-10-03). It also restores the pre-timestamp-hardening split merge — each half re-based to zero on its own, so a legitimate relative A/V offset in a progressive or segmented-DASH split pair is again erased — and keeps clear-HLS v1 and v2, split-half segmented DASH, PR #101's Worker half, `sourceQuality` and every size and ownership semantic. A zero-aligned pair merges to the same bytes on either image. The durable schema is unchanged, PR #107 changed no public schema, and the current control plane accepted exactly this image live on 2026-10-01, so no Vercel change is needed. An image-only rollback onto the same disk-backed unit (§9); verified before the split-timestamp promotion and not needed |
| Deeper rollback image — coordinated rollout | `sha256:db11b5ba547fe52a79614d6874651cc4792e4bf9537549c5b7007fd37818c23b` → `videofetch-worker:rc-0f8bff3aad27-db11b5ba547f` (the coordinated-rollout image, source `0f8bff3a…`; Production 2026-09-30 17:06Z → 2026-10-01 22:20Z; the immediate rollback until 2026-10-02). It keeps clear-HLS v1, split-half segmented DASH, PR #101's Worker half, `sourceQuality` and every size and ownership semantic; it removes clear-HLS v2, so a muxed-fMP4 rendition is still advertised but its job is refused at the HLS-2 preflight (`FORMAT_UNAVAILABLE`). The durable schema is unchanged, and the current control plane accepted exactly this image live on 2026-09-30, so no Vercel change is needed. An image-only rollback onto the same disk-backed unit (§9); verified before the HLS-v2 promotion and not needed |
| Deeper rollback image — size integer | `sha256:6ececc018029f1d984be980c35b73c5b6e2e09f17b80408bc674ab6ff020b93b` → `videofetch-worker:rc-53bb32b64045-6ececc018029` (the size-integer image, source `53bb32b6…`; Production 2026-09-28 17:34Z → 2026-09-30 17:06Z; the immediate rollback until 2026-10-01). It keeps clear-HLS v1, `sourceQuality`, positive-integer declared-only generic `fileSize`, own-property ownership and plan-aware direct `fileSize`; it also removes segmented-DASH execution and PR #101's Worker half. The durable schema is unchanged, and the current control plane was smoked against exactly this image before the coordinated promotion, so no Vercel change is needed. Verified before the coordinated promotion and not needed |
| Deeper rollback image — direct filesize | `sha256:629ec04baf36a2a2ef523f3e4408174242f345d811795d9e34ce169ec9051a80` → `videofetch-worker:rc-083cbfcc14b9-629ec04baf36` (the direct-filesize image, source `083cbfcc…`; Production 2026-09-27 21:12Z → 2026-09-28 17:34Z; the immediate rollback until 2026-09-30). It removes what the size-integer rollback removes, keeps clear HLS, `sourceQuality`, declared-only generic `fileSize`, own-property generic preset ownership and plan-aware direct preset `fileSize`, and restores the pre-integer-hardening size reading, in which a fractional declared `filesize` again fails generic analysis at the private selection schema and a fractional approximation again counts in admission and ranking. No Vercel change is needed either way, because PR #97 changed no public schema. An image-only rollback onto the same disk-backed unit (§9); verified before the size-integer promotion and not needed |
| Deeper rollback images / tags | `sha256:fd7cdbc9434a3193a797a92b3e669ad00526b79224e382662551903e1d3cf9bf` → `videofetch-worker:rc-8f087639e7e2-fd7cdbc9434a` (the ownership-hardening image, source `8f087639…`; Production 2026-09-27 18:43Z → 21:12Z; the immediate rollback from the direct-filesize promotion until the size-integer promotion; it also restores the pre-direct-filesize semantics, in which a transformed direct preset repeats the source `Content-Length`), then `sha256:0a6e66b0eb1f356892c149f41b548922a0dfd553b6a525f35924be4ad95f81f5` → `videofetch-worker:rc-f9a8109bb130-0a6e66b0eb1f` (the filesize-fix image, source `f9a8109b…`; Production 2026-09-27 14:02Z → 18:43Z, apart from two rolled-back candidate windows; the immediate rollback from the ownership promotion until the direct-filesize promotion, executed and verified twice on 2026-09-27; it also restores the pre-hardening `id in map` ownership check), then `sha256:e5b1144c0a7c5ceab23442cd33a6d6619899c6babd5cdca251b72ef4363c375a` → `videofetch-worker:rc-f0b47bd567dd-e5b1144c0a7c` (the HLS-10 clear-HLS image, source `f0b47bd5…`; Production 2026-09-26 → 2026-09-27; the immediate rollback from the filesize promotion until the ownership promotion; it brings back the approximation-backed generic `fileSize` too), then `sha256:5925515fb002cd7203228325e1d30fd5987eafde3043ca1663162b9fe04df21e` → `videofetch-worker:rc-593f47dfffe7-5925515fb002` (the pre-HLS P1 image, source `593f47df…`; sends `sourceQuality`, which the current Production control-plane code accepts; the immediate rollback from HLS-10 until 2026-09-27), then `sha256:d6aa8b404d015e72bb216f364b900271521d44f66bae672bd012d4239fc52b0e` → `videofetch-worker:rc-8b59cdffbfe5-d6aa8b404d01` (the unknown-audio image, no `sourceQuality`), then `sha256:a3b062a24799932e31ec18afa7af913ce380c871e47267ee59d3feb3ac59fed0` → `videofetch-worker:rc-2e6c0cf97a50-a3b062a24799` (the 4 GiB rollout image), then `sha256:d3b951d5189633748cded13016e53c0faf6cdc78392cecde54d60d54adb96b3b` → `videofetch-worker:rc-6ce4ce2b9146-d3b951d51896` (the SPLIT-08E image, 500 MiB default). These are Worker images only; the Vercel control plane's rollback is separate (*Vercel rollback topology*, below, and §9) |
| Product limit | **4 GiB** (4,294,967,296 bytes) — `MAX_FILE_SIZE` absent; the image default is authoritative. LIVE since the 2026-09-17 rollout (§2a, §11h). **Actual-byte guard LIVE ACCEPTED 2026-09-27**: `limit.actual-byte-guard = PASS`, an unknown-length media GET aborted as `TOO_LARGE` after 4,309,106,033 bytes against the measured 4,294,967,296-byte limit, with no processing or upload (`YTDLP-CURRENT-LIMIT-4GIB-LIVE-ACCEPTANCE-001-RERUN`, §11). This is additional current-limit behavioural evidence, not a replacement for the rollout evidence. The narrow aggregate's overall verdict is `BLOCKED` by design and is not a Stage-B PASS |
| Product media workspace | 10 GiB disk-backed ext4 (`srv-videofetch-media.mount`), bound at `/tmp/videofetch`; no Product media tmpfs |
| Worker unit | the committed `deploy/systemd/videofetch-worker.service` (blob `ad43ab55…`), installed byte-identically |
| Lima primary disk | 32 GiB |
| Pinned yt-dlp | `2026.08.19` — unchanged by all thirteen promotions (the separate-audio promotion: measured as `2026.08.19` at the pinned `sha256:1fa6733c…` in the candidate's `-09` record and again in a pre-promotion offline runtime probe of the immutable id, with `Dockerfile.worker` and the package files unchanged; the split-timestamp promotion: measured as `2026.08.19` at the pinned `sha256:1fa6733c…` in the candidate's `-07` record and again in a pre-promotion runtime probe of the immutable id, with `Dockerfile.worker` and the package files unchanged; the HLS-v2 promotion: measured as `2026.08.19` at the pinned `sha256:1fa6733c…` in the candidate's `-06` record, with `Dockerfile.worker` and the package files unchanged; the coordinated-rollout promotion: the candidate's runtime inventory byte-identical to `6ececc01…`; the size-integer promotion: the candidate's runtime inventory byte-identical to `629ec04b…`; the direct-filesize promotion: the candidate's runtime inventory byte-identical to `fd7cdbc9…`; the ownership promotion: the candidate's runtime inventory byte-identical to `0a6e66b0…`; the filesize promotion: reported by the control plane before and after, and the candidate's runtime inventory byte-identical to `e5b1144c…`; HLS-10: reported by the control plane before and after, and the package-drift audit found the artifact byte-identical) |
| Generic feature | `YTDLP_ENABLED=true`, persisted in `/etc/videofetch/worker.env` (Phase 10E; accepted SHA-256 `3583770c…` unchanged, re-verified at the 2026-09-13 and 2026-09-17 promotions; `worker.env` was not changed by either 2026-09-18 promotion, by HLS-10, or by the 2026-09-27 filesize, ownership and direct-filesize promotions or the 2026-09-28 size-integer promotion, or the 2026-09-30 coordinated-rollout promotion, or the 2026-10-01 HLS-v2 promotion, or the 2026-10-02 split-timestamp promotion, or the 2026-10-03 separate-audio promotion, each of which re-verified the hash before and after). The 2026-09-27 live current-limit acceptance temporarily set exactly `YTDLP_ENABLED=false` for its Stage A. It restored the exact accepted bytes, SHA-256 `3583770c69e0ef7535077ab3d0eda82b1af836c68849dbfde0aa380f8ca459a1`, at 08:00:04Z, before its byte-limit case, and left them in place (§11) |
| Split-stream presets | live in Production since the SPLIT-08E promotion (2026-09-13), and contained in the current image |
| Unknown-audio video presets | live in Production since 2026-09-18 (`GENERIC-UNKNOWN-AUDIO-VIDEO-PRESET-IMPLEMENTATION-001`, §11d), and contained in the current image; the original X/Twitter failure case accepted end to end |
| Source rendition inventory | `sourceQuality` live in Production since 2026-09-18 21:00Z (`GENERIC-SOURCE-RENDITION-INVENTORY-001`); informational only, and no execution path reads it |
| Source-vs-downloadable quality UI | `SOURCE-VS-DOWNLOADABLE-QUALITY-UI-001` — **live in Production since 2026-09-19** (Vercel only; browser presentation of `sourceQuality`; the Worker did not change) |
| Clear-HLS v1 | **DEPLOYED / PRODUCTION ACCEPTED since 2026-09-26 (HLS-10)**, and contained in the current image, whose `-09` release qualification passed the clear-HLS child (146/146); the 2026-10-01 and 2026-10-03 Production regressions re-delivered the HLS-10 output byte for byte. Deliberately narrow: `m3u8_native` discovery only, a clear VOD MPEG-TS media playlist, one rendition with proven video and audio, VideoFetch-owned acquisition, and a Worker stream-copy remux after `beginProcessing()`. Every HLS rendition outside the three clear-HLS families (this one, v2 and separate audio, next rows) still appears only in `sourceQuality`, as withheld, and never as a download (§4j) |
| Clear-HLS v2 | **CLOSED / QUALIFIED / DEPLOYED / PRODUCTION ACCEPTED since 2026-10-01** (`HLS-V2-ADAPTIVE-VOD-EXPANSION-001`, PR #105; `HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002`; in the current image, whose `-09` qualification passed HLS-11 `-02` 161/161 and whose 2026-10-03 fixture regression re-delivered the 2026-10-01 bytes, as the 2026-10-02 one had). One further narrow shape: a finite clear VOD media playlist whose one self-contained rendition carries proven video and audio as fMP4 fragments, with one URI-only `EXT-X-MAP` and a declared `EXT-X-VERSION` of at least 6, acquired map-first by VideoFetch and stream-copied to MP4 after `beginProcessing()`. Accepted live on the controlled public fixture `Papi299/videofetch-hls-v2-acceptance-fixture` (`9c84f33b…`): that proves the supported shape over the real Production network/storage/control path, not general third-party HLS/CMAF compatibility. Byte-range fMP4, encryption, live/EVENT and discontinuities stay unsupported, and separate HLS audio is not part of this family: yt-dlp still provides no pairing (**HLS AUDIO PAIRING PROVENANCE INSUFFICIENT**, §4m), and the one master-proven fMP4 + fMP4 family is its own row (*Separate-audio clear HLS*, below; §4o) |
| Segmented DASH | **CLOSED / DEPLOYED / RELEASE-IMAGE QUALIFIED / PRODUCTION HEALTH ACCEPTED — 2026-09-30** (`GENERIC-SEGMENTED-DASH-EXECUTION-001`, in the current image, §4k). A proven video-only or audio-only `http_dash_segments` half of a `merge-split` pair is acquired by the pinned native `DashSegmentsFD`; single-source, muxed or unknown-audio segmented renditions stay withheld in `sourceQuality` and are never a download. DASH-01 passed 142/142 on the coordinated-rollout image and again (`-06`) on the HLS-v2 image, and DASH-01 `-02` passed 156/156 on the split-timestamp image with the fixture's −83,333 µs offset preserved (§4n) and again on the current image (`-09`, §4o); **a live public DASH source was not separately exercised**, and real-public segmented-DASH compatibility was not re-proven by the HLS-v2, the split-timestamp or the separate-audio rollout |
| Split-merge timing | **CLOSED / QUALIFIED / DEPLOYED / PRODUCTION ACCEPTED — 2026-10-02** (`SPLIT-MERGE-TIMESTAMP-PRESERVATION-HARDENING-001`, PR #107, in the current image, §4n). The merge of a progressive or segmented-DASH split pair keeps the halves' relative A/V timing: MP4 syncs to the half that starts first, WebM syncs the audio to the video with Opus `CodecDelay` compensation, stream copy throughout. The non-zero correction is proven by the deterministic `-07` qualification (SPLIT-06 offset pairs, DASH-01 `-02`, SYNC-01 281/281); the live Production split job had a zero-aligned source, so it proves the real split path and no zero-aligned regression, not the non-zero defect. On 2026-10-03 the separate-audio job carried a non-zero source offset (+478,000 µs) through the same MP4 policy in Production and kept it exactly (Δ 0 µs; §4o) |
| Separate-audio clear HLS | **CLOSED / QUALIFIED / DEPLOYED / PRODUCTION ACCEPTED — 2026-10-03** (`HLS-SEPARATE-AUDIO-PAIRING-IMPLEMENTATION-001`, PR #109 with PR #110's hardening; `HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001`; in the current image, §4o). One narrow family: a video-only fMP4 rendition plus the single URI-bearing audio-only fMP4 rendition of the `AUDIO` group its variant names, proven from a Master Playlist that VideoFetch fetches itself (one bounded request, no redirect followed), acquired under one byte budget and one deadline, and merged with the §4n MP4 policy after `beginProcessing()`. Qualified by SPLIT-07 `-09` (HLS-12 `-02` 214/214) and accepted live on the controlled public fixture `Papi299/videofetch-hls-separate-audio-acceptance-fixture` (`b8cecc60…`): one `preset:1080` job, 363,116 bytes, +478,000 µs → +478,000 µs (Δ 0 µs). That proves one controlled shape over the real Production path, not general third-party HLS/CMAF compatibility. Separate MPEG-TS audio, multiple audio renditions or a language choice, an audio group without a `URI`, mixed TS/fMP4, encryption, byte-range media, live/EVENT, discontinuities and master constructs outside the grammar stay unsupported |
| Media-execution failure classification | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED — 2026-09-30** (`MEDIA-EXECUTION-FAILURE-CLASSIFICATION-001`; the Worker half in the current image, the control-plane half in `dpl_DrDdgct3…`). A failed job shows its allowlisted code's canonical message and a closed stage; Worker error text is never forwarded. The individual failure mappings were not induced live; the deterministic tests prove them |
| Browser job-status polling | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED — 2026-09-30** (`BROWSER-JOB-STATUS-POLL-RESILIENCE-001`, in `dpl_DrDdgct3…`, §4l). Single-flight polling that keeps a job through transient status failures for up to 120 s, with **Retry status** for the same job id; live browser-only reconnect accepted |
| YouTube regression `S_XfAWeXRFQ` | **CURRENT PRODUCTION ACCEPTED — HISTORICAL FAILURE NOT REPRODUCED** (2026-09-30, §4k; re-run byte-identically on 2026-10-01, on 2026-10-02 as the split-timestamp rollout's live split acceptance (§4n), and on 2026-10-03 as the separate-audio rollout's generic regression on the current image, §4o) |
| Named tunnel | `vf-cloudflared`, auto → QUIC, unchanged by every 2026-09 and 2026-10 rollout. Awake-host all-connection QUIC outages remain intermittent with an unresolved origin; `CLOUDFLARED-QUIC-VS-HTTP2-EXTENDED-SOAK-001` is a non-blocking reliability follow-up (§11) |
| Generic preset `fileSize` | **DEPLOYED / PRODUCTION ACCEPTED 2026-09-27** (`SOURCE-FILESIZE-ESTIMATE-DRIFT-001`, first in `sha256:0a6e66b0…`, and kept by the current image). Generic preset `fileSize` publishes only a positive-integer upstream-declared `filesize`. Approximation-only sources publish `null`, and so does the private selection size, which feeds progress `totalBytes`. A positive-integer `filesize_approx` stays private, for conservative size-limit admission, clear-HLS admission, ranking and `size_limit_exceeded`. Since 2026-09-28 (`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001`, next row) a size field that is not a positive integer is unavailable for all of these purposes. A ready job's durable `fileSize` is the exact delivered byte count, which is a different meaning. These generic rules are unchanged by the direct-filesize rollout. Direct media follows its own provenance rule (next row), which is not the generic one |
| Generic size-metadata reading | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED — 2026-09-28** (`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001`, in the current image). yt-dlp `filesize` and `filesize_approx` are byte counts only when they are positive integers; a fractional, zero, negative, missing or null value is unavailable and is never rounded or coerced. A malformed declared size cannot hide a valid integer approximation, a fraction past the ceiling is size-unknown rather than a refusal, and a fractional approximation takes no part in ranking. The raw schema stays broad, the execution schema stays strict, and actual-byte enforcement is unchanged. The public shape is unchanged: preset `fileSize` stays a nullable number |
| Generic preset ownership | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED — 2026-09-27** (`GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001`, first in `sha256:fd7cdbc9…`, and kept by the current image). In private execution planning, only an own property of a private selection map establishes which family owns a requested generic preset; a prototype property can neither create an owner nor a false both-maps ambiguity. The maps are Worker-internal: public analysis neither accepts nor returns them, and no public field changed |
| Direct preset `fileSize` | **CLOSED / DEPLOYED / PRODUCTION ACCEPTED — 2026-09-27** (`DIRECT-PRESET-FILESIZE-PROVENANCE-001`, in the current image). `direct-original.fileSize` remains the source's HEAD `Content-Length` when that is valid. A keep-original direct preset may repeat it, because the job returns the original bytes. A transformed direct preset (`convert`, `extract-m4a`, `extract-mp3`) publishes `null` before download, and nothing is estimated. A ready job's durable `fileSize` is the measured output byte count. The public shape is unchanged: preset `fileSize` stays a nullable number |
| Control plane | Vercel Production `dpl_DrDdgct3EUJBBchAZvFAfwPk6LEF` — target `production`, READY / PROMOTED, created 2026-09-30T17:01:47Z, READY 17:02:12Z, both Production aliases. Provider deployment-source field `source: cli`; CLI-recorded `meta.gitCommitSha` `0f8bff3a…`, not Git-attested. All 566 uploaded source files equal the Git blobs at `main` `0f8bff3a…` (*operator-measured*). The project environment generation is unchanged since 2026-09-27. Smoked against the unchanged Worker, then accepted live with `sha256:db11b5ba…` (`PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001`, record above). Unchanged by the Worker-only HLS-v2 rollout, it then carried that rollout's live acceptance with `sha256:99ddf3d8…` on 2026-10-01, and, unchanged again, the Worker-only split-timestamp rollout's live acceptance with `sha256:2efb85da…` on 2026-10-02 and the Worker-only separate-audio rollout's live acceptance with `sha256:262f5633…` on 2026-10-03 (records above). **Previously** `dpl_8k6e59juv1Z3Srb9NSNBmmVGh5Nb` (2026-09-28 13:25:55Z → 2026-09-30 17:02Z) — target `production`, READY / PROMOTED, created 2026-09-28T13:25:25.371Z, READY 13:25:54.815Z, Production aliases assigned 13:25:55.155Z. Provider deployment-source field `source: cli`; provider-recorded action `meta.action: redeploy`, `meta.originalDeploymentId` `dpl_YrhkEQC4eMi2J46xFn7PUs7cpPE9`; CLI-recorded `meta.gitCommitSha` `02b3f15f…`, not Git-attested. Uploaded source tree identical to `dpl_YrhkEQC4…`'s, `dpl_BJYRG7…`'s and the P2 deployment `dpl_BcefWQ…`'s (from `main` `02b3f15f…`, 2026-09-19, by chain of custody); the same project environment generation as `dpl_YrhkEQC4…`, which carries the replaced Cloudflare Access pair. Login, diagnostics, sites, Worker traversal, a controlled direct job and its 303 delivery accepted live on 2026-09-28 (`VERCEL-KNOWN-GOOD-ROLLBACK-POINT-001`, closure record above). It was also the control plane of the 2026-09-28 size-integer Worker acceptance, which deployed nothing to Vercel |
| Vercel rollback topology (Hobby) | **Immediate rollback target: `dpl_8k6e59juv1Z3Srb9NSNBmmVGh5Nb`** (Production 2026-09-28 13:25:55Z → 2026-09-30 17:02Z; accepted live on 2026-09-28; the current environment generation; code-compatible with the current Worker by repository evidence, a pairing not exercised live). Provider `isRollbackCandidate`: `true` on `dpl_DrDdgct3…` and `dpl_8k6e59…`, `false` on `dpl_YrhkEQC4…` (the known-good target until 2026-09-30, retained) and on `dpl_BJYRG7…` (retained, known-broken Access snapshot, not a target). Hobby Instant Rollback reaches only that one eligible predecessor; older deployments are refused (HTTP 402) and are historical code-compatibility layers only. Rollback: `vercel rollback dpl_8k6e59juv1Z3Srb9NSNBmmVGh5Nb --yes`, after the §9 preconditions; it needs no Worker rollback. The topology must be re-established after every Production deployment, credential rotation and rollback (§9) |
| Vercel retention | Only the three most recent Production deployments are exempt from provider-assigned expiration — `dpl_DrDdgct3…`, `dpl_8k6e59…`, `dpl_YrhkEQC4…` — although the project settings read `deploymentsToKeep: 10`. `dpl_BJYRG7…` expires 2026-10-26, `dpl_BcefWQ…` 2026-10-19, `dpl_AFFCLwLi…` 2026-10-18 and `dpl_BAnK2x…` 2026-10-11 (*provider-observed*, 2026-09-30; §9) |
| Vercel project safe-state | Values-free canonical digests are task-specific, because each task's schema names its own fields: `8a85a0e1…` (byte-identical across the SPLIT-08E promotion, 2026-09-13); `VERCEL-KNOWN-GOOD-ROLLBACK-POINT-001`'s `f825cf84…` → `f36c841d…` (2026-09-28), every difference a consequence of its one redeploy. This record re-read the topology read-only and computed no digest |
| Execution plane | the on-demand `videofetch` Lima VM — idle state **Stopped** |
| Latest control-plane deployment | 2026-09-30 17:01:47Z — `dpl_DrDdgct3…`, a Production CLI deployment of exact `main` `0f8bff3a…`, READY at 17:02:12Z and accepted live (`PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001`, record above). It changed no environment, credential or setting |
| Previous control-plane deployment — the rollback target | 2026-09-28 13:25:25Z — `dpl_8k6e59…`, a Production CLI redeploy (`source: cli`, `meta.action: redeploy`) of `dpl_YrhkEQC4…`, READY at 13:25:54Z and accepted live (`VERCEL-KNOWN-GOOD-ROLLBACK-POINT-001`, evidence `MANIFEST.sha256` `a20bd1e849c8b74332ba792561af8e3bd1c289dd9014ce8d32364742f9f8ea82`, closure record above). It changed no environment, credential or code |
| Earlier control-plane deployment — the former rollback target | 2026-09-27 07:17:55Z — `dpl_YrhkEQC4…`, a Production CLI redeploy (`source: cli`, `meta.action: redeploy`) of `dpl_BJYRG7…`, READY at 07:18:22Z. It is the Access-repair deployment of `PRODUCTION-CONTROL-PLANE-WORKER-ACCESS-CUTOVER-001` (evidence `29008670f9a53285a0ae19ed3f4a677955e7b9a1278e35184423c369f11e0064`, §11), and the control plane of all four 2026-09-27 live acceptances (current-limit, filesize, ownership hardening, then direct filesize). None of the filesize, ownership and direct-filesize rollouts deployed anything to Vercel. The known-good immediate Hobby rollback target from 2026-09-28 until 2026-09-30; retained, no longer reachable (above) |
| Earlier control-plane deployment — known broken | 2026-09-26 20:10:31Z — `dpl_BJYRG7…`, a Production **redeploy** of `dpl_BcefWQ…`, READY at 20:11:07Z. It is *provider-observed* (read-only, 2026-09-27) and has no acceptance record. It was made outside the automation of `WORKER-EXTERNAL-LIVENESS-TLS-HEALTH-LIVE-ACCEPTANCE-001`, during that task's credential-intake window (§11). Superseded: its Access credential state did not reach the Worker (login 200, Worker-backed routes 503), so it is not a service-restoring rollback target, and it is no longer the eligible Hobby rollback target (§9) |
| Earlier control-plane deployment | 2026-09-19 06:57Z — P2 quality UI, `dpl_BcefWQ…`; evidence `7fce201ed8fa4ba844b2730ec2fe7dc04ae97def0168d627134e684a9471e5f1` |
| Latest control-plane live acceptance | 2026-10-03 — `HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001`, on the unchanged `dpl_DrDdgct3…` (no Vercel deployment): private access, diagnostics `ok`, sites and the canonical missing-job and malformed-job answers before and after the Worker promotion and after the cold boot; the fixture's analysis through the normal UI before (no compatible download) and after (`preset:best`, `preset:1080`); then four Worker-backed jobs through the normal UI — the separate-audio fixture, YouTube, the clear-HLS v2 fixture and HLS-10 — each `ready`, with normal signed delivery; and 11/11 control-plane stability samples with 0 Product 5xx (record above) |
| Previous control-plane live acceptance — split timestamp | 2026-10-02 — `SPLIT-MERGE-TIMESTAMP-PRODUCTION-PROMOTION-REACCEPTANCE-001`, on the unchanged `dpl_DrDdgct3…` (no Vercel deployment): private access, diagnostics `ok`, sites and the canonical missing-job and malformed-job answers before and after the Worker promotion, then two Worker-backed jobs through the normal UI — the YouTube split job and the clear-HLS v2 fixture — each `ready`, with normal signed delivery, and 11/11 control-plane stability samples with 0 Product 5xx (record above) |
| Earlier control-plane live acceptance — clear-HLS v2 | 2026-10-01 — `HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002`, on the unchanged `dpl_DrDdgct3…`: private access, diagnostics `ok`, sites and the canonical missing-job and malformed-job answers before and after the Worker promotion, then three Worker-backed jobs through the normal UI — generic YouTube, clear-HLS v1 and the clear-HLS v2 fixture — each `ready`, with normal signed delivery (record above) |
| Earlier control-plane live acceptance — coordinated rollout | 2026-09-30 — `PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001`: the new `dpl_DrDdgct3…` passed a smoke against the unchanged Worker (render, private access, diagnostics `ok`, sites, canonical missing-job answers, a Worker-backed YouTube analysis), then carried the combined acceptance with `sha256:db11b5ba…`, including the browser-only reconnect (record above) |
| Earlier control-plane live acceptance — rollback point | 2026-09-28 — `VERCEL-KNOWN-GOOD-ROLLBACK-POINT-001`, on the control plane: after a fully clean baseline on `dpl_YrhkEQC4…` (run 3), the redeploy `dpl_8k6e59…` passed login/session, diagnostics (`status: ok`), sites, named-tunnel traversal (+2 / +5), a controlled direct-fixture analysis, one `preset:best` job `ready`, a 303 delivery of 48,497 bytes with the fixture digest `44827ff8…`, and a clean runtime log. The Worker `sha256:629ec04b…` was unchanged (closure record above) |
| Latest Worker live acceptance | 2026-10-03 — `HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001`, on the exact candidate image `sha256:262f5633…`: the controlled public separate-audio fixture's `preset:1080` job `958e054f…` ran to durable `ready` (`analyzing` 15:23:51.865Z → `ready` 15:24:01.038Z), 363,116 bytes equal to its durable `fileSize` — a faststart MP4 with H.264 High 1920×1080 25 fps (100 packets) and AAC-LC 48 kHz mono (189 packets), decode clean, every packet payload-identical to the pinned public halves. Source +478,000 µs → output +478,000 µs (Δ 0 µs, tolerance 1,099 µs): **the live non-zero timing discriminator passed**, the first in Production. The live sampler did not observe the brief `processing` state or every media-tool start, so HLS-12 `-02` remains the exhaustive boundary proof. YouTube (393,827,511 bytes), the clear-HLS v2 fixture (363,260 bytes) and HLS-10 Mux `preset:144` (20,049,865 bytes) were each byte-identical to earlier accepted deliveries; 11/11 VM and 11/11 control-plane stability samples; cold boot from `latest` passed (record above, §4o) |
| Previous Worker live acceptance — split timestamp | 2026-10-02 — `SPLIT-MERGE-TIMESTAMP-PRODUCTION-PROMOTION-REACCEPTANCE-001`, on the exact candidate image `sha256:2efb85da…`: the YouTube `S_XfAWeXRFQ` `preset:1080` job ran as video half + audio half → `merge-split` → MP4 to durable `ready` (`queued` 12:28:38.065Z → `ready` 12:29:43.984Z), 393,827,511 bytes equal to its durable `fileSize` — H.264 High 1920×1080 25 fps + AAC-LC 44.1 kHz stereo, full decode clean, every packet payload-identical to its source halves; ffprobe/FFmpeg only after `processing` began, the workspace empty after `ready`. The source was **zero-aligned** (0 µs / 0 µs; Δ 0 µs, tolerance 1,101 µs), so this is not a non-zero timing discriminator. The clear-HLS v2 fixture regression delivered 363,260 bytes, byte-identical to 2026-10-01; 11/11 VM and 11/11 control-plane stability samples; cold boot from `latest` passed (record above, §4n) |
| Earlier Worker live acceptance — clear-HLS v2 | 2026-10-01 — `HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002`, on the exact candidate image `sha256:99ddf3d8…`: the controlled public fixture's `preset:1080` job `ready` (durable), 363,260 bytes equal to its durable `fileSize` — a faststart MP4 with one H.264 High 1920×1080 stream (100 packets) and one AAC-LC 48 kHz mono stream (189 packets), 4.032 s; the generic YouTube `S_XfAWeXRFQ` `preset:1080` job (393,827,511 bytes) and the HLS-10 Mux `preset:144` job (20,049,865 bytes), each byte-identical to its earlier accepted delivery; 11/11 VM and 11/11 control-plane stability samples (record above, §4m) |
| Earlier Worker live acceptance — coordinated rollout | 2026-09-30 — `PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001`, on the exact candidate image `sha256:db11b5ba…`: the mandatory YouTube source `S_XfAWeXRFQ` through the normal UI, `preset:1080`, one job `ready` in about 60 s via `https` + `https` → merge-split → mp4, 393,827,511 bytes equal to its durable `fileSize`, H.264 1920×1080 + AAC with a clean full decode; exactly one durable job; 11/11 VM and 11/11 control-plane stability samples (record above) |
| Earlier Worker live acceptance — size integer | 2026-09-28 — `GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001` (`…-WORKER-PRODUCTION-ROLLOUT-001`), on the exact candidate image `sha256:6ececc01…`: the accepted public X generic control analyzed identically twice before and twice after promotion (`preset:best`/720/360/240, all approximation-only with `fileSize` `null`); one X `preset:best` job reached `ready`, all six `downloading` samples at `totalBytes: null`, and its durable `fileSize` of 38,257,789 equalled the bytes delivered, byte-identical to two earlier accepted deliveries; a controlled 48,497-byte direct fixture analyzed identically before and after, and its keep-original job delivered the fixture byte for byte; no `ZodError` in the Worker log; 5-minute stability PASS. The fractional-metadata behaviour itself was proven in the candidate image (34/34), not on a live source. Evidence: task summary `2c1d00257a07bb511582e73f9e80e9abd14322fb687351fe867dd7206139e2b5`, SHA256SUMS `51fa3708529789c0c38858d873e8af404943b476576f7a47aabcbd0168a5980b` (its closure record above) |
| Earlier Worker live acceptance — direct filesize | 2026-09-27 — `DIRECT-PRESET-FILESIZE-PROVENANCE-001` (`…-PRODUCTION-PROMOTION-ACCEPTANCE-001`), on the exact candidate image `sha256:629ec04b…`, with a controlled 48,497-byte direct MP4 fixture generated through that image: the PRE analysis on the old image reproduced the defect (`preset:audio` `fileSize` 48,497); after promotion the only analysis difference was `preset:audio` `fileSize` 48,497 → `null`, with `direct-original` and `preset:best` still 48,497; a keep-original `preset:best` job delivered the fixture byte-identically (48,497 bytes, the same SHA-256); a transformed `preset:audio` job delivered a 42,277-byte M4A, equal to its ready durable `fileSize`; 5-minute stability PASS. Evidence: task summary `79b83cda9db24bcfd9de2c4268eb8b86dc0c7fad36387fc43cdea08d5ff639ea`, SHA256SUMS `67daceb2dc3e5ea25ebe6c97cc7aec7ff0a3546046e0ed402a3d97e2f04d725f` (its closure record above) |
| Earlier Worker live acceptance — ownership hardening | 2026-09-27 — `GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001` (`…-PRODUCTION-PROMOTION-ACCEPTANCE-RETRY-001`, the accepted attempt B), on the exact candidate image `sha256:fd7cdbc9…`: the public X post's analysis showed no relevant difference before → after; the declared-size semantic control `YE7VzlLtp-4` PASSED (`preset:144` `fileSize` 13,409,066 in every run); one Product X job reached `ready`, with all six `downloading` samples at `totalBytes: null`, and its durable `fileSize` of 38,257,789 equalled the bytes delivered; 5-minute stability PASS. Evidence: task summary `057413e1e82937524af0ca19838a5173da8a26391212cb10431d7997a2f01c02`, SHA256SUMS `dec1cc94aac460a3cb11e1bb144f8da4f028138242489ec2e46d71de251fcc48` (its closure record above) |
| Earlier live acceptance | 2026-09-27 — `SOURCE-FILESIZE-ESTIMATE-DRIFT-001` (`…-PRODUCTION-PROMOTION-LIVE-ACCEPTANCE-RETRY-002`): one public X post's four approximation-only preset sizes became `null` with every other field unchanged; the declared-size control `YE7VzlLtp-4` kept `preset:144` `fileSize` 13,409,066; one job's durable `fileSize` 38,257,789 equalled its delivered bytes; stability PASS. Evidence: task summary `061434d3bb204ff4c5a9f01c41dd3274ffb60bd3a368798664ba21a207a3f570`, SHA256SUMS `bb67dee656d09fcad5b519e6df6c76db060fd0704221b255a68cc1ff9387b52f` (its closure record above) |
| Earlier live acceptance — current limit | 2026-09-27 — `YTDLP-CURRENT-LIMIT-4GIB-LIVE-ACCEPTANCE-001-RERUN` (still the current-limit evidence; see *Product limit*): fresh Stage A PASS 23/0/0/0 plus one `byte-limit` case, `limit.actual-byte-guard = PASS`, narrow aggregate overall `BLOCKED` by design; evidence `7342aa2b…` (Stage A), `841ac3ae…` (case), `c2d27ce2…` (aggregate), `d9a3e195…` (summary) (§11) |
| Latest promotion | 2026-10-03 15:19:33Z — `HLS-SEPARATE-AUDIO-PRODUCTION-PROMOTION-ACCEPTANCE-001`, accepted image `sha256:262f5633…` (Worker only, no rollback, accepted 15:35:37Z, inside the 75-minute dead-man window, which was cancelled and never executed); evidence manifest `591396d8060382f41f88b8fc72f49ac136c6c9e395e13b64dfffabfbb4543965` (195 evidence files plus the manifest, 196 files total) |
| Previous promotion | 2026-10-02 12:23:52Z — `SPLIT-MERGE-TIMESTAMP-PRODUCTION-PROMOTION-REACCEPTANCE-001`, accepted image `sha256:2efb85da…` (Worker only, no rollback, accepted 12:39:15Z, inside the 75-minute dead-man window, which was cancelled and never executed); evidence manifest `bc66fdbbf6d73befd26a864e3ceaf56a9b7f892bcd4ec40b6b3c8352b28be768` |
| Earlier promotion — clear-HLS v2 | 2026-10-01 22:20:05Z — `HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-002`, accepted image `sha256:99ddf3d8…` (Worker only, no rollback, accepted 22:35:57Z, inside the 75-minute dead-man window); evidence manifest `8cfbfbbb5c18316e4693f2492ee7c7be78de7fef0dc94aa34864c66b8e0a4810` |
| Earlier promotion — coordinated rollout | 2026-09-30 17:06:33Z — `PR101-102-103-COORDINATED-PRODUCTION-ROLLOUT-001`, accepted image `sha256:db11b5ba…` (first attempt, no rollback, accepted 17:21:34Z, inside the 75-minute dead-man window); evidence manifest `9cad1ca0d834f20926110a9c32e63ce820a4da634e3a357c681683e00658397f` |
| Earlier promotion — size integer | 2026-09-28 17:34:09Z — `GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001`, accepted image `sha256:6ececc01…` (first attempt, no rollback, accepted 17:43:33Z, inside the 75-minute dead-man window); evidence task summary `2c1d00257a07bb511582e73f9e80e9abd14322fb687351fe867dd7206139e2b5` |
| Earlier promotion — direct filesize | 2026-09-27 21:12:15Z — `DIRECT-PRESET-FILESIZE-PROVENANCE-001`, accepted image `sha256:629ec04b…` (first attempt, no rollback, accepted 21:22:17Z); evidence task summary `79b83cda9db24bcfd9de2c4268eb8b86dc0c7fad36387fc43cdea08d5ff639ea` |
| Earlier promotion — ownership hardening | 2026-09-27 18:43:29Z — `GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001`, accepted image `sha256:fd7cdbc9…` (retry attempt B, accepted 18:56:03Z); evidence task summary `057413e1e82937524af0ca19838a5173da8a26391212cb10431d7997a2f01c02` |
| Stopped attempts — clear-HLS v2 | 2026-10-01, both before any mutation: `HLS-V2-PRODUCTION-PROMOTION-ACCEPTANCE-001` stopped before any Production action, because no public muxed-fMP4 source satisfied the supported shape (the VM was not started); the first run of `…-002` passed its pre-promotion gates and stopped before the retag, because the operator access-secret intake was not yet in place. Neither retagged or restarted anything |
| Rolled-back attempts — ownership hardening | 2026-09-27, two, both before the accepted attempt B: (1) 16:30:52Z — the first promotion task, **ROLLED BACK — DECLARED-SIZE GENERIC REGRESSION** by its YouTube full-equality gate, later adjudicated a false negative because the old image reproduced the same upstream variant; evidence `61616e17c3d86704f6ff956f75b1c17892bea5fc419512536cd3ff763e5e7865`. (2) 16:56:50Z — retry attempt A, rolled back at 18:15:04Z by the 75-minute dead-man safety timeout while the operator session was idle: a safety-timeout rollback with **no candidate verdict**; evidence `057413e1…` (`attemptA-deadman/`). Both rollbacks were verified (closure record above) |
| Rolled-back attempt | 2026-09-18 20:30Z — P1 first attempt, ROLLED_BACK on a false-negative gate; evidence `2a95f80619b800e9652999c31575856c9733abd47d579ad8e871bd0626ce804e` |
| Earlier promotions | 2026-09-27 14:02:55Z — `SOURCE-FILESIZE-ESTIMATE-DRIFT-001`, accepted image `sha256:0a6e66b0…`, evidence task summary `061434d3bb204ff4c5a9f01c41dd3274ffb60bd3a368798664ba21a207a3f570` (an earlier attempt the same day stopped before any mutation; closure record above); 2026-09-26 16:05Z — HLS-10, clear-HLS v1, evidence `83b0e2374eb29effe54190bdbb55890e9252f8583c2334e9ca6d7e648b1dcf2e`; 2026-09-18 21:00Z — P1 rendition inventory, on the retry, evidence `f143de781e4a28e004af4f12479d6fd82c6e633b4a2d9eb112e111b1db13ba2d`; 2026-09-18 04:56Z — unknown-audio video presets, evidence `0d7a8251c285a4bd37587145617e8c6e845f63a7315914e1d793ab6a5b88e837`; 2026-09-17 — 4 GiB rollout Phase 1E, evidence `aca50a8e0bb3ddb44d2348109d344fb5fa377d32184fe28327558d6e747f547d`; 2026-09-13 — SPLIT-08E, evidence `427896be60159611c88f2452c69c0fa843502bd9ca5ce9bd2bd3114730845ad4` |
| Safe egress | enforced externally; Phase 9 accepted |
| 24/7 requirement | **none** |

**Why neither the 4 GiB rollout nor the unknown-audio promotion needed a Vercel
deployment.** The control plane holds no media-byte ceiling on the Worker path:

- browser analysis is forwarded to the Worker (`getWorkerClient().analyze`);
- durable job creation is forwarded to the Worker (`getWorkerClient().createJob`);
- a ready download is a `303` to a presigned R2 GET, so Vercel never carries the
  bytes;
- the Worker request/response contract did not change: `src/shared/worker`, `src/web`,
  `src/routes` and `src/lib/security` are identical between `397f238b…` and
  `2e6c0cf9…`, and — together with `src/types` — between `397f238b…` and
  `8b59cdff…` (*repository-verifiable*). A generic preset with `hasAudio: false`
  already validates under the existing strict schema.

The limit and the unknown-audio fallback are therefore entirely Worker-owned.

**P1 was different, and it did need a Vercel deployment first.** It added a field
to the Worker's analyze response, and the control plane validates that response
with a strict schema. The control plane therefore had to learn the optional field
before any Worker sent it (§11h, above).

**P2 needed only a Vercel deployment.** It is browser presentation over a field
the control plane already accepted, so the Worker did not change (§11h, above).

**HLS-10 needed no Vercel deployment.** An HLS-backed preset is an ordinary
application-owned preset under the unchanged strict schema, and there is no
HLS-specific public vocabulary. HLS-10 measured the unchanged Production control
plane accepting the promoted Worker's analysis, job and delivery responses (§4j).

**`SOURCE-FILESIZE-ESTIMATE-DRIFT-001` needed no Vercel deployment either.** It
changes only which value fills the existing nullable `fileSize`
(`number | null`), inside Worker-side generic analysis. PR #88 changed nothing
under `src/shared`, `src/web`, `src/lib/security`, `src/routes/api` or
`src/types` (*repository-verifiable*). The live acceptance measured the
unchanged `dpl_YrhkEQC4…` accepting the promoted Worker's analysis, job and
delivery responses (closure record above).

**`GENERIC-PRESET-OWNER-OWN-PROPERTY-HARDENING-001` needed no Vercel deployment
either.** It hardens private execution planning only: which private selection
map owns a requested preset. PR #90 changed nothing under `src/shared`,
`src/web`, `src/lib/security`, `src/routes` or `src/types`, and nothing in
`src/worker/state` (*repository-verifiable*). The live acceptance measured the
unchanged `dpl_YrhkEQC4…` accepting the promoted Worker's analysis, job and
delivery responses (closure record above).

**`DIRECT-PRESET-FILESIZE-PROVENANCE-001` needed no Vercel deployment either.**
It changes only which value fills the existing nullable `fileSize` of a direct
preset, inside Worker-side direct analysis (`probeDirectWorker()`). PR #92
changed nothing under `src/shared`, `src/web`, `src/lib`, `src/routes` or
`src/types`, and nothing in `src/worker/state` (*repository-verifiable*). The
live acceptance measured the unchanged `dpl_YrhkEQC4…` returning the corrected
analysis, including a `null` preset `fileSize`, and accepting both jobs and
their delivery responses (closure record above).

**`GENERIC-YTDLP-SIZE-INTEGER-HARDENING-001` needed no Vercel deployment
either.** It changes only which values Worker-side generic analysis accepts as
byte counts before they fill the existing nullable `fileSize`. PR #97 changed
nothing under `src/shared`, `src/web`, `src/lib`, `src/routes` or `src/types`,
and nothing in `src/worker/state` (*repository-verifiable*). The live
acceptance measured the unchanged `dpl_8k6e59…` accepting the promoted
Worker's analysis, job and delivery responses (closure record above).

**The coordinated rollout needed both, Vercel first.** PR #102 is Worker-only
and changed no public schema. PR #103 is Vercel/browser-only. PR #101 has a
half on each side but added no public error code, so either order was
compatible. Deploying Vercel first put the browser's status-poll resilience
live before the Worker restart, and its smoke proved the new control plane
against the unchanged Worker before that Worker was touched (record above).

The current control plane, with credential ownership made explicit:

```
Browser
  ↓
Vercel Production                  holds the Cloudflare Access service-token
  ↓                                pair and the Worker HMAC key id + secret
Cloudflare Access service authentication
  ↓
named Cloudflare Tunnel
  ↓
Production Worker                  holds the HMAC pair only — never an Access
  ↓                                token, never a persistent R2 credential
VideoFetch HMAC verification
```

Each Vercel deployment holds its **own creation-time snapshot** of those values
and of `VIDEOFETCH_ACCESS_SECRET`. A project environment change reaches only
deployments created afterwards (§9).

Media execution stays inside the externally enforced boundary:

```
Worker  →  media network namespace + host-owned safe-egress policy
           (the Worker can neither read nor alter it)
```

R2 writes and deletes go through the trusted broker:

```
Worker  →  AF_UNIX  →  R2 broker (outside the media namespace; holds the single
                       parent writer credential)
                    →  operation-scoped temporary credential  →  R2
```

Browser delivery uses the separate read-side signer:

```
Vercel  →  read-side R2 signer  →  presigned GET
```

```
VM Stopped  →  the execution plane is intentionally offline; the control
               plane stays up and fails closed (§9)
VM started  →  the seven installed and enabled units come up, and direct AND
               generic operation become available with no further step
```
