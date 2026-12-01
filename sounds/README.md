# Background sounds

The sound button in the top bar loops a random track from this folder until stopped. Turn it on again to pick a different track
when available. The app finds the files at build time, like [mascots](../mascots/README.md), so adding one needs no code change:

1. Add an `mp3`, `ogg`, `opus` (Opus in an Ogg container), `m4a` or `wav` file of at most 1 MB. Short loops (about a minute) keep the
   site small. Use `mp3` for the broadest browser compatibility.
2. Add its entry to [sounds.json](sounds.json): `name`, `credit` and `licence`. Only original, generated or openly licensed sound
   (for example CC0 or CC BY with the credit given here); never a recording you may not share.

Files are served from the app's own address (`media-src 'self'`) and are not part of the offline copy, so they need a connection
the first time. A unit test (`apps/web/tests/sounds.test.tsx`) fails if a file is missing its entry, has an unknown format or is too big.

The three noise tracks were generated, not recorded, so they carry no third-party rights:

```bash
for c in white pink brown; do
  ffmpeg -f lavfi -i "anoisesrc=color=$c:amplitude=0.25:duration=60:sample_rate=44100:seed=2026" -ac 1 \
    -codec:a libmp3lame -b:a 48k -af "afade=t=in:d=1,afade=t=out:st=59:d=1" sounds/$c-noise.mp3
done
```
