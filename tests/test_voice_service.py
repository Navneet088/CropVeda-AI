import base64
import pytest

def test_translate_report_rejects_empty_text():
    import backend.sarvam_voice as voice
    with pytest.raises(ValueError, match="cannot be empty"):
        voice.translate_report("", "hi-IN")

def test_translate_report_rejects_unsupported_language():
    import backend.sarvam_voice as voice
    with pytest.raises(ValueError, match="Unsupported language"):
        voice.translate_report("Hello", "xx-IN")

def test_translate_report_english_is_passthrough(monkeypatch):
    import backend.sarvam_voice as voice
    monkeypatch.setattr(voice, "sarvam_client", None)
    assert voice.translate_report("Hello", "en-IN") == "Hello"

def test_translate_report_requires_client_for_non_english(monkeypatch):
    import backend.sarvam_voice as voice
    monkeypatch.setattr(voice, "sarvam_client", None)
    with pytest.raises(RuntimeError, match="SARVAM_API_KEY"):
        voice.translate_report("Hello", "hi-IN")

def test_translate_report_success(monkeypatch):
    import backend.sarvam_voice as voice
    class Text:
        translated_text = "नमस्ते"
    class Client:
        class text:
            @staticmethod
            def translate(**kwargs):
                return Text()
    monkeypatch.setattr(voice, "sarvam_client", Client())
    assert voice.translate_report("Hello", "hi-IN") == "नमस्ते"

def test_generate_voice_rejects_empty_text():
    import backend.sarvam_voice as voice
    with pytest.raises(ValueError, match="cannot be empty"):
        voice.generate_voice("", "en-IN")

def test_generate_voice_rejects_unsupported_language():
    import backend.sarvam_voice as voice
    with pytest.raises(ValueError, match="Unsupported language"):
        voice.generate_voice("Hello", "xx-IN")

def test_generate_voice_requires_client(monkeypatch):
    import backend.sarvam_voice as voice
    monkeypatch.setattr(voice, "sarvam_client", None)
    with pytest.raises(RuntimeError, match="SARVAM_API_KEY"):
        voice.generate_voice("Hello", "en-IN")

def test_generate_voice_validates_base64(monkeypatch):
    import backend.sarvam_voice as voice
    class Response:
        audios = ["not-base64!!!"]
    class Client:
        class text_to_speech:
            @staticmethod
            def convert(**kwargs):
                return Response()
    monkeypatch.setattr(voice, "sarvam_client", Client())
    with pytest.raises(RuntimeError, match="Invalid base64"):
        voice.generate_voice("Hello", "en-IN")

def test_generate_voice_success(monkeypatch):
    import backend.sarvam_voice as voice
    encoded = base64.b64encode(b"audio").decode()
    class Response:
        audios = [encoded]
    class Client:
        class text_to_speech:
            @staticmethod
            def convert(**kwargs):
                return Response()
    monkeypatch.setattr(voice, "sarvam_client", Client())
    assert voice.generate_voice("Hello", "en-IN") == encoded
