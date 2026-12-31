// Voice greeter: full-screen welcome that asks where to go. Rule-based, with typing as a fallback.
(() => {
  const sheet = document.createElement("link");
  sheet.rel = "stylesheet";
  sheet.href = "css/greeter.css";
  document.head.append(sheet);

  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  // Brave exposes the API but cannot reach a speech service.
  const canListen = Boolean(Recognition) && !navigator.brave;
  const campus = localStorage.getItem("scn_campus_id") || "rnsit-bengaluru";

  const panel = document.createElement("section");
  panel.className = "va";
  panel.hidden = true;
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Campus voice assistant");
  panel.innerHTML = '<button type="button" class="va-orb" aria-label="Talk to the assistant"><i></i><i></i><i></i></button><p class="va-text" role="status"></p><p class="va-hint"></p><form><input aria-label="Where do you want to go?" placeholder="Or type a place, e.g. library"><button class="va-pill va-go">Go</button></form><button type="button" class="va-pill va-close">Skip to map</button>';
  const text = panel.querySelector(".va-text");
  const hint = panel.querySelector(".va-hint");
  const input = panel.querySelector("input");

  const launcher = document.createElement("button");
  launcher.type = "button";
  launcher.className = "va-launch";
  launcher.textContent = "Ask";
  launcher.hidden = true;
  document.body.append(panel, launcher);

  let recognition = null;

  function say(message, then) {
    text.textContent = message;
    if (!("speechSynthesis" in window)) return then?.();
    speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(message);
    speech.onstart = () => { panel.dataset.greeted = "1"; panel.classList.add("active"); };
    speech.onend = () => { panel.classList.remove("active"); then?.(); };
    speechSynthesis.speak(speech);
  }

  function stopListening() {
    const current = recognition;
    recognition = null;
    current?.abort();
    panel.classList.remove("active");
  }

  function listen() {
    if (!canListen || recognition || panel.hidden) return;
    const rec = new Recognition();
    rec.lang = "en-IN";
    rec.onstart = () => { panel.classList.add("active"); hint.textContent = "Listening… speak now"; };
    rec.onresult = (event) => go(event.results[0][0].transcript);
    rec.onerror = (event) => {
      const reasons = {
        "not-allowed": "Microphone is blocked. Allow it from the address bar.",
        "audio-capture": "No microphone was found.",
        network: "The speech service could not be reached. Check your internet.",
        "no-speech": "I did not hear anything. Tap the orb to try again.",
      };
      if (event.error !== "aborted") hint.textContent = reasons[event.error] || `Voice input failed (${event.error}). Please type.`;
    };
    rec.onend = () => {
      if (recognition === rec) recognition = null;
      panel.classList.remove("active");
      if (hint.textContent.startsWith("Listening")) hint.textContent = "Tap the orb to speak again";
    };
    recognition = rec;
    try {
      rec.start();
    } catch {
      recognition = null;
      hint.textContent = "Tap the orb to speak";
    }
  }

  const greeting = () => {
    const name = document.getElementById("campus-select")?.selectedOptions[0]?.textContent || "your campus";
    return `Hello, welcome to ${name}. Where would you like to go?`;
  };

  function greet() {
    stopListening();
    hint.textContent = canListen ? "" : "Voice input does not work in this browser. Use Chrome or Edge, or type below.";
    if (panel.dataset.greeted) { window.speechSynthesis?.cancel(); listen(); } else say(greeting(), listen);
  }

  function open() {
    panel.hidden = false;
    launcher.hidden = true;
    document.getElementById("screen-splash")?.classList.add("hidden");
    text.textContent = greeting();
    hint.textContent = "Tap the orb to hear me and speak";
    say(greeting()); // Some browsers stay silent until the first tap.
  }

  function close() {
    stopListening();
    window.speechSynthesis?.cancel();
    panel.hidden = true;
    launcher.hidden = false;
  }

  async function go(spoken) {
    const query = spoken.toLowerCase().replace(/[?.!,]/g, "")
      .replace(/^(please\s+)?(can you\s+)?(take me|i want to go|i need to go|navigate|directions?|go|where is|find|show me)(\s+to)?\s+/, "")
      .replace(/^the\s+/, "").trim();
    if (!query) return say("Please tell me a place.");
    stopListening();
    let place;
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}&campusId=${encodeURIComponent(campus)}`);
      place = (await res.json()).results?.[0];
    } catch {
      return say("I cannot search right now. Please try again.");
    }
    if (!place) return say(`I could not find ${query} on this campus. Try another name.`, listen);
    const origin = document.getElementById("route-origin-select");
    if (!origin.value) {
      const gate = [...origin.options].find((o) => o.value === "node-main-gate") ||
        [...origin.options].find((o) => /gate/i.test(o.textContent));
      if (gate) origin.value = gate.value;
    }
    document.querySelector('[data-nav="screen-navigation"]').click();
    const destination = document.getElementById("route-destination-input");
    destination.value = place.title;
    destination.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    close();
    say(`Showing the way to ${place.title}.`);
  }

  panel.querySelector(".va-orb").addEventListener("click", greet);
  panel.querySelector(".va-close").addEventListener("click", close);
  panel.querySelector("form").addEventListener("submit", (event) => {
    event.preventDefault();
    go(input.value);
  });
  launcher.addEventListener("click", () => { open(); greet(); });

  // A scanned QR poster goes straight to directions.
  if (new URLSearchParams(location.search).has("from")) launcher.hidden = false;
  else setTimeout(open, 900); // let the college name load first
})();
