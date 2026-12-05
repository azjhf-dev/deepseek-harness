#!/usr/bin/env bash
# Synthetic case, invented data: where and when was an unlabeled photo taken?
set -e
export ONTO_DIR="$(mktemp -d)"; O="node $(dirname "$0")/../scripts/onto.mjs"
$O node q1 hypothesis "IMG_0412 was taken in Harbor Town on 2019-06-14"
$O node q2 hypothesis "IMG_0412 was taken in Ridge City"
$O node img artifact "IMG_0412.jpg (no EXIF, no caption)" --trust primary
$O node plate artifact "Crop of car plate in IMG_0412" --trust primary
$O node cal artifact "Preview catalogue page 3 (lists IMG_0409..IMG_0420)" --trust secondary
$O node log artifact "Travel log, entry 2019-06-14" --trust primary
$O node forum artifact "Anonymous forum post, no author, no date" --trust anonymous
$O node hb place "Harbor Town"
$O node rc place "Ridge City"
$O node trip event "Trip to Harbor Town, 2019-06-13 to 2019-06-15"
$O claim plate registered_region "Harbor Town district" --src plate --conf 0.7 --basis observed
$O claim img year_min 2018 --src plate --conf 0.7 --basis inferred
$O claim cal location "Harbor Town" --src cal --conf 0.8 --basis reported
$O claim img location "Ridge City" --src forum --conf 0.3 --basis reported
$O claim img location "Harbor Town" --src cal --conf 0.8 --basis reported
$O edge img depicts hb --src plate --conf 0.6 --basis inferred
$O edge img listed_in cal --src cal --conf 0.8
$O edge log records trip --src log --conf 0.9 --when 2019-06-14
$O edge trip located_in hb --src log --conf 0.9 --when 2019-06-14
$O edge cal places_near trip --src cal --conf 0.6 --basis inferred --when 2019-06
$O edge plate supports q1 --src plate --conf 0.7 --basis inferred
$O edge cal supports q1 --src cal --conf 0.8
$O edge log supports q1 --src log --conf 0.6 --basis inferred
$O edge cal contradicts q2 --src cal --conf 0.8
echo "--- conflicts"; $O conflicts
echo "--- open hypotheses"; $O open
echo "--- timeline"; $O timeline
$O resolve q2 refuted
echo "--- show img"; $O show img
echo "--- open after resolving q2"; $O open
echo "--- guardrails: these writes must be REJECTED"
$O edge hb depicts img --src plate || true                                    # wrong direction/types
$O edge img same_as plate --src plate --conf 0.9 --basis observed || true     # same_as must be inferred, conf cap 0.6
$O edge q1 supports img --src plate || true                                   # wrong types
$O claim img location Nowhere || true                                         # no source
$O claim img location "Ridge City" --src forum --conf 0.9 --basis reported || true   # anonymous source caps conf at 0.3
$O edge plate supports q1 --src cal --conf 0.8 || true                        # evidence must link FROM the cited artifact (src must equal from)
$O node img2 artifact "Untiered scan"
$O claim img2 format "6x6 plate" --src img2 --conf 0.9 || true                # untiered artifact caps conf at 0.6
$O resolve q1 supported                                                       # ok: strong reported edge exists (cal supports q1, 0.8)
echo "--- check"; $O check
echo "--- infer (printed, never stored)"; $O infer
