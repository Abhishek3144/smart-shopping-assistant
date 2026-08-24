"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Error codes this hook can surface via `error.code`.
 * Mirrors the native SpeechRecognitionErrorEvent.error values, plus
 * "unsupported" for browsers without any Web Speech API implementation.
 */
export const VOICE_ERROR_CODES = {
  UNSUPPORTED: "unsupported",
  NO_SPEECH: "no-speech",
  AUDIO_CAPTURE: "audio-capture",
  NOT_ALLOWED: "not-allowed",
  NETWORK: "network",
  ABORTED: "aborted",
  LANGUAGE_NOT_SUPPORTED: "language-not-supported",
  UNKNOWN: "unknown",
};

const FRIENDLY_MESSAGES = {
  [VOICE_ERROR_CODES.UNSUPPORTED]:
    "Voice input isn't supported in this browser. Try Chrome, Edge, or Safari.",
  [VOICE_ERROR_CODES.NO_SPEECH]: "No speech was detected. Please try again.",
  [VOICE_ERROR_CODES.AUDIO_CAPTURE]:
    "No microphone was found. Check your audio input device.",
  [VOICE_ERROR_CODES.NOT_ALLOWED]:
    "Microphone access was denied. Please allow microphone permissions.",
  [VOICE_ERROR_CODES.NETWORK]: "A network error interrupted voice recognition.",
  [VOICE_ERROR_CODES.ABORTED]: "Voice recognition was stopped.",
  [VOICE_ERROR_CODES.LANGUAGE_NOT_SUPPORTED]:
    "The selected language isn't supported for voice input.",
  [VOICE_ERROR_CODES.UNKNOWN]: "An unexpected voice recognition error occurred.",
};

function getSpeechRecognitionCtor() {
  if (typeof window === "undefined") return null;
  return (
    window.SpeechRecognition ||
    window.webkitSpeechRecognition ||
    null
  );
}

/**
 * React hook wrapping the browser Web Speech API for multilingual,
 * continuous voice recognition.
 *
 * @param {Object} options
 * @param {string} [options.language="en-US"] BCP-47 language tag (e.g. 'en-US', 'es-ES', 'hi-IN').
 * @param {boolean} [options.continuous=true] Keep listening across pauses.
 * @param {boolean} [options.interimResults=true] Emit interim (in-progress) results.
 *
 * @returns {{
 *   isListening: boolean,
 *   transcript: string,
 *   interimTranscript: string,
 *   error: { code: string, message: string } | null,
 *   isSupported: boolean,
 *   startListening: () => void,
 *   stopListening: () => void,
 *   resetTranscript: () => void,
 * }}
 */
export function useVoiceRecognition({
  language = "en-US",
  continuous = true,
  interimResults = true,
} = {}) {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [error, setError] = useState(null);

  // Starts false on both server and the client's first hydration pass (no
  // `window` on the server) to avoid a hydration mismatch, then flips to
  // the real value in an effect once mounted in the browser.
  const [isSupported, setIsSupported] = useState(false);

  const recognitionRef = useRef(null);
  // Tracks whether stopListening() was called deliberately, to distinguish
  // an intentional stop from the engine ending on its own (e.g. silence
  // timeout) when continuous=true.
  const manualStopRef = useRef(false);

  const setFriendlyError = useCallback((code) => {
    setError({
      code,
      message: FRIENDLY_MESSAGES[code] ?? FRIENDLY_MESSAGES[VOICE_ERROR_CODES.UNKNOWN],
    });
  }, []);

  // (Re)create the recognition instance whenever language/config changes.
  useEffect(() => {
    const SpeechRecognitionCtor = getSpeechRecognitionCtor();
    setIsSupported(SpeechRecognitionCtor !== null);

    if (!SpeechRecognitionCtor) {
      setFriendlyError(VOICE_ERROR_CODES.UNSUPPORTED);
      return;
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = language;
    recognition.continuous = continuous;
    recognition.interimResults = interimResults;

    recognition.onstart = () => {
      setError(null);
      setIsListening(true);
    };

    recognition.onresult = (event) => {
      let finalChunk = "";
      let interimChunk = "";

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0]?.transcript ?? "";
        if (result.isFinal) {
          finalChunk += text;
        } else {
          interimChunk += text;
        }
      }

      if (finalChunk) {
        setTranscript((prev) => (prev ? `${prev} ${finalChunk}`.trim() : finalChunk.trim()));
      }
      setInterimTranscript(interimChunk);
    };

    recognition.onerror = (event) => {
      const code = Object.values(VOICE_ERROR_CODES).includes(event.error)
        ? event.error
        : VOICE_ERROR_CODES.UNKNOWN;

      // "no-speech" and "aborted" are common/benign — still surfaced, but
      // won't be treated as fatal by consumers that check code.
      setFriendlyError(code);
    };

    recognition.onend = () => {
      setIsListening(false);
      setInterimTranscript("");

      // If recognition ended on its own (e.g. silence) while continuous
      // mode was requested and the user didn't explicitly stop, restart it.
      if (continuous && !manualStopRef.current) {
        try {
          recognition.start();
        } catch {
          // Ignore — recognition may already be starting/running.
        }
      }
      manualStopRef.current = false;
    };

    recognitionRef.current = recognition;

    return () => {
      manualStopRef.current = true;
      recognition.onstart = null;
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      try {
        recognition.abort();
      } catch {
        // no-op — recognition may not have started yet.
      }
      recognitionRef.current = null;
    };
  }, [language, continuous, interimResults, setFriendlyError]);

  const startListening = useCallback(() => {
    const recognition = recognitionRef.current;

    if (!isSupported) {
      setFriendlyError(VOICE_ERROR_CODES.UNSUPPORTED);
      return;
    }
    if (!recognition || isListening) return;

    manualStopRef.current = false;
    setError(null);

    try {
      recognition.start();
    } catch {
      // start() throws if called while already running — safe to ignore.
    }
  }, [isSupported, isListening, setFriendlyError]);

  const stopListening = useCallback(() => {
    const recognition = recognitionRef.current;
    if (!recognition) return;

    manualStopRef.current = true;
    try {
      recognition.stop();
    } catch {
      // no-op — recognition may not be running.
    }
  }, []);

  const resetTranscript = useCallback(() => {
    setTranscript("");
    setInterimTranscript("");
  }, []);

  return {
    isListening,
    transcript,
    interimTranscript,
    error,
    isSupported,
    startListening,
    stopListening,
    resetTranscript,
  };
}
