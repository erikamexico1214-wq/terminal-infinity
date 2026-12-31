"""The voice of the terminal: writes assets/voice/*.mp3 and the data module src/audio/lines.js.

    python pipeline/voices.py --model <kokoro-en-v0_19 dir> [--only id,id] [--wav DIR]

Needs: numpy, scipy, onnx, onnxruntime, and ffmpeg with libmp3lame. The model is Kokoro 82M v0.19 (Apache-2.0).

Two things here are less obvious than they look:

* The runtime loses words on purpose, and the captions must lose *the same* words. So we need to know exactly when each
  word is spoken. Kokoro predicts a duration for every phoneme but its ONNX export keeps that to itself; we add the tensor
  as a second graph output and read word boundaries straight from it instead of guessing them from the waveform. (This is
  also why the model runs in onnxruntime here and not behind sherpa-onnx, which hides it and, since 2.0, no longer
  phonemises.)
* The phonemes are written out by hand (British RP, in the espeak notation the model was trained on). The lines never
  change without somebody reading them aloud, and there is no phonemiser to install. Text and phonemes must have the
  same number of space-separated words. A comma or full stop is a phoneme too: it is where the voice breathes.

*Starred* words are the ones a line cannot do without; the runtime never loses them.
"""
import argparse, json, os, re, shutil, subprocess, tempfile
import numpy as np
from scipy.signal import butter, sosfilt, sosfiltfilt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR, FRAME = 24000, 600                    # model output rate, and samples per duration unit (25 ms)
LEAD = 2 * FRAME                          # the audio runs two frames ahead of the predicted durations (measured on spectrograms)
SPEAKERS = ['af', 'af_bella', 'af_nicole', 'af_sarah', 'af_sky', 'am_adam', 'am_michael', 'bf_emma', 'bf_isabella', 'bm_george', 'bm_lewis']
# A Kokoro voice is a style vector, and style vectors can be averaged. The announcer is a trained English voice with a
# little of a whispering one mixed in: correct, and slightly closer to you than she should be. At the Machine she is closer.
VOICES = {
    'f': (dict(bf_emma=.70, af_nicole=.30), .90),
    'm': (dict(bm_george=.60, bm_lewis=.40), .88),
    'near': (dict(bf_emma=.50, af_nicole=.50), .92),
}
# Extra silence after punctuation, seconds. Announcers wait for the hall to finish the last sentence.
PAUSE = {'.': .30, '…': .55, ',': .04}

