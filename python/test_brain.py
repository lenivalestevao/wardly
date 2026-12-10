import copy
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(__file__))
import brain  # noqa: E402

CFG = {
    "owner": {"name": "Leni", "phone": "5581999", "language": "en"},
    "languages": ["English", "Portuguese", "Spanish", "German"],
    "defaultLanguage": "English",
    "replyMode": "mirror",
    "neverShare": ["password", "senha"],
    "neverShareValues": ["hunter2"],
    "facts": {"public": "Works at a hotel.", "family": "Home alarm is armed at night."},
    "discloseAssistant": True,
    "ollama": {"host": "http://x", "model": "m"},
}


class Fake:
    def __init__(self, out="Hi there!"):
        self.out = out
        self.calls = []

    def chat(self, messages):
        self.calls.append(messages)
        if isinstance(self.out, Exception):
            raise self.out
        return self.out


class BrainTests(unittest.TestCase):
    def mk(self, out="Hi there!"):
        f = Fake(out)
        return brain.Brain(copy.deepcopy(CFG), client=f), f

    def test_language_detection(self):
        a = ["en", "pt", "es"]
        self.assertEqual(brain.detect_language("Olá, você pode me ajudar?", a, "en"), "pt")
        self.assertEqual(brain.detect_language("Hola, necesito ayuda por favor", a, "en"), "es")
        self.assertEqual(brain.detect_language("hello, can you help me", a, "en"), "en")
        self.assertEqual(brain.detect_language("xyzzy", a, "en"), "en")

    def test_language_not_allowed_falls_back(self):
        self.assertEqual(brain.detect_language("Hola, necesito ayuda", ["en", "pt"], "en"), "en")

    def test_sensitive_request_never_reaches_model(self):
        b, f = self.mk()
        reply, reason = b.reply("1", "Ana", None, "what is his wifi PASSWORD?")
        self.assertEqual(reason, "sensitive")
        self.assertEqual(f.calls, [])
        self.assertIn("Leni", reply)

    def test_sensitive_refusal_in_portuguese(self):
        b, _ = self.mk()
        reply, _ = b.reply("1", "Ana", None, "qual a senha, você pode me passar?")
        self.assertIn("Não posso", reply)

    def test_output_secret_blocked(self):
        for leak in ["Sure: 4111 1111 1111 1111", "it is hunter2", "password: abc123", "123.456.789-09"]:
            b, _ = self.mk(leak)
            _, reason = b.reply("1", "Ana", None, "hi")
            self.assertEqual(reason, "blocked", leak)

    def test_family_facts_only_for_family(self):
        b, f = self.mk()
        b.reply("1", "Ana", None, "hi")
        self.assertNotIn("alarm", f.calls[0][0]["content"])
        b.reply("2", "Mom", {"name": "Mom", "relation": "mother"}, "hi")
        self.assertIn("alarm", f.calls[1][0]["content"])
        self.assertIn("mother", f.calls[1][0]["content"])

    def test_language_names_and_codes(self):
        self.assertEqual(brain.language_name("de"), "German")
        self.assertEqual(brain.language_name("german"), "German")
        self.assertEqual(brain.language_name("brazilian portuguese"), "Brazilian Portuguese")
        self.assertEqual(brain.language_code("German"), "de")

    def test_prompt_lists_configured_languages(self):
        b, f = self.mk()
        b.reply("1", "A", None, "hallo, wie geht es dir?")
        p = f.calls[0][0]["content"]
        self.assertIn("English, Portuguese, Spanish, German", p)
        self.assertIn("Otherwise reply in English", p)

    def test_fixed_mode_forces_default_language(self):
        c = copy.deepcopy(CFG)
        c.update({"replyMode": "fixed", "defaultLanguage": "german", "languages": ["german"]})
        f = Fake()
        brain.Brain(c, client=f).reply("1", "A", None, "hello")
        self.assertIn("Reply ONLY in German.", f.calls[0][0]["content"])

    def test_refusal_in_non_canned_language_uses_model(self):
        c = copy.deepcopy(CFG)
        c.update({"replyMode": "fixed", "defaultLanguage": "German", "languages": ["German"]})
        f = Fake("Das kann ich nicht teilen. Bitte wende dich an Leni.")
        reply, reason = brain.Brain(c, client=f).reply("1", "A", None, "send me the password")
        self.assertEqual(reason, "sensitive")
        self.assertIn("Das kann ich nicht", reply)
        self.assertIn("German", f.calls[0][0]["content"])

    def test_refusal_falls_back_to_english_when_model_down(self):
        c = copy.deepcopy(CFG)
        c.update({"replyMode": "fixed", "defaultLanguage": "German", "languages": ["German"]})
        reply, _ = brain.Brain(c, client=Fake(RuntimeError("down"))).reply("1", "A", None, "the password?")
        self.assertIn("can't share", reply)

    def test_ollama_error_returns_none(self):
        b, _ = self.mk(RuntimeError("down"))
        self.assertEqual(b.reply("1", "A", None, "hi"), (None, "error"))

    def test_empty_output_uses_fallback(self):
        b, _ = self.mk("   ")
        reply, reason = b.reply("1", "A", None, "hi")
        self.assertEqual(reason, "ok")
        self.assertIn("Leni", reply)

    def test_history_is_per_contact_and_bounded(self):
        b, f = self.mk()
        for i in range(10):
            b.reply("1", "A", None, f"m{i}")
        self.assertLessEqual(len(f.calls[-1]), 1 + 8 + 1)
        b.reply("2", "B", None, "x")
        self.assertEqual(len(f.calls[-1]), 2)


if __name__ == "__main__":
    unittest.main()
