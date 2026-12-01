# Sound lab

`sound-lab.html` previews the original `AUDIO_LETNA` and `AUDIO_ZIMSKA` assets. A is the last server version; B is the form. A/B and reset never write. OK explicitly saves only the selected discipline. History loads a prior version into B; OK is required to restore it. A reset is a normal new revision. An administrator must first log into the same origin. All writes are authorized by the existing DB-backed `requireAdmin`, not the JWT role claim. A stale base version produces 409. Anonymous reads expose only numeric version and validated audio parameters. Revisions remain in SQLite; back up the database before deployment.

Pitch is **resampling**, expressed in semitones, not independent time-preserving pitch shifting: speed and duration change together. Gain is limited to 0–1, but a resonant filter can boost peaks; begin monitoring quietly. The default bypasses filtering, uses unity gain and rate, and does not change the original sound. Test on the actual playback hardware before a competition.

## Stopwatch integration

Open the lab from the stopwatch's sound settings. After publishing, return to or reload the stopwatch before the next run. The stopwatch fetches the latest validated settings for both disciplines on load and when returning to a visible, idle tab. It snapshots the preset when starting a run, so a save cannot change an active countdown or signal. With no valid preset the original signal is used. Each run uses its own audio element; timing begins after the selected clip ends, with the existing fallback tone if playback fails.

## Deployment

Backend needs a restart/rebuild to mount the route and create `audio_preset_versions` in the existing database. Deploy static files on the same origin through the existing Nginx `/api/` proxy. Schema creation is additive; no default preset rows are inserted. Rollback can revert code while retaining the version table and database backup. Verify playback on the actual mobile device and speaker before using a new preset in competition.

Node 20 is the backend Docker runtime; use the repository's backend dependencies and run `node --test tests/audio*.test.js`. API tests create and delete their own temporary SQLite database; `AUDIO_TEST_TMP` can select an isolated writable parent directory.