# id, voice, tags, text, phonemes. Tags: ambient | impossible | hint<crystal> | stage<collected> | deposit<n> | surge | machine,
# plus moods the scheduler can lean towards: window, tired, dark, crowd.
LINES = [
    # --- any time. Bureaucratic, polite, and somehow about you.
    ('three_fourteen', 'f', 'ambient', "It is now *three* *fourteen*… It is now *three* fourteen.",
     "ɪt ɪz nˈaʊ θɹˈiː fˌɔːtˈiːn… ɪt ɪz nˈaʊ θɹˈiː fˌɔːtˈiːn."),
    ('last_passenger', 'f', 'ambient', "*Passenger*… would the last passenger please continue to *look* for the gate.",
     "pˈasɪndʒə… wʊd ðə lˈast pˈasɪndʒə plˈiːz kəntˈɪnjuː tə lˈʊk fɔː ðə ɡˈeɪt."),
    ('looked_after', 'f', 'ambient', "Unattended *items* will be looked after. You may stop *worrying* about them now.",
     "ʌnɐtˈɛndɪd ˈaɪtəmz wɪl biː lˈʊkt ˈaftə. juː mˈeɪ stˈɒp wˈʌɹiɪŋ ɐbˌaʊt ðˌɛm nˈaʊ."),
    ('mother', 'f', 'ambient window', "A message for the *passenger* near the windows. Your *mother* called. She says there is no hurry.",
     "ɐ mˈɛsɪdʒ fɔː ðə pˈasɪndʒə nˌiə ðə wˈɪndəʊz. jɔː mˈʌðə kˈɔːld. ʃiː sˈɛz ðeəɹ ɪz nˈəʊ hˈʌɹi."),
    ('not_seated', 'f', 'ambient', "Boarding will begin when *everyone* is seated. One passenger is *not* seated.",
     "bˈɔːdɪŋ wɪl bɪɡˈɪn wɛn ˈɛvɹɪwˌɒn ɪz sˈiːtɪd. wˈɒn pˈasɪndʒəɹ ɪz nˈɒt sˈiːtɪd."),
    ('house_key', 'f', 'ambient', "A house *key* has been handed in to lost property. It is *yours*. There is no need to describe it.",
     "ɐ hˈaʊs kˈiː hɐz bɪn hˈandɪd ˈɪn tə lˈɒst pɹˈɒpəti. ɪt ɪz jˈɔːz. ðeəɹ ɪz nˈəʊ nˈiːd tə dɪskɹˈaɪb ɪt."),
    ('your_name', 'f', 'ambient', "Would the passenger whose *name* we cannot pronounce please come to the information desk. We have been *practising*.",
     "wʊd ðə pˈasɪndʒə hˌuːz nˈeɪm wiː kˈanɒt pɹənˈaʊns plˈiːz kˈʌm tə ðɪ ˌɪnfəmˈeɪʃən dˈɛsk. wiː hɐv bɪn pɹˈaktɪsɪŋ."),
    ('walkway', 'f', 'ambient', "For your *convenience*, this walkway has been extended. For your convenience, this *walkway* has been extended.",
     "fɔː jɔː kənvˈiːnɪəns, ðɪs wˈɔːkweɪ hɐz bɪn ɛkstˈɛndɪd. fɔː jɔː kənvˈiːnɪəns, ðɪs wˈɔːkweɪ hɐz bɪn ɛkstˈɛndɪd."),
    ('lighting', 'f', 'ambient dark', "The *lighting* in this area is being adjusted for your comfort. Please *wait* where the light is.",
     "ðə lˈaɪtɪŋ ɪn ðɪs ˈeəɹiəɹ ɪz bˌiːɪŋ ɐdʒˈʌstɪd fɔː jɔː kˈʌmfət. plˈiːz wˈeɪt wˌeə ðə lˈaɪt ˈɪz."),
    ('tired', 'f', 'ambient tired', "We can hear that you are *tired*. *Seating* is available on both sides of the concourse.",
     "wiː kan hˈiə ðat juː ɑː tˈaɪəd. sˈiːtɪŋ ɪz ɐvˈeɪləbəl ˌɒn bˈəʊθ sˈaɪdz ɒv ðə kˈɒŋkɔːs."),
    ('washing', 'f', 'ambient', "The *weather* at your destination is the same as when you left. Somebody has brought the *washing* in.",
     "ðə wˈɛðəɹ at jɔː dˌɛstɪnˈeɪʃən ɪz ðə sˈeɪm az wɛn juː lˈɛft. sˈʌmbɒdi hɐz bɹˈɔːt ðə wˈɒʃɪŋ ˈɪn."),
    ('standing_still', 'f', 'ambient crowd', "Please be considerate of passengers who are standing *still*. They have been travelling *longer* than you.",
     "plˈiːz biː kənsˈɪdəɹət ɒv pˈasɪndʒəz hˌuː ɑː stˈandɪŋ stˈɪl. ðeɪ hɐv bɪn tɹˈavəlɪŋ lˈɒŋɡə ðɐn jˈuː."),
    ('random_check', 'm', 'ambient', "Random checks are in operation. *You* have been chosen at random… *again*.",
     "ɹˈandəm tʃˈɛks ɑːɹ ɪn ˌɒpəɹˈeɪʃən. jˈuː hɐv bɪn tʃˈəʊzən at ɹˈandəm… ɐɡˈɛn."),
    # --- numbers and gates that cannot be
    ('minus_four', 'f', 'impossible', "Now boarding at gates eleven, *twelve*, *twelve*, and *minus* *four*.",
     "nˈaʊ bˈɔːdɪŋ at ɡˈeɪts ɪlˈɛvən, twˈɛlv, twˈɛlv, and mˈaɪnəs fˈɔː."),
    ('counting', 'm', 'impossible', "This is a *test* of the announcement system. One. *Two*. *Three*. Three. *Three*. *Six*. Thank you.",
     "ðɪs ɪz ɐ tˈɛst ɒv ðɪ ɐnˈaʊnsmənt sˈɪstəm. wˈɒn. tˈuː. θɹˈiː. θɹˈiː. θɹˈiː. sˈɪks. θˈaŋk juː."),
    ('root_two', 'f', 'impossible', "Gate *square* *root* of *two* is closed. Please proceed to the nearest gate that can be *written* *down*.",
     "ɡˈeɪt skwˈeə ɹˈuːt ɒv tˈuː ɪz klˈəʊzd. plˈiːz pɹəsˈiːd tə ðə nˈiəɹɪst ɡˈeɪt ðat kan biː ɹˈɪtən dˈaʊn."),
    ('twenty_five', 'f', 'impossible', "The flight *home* will depart at *twenty-five* *o'clock*, from gate forty-one and a *half*.",
     "ðə flˈaɪt hˈəʊm wɪl dɪpˈɑːt at twˈɛntifˈaɪv əklˈɒk, fɹɒm ɡˈeɪt fˈɔːtiwˈɒn and ɐ hˈɑːf."),
    ('nineteen_years', 'm', 'impossible', "Flight three one four is *delayed* by nineteen *years*. Refreshments are available.",
     "flˈaɪt θɹˈiː wˈɒn fˈɔːɹ ɪz dɪlˈeɪd baɪ nˌaɪntˈiːn jˈiəz. ɹɪfɹˈɛʃmənts ɑːɹ ɐvˈeɪləbəl."),
    ('rows', 'm', 'impossible', "Now boarding *rows* thirty to forty. Rows *forty* to *thirty*. Row *zero*.",
     "nˈaʊ bˈɔːdɪŋ ɹˈəʊz θˈɜːti tə fˈɔːti. ɹˈəʊz fˈɔːti tə θˈɜːti. ɹˈəʊ zˈiəɹəʊ."),
    # --- where the five things are, for anyone who listens
    ('hint_arrival', 'f', 'hint0', "One *suitcase* remains on the *carousel*, in *baggage* *claim*. It is *open*. You may look.",
     "wˈɒn sˈuːtkeɪs ɹɪmˈeɪnz ɒn ðə kˌaɹəsˈɛl, ɪn bˈaɡɪdʒ klˈeɪm. ɪt ɪz ˈəʊpən. juː mˈeɪ lˈʊk."),
    ('hint_duty', 'f', 'hint1', "The *duty-free* shop is now closed. The *shutter* does *not* go all the *way* *down*. Thank you for your understanding.",
     "ðə djˈuːtifɹˈiː ʃˈɒp ɪz nˈaʊ klˈəʊzd. ðə ʃˈʌtə dˈʌz nˌɒt ɡˌəʊ ˈɔːl ðə wˈeɪ dˈaʊn. θˈaŋk juː fɔː jɔːɹ ˌʌndəstˈandɪŋ."),
    ('hint_layover', 'f', 'hint2', "The *pianist* in the *Meridian* *Lounge* went home some time ago. Please do not applaud.",
     "ðə pˈiənɪst ɪn ðə mɛɹˈɪdiən lˈaʊndʒ wɛnt hˈəʊm sˌʌm tˈaɪm ɐɡˈəʊ. plˈiːz dˈuː nˌɒt ɐplˈɔːd."),
    ('hint_screening', 'f', 'hint3', "*Security* would like to see one *item* again. It is still *inside* the *scanner*.",
     "sɪkjˈʊəɹɪti wʊd lˈaɪk tə sˈiː wˈɒn ˈaɪtəm ɐɡˈɛn. ɪt ɪz stˈɪl ɪnsˈaɪd ðə skˈanə."),
    ('hint_departure', 'f', 'hint4', "Passengers for *Gate* *Infinity*, please allow additional *walking* time. There is no aircraft. You may *board*.",
     "pˈasɪndʒəz fɔː ɡˈeɪt ɪnfˈɪnɪti, plˈiːz ɐlˈaʊ ɐdˈɪʃənəl wˈɔːkɪŋ tˈaɪm. ðeəɹ ɪz nˈəʊ ˈeəkɹɑːft. juː mˈeɪ bˈɔːd."),
    # --- how many you have
    ('expected', 'f', 'stage0', "*Welcome*. The local time is *three* *fourteen*. We have been *expecting* you since three fourteen.",
     "wˈɛlkʌm. ðə lˈəʊkəl tˈaɪm ɪz θɹˈiː fˌɔːtˈiːn. wiː hɐv bɪn ɛkspˈɛktɪŋ juː sˈɪns θɹˈiː fˌɔːtˈiːn."),
    ('five_items', 'f', 'stage0', "*Five* *items* belonging to *you* are being *held* in this terminal. They may be collected in any order.",
     "fˈaɪv ˈaɪtəmz bɪlˈɒŋɪŋ tə jˈuː ɑː bˌiːɪŋ hˈɛld ɪn ðɪs tˈɜːmɪnəl. ðeɪ mˈeɪ biː kəlˈɛktɪd ɪn ˌɛni ˈɔːdə."),
    ('one_collected', 'f', 'stage1', "Thank you. *One* item has been *collected*. Please *follow* the *yellow* *signs*, whenever you are ready.",
     "θˈaŋk juː. wˈɒn ˈaɪtəm hɐz bɪn kəlˈɛktɪd. plˈiːz fˈɒləʊ ðə jˈɛləʊ sˈaɪnz, wɛnˌɛvə juː ɑː ɹˈɛdi."),
    ('two_collected', 'f', 'stage2', "*Two* items have been collected. If other passengers are *looking* at you, please do not be *concerned*.",
     "tˈuː ˈaɪtəmz hɐv bɪn kəlˈɛktɪd. ɪf ˈʌðə pˈasɪndʒəz ɑː lˈʊkɪŋ at juː, plˈiːz dˈuː nˌɒt biː kənsˈɜːnd."),
    ('three_collected', 'f', 'stage3', "*Three* items have been collected. You are *walking* more *quickly* than you were. There is no need.",
     "θɹˈiː ˈaɪtəmz hɐv bɪn kəlˈɛktɪd. juː ɑː wˈɔːkɪŋ mˈɔː kwˈɪkli ðɐn juː wˈɜː. ðeəɹ ɪz nˈəʊ nˈiːd."),
    ('one_remains', 'f', 'stage4', "*One* item *remains*. The gate has agreed to *wait* for you.",
     "wˈɒn ˈaɪtəm ɹɪmˈeɪnz. ðə ɡˈeɪt hɐz ɐɡɹˈiːd tə wˈeɪt fɔː juː."),
    ('all_five', 'f', 'stage5', "All *five* items are accounted for. Please *return* to the *machine*. We will leave the *light* on.",
     "ˈɔːl fˈaɪv ˈaɪtəmz ɑːɹ ɐkˈaʊntɪd fɔː. plˈiːz ɹɪtˈɜːn tə ðə məʃˈiːn. wiː wɪl lˈiːv ðə lˈaɪt ˈɒn."),
    # --- what the Machine has
    ('accepted', 'f', 'deposit1', "Your item has been *accepted*. No receipt is necessary. We will *remember*.",
     "jɔːɹ ˈaɪtəm hɐz bɪn ɐksˈɛptɪd. nˈəʊ ɹɪsˈiːt ɪz nˈɛsɪsəɹi. wiː wɪl ɹɪmˈɛmbə."),
    ('one_space', 'f', 'deposit4', "*One* *space* remains in the machine. Please do *not* put anything *else* in it.",
     "wˈɒn spˈeɪs ɹɪmˈeɪnz ɪn ðə məʃˈiːn. plˈiːz dˈuː nˌɒt pˌʊt ˈɛnɪθˌɪŋ ˈɛls ˈɪn ɪt."),
    # --- the fifth
    ('departing', 'f', 'surge', "All *departures* are now departing. All departures are now *departing*. Would the last *passenger* please go *home*.",
     "ˈɔːl dɪpˈɑːtʃəz ɑː nˈaʊ dɪpˈɑːtɪŋ. ˈɔːl dɪpˈɑːtʃəz ɑː nˈaʊ dɪpˈɑːtɪŋ. wʊd ðə lˈast pˈasɪndʒə plˈiːz ɡˌəʊ hˈəʊm."),
    ('final_call', 'm', 'surge', "*Final* *call*… Final call… *Thank* *you* for *waiting* with us.",
     "fˈaɪnəl kˈɔːl… fˈaɪnəl kˈɔːl… θˈaŋk juː fɔː wˈeɪtɪŋ wɪð ˌʌs."),
    # --- the only time she says "I". Not on the loudspeakers: it comes out of the Machine.
    ('kept_warm', 'near', 'machine', "Take your time. *I* have kept it *warm* for you.",
     "tˈeɪk jɔː tˈaɪm. aɪ hav kˈɛpt ɪt wˈɔːm fɔː jˈuː."),
]


