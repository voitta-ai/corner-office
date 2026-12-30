# The mass

A day in the office, staged as Mozart's Requiem. The first one was Christmas weekend 2026: 44 desks, 3,106 tool calls, 106 merged pull requests, and nobody mentioned Christmas.

## Make one

```bash
mass/music/make.sh <new folder>                       # the recording, mass.wav
npx playwright install chromium
export PLAYWRIGHT=<folder of playwright-core>
node mass/render.mjs mass/sample.json stills 50,70,95 720   # look before you render
node mass/render.mjs mass/sample.json <new folder>/mass.wav out.mp4 1080
```

- `sample.json` is invented and shows the format of the cues. For a real day, `readDay` in `server.mjs` gives the desks, messages and tool calls. Keep real cues out of this repository: they hold session ids.
- `mass.js` stages the scenes. `SCENES` holds the bars, the length of a bar and the words. It fits this recording only.
- `score.json` holds the times of the sung notes, for the mouths. `make.sh` writes the same data to `mouths.json`.
- Each run of `make.sh` sounds a little different, since Kokoro adds random noise. The notes, their times and the balance stay the same.
- When only the sound changes, copy the picture (`ffmpeg -c:v copy`) with the sound delayed by the 5 seconds of the title.

## How we got here

1. **Music.** The joke needs a solemn piece that everyone knows, played straight. The *Lacrimosa* fits agents who sleep and confess. Alone it was too sleepy, so the busy part of the day became the *Dies irae*.
2. **Rights.** Mozart is in the public domain, but recordings are not. The first cut used a piano recording under CC BY. Now we make the sound ourselves from open scores.
3. **A music model did not work.** Lyria 4 refused the Latin with `RECITATION`, with and without our audio, and failed with other words too.
4. **The choir.** Kokoro speaks the phrases, and gives the time of each phoneme. WORLD moves them onto the notes and holds the vowels. There is one singer per desk, each a little out of tune and time.
5. **Mistakes that we heard.** A nearly silent vowel, scaled to full level, made single syllables up to 67 dB too loud: scale each frame, not each syllable. The consonants hissed: they needed less noise at the source and a de-esser. Sampled voices on "ah" under the words give the choir its body.
6. **Checks without ears.** We measured the pitch of a singer of each part against the score, the level of every note, and the hiss. Models that can hear gave blind reviews, and a person had the last word.
7. **Staging.** One spark for each tool call, from the desk that made it. A short breath before the *Dies irae*, and silence after it, did more than extra volume.

## Credits

- W. A. Mozart, Requiem in D minor, K. 626, completed by F. X. Süssmayr.
- *Dies irae*: [Mutopia Project](https://www.mutopiaproject.org/ftp/MozartWA/KV626/dies_irae/), public domain.
- *Lacrimosa*: [OpenScore Archive](https://openscorearchive.project-pioneer.com/works/wolfgang-amadeus-mozart-k626-lacrimosa), CC BY 4.0, shortened and arranged.
- Voices: [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M). Orchestra: [MuseScore General](https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/).
