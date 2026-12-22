(function () {
  function getRecognitionCtor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
  }

  function isSupported() {
    return Boolean(getRecognitionCtor());
  }

  function createController({ onTranscript, onStatusChange, onError, onTimerTick }) {
    let recognition = null;
    let isRecording = false;
    let shouldRestart = false;
    let finalText = "";
    let interimText = "";
    let language = "en-IN";
    let timerId = null;
    let elapsedSeconds = 0;

    function startTimer() {
      stopTimer();
      timerId = setInterval(() => {
        elapsedSeconds += 1;
        if (onTimerTick) onTimerTick(elapsedSeconds);
      }, 1000);
    }

    function stopTimer() {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    }

    function emitTranscript() {
      if (onTranscript) {
        onTranscript({
          finalText: finalText.trim(),
          interimText: interimText.trim(),
        });
      }
    }

    function setupRecognition() {
      const Ctor = getRecognitionCtor();
      if (!Ctor) return null;

      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = language;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        isRecording = true;
        if (onStatusChange) onStatusChange("recording");
      };

      rec.onresult = (event) => {
        let newInterim = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const chunk = (result[0] && result[0].transcript) || "";
          if (result.isFinal) {
            finalText = (finalText + " " + chunk).replace(/\s+/g, " ").trim();
          } else {
            newInterim += chunk;
          }
        }
        interimText = newInterim.trim();
        emitTranscript();
      };

      rec.onerror = (event) => {
        const code = event.error || "unknown";
        if (code === "no-speech") {
          // Benign pause in speaking; allow continuous restart
          return;
        }
        if (code === "aborted") {
          return;
        }
        shouldRestart = false;
        isRecording = false;
        stopTimer();

        let msg = "Speech recognition encountered an error.";
        if (code === "not-allowed" || code === "service-not-allowed") {
          msg = "Microphone permission was denied. Please allow microphone access in your browser settings or type/paste text manually.";
        } else if (code === "audio-capture") {
          msg = "No microphone was detected. Please connect a microphone or use manual text input.";
        } else if (code === "network") {
          msg = "Browser speech recognition needs an active internet connection. You can also paste or type your meeting transcript manually.";
        }
        if (onError) onError(msg, code);
        if (onStatusChange) onStatusChange("idle");
      };

      rec.onend = () => {
        interimText = "";
        emitTranscript();
        if (shouldRestart) {
          try {
            rec.start();
            return;
          } catch (_err) {
            // Fall through to idle state
          }
        }
        isRecording = false;
        stopTimer();
        if (onStatusChange) onStatusChange("idle");
      };

      return rec;
    }

    function start(seedText) {
      if (!isSupported()) {
        if (onError) {
          onError("Live speech-to-text is not supported in this browser. Please use Google Chrome or Microsoft Edge, or paste your transcript manually.");
        }
        return false;
      }

      if (typeof seedText === "string") {
        finalText = seedText.trim();
      }
      interimText = "";
      shouldRestart = true;
      elapsedSeconds = 0;
      if (onTimerTick) onTimerTick(0);

      try {
        recognition = setupRecognition();
        recognition.start();
        startTimer();
        return true;
      } catch (_err) {
        shouldRestart = false;
        isRecording = false;
        stopTimer();
        if (onError) {
          onError("Could not start microphone recording. Check browser permissions or try manual input.");
        }
        if (onStatusChange) onStatusChange("idle");
        return false;
      }
    }

    function stop() {
      shouldRestart = false;
      stopTimer();
      if (recognition) {
        try {
          recognition.stop();
        } catch (_err) {
          // Ignore double-stop
        }
      }
      isRecording = false;
      interimText = "";
      emitTranscript();
      if (onStatusChange) onStatusChange("idle");
    }

    function setLanguage(lang) {
      language = lang || "en-IN";
      if (recognition) recognition.lang = language;
    }

    function setFinalText(text) {
      finalText = (text || "").trim();
      interimText = "";
      emitTranscript();
    }

    function reset() {
      stop();
      finalText = "";
      interimText = "";
      elapsedSeconds = 0;
      if (onTimerTick) onTimerTick(0);
      emitTranscript();
    }

    return {
      isSupported,
      isRecording: () => isRecording,
      getElapsedSeconds: () => elapsedSeconds,
      start,
      stop,
      setLanguage,
      setFinalText,
      reset,
    };
  }

  function formatDuration(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  window.MeetMindSpeech = {
    isSupported,
    createController,
    formatDuration,
  };
})();