class Kokoro:
    """The model, with the predicted phoneme durations exposed as a second output."""
    DURATIONS = '/Clip_output_0'          # rounded, clipped durations, one per token, just before the length regulator

    def __init__(self, path):
        import onnx, onnxruntime as ort
        m = onnx.load(os.path.join(path, 'model.onnx'))
        m.graph.output.append(onnx.helper.make_tensor_value_info(self.DURATIONS, onnx.TensorProto.FLOAT, None))
        so = ort.SessionOptions(); so.intra_op_num_threads = 2; so.log_severity_level = 3
        self.net = ort.InferenceSession(m.SerializeToString(), so, providers=['CPUExecutionProvider'])
        self.styles = np.fromfile(os.path.join(path, 'voices.bin'), np.float32).reshape(len(SPEAKERS), -1, 256)
        rows = [r.rsplit(' ', 1) for r in open(os.path.join(path, 'tokens.txt'), encoding='utf-8').read().split('\n') if r]
        self.token = {(k or ' '): int(v) for k, v in rows}

    def say(self, ipa, mix, speed):
        ids = [self.token[c] for c in ipa]                                  # a KeyError here is a typo in the phonemes
        style = sum(w * self.styles[SPEAKERS.index(s)][len(ids)] for s, w in mix.items()) / sum(mix.values())
        audio, dur = self.net.run(['audio', self.DURATIONS], {'tokens': np.array([[0, *ids, 0]], np.int64),
                                  'style': style[None].astype(np.float32), 'speed': np.array([speed], np.float32)})
        edges = np.concatenate([[0], np.cumsum(dur.reshape(-1))]) * FRAME   # token i (after the leading pad) spans edges[i+1..i+2]
        return audio.reshape(-1).astype(np.float64), np.maximum(0, edges[1:-1] - LEAD)


