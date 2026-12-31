# The mass

A day in the office, staged as Mozart's Requiem. The first one was Christmas weekend 2026: 44 desks, 3,106 tool calls, 106 merged pull requests, and nobody mentioned Christmas.

Video: https://www.youtube.com/watch?v=QHCQRIVuk6w

## Make one

```bash
mass/music/make.sh <new folder>                       # the recording, mass.wav
npx playwright install chromium
export PLAYWRIGHT=<folder of playwright-core>
node mass/render.mjs mass/sample.json stills 50,70,95 720   # look before you render
node mass/render.mjs mass/sample.json <new folder>/mass.wav out.mp4 1080
```

- `sample.json` is invented and shows the format of the cues. A real day takes the steps below.
- `mass.js` stages the scenes. `SCENES` holds the bars, the length of a bar and the words. It fits this recording only.
- `score.json` holds the times of the sung notes, for the mouths. `make.sh` writes the same data to `mouths.json`.
- Each run of `make.sh` sounds a little different, since Kokoro adds random noise. The notes, their times and the balance stay the same.
- When only the sound changes, copy the picture (`ffmpeg -c:v copy`) with the sound delayed by the 5 seconds of the title.

## Another stage: a month

`mass/month/` stages a whole month in one song. The cues choose it with `"stage": "month"`. Each session takes a desk when it first speaks, works and sleeps when it really did, and the month ends at midnight on the held note.

The cues hold everything else: `starts` (the seconds at which the sections of the song begin), `score` (the notes of each part, for the mouths), `cast`, `calls` and `letters` (in days from the start of the month), `tallies` (the counters in the corner, each a label and the days on which it goes up), `daily` (how many sessions did something on each day), and all the words. The page has no words of its own.

The last argument of `render.mjs` is the number of workers. Each draws its own part of the film: `node mass/render.mjs <cues.json> <recording> out.mp4 1080 5`.

## Every step, with what it leaves behind

The pattern: take the logs of a real day, find the story in them, borrow a solemn form that everyone knows, and check the result with measurements. Each step writes a file that the next one reads, so any step can be done again alone. `<work>` is a folder outside the repository.

| Step | Command | Leaves |
| --- | --- | --- |
| 1. Export the days | `node server.mjs`, then `curl "localhost:4200/day?from=<ms>&to=<ms>" -o <work>/days.json` | every desk and what it said: **private** |
| 2. Find the story | `python3 mass/cues/facts.py <work>/days.json` | counts, silences, confessions |
| 3. Count the pull requests | `gh search prs --owner <owner> --merged-at <from>..<to> --limit 200 --json number --jq length` | the number for `pulls` |
| 4. Choose the words | edit a copy of `mass/cues/christmas-2026.staging.json` | the staging file |
| 5. Make the cues | `python3 mass/cues/cues.py <work>/days.json <staging.json> <work>/cues.json` | the cues: **private**, they hold session ids |
| 6. Make the sound | `mass/music/make.sh <work>/sound` | see below |
| 7. Check the sound | `mass/music/checks/`, see below | measurements and reviews |
| 8. Look at stills | `python3 mass/sheet.py <work>/cues.json 34,47,50,57,70,82,90,95,110 <work>/sheet.jpg` | one sheet of moments |
| 9. Render | `node mass/render.mjs <work>/cues.json <work>/sound/mass.wav <work>/out.mp4 1080` | the video |
| 10. Check the sync | `ffmpeg -i out.mp4 -vn -ac 1 -ar 48000 v.wav`, then `sync.py v.wav <work>/sound/mass.wav` | the offset at seven points |

Do step 1 soon: Claude Code removes old transcripts, by default after 30 days. The times are in milliseconds, for a week at most. In step 5, the guilty one and the spared one are found by a sentence that they said, `guiltySaid` and `sparedSaid`. `cues.py` makes the released cues again, byte for byte, from a new export.

**What `make.sh` leaves:** the sources (`dies_irae.mid`, `ly/`, `lac.musicxml`, `sf.sf3`), the analysed speech of each part (`lib_*.pkl`, large), `score.json` (every note with its syllable), 11 singers for each part (`stem_*.npy`) and one alone (`solo_*.wav`), the orchestra (`orch.mid`, `orch.wav`), the sampled "ah" (`ah.wav`), the choir without the church (`choir_dry.wav`), and `mass.wav`. To change only the balance, run `mix.py` again. To change the singing, run `choir.py <folder> sing` before it. Only new words or voices need `speak`.

**The checks**, run with `<work>/sound/venv/bin/python`:

- `levels.py <work>/sound`: the level of each singer on each note. Good was 1 note of 4,411 over +10 dB.
- `pitch.py <work>/sound`: cents from the score. Good was a median of 3 to 10.
- `hiss.py old.wav new.wav`: the sound above 4 kHz. Good was -18 to -20 dB in the loudest moments, and bad was -2.
- `listen.py <model> <mp3> critique.txt`: a review by a model that can hear, for a few cents. Do not tell it what the piece is. If it names the piece, the piece can be recognized.

**The dead end:** `music/lyria/` has it, to try again with a newer model. `guide.py <work>/sound` makes the notes on instruments only, ffmpeg makes them an MP3, and `ask.py` sends them with one of the four prompts.

**The first cut:** commit `c9e867b` has it, with the *Lacrimosa* only. It used [this piano recording](https://openscorearchive.project-pioneer.com/use-a-recording/2b949092-955c-4c37-b39f-74e5e59f222c), CC BY 4.0, of which a bar lasts 5.937 seconds.

**Not kept:** the first mix of the choir, with the syllables that were too loud. The mixes in between were changed in place.

## How we got here

1. **Music.** The joke needs a solemn piece that everyone knows, played straight. The *Lacrimosa* fits agents who sleep and confess. Alone it was too sleepy, so the busy part of the day became the *Dies irae*.
2. **Rights.** Mozart is in the public domain, but recordings are not. The first cut used a piano recording under CC BY. Now we make the sound ourselves from open scores.
3. **A music model did not work.** Lyria 4 refused the Latin with `RECITATION`, with and without our audio, and failed with other words too.
4. **The choir.** Kokoro speaks the phrases, and gives the time of each phoneme. WORLD moves them onto the notes and holds the vowels. There is one singer per desk, each a little out of tune and time.
5. **Mistakes that we heard.** A nearly silent vowel, scaled to full level, made single syllables up to 67 dB too loud: scale each frame, not each syllable. The consonants hissed: they needed less noise at the source and a de-esser. Sampled voices on "ah" under the words give the choir its body.
6. **Checks without ears.** We measured the pitch of a singer of each part against the score, the level of every note, and the hiss. Models that can hear gave blind reviews, and a person had the last word.
7. **Staging.** One spark for each tool call, from the desk that made it. A short breath before the *Dies irae*, and silence after it, did more than extra volume.

8. **A quote that we cut too short.** "I can't help with this." reads as a refusal. The whole sentence goes on to say that the session had nothing on what another one had asked about. Check each short quote against its whole sentence.

## Credits

- W. A. Mozart, Requiem in D minor, K. 626, completed by F. X. Süssmayr.
- *Dies irae*: [Mutopia Project](https://www.mutopiaproject.org/ftp/MozartWA/KV626/dies_irae/), public domain.
- *Lacrimosa*: [OpenScore Archive](https://openscorearchive.project-pioneer.com/works/wolfgang-amadeus-mozart-k626-lacrimosa), CC BY 4.0, shortened and arranged.
- Voices: [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M). Orchestra: [MuseScore General](https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/).
