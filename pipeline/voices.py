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

Whatever stands behind a | in the phonemes is spoken and thrown away. Somebody who is going to say more sounds different from
somebody who has finished, and the only way to make a voice sound like that is to let it go on.

--only says which lines to record (again). The files and the entries of all the others stay exactly as they are; the model
never says a line twice in quite the same way.
"""
import argparse, json, os, re, shutil, subprocess, tempfile
import numpy as np
from scipy.linalg import toeplitz
from scipy.signal import butter, lfilter, sosfilt, sosfiltfilt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR, FRAME = 24000, 600                    # model output rate, and samples per duration unit (25 ms)
LEAD = 2 * FRAME                          # the audio runs two frames ahead of the predicted durations (measured on spectrograms)
SPEAKERS = ['af', 'af_bella', 'af_nicole', 'af_sarah', 'af_sky', 'am_adam', 'am_michael', 'bf_emma', 'bf_isabella', 'bm_george', 'bm_lewis']
# A Kokoro voice is a style vector, and style vectors can be averaged. The announcer is a trained English voice with a
# little of a whispering one mixed in: correct, and slightly closer to you than she should be. At the Machine she is closer.
# Whoever answers the telephone at home is older than any of them. No voice here is, so she is put together: four women for the
# melody, a man for the years (they bring her down to 174 Hz; the announcer is at 169, but hardly moves), some breath, no hurry.
# And there is a woman of about fifty who has been fourteen metres away all night. She says four words, and nothing stands between her and
# the microphone: two English voices, a good deal of the whispering one, a trace of a man, and everything a little lower (OLDER).
VOICES = {
    'f': (dict(bf_emma=.70, af_nicole=.30), .90),
    'm': (dict(bm_george=.60, bm_lewis=.40), .88),
    'near': (dict(bf_emma=.50, af_nicole=.50), .92),
    'home': (dict(af_sarah=.25, af_bella=.15, bf_isabella=.15, af_nicole=.15, bm_george=.30), .80),
    'operator': (dict(am_michael=.70, bm_george=.30), .92),
    'her': (dict(bf_isabella=.30, bf_emma=.20, af_nicole=.40, bm_george=.10), .70),
}
CLOSE = {'her': 64}                       # at arm's length: kbit/s, because here one hears the breath, and no horn will hide the rest
OLDER = .965                              # pitch and vowels together, as a share of what they were: a longer throat
TREMBLE = {'home': .008}                  # how far the pitch of a voice wavers, as a share of it: nobody over seventy holds a note quite still
# Extra silence after punctuation, seconds. Announcers wait for the hall to finish the last sentence.
PAUSE = {'.': .30, '…': .55, ',': .04, '?': .30}
RISE = 6                                  # semitones by which a question goes up at its end. The model asks as if it knew the answer

# id, voice, tags, text, phonemes. Tags: ambient | impossible | hint<crystal> | stage<collected> | deposit<n> | surge | machine,
# plus moods the scheduler can lean towards: window, tired, dark, crowd. car: once each, to somebody who drives. maps and call are never picked by it: somebody has to ask.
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
    # --- for somebody who has walked past the yellow stands
    ('maps', 'f', 'maps', "*Maps* of the terminal are available from the *yellow* *stands*. Please *take* one. It will know where you are.",
     "mˈaps ɒv ðə tˈɜːmɪnəl ɑːɹ ɐvˈeɪləbəl fɹɒm ðə jˈɛləʊ stˈandz. plˈiːz tˈeɪk wˌɒn. ɪt wɪl nˈəʊ wˈeə juː ˈɑː."),
    # --- on the telephone. Somebody at home, who answers before one has dialled: where the five things are (always true) …
    ('call_0', 'home', 'call', "Hello, it's only *me*. Your *suitcase* is still going *round*. You left it *open*, love.",
     "həlˈəʊ, ɪts ˈəʊnli mˈiː. jɔː sˈuːtkeɪs ɪz stˈɪl ɡˌəʊɪŋ ɹˈaʊnd. juː lˈɛft ɪt ˈəʊpən, lˌʌv."),
    ('call_1', 'home', 'call', "They rang from the *perfume* *shop*. *Something* you left there is still *beating*. You have to *bend* *down* to get *in*.",
     "ðeɪ ɹˈaŋ fɹɒm ðə pˈɜːfjuːm ʃˌɒp. sˈʌmθɪŋ juː lˈɛft ðˌeəɹ ɪz stˈɪl bˈiːtɪŋ. juː hˌav tə bˈɛnd dˈaʊn tə ɡˌɛt ˈɪn."),
    ('call_2', 'home', 'call', "Did you look *inside* the *piano*? In the *lounge*. You always forget to look *inside* the *piano*.",
     "dˈɪd juː lˈʊk ɪnsˈaɪd ðə piˈanəʊ? ɪn ðə lˈaʊndʒ. juː ˈɔːlweɪz fəɡˈɛt tə lˈʊk ɪnsˈaɪd ðə piˈanəʊ."),
    ('call_3', 'home', 'call', "It's still in the *scanner*, dear. They can't send it on until *somebody* *runs* the *belt*.",
     "ɪts stˈɪl ɪn ðə skˈanə, dˌiə. ðeɪ kˈɑːnt sˈɛnd ɪt ˈɒn ʌntˌɪl sˈʌmbɒdi ɹˈʌnz ðə bˈɛlt."),
    ('call_4', 'home', 'call', "Go to the *last* *gate*. *Through* the *door*, and keep *walking*. Don't worry about the *aeroplane*.",
     "ɡˌəʊ tə ðə lˈast ɡˈeɪt. θɹˌuː ðə dˈɔː, and kˈiːp wˈɔːkɪŋ. dˈəʊnt wˈʌɹi ɐbˌaʊt ðɪ ˈeəɹəplˌeɪn."),
    # … and what else there is to say
    ('call_light', 'home', 'call', "We've left the *light* *on* in the *hall*. It's been on for some *time* now.",
     "wiːv lˈɛft ðə lˈaɪt ˈɒn ɪn ðə hˈɔːl. ɪts bɪn ˈɒn fɔː sˌʌm tˈaɪm nˈaʊ."),
    ('call_dinner', 'home', 'call', "*Dinner* is at quarter *past*. I *know*. It's *nearly* quarter past.",
     "dˈɪnəɹ ɪz ət kwˈɔːtə pˈast. aɪ nˈəʊ. ɪts nˈiəli kwˈɔːtə pˈast."),
    ('call_you', 'home', 'call', "Hello? Hello? Oh. It's *you*. I *thought* it was you.",
     "həlˈəʊ?… həlˈəʊ?… ˈəʊ. ɪts jˈuː. aɪ θˈɔːt ɪt wɒz jˈuː."),
    ('call_number', 'operator', 'call', "The *number* you have *dialled* is the number you are *calling* *from*.",
     "ðə nˈʌmbə juː hav dˈaɪəld, ɪz ðə nˈʌmbə juː ɑː kˈɔːlɪŋ fɹˈɒm."),
    ('call_keep', 'home', 'call', "You could *keep* them. Nobody would *say* anything. Well… *she* might.",
     "juː kʊd kˈiːp ðˌɛm. nˈəʊbɒdi wʊd sˈeɪ ˈɛnɪθˌɪŋ. wˈɛl… ʃˈiː mˌaɪt."),
    ('call_done', 'home', 'call', "You've got *everything*. *Good*. Put it in the *machine*, and come *home*.",
     "juːv ɡɒt ˈɛvɹɪθˌɪŋ. ɡˈʊd. pˌʊt ɪt ɪn ðə məʃˈiːn, and kˈʌm hˈəʊm."),
    # --- for somebody who carries two of them or more, and has walked past the exchange
    ('forbidden_sale', 'f', 'keep', "Passengers are reminded that it is *forbidden* to *sell* the *crystals*. The *exchange* is *open*.",
     "pˈasɪndʒəz ɑː ɹɪmˈaɪndɪd ðat ɪt ɪz fəbˈɪdən tə sˈɛl ðə kɹˈɪstəlz. ðɪ ɛkstʃˈeɪndʒ ɪz ˈəʊpən."),
    # --- for somebody at the wheel of the car that is the first prize
    ('car_owner', 'f', 'car', "Would the owner of the small *red* *car* please *continue*. You are doing very well.",
     "wʊd ðɪ ˈəʊnəɹ ɒv ðə smˈɔːl ɹˈɛd kˈɑː plˈiːz kəntˈɪnjuː. juː ɑː dˌuːɪŋ vˈɛɹi wˈɛl."),
    ('car_won', 'f', 'car', "The *car* has now been *won*. Nobody else had *entered*. Please keep to the *right*.",
     "ðə kˈɑː hɐz nˈaʊ bɪn wˈʌn. nˈəʊbɒdi ˈɛls hɐd ˈɛntəd. plˈiːz kˈiːp tə ðə ɹˈaɪt."),
    # --- and for somebody who has sold them. Not on the loudspeakers, and she does not get to the end of it: see confide()
    ('forbidden', 'her', 'forbidden', "*You* *did* *the* *forbidden*…",
     "juː dˈɪd ðə fəbˈɪdən…| θˈɪŋ."),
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
            while b > a and ipa[b - 1] in '.,…?': b -= 1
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


def lift(x, semitones):
    """Raise the pitch towards the end of a stretch of voice and leave its vowels alone: its single periods, laid closer together."""
    hop, w, lags = 120, 960, np.arange(SR // 340, SR // 90); period = []
    for t in range(0, len(x), hop):                                          # autocorrelation, in favour of a period like the last one
        s = x[max(0, t - w // 2):t + w // 2]; s = np.pad(s, (0, w - len(s))) * np.hanning(w)
        likely = np.fft.irfft(np.abs(np.fft.rfft(s, 2 * w)) ** 2)[lags]
        if period: likely = likely * (1 - .25 * np.abs(np.log2(lags / period[-1])))
        period.append(int(lags[np.argmax(likely)]))
    low = sosfiltfilt(butter(2, 700, 'lp', fs=SR, output='sos'), x); marks = [int(np.argmax(low[:int(period[0] * 1.5)]))]
    while marks[-1] + 1.3 * period[marks[-1] // hop] < len(x):               # one mark per period, on its highest point
        t, T = marks[-1], period[marks[-1] // hop]; a = int(t + .75 * T); marks.append(a + int(np.argmax(low[a:int(t + 1.3 * T)])))
    marks = np.array(marks); gaps = np.diff(marks); gaps = np.append(gaps, gaps[-1])
    first = at = float(marks[0]); y, sum_of_windows = np.zeros(2 * len(x)), np.zeros(2 * len(x))
    while at < len(x):
        k = int(np.argmin(np.abs(marks - at))); g = int(gaps[k]); window = np.hanning(2 * g + 1)
        one = np.pad(x, g)[marks[k]:marks[k] + 2 * g + 1] * window; to = int(round(at)) - g; cut = max(0, -to)
        y[to + cut:to + 2 * g + 1] += one[cut:]; sum_of_windows[to + cut:to + 2 * g + 1] += window[cut:]
        at += g / 2 ** (semitones * max(0, 4 / 3 * at / len(x) - 1 / 3) ** 1.3 / 12)
    y = y[:len(x)] / np.maximum(.5, sum_of_windows[:len(x)]); new = np.clip((np.arange(len(x)) - first) / 120, 0, 1)
    return x * (1 - new) + y * new


def tremble(x, depth, seed):
    """Age. Pitch and breath waver about five times a second, never twice in the same way. No word moves by more than a millisecond."""
    t = np.arange(len(x)) / SR; waves = [(2 * np.pi * hz, phase) for hz, phase in zip([3.9, 4.7, 5.6, 6.4], np.random.default_rng(seed).uniform(0, 2 * np.pi, 4))]
    late = sum(np.sin(w * t + p) / w for w, p in waves) * depth / np.sqrt(2)  # four of them make `depth` on average
    return np.interp(t + late, t, x) * (1 + 3 * depth * sum(np.cos(w * t + p + 1) for w, p in waves) / np.sqrt(2))


def breath(x, at, seconds, seed):
    """Air drawn in by whoever is speaking: noise through the shape their mouth has in the middle of the vowel at sample `at`, a little more open."""
    r, k = np.random.default_rng(seed), 22; s = x[at - 360:at + 360] * np.hamming(720); a = np.correlate(s, s, 'full')[719:720 + k]; a[0] *= 1.002
    lpc = np.concatenate([[1], -np.linalg.solve(toeplitz(a[:k]), a[1:])]); roots = np.roots(lpc)
    wider = np.angle(roots) + np.sign(np.angle(roots)) * .10 * np.exp(-np.abs(np.angle(roots)) * 1.2)                       # an open glottis pulls the formants up
    throat = np.real(np.poly(np.minimum(np.abs(roots), .965) * np.exp(1j * wider))); n = int(seconds * SR); t = np.arange(n) / n
    y = lfilter([1], throat, r.standard_normal(n)); y = sosfilt(butter(1, [500, 3800], 'bp', fs=SR, output='sos'), y)
    flutter = sosfiltfilt(butter(2, 24, 'lp', fs=SR, output='sos'), r.standard_normal(n)); y *= 1 + .16 * flutter / flutter.std()
    y *= np.sin(np.pi * t ** .8 / 2) ** 1.6 * np.clip((1 - t) / .22, 0, 1) ** 1.3; return y / np.sqrt(np.mean(y ** 2))


def linger(x, a, b, most):
    """Slower and slower between the samples a and b, `most` times as slow in the end. 30 ms windows, each taken from where it goes on best from the last."""
    hop, reach, w = 240, 160, np.hanning(721)[:720]; x = np.pad(x, (720, 1440)); a, b = a + 720, b + 720; out, norm = np.zeros(2 * len(x)), np.zeros(2 * len(x)); at, last, to = 0., None, 0
    while at + 720 + reach < len(x):
        i = int(at)
        if last is not None and a < at < b:
            want = x[last + hop:last + hop + 720]; near = range(max(0, i - reach), i + reach, 4); i = max(near, key=lambda j: np.dot(x[j:j + 720], want) / np.sqrt(np.sum(x[j:j + 720] ** 2) + 1e-6))
        elif last is not None and at >= b: i = last + hop
        out[to:to + 720] += x[i:i + 720] * w; norm[to:to + 720] += w; last = i; to += hop; at = (i if at >= b else at) + hop / (1 + (most - 1) * np.clip((at - a) / (b - a), 0, 1) if at < b else 1)
    return (out / np.maximum(norm, .3))[720:to]


def confide(x, words):
    """Said to one person, from arm's length. She breathes in, speaks, and has opened her mouth again when the film tears (it is the game that
    cuts, see FORBIDDEN in src/audio/forbidden.js: about half-way through that second breath)."""
    n = int(len(x) / OLDER); x = np.interp(np.arange(n) * OLDER, np.arange(len(x)), x); words = words / OLDER
    shelf = sosfiltfilt(butter(1, 210, 'lp', fs=SR, output='sos'), x); x = x + .45 * shelf                                    # so close that her voice has a chest
    x = sosfiltfilt(butter(2, 60, 'hp', fs=SR, output='sos'), x); first, last = int(words[0][0]), int(words[-1][1])
    level = np.sqrt(np.mean(x[first:last] ** 2)); vowel = first + int(.16 * SR); x = linger(x[:last], int(words[-1][0]) + int(.1 * SR), last, 1.5)   # the last word slows
    last = words[-1][1] = len(x); n = int(.09 * SR); x[-n:] *= np.linspace(1, 0, n) ** 1.3
    lead, gap = int(.66 * SR), int(.07 * SR); start = max(0, first - int(.03 * SR)); body = x[start:]; body[:360] *= np.linspace(0, 1, 360)
    out = np.zeros(lead + len(body) + SR); out[lead:lead + len(body)] += body
    before = breath(x, vowel, .52, 5) * level * 10 ** (-14.5 / 20); a = lead - gap - len(before); out[a:a + len(before)] += before
    after = lead + len(body) + int(.27 * SR); lips = np.random.default_rng(8).standard_normal(96) * np.exp(-np.arange(96) / 17)   # and then she would have said it
    lips = sosfilt(butter(1, [900, 4200], 'bp', fs=SR, output='sos'), np.pad(lips, (0, 200))); out[after:after + len(lips)] += lips / np.abs(lips).max() * level * .2
    again = breath(x, vowel, .55, 6) * level * 10 ** (-13.5 / 20); a = after + int(.035 * SR); out[a:a + len(again)] += again
    return out[:a + len(again) + 240], words - start + lead


def render(model, line):
    vid, voice, tags, text, ipa = line; ipa, _, unsaid = ipa.partition('|')
    plain = text.replace('*', ''); mix, speed = VOICES[voice]
    if len(plain.split()) != len(ipa.split()): raise SystemExit(f'{vid}: {len(plain.split())} words but {len(ipa.split())} phoneme words')
    x, edges = model.say(ipa + unsaid, mix, speed)
    if unsaid: count = len(ipa.split()); words = words_of(ipa + unsaid, edges); x, words = x[:int(words[count][0])], words[:count]
    if voice in CLOSE: x, words = confide(x, words); return finished(x, words, line)
    x, words = open_pauses(x, words_of(ipa, edges), ipa, edges)
    x = sosfiltfilt(butter(2, 75, 'hp', fs=SR, output='sos'), x)            # nothing below the voice: it would only eat bits
    x = sosfiltfilt(butter(4, 8500, 'lp', fs=SR, output='sos'), x)          # the horns stop at 4 kHz anyway
    env = np.sqrt(np.convolve(x ** 2, np.ones(240) / 240, 'same')); live = np.flatnonzero(env > env.max() * .012)
    a, b = max(0, live[0] - int(.05 * SR)), min(len(x), live[-1] + int(.14 * SR))
    for w in words:                                                          # a sentence-final word owns the silence after it; give it back
        voiced = live[(live >= w[0]) & (live < w[1])]
        if len(voiced): w[1] = min(w[1], voiced[-1] + int(.02 * SR))
    for k, word in enumerate(ipa.split()):
        if '?' not in word: continue
        end = int(words[k][1]); start = max(int(words[k][0]), end - int(.34 * SR)); x[start:end] = lift(x[start:end], RISE)
        rest = int(words[k + 1][0]) if k + 1 < len(words) else len(x)        # having asked, the model swallows, and one can hear it
        x[end:end + 480] *= np.linspace(1, 0, 480); x[end + 480:rest - 1200] = 0
    if voice in TREMBLE: x = tremble(x, TREMBLE[voice], len(ipa))
    x = x[a:b]; words = np.clip(words - a, 0, len(x))
    n = int(.012 * SR); x[:n] *= np.linspace(0, 1, n); n = int(.06 * SR); x[-n:] *= np.linspace(1, 0, n) ** 2
    return finished(x, words, line)


def finished(x, words, line):
    vid, voice, tags, text, _ = line
    x *= 10 ** ((-19 - loudness(x)) / 20)
    peak = np.abs(x).max(); limit = 10 ** (-1.5 / 20)
    if peak > limit: x = np.where(np.abs(x) > .6, np.sign(x) * (.6 + (limit - .6) * np.tanh((np.abs(x) - .6) / (limit - .6))), x)
    keep = [i for i, w in enumerate(text.split()) if '*' in w]
    return x, dict(id=vid, voice=voice, tags=tags.split(), text=text.replace('*', ''), keep=keep,
                   words=[round(float(t), 2) for t in (words / SR).reshape(-1)], duration=round(len(x) / SR, 2), file=f'voice/{vid}.mp3')


def encode(x, path, kbps):
    """Bare MP3: no tags, no Xing frame. Every byte of these ends up inlined in the game."""
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f64le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k',
                    '-compression_level', '0', '-write_xing', '0', '-id3v2_version', '0', '-map_metadata', '-1', path], input=x.tobytes(), check=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--model', required=True); ap.add_argument('--only', default=''); ap.add_argument('--kbps', type=int, default=24)
    ap.add_argument('--wav', default='', help='also write clean WAVs here, for inspection'); a = ap.parse_args()
    out, module = os.path.join(ROOT, 'assets', 'voice'), os.path.join(ROOT, 'src', 'audio', 'lines.js'); os.makedirs(out, exist_ok=True)
    shutil.copy(os.path.join(a.model, 'LICENSE'), os.path.join(out, 'LICENSE-Kokoro.txt'))
    only, old = {s for s in a.only.split(',') if s}, {}
    if only:                                                                 # what is not recorded again keeps its entry, letter for letter
        if only - {line[0] for line in LINES}: raise SystemExit(f'no such line: {", ".join(only - {line[0] for line in LINES})}')
        with open(module, encoding='utf-8') as f: old = {m[1]: m[0] for m in re.finditer(r'^  \{ "id": "(\w+)".*?\},$', f.read(), re.M | re.S)}
    model = None; entries, seconds, total = [], 0, 0
    for line in LINES:
        vid, voice, tags, text, _ = line; path = os.path.join(out, vid + '.mp3')
        if vid in old and vid not in only:
            meta = json.loads(old[vid][:-1]); starred = [i for i, w in enumerate(text.split()) if '*' in w]
            if [meta[k] for k in ('voice', 'tags', 'text', 'keep')] != [voice, tags.split(), text.replace('*', ''), starred]: raise SystemExit(f'{vid} has changed since it was recorded: add it to --only')
            entries.append(old[vid]); seconds += meta['duration']; total += os.path.getsize(path); continue
        model = model or Kokoro(a.model); x, meta = render(model, line); encode(x, path, CLOSE.get(voice, a.kbps))
        if a.wav:
            from scipy.io import wavfile
            os.makedirs(a.wav, exist_ok=True); wavfile.write(os.path.join(a.wav, vid + '.wav'), SR, (x * 32767).astype(np.int16))
        size = os.path.getsize(path); total += size; seconds += meta['duration']
        entries.append('  ' + json.dumps(meta, ensure_ascii=False).replace('{"id"', '{ "id"').replace(', "words"', ',\n    "words"').replace(']}', '] }') + ',')
        print(f"{meta['id']:16s} {meta['voice']:8s} {meta['duration']:5.2f} s  {size / 1024:5.1f} kB  {loudness(x):6.1f} LUFS  peak {20 * np.log10(np.abs(x).max()):5.1f} dB  {meta['text']}", flush=True)
    js = ['// GENERATED by pipeline/voices.py: edit the lines there, not here.',
          '// words: start and end of every space-separated word, in seconds from the start of the file, flattened.',
          '// keep : indices of the words a line cannot do without; the loudspeakers never lose those.',
          'export const LINES = [', *entries]
    with open(module, 'w', encoding='utf-8') as f: f.write('\n'.join(js) + '\n];\n')
    print(f'{len(entries)} lines, {seconds:.0f} s, {total / 1024:.0f} kB')


if __name__ == '__main__':
    main()