def loudness(x, sr=SR):
    """Integrated loudness, BS.1770: K-weighting, 400 ms blocks, absolute and relative gate. LUFS, mono."""
    def shelf(fc, gain, q):
        a = 10 ** (gain / 40); w = 2 * np.pi * fc / sr; c, s = np.cos(w), np.sin(w) / (2 * q); r = 2 * np.sqrt(a) * s
        b = np.array([a * ((a + 1) + (a - 1) * c + r), -2 * a * ((a - 1) + (a + 1) * c), a * ((a + 1) + (a - 1) * c - r)])
        d = np.array([(a + 1) - (a - 1) * c + r, 2 * ((a - 1) - (a + 1) * c), (a + 1) - (a - 1) * c - r])
        return np.concatenate([b / d[0], d / d[0]])[None]
    y = sosfilt(butter(2, 38.1, 'hp', fs=sr, output='sos'), sosfilt(shelf(1681.97, 4.0, .7072), x))
    n, h = int(.4 * sr), int(.1 * sr); p = np.array([np.mean(y[i:i + n] ** 2) for i in range(0, max(1, len(y) - n + 1), h)]) + 1e-12
    db = lambda v: -.691 + 10 * np.log10(v)
    p = p[db(p) > -70]; p = p[db(p) > db(p.mean()) - 10]
    return db(p.mean())


