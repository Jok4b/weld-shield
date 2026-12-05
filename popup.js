const defaults = { enabled: true, sensitivity: 70, darkness: 85 };
const enabled = document.getElementById("enabled");
const sensitivity = document.getElementById("sensitivity");
const darkness = document.getElementById("darkness");

chrome.storage.sync.get(defaults, (s) => {
  enabled.checked = s.enabled;
  sensitivity.value = s.sensitivity;
  darkness.value = s.darkness;
});

enabled.addEventListener("change", () => chrome.storage.sync.set({ enabled: enabled.checked }));
sensitivity.addEventListener("input", () => chrome.storage.sync.set({ sensitivity: Number(sensitivity.value) }));
darkness.addEventListener("input", () => chrome.storage.sync.set({ darkness: Number(darkness.value) }));
