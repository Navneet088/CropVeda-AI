import os
import base64

from sarvamai import SarvamAI


# ============================================================
# SARVAM CLIENT
# ============================================================

SARVAM_API_KEY = os.getenv("SARVAM_API_KEY")

if not SARVAM_API_KEY:
    print("WARNING: SARVAM_API_KEY is not configured.")

sarvam_client = None

if SARVAM_API_KEY:
    sarvam_client = SarvamAI(
        api_subscription_key=SARVAM_API_KEY
    )


# ============================================================
# SUPPORTED TTS LANGUAGES
# ============================================================

SUPPORTED_LANGUAGES = {
    "en-IN",
    "hi-IN",
    "bn-IN",
    "ta-IN",
    "te-IN",
    "kn-IN",
    "ml-IN",
    "mr-IN",
    "gu-IN",
    "pa-IN",
    "od-IN",
}


# ============================================================
# TRANSLATE REPORT
# ============================================================

def translate_report(text, target_language):

    if not text:
        raise ValueError(
            "Report text cannot be empty."
        )

    if target_language == "en-IN":
        return text

    if target_language not in SUPPORTED_LANGUAGES:
        raise ValueError(
            f"Unsupported language: {target_language}"
        )

    if sarvam_client is None:
        raise RuntimeError(
            "SARVAM_API_KEY is not configured."
        )

    # --------------------------------------------------------
    # Translate using Sarvam
    # --------------------------------------------------------

    response = sarvam_client.text.translate(
        input=text,
        source_language_code="en-IN",
        target_language_code=target_language
    )

    translated_text = getattr(
        response,
        "translated_text",
        None
    )

    if not translated_text:
        raise RuntimeError(
            "Sarvam translation returned empty text."
        )

    return translated_text


# ============================================================
# GENERATE VOICE
# ============================================================

def generate_voice(text, language="en-IN"):

    if not text:
        raise ValueError(
            "Voice text cannot be empty."
        )

    if language not in SUPPORTED_LANGUAGES:
        raise ValueError(
            f"Unsupported language: {language}"
        )

    if sarvam_client is None:
        raise RuntimeError(
            "SARVAM_API_KEY is not configured."
        )

    # --------------------------------------------------------
    # TTS
    # --------------------------------------------------------

    response = sarvam_client.text_to_speech.convert(

        text=text,

        model="bulbul:v3",

        language_code=language,

        speaker="shubh"
    )

    audios = getattr(
        response,
        "audios",
        None
    )

    if not audios:
        raise RuntimeError(
            "Sarvam TTS returned no audio."
        )

    audio_base64 = audios[0]

    # Validate base64
    try:

        base64.b64decode(
            audio_base64,
            validate=True
        )

    except Exception as error:

        raise RuntimeError(
            "Invalid base64 audio returned by Sarvam."
        ) from error

    return audio_base64