def words_of(ipa, edges):
    """[first, last+1] sample of every space-separated word, without its trailing punctuation."""
    out, start = [], 0
    for i, c in enumerate(ipa + ' '):
        if c == ' ':
            a, b = start, i
            while b > a and ipa[b - 1] in '.,…': b -= 1
            out.append([edges[a], edges[b]]); start = i + 1
    return np.array(out)


def open_pauses(x, words, ipa, edges):
    """Lengthen the silence at punctuation. The cut goes where the signal is quietest, so nothing audible is split."""
    env = np.sqrt(np.convolve(x ** 2, np.ones(480) / 480, 'same')); cuts = []
    for i, c in enumerate(ipa[:-1]):
        if c in PAUSE:
            a, b = int(edges[i]), int(edges[min(i + 2, len(edges) - 1)])
            cuts.append((a + int(np.argmin(env[a:b])) if b > a else a, int(PAUSE[c] * SR)))
    for at, gap in reversed(cuts):
        k = 120; x[at - k:at] *= np.linspace(1, 0, k); x[at:at + k] *= np.linspace(0, 1, k)
        x = np.concatenate([x[:at], np.zeros(gap), x[at:]])
        words = np.where(words >= at, words + gap, words)
    return x, words


def render(model, line):
    vid, voice, tags, text, ipa = line
    plain = text.replace('*', ''); mix, speed = VOICES[voice]
    if len(plain.split()) != len(ipa.split()): raise SystemExit(f'{vid}: {len(plain.split())} words but {len(ipa.split())} phoneme words')
    x, edges = model.say(ipa, mix, speed)
    x, words = open_pauses(x, words_of(ipa, edges), ipa, edges)
    x = sosfiltfilt(butter(2, 75, 'hp', fs=SR, output='sos'), x)            # nothing below the voice: it would only eat bits
    x = sosfiltfilt(butter(4, 8500, 'lp', fs=SR, output='sos'), x)          # the horns stop at 4 kHz anyway
    env = np.sqrt(np.convolve(x ** 2, np.ones(240) / 240, 'same')); live = np.flatnonzero(env > env.max() * .012)
    a, b = max(0, live[0] - int(.05 * SR)), min(len(x), live[-1] + int(.14 * SR))
    for w in words:                                                          # a sentence-final word owns the silence after it; give it back
        voiced = live[(live >= w[0]) & (live < w[1])]
        if len(voiced): w[1] = min(w[1], voiced[-1] + int(.02 * SR))
    x = x[a:b]; words = np.clip(words - a, 0, len(x))
    n = int(.012 * SR); x[:n] *= np.linspace(0, 1, n); n = int(.06 * SR); x[-n:] *= np.linspace(1, 0, n) ** 2
    x *= 10 ** ((-19 - loudness(x)) / 20)
    peak = np.abs(x).max(); limit = 10 ** (-1.5 / 20)
    if peak > limit: x = np.where(np.abs(x) > .6, np.sign(x) * (.6 + (limit - .6) * np.tanh((np.abs(x) - .6) / (limit - .6))), x)
    keep = [i for i, w in enumerate(text.split()) if '*' in w]
    return x, dict(id=vid, voice=voice, tags=tags.split(), text=plain, keep=keep,
                   words=[round(float(t), 2) for t in (words / SR).reshape(-1)], duration=round(len(x) / SR, 2), file=f'voice/{vid}.mp3')


