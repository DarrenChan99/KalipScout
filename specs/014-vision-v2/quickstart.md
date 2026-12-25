# Quickstart: check Vision v2

1. `uv run kscout bench --split dev` prints tips, leave, park and ball error, for fixed and handheld video separately.
2. `uv run kscout analyze <youtube-url>` then `uv run kscout events <tracks>` gives a result with no manual setup.
3. Change a rule and run only `events`: it finishes without a GPU.
4. Analyze a video with no field in it: it fails clearly and writes no numbers.
5. In the web app, open Vision, paste a link, and follow it to a replay with a running count.
