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

### Make one of your month

```bash
mass/month/music/make.sh <work>/sound                 # the recording, song.wav
python3 mass/month/cues/pulls.py <work> 2026-12-01T00:00:00-08:00 2027-01-01T00:00:00-08:00 <owner> <owner>
python3 mass/month/cues/quotes.py <work>              # short lines to choose from: private
python3 mass/month/cues/cues.py <work>                # cues.json: private
node mass/render.mjs <work>/cues.json <work>/sound/song.wav <work>/out.mp4 1080 5
```

`<work>` is a folder outside the repository. Before the cues, put these in it:

- `w1.json`, `w2.json` and so on: the exports, a week at most in each, from `/day` as in step 1 below. They must not overlap. Export every week while it is fresh.
- `staging.json`: a copy of `mass/month/cues/sample.staging.json` with your own words. Words in braces, such as `{calls}`, become counts. A bubble whose `who` is not `you` or `guest` goes to the first session that said the text in `said`. `skip` holds words in the names or folders of sessions that are tests. Ask before you publish a quote.

What the counts mean: sessions, tool calls and messages come from the logs of one computer. Pull requests are all those merged for the owners that you name, whoever opened them. `{sent}` counts the messages sent without an error. `{letters}` counts those whose arrival is in the log of a receiver in the same export, and the film shows only these.

### The song is not here

The film that we made, *Mirabile futurum*, is a cover of a song that is under copyright, so its tune, chords and words are not in the repository. The code reads them from `<work>/sound/song.json`. Without that file, `make.sh` sings `mass/month/music/sample-song.json`, a small tune that we invented. Use it to check your setup, and as the format for your own song:

- `verse`, `refrain`, `ending`, `lastEnding`, `solo`: notes as `[bar, start, length, pitch]`, in sixteenths. Bar 0 is the bar before. A refrain has three pitches, for the sopranos, altos and tenors, and the basses sing the first one an octave lower. A fifth item, `"+"`, keeps the syllable of the note before.
- `vocalise`: phrases on "a", in bars 5 to 8 before the first verse.
- `words`: Latin syllables, one for each note without a `"+"`. `last` is for the last refrain.
- `chords`: the bass, then the four notes of the arpeggio, once for a bar or twice for its halves.
- `answers` and `bells`: the synth in the refrains, and the bells of midnight.
- `cut` (optional): how many bars too early the takes start, when they were sung for an earlier, longer form.

The form is fixed in `song.py`: a vocalise, a verse, a refrain, a verse, two refrains, a held bar for midnight, a solo and a coda. The times in `staging.json` are seconds of the song.

`chiaki.py` has the voice CHiAKi sing 17 takes: a soloist, two more for the verses, two for the vocalise, and 12 for the choir. They differ in timbre, tension and seed. `synth.py` plays the band and balances it all. `pitch.py` and `hiss.py` measure the result.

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
- The month: after "Прекрасное далёко" by Evgeny Krylatov (music) and Yuri Entin (words). Latin words: Yu. A. Stasyuk, as credited in D. V. Kiryukhin, *Lingua Latina. Ars Phoebea*, 3rd ed., Kazan: Buk, 2022.
- The month: Vocal: CHiAKi (DiffSinger), sung in [OpenUtau for CHiAKi](https://github.com/chiakich/OpenUtau-chiaki). [Terms of the voice](https://chiaki.ch/en/character/chiaki#chiaki-terms).
- Voices of the mass: [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M). Orchestra: [MuseScore General](https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/).