def encode(x, path, kbps):
    """Bare MP3: no tags, no Xing frame. Every byte of these ends up inlined in the game."""
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f64le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k',
                    '-compression_level', '0', '-write_xing', '0', '-id3v2_version', '0', '-map_metadata', '-1', path], input=x.tobytes(), check=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--model', required=True); ap.add_argument('--only', default=''); ap.add_argument('--kbps', type=int, default=24)
    ap.add_argument('--wav', default='', help='also write clean WAVs here, for inspection'); a = ap.parse_args()
    out = os.path.join(ROOT, 'assets', 'voice'); os.makedirs(out, exist_ok=True)
    shutil.copy(os.path.join(a.model, 'LICENSE'), os.path.join(out, 'LICENSE-Kokoro.txt'))
    model = Kokoro(a.model); only = {s for s in a.only.split(',') if s}; data, total = [], 0
    for line in LINES:
        x, meta = render(model, line); path = os.path.join(out, line[0] + '.mp3')
        if not only or line[0] in only:
            encode(x, path, a.kbps)
            if a.wav:
                from scipy.io import wavfile
                os.makedirs(a.wav, exist_ok=True); wavfile.write(os.path.join(a.wav, line[0] + '.wav'), SR, (x * 32767).astype(np.int16))
        size = os.path.getsize(path); total += size; data.append(meta)
        print(f"{meta['id']:16s} {meta['voice']:4s} {meta['duration']:5.2f} s  {size / 1024:5.1f} kB  {loudness(x):6.1f} LUFS  peak {20 * np.log10(np.abs(x).max()):5.1f} dB  {meta['text']}", flush=True)
    js = ['// GENERATED by pipeline/voices.py: edit the lines there, not here.',
          '// words: start and end of every space-separated word, in seconds from the start of the file, flattened.',
          '// keep : indices of the words a line cannot do without; the loudspeakers never lose those.',
          'export const LINES = [']
    js += ['  ' + json.dumps(d, ensure_ascii=False).replace('{"id"', '{ "id"').replace(', "words"', ',\n    "words"').replace(']}', '] }') + ',' for d in data]
    with open(os.path.join(ROOT, 'src', 'audio', 'lines.js'), 'w', encoding='utf-8') as f: f.write('\n'.join(js) + '\n];\n')
    print(f'{len(data)} lines, {sum(d["duration"] for d in data):.0f} s, {total / 1024:.0f} kB')


if __name__ == '__main__':
    main()
