/* Breeze 语音工坊 - front-end controller (no build step) */

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const PRESETS = {
  design: [
    "一位二十多岁的女性，声音温柔清澈，语速舒缓，带着一点笑意。",
    "三四十岁的男性，声音低沉浑厚，共鸣饱满，语气沉稳。",
    "中年男性纪录片旁白，声音克制，节奏从容，吐字清晰。",
    "年轻女性在深夜讲睡前故事，声音轻柔贴近，语速偏慢。",
    "新闻主播，标准普通话，语速中等偏快，语气客观。",
    "十几岁的少年，声音清亮，语气活泼，带一点跳脱。",
    "广告配音，声音明亮有活力，节奏利落，重音明确。",
    "年长的男性，声音沙哑有岁月感，语速偏慢，气息略弱。",
    "中性声线，干净利落，像科技产品介绍片。",
    "有点疲惫的成年女性，声音低而松弛，像刚下夜班。",
  ],
  clone: [
    "保持原来的音色，语速放慢一点，尾音更轻。",
    "压低声音，像在耳边轻声说话。",
    "语气兴奋，语速加快，音量略微提高。",
    "情绪低落，停顿变多，尾音下沉。",
    "冷静克制，像在陈述事实，不要多余起伏。",
    "更温暖一些，像在安慰朋友。",
  ],
  direction: [
    "前半段平静叙述，最后一句转为克制的愤怒。",
    "像在讲一个不能被人听见的秘密，气息放轻。",
    "播报语气，重音落在时间和数字上。",
    "带笑意开头，说到一半收住，变得认真。",
    "疲惫、缓慢，每句话之间留出明显的停顿。",
    "语速偏快，情绪上扬，像在推销一个好消息。",
  ],
};

const SAMPLES = [
  "海边的风从窗缝里挤进来，带着一点咸味。她把杯子放下，说：你终于来了。",
  "很多年以后，他仍然记得那个下午。阳光穿过百叶窗，在地板上切出一道一道的亮痕。",
  "全新一代智能耳机，续航三十小时。戴上它，世界只剩下你的声音。",
  "The harbour lights came on one by one as the evening tide began to turn.",
  "The city was quiet that night, except for the rain and the sound of her footsteps.",
];

const EVENTS = {
  zh: ["[笑]", "[叹气]", "[咳嗽]", "[清嗓子]", "[吸气]", "[低语]", "[哽咽]"],
  en: ["(laugh)", "(sigh)", "(cough)", "(clears throat)", "(inhale)", "(whisper)"],
};

const MIC_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" stroke="currentColor" stroke-width="1.7" fill="none"/><path d="M6 11a6 6 0 0 0 12 0M12 17v4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" fill="none"/></svg>';

const PREVIEW_PLAY_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6.5v11l9-5.5z" fill="currentColor"/></svg>';
const PREVIEW_PAUSE_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5h3v13H8zM14 5.5h3v13h-3z" fill="currentColor"/></svg>';

const MODE_HINTS = {
  design: "不用参考音频，用一句话描述你想要的声音。",
  clone: "上传一段干净人声和它的逐字文稿，复刻音色。",
  direction: "先克隆音色，再用提示词指挥语气、情绪和节奏。",
};

const PROMPT_MODE_LABELS = {
  all: "通用",
  design: "设计",
  clone: "克隆",
  direction: "导演",
};

const state = {
  config: null,
  status: null,
  mode: "design",
  voices: [],
  voiceFilter: "",
  voiceEditing: null,
  voiceSelected: new Set(),
  voicePreview: null,
  prompts: [],
  promptFilter: "all",
  promptQuery: "",
  promptEditing: null,
  promptSelected: new Set(),
  history: [],
  historySelected: new Set(),
  refFile: null,
  refUrl: null,
  voiceId: "",
  generating: false,
  controller: null,
  sampleRate: 24000,
  pcmParts: [],
  pcmBytes: 0,
  requestId: null,
  streamDuration: 0,
  streamStarted: 0,
  live: null,
  audioEl: null,
  audioUrl: null,
  audioMeta: null,
  peaks: [],
  progress: 0,
  presetOffset: 0,
  cfgTouched: false,
  recorder: null,
  recStream: null,
  recChunks: [],
  recTimer: null,
  recSeconds: 0,
};

const els = {};

function cacheElements() {
  const ids = [
    "engineChip", "statusDot", "engineChipText", "settingsBtn", "engineNotice",
    "engineNoticeText", "engineNoticeAction", "text", "charCount", "sampleBtn",
    "eventChips", "modeTabs", "modeHint", "instruction", "presetChips", "shuffleBtn",
    "referencePanel", "refHint", "dropzone", "dropTitle", "dropSub", "recordBtn",
    "refFileInput", "refActions", "refPreview", "clearRefBtn", "refText",
    "voiceSelect", "voiceLibraryBtn", "saveVoiceBtn", "estimateText", "langText",
    "stopBtn", "generateBtn", "takeLabel", "wave", "waveHint", "playBtn",
    "timecode", "timeSub", "downloadWav", "downloadMp3", "liveStatus", "panelTabs",
    "paramsPane", "historyPane", "cfg", "cfgValue", "seed", "seedRandomBtn",
    "autoplay", "advanced", "temperature", "temperatureValue", "topk",
    "topkValue", "splitChars", "splitValue", "historyList", "refreshHistoryBtn",
    "historySelectAll", "historySelectedCount", "exportHistoryBtn",
    "deleteHistoryBtn", "settingsDialog", "metaGrid", "engineLogs", "logCount",
    "setupNote", "setupNoteText", "refreshStatusBtn", "voiceDialog", "voiceForm",
    "voiceName", "voiceTranscript", "voiceDialogHint", "confirmSaveVoice",
    "voiceLibraryDialog", "voiceSearch", "voiceCount", "voiceSelectAll",
    "voiceSelectedCount", "deleteVoicesBtn", "voiceList", "voiceEditDialog",
    "voiceEditForm", "voiceEditTitle", "voiceEditName", "voiceEditTranscript",
    "voiceEditInstruction", "confirmVoiceEdit", "toastStack", "savePromptBtn",
    "promptLibraryBtn", "promptLibraryDialog", "promptSearch", "promptModeFilter",
    "newPromptBtn", "promptList", "promptCount", "promptSelectAll",
    "promptSelectedCount", "deletePromptsBtn", "promptDialog", "promptForm",
    "promptDialogTitle", "promptName", "promptContent", "promptMode", "confirmPrompt",
  ];
  for (const id of ids) els[id] = document.getElementById(id);
}

/* ------------------------------------------------------------------ helpers */
function fetchJSON(url, options) {
  return fetch(url, options).then(async (response) => {
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.error || payload.detail || `请求失败（${response.status}）`);
    }
    return payload;
  });
}

function toast(message, kind = "") {
  const node = document.createElement("div");
  node.className = `toast ${kind}`;
  node.textContent = message;
  els.toastStack.appendChild(node);
  setTimeout(() => {
    node.style.opacity = "0";
    node.style.transform = "translateY(6px)";
    setTimeout(() => node.remove(), 250);
  }, kind === "error" ? 5200 : 3200);
}

function formatTime(seconds) {
  const value = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const minutes = Math.floor(value / 60);
  const rest = value - minutes * 60;
  return `${String(minutes).padStart(2, "0")}:${rest.toFixed(1).padStart(4, "0")}`;
}

function formatClock(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  const time = date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
  return sameDay ? time : `${date.getMonth() + 1}/${date.getDate()} ${time}`;
}

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(index > 1 ? 1 : 0)} ${units[index]}`;
}

function isChinese(text) {
  return /[㐀-鿿]/.test(text);
}

function estimateSeconds(text) {
  const cjk = (text.match(/[㐀-鿿]/g) || []).length;
  const words = (text.replace(/[㐀-鿿]/g, " ").match(/[A-Za-z0-9']+/g) || []).length;
  return cjk / 4.2 + words / 2.5;
}

function engineReady() {
  return state.status && state.status.state === "ready";
}

/* --------------------------------------------------------------- status view */
async function refreshStatus() {
  try {
    const status = await fetchJSON("/api/status");
    state.status = status;
    renderStatus();
  } catch (error) {
    state.status = { state: "error", detail: error.message, logs: [] };
    renderStatus();
  }
}

function renderStatus() {
  const status = state.status;
  if (!status) return;
  const modelReady = state.config ? state.config.model.present : true;

  let chipText = "引擎未启动";
  let chipState = status.state;
  if (!modelReady) {
    chipText = "缺少模型";
    chipState = "missing";
  } else if (status.state === "ready") {
    chipText = "引擎就绪";
  } else if (status.state === "starting") {
    chipText = "引擎启动中";
  } else if (status.state === "error") {
    chipText = "引擎异常";
  }

  els.engineChipText.textContent = chipText;
  els.engineChip.dataset.state = chipState;

  const ready = status.state === "ready" && modelReady;
  els.generateBtn.disabled = !ready || state.generating;

  const notice = els.engineNotice;
  if (!ready) {
    notice.hidden = false;
    if (!modelReady) {
      els.engineNoticeText.textContent = "模型文件还没准备好，完成下载后即可生成。";
      els.engineNoticeAction.textContent = "查看设置";
      els.engineNoticeAction.dataset.action = "settings";
    } else if (status.state === "starting") {
      els.engineNoticeText.textContent = status.detail || "正在启动推理引擎…";
      els.engineNoticeAction.textContent = "查看日志";
      els.engineNoticeAction.dataset.action = "settings";
    } else if (status.state === "error") {
      els.engineNoticeText.textContent = status.detail || "推理引擎异常，请查看日志。";
      els.engineNoticeAction.textContent = "查看设置";
      els.engineNoticeAction.dataset.action = "settings";
    } else {
      els.engineNoticeText.textContent = "推理引擎未启动。";
      els.engineNoticeAction.textContent = "启动引擎";
      els.engineNoticeAction.dataset.action = "start";
    }
  } else {
    notice.hidden = true;
  }

  if (!state.generating) {
    els.liveStatus.classList.remove("recording");
    if (status.state === "error") {
      els.liveStatus.classList.add("error");
      els.liveStatus.textContent = status.detail || "引擎异常";
    } else if (status.state === "ready") {
      els.liveStatus.classList.remove("error");
      if (state.audioMeta) {
        els.liveStatus.textContent = "上次生成已完成，可播放或下载。";
      } else {
        els.liveStatus.textContent = "准备就绪";
      }
    } else if (status.state === "starting") {
      els.liveStatus.textContent = "引擎启动中，第一次启动需要一点时间。";
    } else {
      els.liveStatus.textContent = "引擎未启动";
    }
  }

  if (els.settingsDialog.open) renderSettings();
}

/* -------------------------------------------------------------- engine notice */
async function handleNoticeAction() {
  const action = els.engineNoticeAction.dataset.action;
  if (action === "start") {
    els.engineNoticeAction.disabled = true;
    try {
      await fetchJSON("/api/engine/start", { method: "POST" });
      toast("正在启动引擎…");
    } catch (error) {
      toast(error.message, "error");
    } finally {
      els.engineNoticeAction.disabled = false;
      refreshStatus();
    }
  } else {
    openSettings();
  }
}

/* ---------------------------------------------------------------- settings UI */
function openSettings() {
  renderSettings();
  if (!els.settingsDialog.open) els.settingsDialog.showModal();
}

function renderSettings() {
  const status = state.status || {};
  const config = state.config || {};
  const model = config.model || {};
  const stateLabels = { ready: "就绪", starting: "启动中", error: "异常", stopped: "未启动" };
  const rows = [
    ["引擎", `${config.engine_label || status.engine_label || "-"} · ${stateLabels[status.state] || status.state || "-"}`],
    ["状态", status.detail || "-"],
    ["模型", `${model.path || "-"}${model.present ? `（${model.size_gb || 0} GB）` : "（缺失）"}`],
    ["采样率", status.sample_rate ? `${status.sample_rate} Hz` : "-"],
    ["上游服务", config.upstream || status.upstream || "-"],
    ["数据目录", config.data_dir || "-"],
    ["ffmpeg", config.ffmpeg ? "可用" : "未安装（不能导出 MP3 / 转换录音格式）"],
  ];
  els.metaGrid.replaceChildren();
  for (const [key, value] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = key;
    const dd = document.createElement("dd");
    dd.textContent = value;
    els.metaGrid.append(dt, dd);
  }

  const logs = status.logs || [];
  els.engineLogs.textContent = logs.length ? logs.join("\n") : "等待引擎输出…";
  els.logCount.textContent = logs.length ? `${logs.length} 行` : "";
  els.engineLogs.scrollTop = els.engineLogs.scrollHeight;

  const missing = config.model && config.model.present === false;
  els.setupNote.hidden = !missing;
  if (missing) {
    if (config.engine === "pytorch") {
      els.setupNoteText.textContent =
        "PyTorch 引擎需要官方权重（models/breeze-tts-2 下的 config.json、两个 safetensors 和 audio_tokenizer/）以及 .venv-torch 环境，安装步骤见 README 的「PyTorch 官方引擎」一节。";
    } else {
      els.setupNoteText.innerHTML =
        "在项目目录运行下载脚本，然后回到这里重启引擎：<code>python scripts/download.py https://hf-mirror.com/HoppouAI/Breeze-TTS-2.cpp/resolve/main/breeze-tts-2-q8_0.gguf models/breeze-tts-2-q8_0.gguf -j 16</code>";
    }
  }

  const caps = config.capabilities || {};
  $$("[data-engine-action]").forEach((button) => {
    const action = button.dataset.engineAction;
    button.disabled = action === "unload" ? !caps.unload : false;
    if (action === "stop" || action === "restart") button.disabled = !config.managed;
  });
}

async function runEngineAction(action) {
  const buttons = $$("[data-engine-action]");
  buttons.forEach((button) => (button.disabled = true));
  try {
    await fetchJSON(`/api/engine/${action}`, { method: "POST" });
    toast(action === "restart" ? "正在重启引擎…" : "操作已发送");
    await refreshStatus();
  } catch (error) {
    toast(error.message, "error");
  } finally {
    renderSettings();
  }
}

/* ---------------------------------------------------------- presets & chips */
function renderEventChips() {
  const text = els.text.value;
  const set = !text.trim() || isChinese(text) ? EVENTS.zh : EVENTS.en;
  els.eventChips.replaceChildren();
  for (const tag of set) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.textContent = tag;
    chip.addEventListener("click", () => insertAtCursor(els.text, tag, tag.startsWith("(") ? " " : ""));
    els.eventChips.appendChild(chip);
  }
}

function promptsForMode(mode) {
  return state.prompts.filter((prompt) => prompt.mode === "all" || prompt.mode === mode);
}

function presetCandidates() {
  const saved = promptsForMode(state.mode).map((prompt) => ({
    text: prompt.content,
    label: prompt.name || prompt.content,
    saved: true,
  }));
  const seen = new Set(saved.map((item) => item.text));
  const builtin = (PRESETS[state.mode] || [])
    .filter((text) => !seen.has(text))
    .map((text) => ({ text, label: text, saved: false }));
  return [...saved, ...builtin];
}

function renderPresets() {
  const list = presetCandidates();
  const count = Math.min(6, list.length);
  const offset = list.length ? state.presetOffset % list.length : 0;
  els.presetChips.replaceChildren();
  for (let index = 0; index < count; index += 1) {
    const item = list[(offset + index) % list.length];
    const label = item.label || item.text;
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = item.saved ? "chip saved" : "chip";
    chip.textContent = label.length > 18 ? `${label.slice(0, 17)}…` : label;
    chip.title = item.saved ? `${item.label} · ${item.text}` : item.text;
    chip.addEventListener("click", () => togglePhrase(item.text));
    els.presetChips.appendChild(chip);
  }
}

function promptMatchesFilter(prompt) {
  if (
    state.promptFilter !== "all" &&
    prompt.mode !== "all" &&
    prompt.mode !== state.promptFilter
  ) {
    return false;
  }
  const needle = state.promptQuery.trim().toLowerCase();
  if (!needle) return true;
  return `${prompt.name || ""}\n${prompt.content || ""}`.toLowerCase().includes(needle);
}

function updatePromptSelectionUI(items = state.prompts.filter(promptMatchesFilter)) {
  if (!els.promptSelectAll) return;
  const visibleIds = items.map((prompt) => prompt.id);
  const selectedVisible = visibleIds.filter((id) => state.promptSelected.has(id)).length;
  const all = visibleIds.length > 0 && selectedVisible === visibleIds.length;
  els.promptSelectAll.checked = all;
  els.promptSelectAll.indeterminate = selectedVisible > 0 && !all;
  const total = state.promptSelected.size;
  els.promptSelectedCount.textContent = total ? `已选 ${total} 条` : "已选 0 条";
  els.deletePromptsBtn.disabled = total === 0;
}

function renderPromptList() {
  if (!els.promptList) return;
  const items = state.prompts.filter(promptMatchesFilter);
  els.promptList.replaceChildren();
  els.promptCount.textContent = `共 ${items.length} 条`;
  updatePromptSelectionUI(items);

  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "prompt-empty";
    const text = document.createElement("p");
    text.className = "empty";
    text.textContent = state.prompts.length
      ? "没有匹配的提示词，换个关键词或筛选条件试试。"
      : "还没有保存的提示词。把常用的描述存进来，下次一点就能用。";
    const create = document.createElement("button");
    create.type = "button";
    create.className = "ghost small";
    create.textContent = "新建提示词";
    create.addEventListener("click", () => openPromptEditor(null));
    empty.append(text, create);
    els.promptList.appendChild(empty);
    return;
  }

  for (const prompt of items) {
    const article = document.createElement("article");
    article.className = "prompt-item";
    article.classList.toggle("is-selected", state.promptSelected.has(prompt.id));

    const head = document.createElement("div");
    head.className = "prompt-item-head";

    const check = document.createElement("input");
    check.type = "checkbox";
    check.className = "select-box";
    check.checked = state.promptSelected.has(prompt.id);
    check.setAttribute("aria-label", `选择提示词：${prompt.name || "未命名提示词"}`);
    check.addEventListener("change", () => {
      if (check.checked) state.promptSelected.add(prompt.id);
      else state.promptSelected.delete(prompt.id);
      article.classList.toggle("is-selected", check.checked);
      updatePromptSelectionUI();
    });

    const title = document.createElement("div");
    title.className = "prompt-item-title";
    const name = document.createElement("strong");
    name.textContent = prompt.name || "未命名提示词";
    const tag = document.createElement("span");
    tag.className = `prompt-tag mode-${prompt.mode || "all"}`;
    tag.textContent = PROMPT_MODE_LABELS[prompt.mode] || "通用";
    title.append(name, tag);

    const actions = document.createElement("div");
    actions.className = "prompt-item-actions";

    const insert = document.createElement("button");
    insert.type = "button";
    insert.className = "link-btn";
    insert.textContent = "插入";
    insert.addEventListener("click", () => applyPrompt(prompt.content));

    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "link-btn";
    edit.textContent = "编辑";
    edit.addEventListener("click", () => openPromptEditor(prompt));

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "link-btn danger";
    remove.textContent = "删除";
    remove.addEventListener("click", async () => {
      if (!window.confirm(`删除提示词「${prompt.name || "未命名提示词"}」？`)) return;
      try {
        await fetchJSON(`/api/prompts/${prompt.id}`, { method: "DELETE" });
        state.promptSelected.delete(prompt.id);
        await refreshPrompts();
        toast("提示词已删除");
      } catch (error) {
        toast(error.message, "error");
      }
    });

    actions.append(insert, edit, remove);
    head.append(check, title, actions);

    const content = document.createElement("p");
    content.className = "prompt-item-text";
    content.textContent = prompt.content;

    article.append(head, content);
    if (prompt.updated_at) {
      const meta = document.createElement("span");
      meta.className = "prompt-item-meta";
      meta.textContent = `${formatClock(prompt.updated_at)} 更新`;
      article.appendChild(meta);
    }
    els.promptList.appendChild(article);
  }
}

async function deleteSelectedPrompts() {
  const ids = Array.from(state.promptSelected);
  if (!ids.length) return;
  if (!window.confirm(`删除选中的 ${ids.length} 条提示词？此操作无法撤销。`)) return;
  try {
    const result = await fetchJSON("/api/prompts/batch/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    state.promptSelected.clear();
    await refreshPrompts();
    renderPromptList();
    toast(`已删除 ${result.deleted || ids.length} 条提示词`, "success");
  } catch (error) {
    toast(error.message, "error");
  }
}

function setPromptFilter(mode) {
  state.promptFilter = mode;
  $$("#promptModeFilter button").forEach((button) => {
    const active = button.dataset.promptMode === mode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", active ? "true" : "false");
  });
  renderPromptList();
}

function openPromptLibrary() {
  setPromptFilter(state.mode);
  renderPromptList();
  if (!els.promptLibraryDialog.open) els.promptLibraryDialog.showModal();
  refreshPrompts();
}

function openPromptEditor(prompt) {
  state.promptEditing = prompt ? prompt.id : null;
  els.promptDialogTitle.textContent = prompt ? "编辑提示词" : "新建提示词";
  els.promptName.value = prompt ? prompt.name || "" : "";
  els.promptContent.value = prompt ? prompt.content || "" : els.instruction.value.trim();
  els.promptMode.value = prompt ? prompt.mode || "all" : state.mode;
  els.confirmPrompt.disabled = false;
  if (!els.promptDialog.open) els.promptDialog.showModal();
  setTimeout(() => {
    if (!els.promptContent.value) els.promptContent.focus();
    else els.promptName.focus();
  }, 30);
}

async function savePrompt() {
  const content = els.promptContent.value.trim();
  if (!content) {
    toast("先写一句提示词", "error");
    els.promptContent.focus();
    return;
  }
  const payload = {
    name: els.promptName.value.trim(),
    content,
    mode: els.promptMode.value,
  };
  const editing = state.promptEditing;
  els.confirmPrompt.disabled = true;
  try {
    await fetchJSON(editing ? `/api/prompts/${editing}` : "/api/prompts", {
      method: editing ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    await refreshPrompts();
    els.promptDialog.close();
    toast(editing ? "提示词已更新" : "已存入提示词库", "success");
  } catch (error) {
    toast(error.message, "error");
  } finally {
    els.confirmPrompt.disabled = false;
  }
}

async function refreshPrompts() {
  try {
    const data = await fetchJSON("/api/prompts");
    state.prompts = data.items || [];
  } catch {
    return;
  }
  const ids = new Set(state.prompts.map((prompt) => prompt.id));
  state.promptSelected = new Set(
    Array.from(state.promptSelected).filter((id) => ids.has(id))
  );
  renderPresets();
  if (els.promptLibraryDialog.open) renderPromptList();
}

function togglePhrase(phrase) {
  const current = els.instruction.value.trim();
  if (current.includes(phrase)) {
    els.instruction.value = current.replace(phrase, "").replace(/[，,]\s*$/, "").trim();
  } else {
    let separator = "";
    if (current) separator = /[。！？.!?；;，,]$/.test(current) ? "" : "，";
    els.instruction.value = current ? `${current}${separator}${phrase}` : phrase;
  }
  els.instruction.focus();
  state.cfgTouched = true;
}

function applyPrompt(content) {
  if (els.instruction.value.includes(content)) {
    toast("这段提示词已经在描述里了");
  } else {
    togglePhrase(content);
    toast("已写入提示词");
  }
  els.promptLibraryDialog.close();
}

function insertAtCursor(field, text, trailing = "") {
  const start = field.selectionStart ?? field.value.length;
  const end = field.selectionEnd ?? field.value.length;
  const before = field.value.slice(0, start);
  const after = field.value.slice(end);
  field.value = `${before}${text}${trailing}${after}`;
  const position = start + text.length + trailing.length;
  field.selectionStart = position;
  field.selectionEnd = position;
  field.focus();
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

/* ------------------------------------------------------------------- modes */
function setMode(mode) {
  state.mode = mode;
  $$("#modeTabs button").forEach((button) => {
    const active = button.dataset.mode === mode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", active ? "true" : "false");
  });
  els.modeHint.textContent = MODE_HINTS[mode];
  els.referencePanel.hidden = mode === "design";
  if (mode === "design") {
    els.voiceSelect.value = "";
    state.voiceId = "";
  }
  renderPresets();
  if (!state.cfgTouched) {
    els.cfg.value = mode === "clone" ? "1.5" : "3";
    updateCfgLabel();
  }
}

function updateCfgLabel() {
  els.cfgValue.textContent = Number(els.cfg.value).toFixed(1);
}

/* ---------------------------------------------------------------- reference */
function setReferenceFile(file) {
  if (!file) return;
  if (state.refUrl) URL.revokeObjectURL(state.refUrl);
  state.refFile = file;
  state.refUrl = URL.createObjectURL(file);
  state.voiceId = "";
  els.voiceSelect.value = "";
  els.refPreview.src = state.refUrl;
  els.refActions.hidden = false;
  els.dropTitle.textContent = file.name || "已选择参考音频";
  els.dropSub.textContent = `${formatBytes(file.size)} · 请确认右侧文稿与音频一致`;
  els.dropzone.classList.remove("recording");
}

function clearReference() {
  if (state.refUrl) URL.revokeObjectURL(state.refUrl);
  state.refFile = null;
  state.refUrl = null;
  state.voiceId = "";
  if (els.voiceSelect) els.voiceSelect.value = "";
  els.refPreview.removeAttribute("src");
  els.refPreview.load();
  els.refActions.hidden = true;
  els.dropTitle.textContent = "拖入音频，或点击选择";
  els.dropSub.textContent = "支持 WAV / MP3 / M4A / FLAC，也可以直接说一段";
  els.refFileInput.value = "";
}

function selectVoice(voiceId) {
  const voice = state.voices.find((item) => item.id === voiceId);
  if (!voice) {
    state.voiceId = "";
    return;
  }
  clearReference();
  // clearReference resets the selection, so apply the chosen voice after it.
  state.voiceId = voice.id;
  els.voiceSelect.value = voice.id;
  els.refText.value = voice.transcript || "";
  els.refHint.textContent = `使用音色库：${voice.name}`;
  if (voice.instruction) {
    els.instruction.value = voice.instruction;
  }
}

function renderVoices() {
  const current = state.voiceId || els.voiceSelect.value;
  els.voiceSelect.replaceChildren();
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "从音色库选择…";
  els.voiceSelect.appendChild(placeholder);
  for (const voice of state.voices) {
    const option = document.createElement("option");
    option.value = voice.id;
    option.textContent = voice.name;
    els.voiceSelect.appendChild(option);
  }
  if (current && state.voices.some((voice) => voice.id === current)) {
    els.voiceSelect.value = current;
  } else if (current) {
    state.voiceId = "";
    els.voiceSelect.value = "";
  }
}

async function refreshVoices() {
  try {
    const data = await fetchJSON("/api/voices");
    state.voices = data.items || [];
  } catch {
    /* voice library is optional */
  }
  const ids = new Set(state.voices.map((voice) => voice.id));
  state.voiceSelected = new Set(
    Array.from(state.voiceSelected).filter((id) => ids.has(id))
  );
  renderVoices();
  if (els.voiceLibraryDialog.open) renderVoiceList();
}

/* ------------------------------------------------------------- voice library */
function voiceMatchesFilter(voice) {
  const needle = state.voiceFilter.trim().toLowerCase();
  if (!needle) return true;
  return `${voice.name || ""}\n${voice.transcript || ""}\n${voice.instruction || ""}`
    .toLowerCase()
    .includes(needle);
}

function voiceDuration(voice) {
  const value = Number(voice.duration);
  return Number.isFinite(value) && value > 0 ? `${value.toFixed(1)}s` : "";
}

function updateVoiceSelectionUI(items = state.voices.filter(voiceMatchesFilter)) {
  if (!els.voiceSelectAll) return;
  const visibleIds = items.map((voice) => voice.id);
  const selectedVisible = visibleIds.filter((id) => state.voiceSelected.has(id)).length;
  const all = visibleIds.length > 0 && selectedVisible === visibleIds.length;
  els.voiceSelectAll.checked = all;
  els.voiceSelectAll.indeterminate = selectedVisible > 0 && !all;
  const total = state.voiceSelected.size;
  els.voiceSelectedCount.textContent = total ? `已选 ${total} 个` : "已选 0 个";
  els.deleteVoicesBtn.disabled = total === 0;
}

function updateVoicePreviewButtons() {
  if (!els.voiceList) return;
  const preview = state.voicePreview;
  const playingId = preview && preview.el && !preview.el.paused && !preview.el.ended
    ? preview.id
    : "";
  $$("#voiceList [data-voice-preview]").forEach((button) => {
    const active = button.dataset.voicePreview === playingId;
    button.classList.toggle("playing", active);
    button.innerHTML = active ? PREVIEW_PAUSE_ICON : PREVIEW_PLAY_ICON;
    button.setAttribute("aria-label", active ? "暂停试听" : "试听音色");
  });
}

function stopVoicePreview() {
  if (!state.voicePreview) return;
  const audio = state.voicePreview.el;
  state.voicePreview = null;
  if (audio) {
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  }
  updateVoicePreviewButtons();
}

function toggleVoicePreview(voiceId) {
  const current = state.voicePreview;
  if (current && current.id === voiceId) {
    if (current.el.paused) {
      current.el.play().catch((error) => toast(error.message, "error"));
    } else {
      current.el.pause();
    }
    updateVoicePreviewButtons();
    return;
  }
  stopVoicePreview();
  const audio = new Audio(`/api/voices/${voiceId}/audio`);
  audio.preload = "auto";
  audio.addEventListener("play", updateVoicePreviewButtons);
  audio.addEventListener("pause", updateVoicePreviewButtons);
  audio.addEventListener("ended", updateVoicePreviewButtons);
  audio.addEventListener("error", () => {
    toast("试听失败，音色音频可能已丢失", "error");
    if (state.voicePreview?.id === voiceId) {
      state.voicePreview = null;
      updateVoicePreviewButtons();
    }
  });
  state.voicePreview = { id: voiceId, el: audio };
  audio.play().catch((error) => {
    toast(error.message, "error");
    if (state.voicePreview?.id === voiceId) {
      state.voicePreview = null;
      updateVoicePreviewButtons();
    }
  });
  updateVoicePreviewButtons();
}

function useVoice(voice) {
  if (state.mode === "design") setMode("clone");
  selectVoice(voice.id);
  if (els.voiceLibraryDialog.open) els.voiceLibraryDialog.close();
  toast(`已选用「${voice.name}」`, "success");
}

function openVoiceLibrary() {
  state.voiceFilter = "";
  els.voiceSearch.value = "";
  renderVoiceList();
  if (!els.voiceLibraryDialog.open) els.voiceLibraryDialog.showModal();
  refreshVoices();
}

function renderVoiceList() {
  if (!els.voiceList) return;
  const items = state.voices.filter(voiceMatchesFilter);
  els.voiceList.replaceChildren();
  els.voiceCount.textContent = `共 ${items.length} 条`;
  updateVoiceSelectionUI(items);

  if (!items.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = state.voices.length
      ? "没有匹配的音色，换个关键词试试。"
      : "音色库还是空的。在克隆或导演模式下上传参考音频，点「保存当前参考为音色」。";
    els.voiceList.appendChild(empty);
    return;
  }

  for (const voice of items) {
    const article = document.createElement("article");
    article.className = "voice-item";
    article.classList.toggle("is-selected", state.voiceSelected.has(voice.id));

    const check = document.createElement("input");
    check.type = "checkbox";
    check.className = "select-box";
    check.checked = state.voiceSelected.has(voice.id);
    check.setAttribute("aria-label", `选择音色：${voice.name}`);
    check.addEventListener("change", () => {
      if (check.checked) state.voiceSelected.add(voice.id);
      else state.voiceSelected.delete(voice.id);
      article.classList.toggle("is-selected", check.checked);
      updateVoiceSelectionUI();
    });

    const preview = document.createElement("button");
    preview.type = "button";
    preview.className = "preview-btn";
    preview.dataset.voicePreview = voice.id;
    preview.innerHTML = PREVIEW_PLAY_ICON;
    preview.setAttribute("aria-label", "试听音色");
    preview.addEventListener("click", () => toggleVoicePreview(voice.id));

    const main = document.createElement("div");
    main.className = "voice-item-main";

    const head = document.createElement("div");
    head.className = "voice-item-head";
    const title = document.createElement("div");
    title.className = "voice-item-title";
    const name = document.createElement("strong");
    name.textContent = voice.name || "未命名音色";
    title.append(name);
    const duration = voiceDuration(voice);
    if (duration) {
      const tag = document.createElement("span");
      tag.className = "prompt-tag";
      tag.textContent = duration;
      title.appendChild(tag);
    }

    const actions = document.createElement("div");
    actions.className = "voice-item-actions";

    const use = document.createElement("button");
    use.type = "button";
    use.className = "link-btn";
    use.textContent = "使用";
    use.addEventListener("click", () => useVoice(voice));

    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "link-btn";
    edit.textContent = "编辑";
    edit.addEventListener("click", () => openVoiceEditor(voice));

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "link-btn danger";
    remove.textContent = "删除";
    remove.addEventListener("click", async () => {
      if (!window.confirm(`删除音色「${voice.name || "未命名音色"}」？参考音频会一起删除。`)) return;
      try {
        await fetchJSON(`/api/voices/${voice.id}`, { method: "DELETE" });
        state.voiceSelected.delete(voice.id);
        if (state.voicePreview?.id === voice.id) stopVoicePreview();
        if (state.voiceId === voice.id) releaseSelectedVoice();
        await refreshVoices();
        toast("音色已删除");
      } catch (error) {
        toast(error.message, "error");
      }
    });

    actions.append(use, edit, remove);
    head.append(title, actions);

    const transcript = document.createElement("p");
    transcript.className = "voice-item-text";
    transcript.textContent = voice.transcript || "（未填写逐字文稿）";

    main.append(head, transcript);
    if (voice.instruction) {
      const note = document.createElement("p");
      note.className = "voice-item-note";
      note.textContent = `描述：${voice.instruction}`;
      main.appendChild(note);
    }
    const meta = document.createElement("span");
    meta.className = "voice-item-meta";
    meta.textContent = voice.created_at ? `${formatClock(voice.created_at)} 保存` : "";
    main.appendChild(meta);

    article.append(check, preview, main);
    els.voiceList.appendChild(article);
  }
}

async function deleteSelectedVoices() {
  const ids = Array.from(state.voiceSelected);
  if (!ids.length) return;
  if (!window.confirm(`删除选中的 ${ids.length} 个音色？参考音频会一起删除，无法恢复。`)) return;
  try {
    const result = await fetchJSON("/api/voices/batch/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    if (ids.includes(state.voiceId)) releaseSelectedVoice();
    stopVoicePreview();
    state.voiceSelected.clear();
    await refreshVoices();
    toast(`已删除 ${result.deleted || ids.length} 个音色`, "success");
  } catch (error) {
    toast(error.message, "error");
  }
}

function releaseSelectedVoice() {
  state.voiceId = "";
  if (els.voiceSelect) els.voiceSelect.value = "";
  els.refHint.textContent = "10 秒左右、干净、无背景音乐";
}

function openVoiceEditor(voice) {
  state.voiceEditing = voice.id;
  els.voiceEditTitle.textContent = "编辑音色";
  els.voiceEditName.value = voice.name || "";
  els.voiceEditTranscript.value = voice.transcript || "";
  els.voiceEditInstruction.value = voice.instruction || "";
  els.confirmVoiceEdit.disabled = false;
  if (!els.voiceEditDialog.open) els.voiceEditDialog.showModal();
  setTimeout(() => els.voiceEditName.focus(), 30);
}

async function saveVoiceEdit() {
  const id = state.voiceEditing;
  if (!id) return;
  const transcript = els.voiceEditTranscript.value.trim();
  if (!transcript) {
    toast("逐字文稿不能为空", "error");
    els.voiceEditTranscript.focus();
    return;
  }
  els.confirmVoiceEdit.disabled = true;
  try {
    await fetchJSON(`/api/voices/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: els.voiceEditName.value.trim(),
        transcript,
        instruction: els.voiceEditInstruction.value.trim(),
      }),
    });
    await refreshVoices();
    if (state.voiceId === id) {
      const voice = state.voices.find((item) => item.id === id);
      if (voice) {
        els.refText.value = voice.transcript || "";
        els.refHint.textContent = `使用音色库：${voice.name}`;
      }
    }
    els.voiceEditDialog.close();
    toast("音色已更新", "success");
  } catch (error) {
    toast(error.message, "error");
  } finally {
    els.confirmVoiceEdit.disabled = false;
  }
}

/* ----------------------------------------------------------------- recorder */
async function toggleRecording() {
  if (state.recorder && state.recorder.state === "recording") {
    stopRecording();
    return;
  }
  if (!navigator.mediaDevices || !window.MediaRecorder) {
    toast("这个浏览器不支持录音，请直接上传文件", "error");
    return;
  }
  try {
    state.recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    toast(`无法使用麦克风：${error.message}`, "error");
    return;
  }
  const types = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", ""];
  const mimeType = types.find((type) => !type || MediaRecorder.isTypeSupported(type));
  state.recorder = new MediaRecorder(state.recStream, mimeType ? { mimeType } : undefined);
  state.recChunks = [];
  state.recSeconds = 0;
  state.recorder.addEventListener("dataavailable", (event) => {
    if (event.data && event.data.size) state.recChunks.push(event.data);
  });
  state.recorder.addEventListener("stop", () => {
    const blob = new Blob(state.recChunks, { type: state.recorder.mimeType || "audio/webm" });
    const extension = blob.type.includes("ogg") ? "ogg" : "webm";
    const file = new File([blob], `recording.${extension}`, { type: blob.type });
    setReferenceFile(file);
    els.dropTitle.textContent = "录制完成";
    els.dropSub.textContent = `${formatBytes(file.size)} · 记得补上逐字文稿`;
    state.recStream?.getTracks().forEach((track) => track.stop());
    state.recStream = null;
    state.recorder = null;
    els.recordBtn.classList.remove("recording");
    els.recordBtn.innerHTML = MIC_ICON + "录制";
  });
  state.recorder.start(250);
  els.dropzone.classList.add("recording");
  els.recordBtn.textContent = "停止";
  els.dropTitle.textContent = "正在录制 0:00";
  els.dropSub.textContent = "对着麦克风自然说一句话，再点停止";

  clearInterval(state.recTimer);
  state.recTimer = setInterval(() => {
    state.recSeconds += 1;
    els.dropTitle.textContent = `正在录制 ${Math.floor(state.recSeconds / 60)}:${String(state.recSeconds % 60).padStart(2, "0")}`;
    if (state.recSeconds >= 60) stopRecording();
  }, 1000);
}

function stopRecording() {
  clearInterval(state.recTimer);
  if (state.recorder && state.recorder.state !== "inactive") state.recorder.stop();
}

/* -------------------------------------------------------------- wave drawing */
const wave = {
  canvas: null,
  ctx: null,
  dirty: true,
  scheduled: false,

  init(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.resize();
    window.addEventListener("resize", () => this.resize());
    const loop = () => {
      if (this.dirty) this.draw();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  },

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.round(rect.width * ratio));
    this.canvas.height = Math.max(1, Math.round(rect.height * ratio));
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.width = rect.width;
    this.height = rect.height;
    this.invalidate();
  },

  invalidate() {
    this.dirty = true;
  },

  setPeaks(peaks) {
    state.peaks = peaks;
    this.invalidate();
  },

  setProgress(progress) {
    state.progress = Math.max(0, Math.min(1, progress || 0));
    this.invalidate();
  },

  draw() {
    this.dirty = false;
    const ctx = this.ctx;
    if (!ctx) return;
    const width = this.width || 1;
    const height = this.height || 1;
    ctx.clearRect(0, 0, width, height);

    const center = height / 2;
    const padding = 14;
    const peaks = state.peaks;

    if (!peaks.length) {
      ctx.strokeStyle = "rgba(233,228,214,0.12)";
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 6]);
      ctx.beginPath();
      ctx.moveTo(padding, center);
      ctx.lineTo(width - padding, center);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(242,166,90,0.25)";
      for (let index = 0; index < 9; index += 1) {
        const x = padding + ((width - padding * 2) / 8) * index;
        ctx.beginPath();
        ctx.arc(x, center, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
      this.drawTicks(ctx, width, height, padding);
      return;
    }

    const available = width - padding * 2;
    const count = peaks.length;
    const slot = available / count;
    const barWidth = Math.max(1.5, slot * 0.56);

    for (let index = 0; index < count; index += 1) {
      const peak = peaks[index];
      const amplitude = Math.max(2, peak * height * 0.72);
      const x = padding + slot * index + (slot - barWidth) / 2;
      const alpha = 0.24 + peak * 0.68;
      ctx.fillStyle = `rgba(242,166,90,${alpha.toFixed(3)})`;
      const radius = barWidth / 2;
      const y = center - amplitude / 2;
      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, amplitude, radius);
      ctx.fill();
    }

    if (state.progress > 0) {
      const x = padding + available * state.progress;
      ctx.strokeStyle = "rgba(247,192,137,0.9)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, 10);
      ctx.lineTo(x, height - 10);
      ctx.stroke();
      ctx.fillStyle = "#f7c089";
      ctx.beginPath();
      ctx.arc(x, center, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    this.drawTicks(ctx, width, height, padding);
  },

  drawTicks(ctx, width, height, padding) {
    ctx.strokeStyle = "rgba(233,228,214,0.09)";
    ctx.lineWidth = 1;
    for (let index = 0; index <= 8; index += 1) {
      const x = padding + ((width - padding * 2) / 8) * index;
      ctx.beginPath();
      ctx.moveTo(x, height - 14);
      ctx.lineTo(x, height - 9);
      ctx.stroke();
    }
  },
};

function computePeaksFromPcm(bytes, sampleRate, bars = 220) {
  const samples = bytes.byteLength / 2;
  if (!samples) return [];
  const step = Math.max(1, Math.floor(samples / bars));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const peaks = [];
  let max = 1;
  for (let index = 0; index + step <= samples; index += step) {
    let peak = 0;
    for (let offset = 0; offset < step; offset += 8) {
      const value = Math.abs(view.getInt16((index + offset) * 2, true)) / 32768;
      if (value > peak) peak = value;
    }
    peaks.push(peak);
    if (peak > max) max = peak;
  }
  return peaks.map((peak) => Math.min(1, peak / max));
}

function pushLivePeaks(int16, sampleRate) {
  const windowSize = Math.max(1, Math.round(sampleRate / 30));
  const peaks = state.peaks;
  for (let index = 0; index < int16.length; index += windowSize) {
    const end = Math.min(int16.length, index + windowSize);
    let peak = 0;
    for (let cursor = index; cursor < end; cursor += 1) {
      const value = Math.abs(int16[cursor]) / 32768;
      if (value > peak) peak = value;
    }
    peaks.push(Math.min(1, Math.pow(peak, 0.75) * 1.15));
  }
  if (peaks.length > 260) peaks.splice(0, peaks.length - 260);
  wave.invalidate();
}

/* ------------------------------------------------------------- live playback */
class LivePlayer {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    this.context = new (window.AudioContext || window.webkitAudioContext)();
    this.gain = this.context.createGain();
    this.gain.gain.value = 0.92;
    this.gain.connect(this.context.destination);
    this.nextTime = 0;
    this.sources = [];
    this.stopped = false;
  }

  async resume() {
    if (this.context.state === "suspended") {
      try { await this.context.resume(); } catch { /* user gesture required */ }
    }
  }

  enqueue(int16) {
    if (this.stopped || !int16.length) return;
    const floats = new Float32Array(int16.length);
    for (let index = 0; index < int16.length; index += 1) {
      floats[index] = int16[index] / 32768;
    }
    const buffer = this.context.createBuffer(1, floats.length, this.sampleRate);
    buffer.copyToChannel(floats, 0);
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.gain);
    const startAt = Math.max(this.context.currentTime + 0.09, this.nextTime);
    source.start(startAt);
    this.nextTime = startAt + buffer.duration;
    this.sources.push(source);
    source.onended = () => {
      this.sources = this.sources.filter((item) => item !== source);
    };
  }

  stop() {
    this.stopped = true;
    for (const source of this.sources) {
      try { source.stop(); } catch { /* already ended */ }
    }
    this.sources = [];
    try { this.context.close(); } catch { /* already closed */ }
  }
}

/* ------------------------------------------------------------------ playback */
function stopAudio() {
  if (state.audioEl) {
    state.audioEl.pause();
  }
}

async function setAudioBlob(blob, meta) {
  stopAudio();
  if (state.audioUrl) URL.revokeObjectURL(state.audioUrl);
  state.audioUrl = URL.createObjectURL(blob);
  const audio = new Audio(state.audioUrl);
  audio.preload = "auto";
  state.audioEl = audio;
  state.audioMeta = meta || null;
  audio.addEventListener("play", () => updatePlayIcon(true));
  audio.addEventListener("pause", () => updatePlayIcon(false));
  audio.addEventListener("ended", () => {
    updatePlayIcon(false);
    wave.setProgress(0);
  });
  audio.addEventListener("timeupdate", () => {
    els.timecode.textContent = formatTime(audio.currentTime);
    if (audio.duration) wave.setProgress(audio.currentTime / audio.duration);
  });
  audio.addEventListener("loadedmetadata", () => {
    if (Number.isFinite(audio.duration)) {
      els.timeSub.textContent = `${state.sampleRate / 1000} kHz · ${formatTime(audio.duration)}`;
    }
  });
  els.playBtn.disabled = false;
  updatePlayIcon(false);
}

function updatePlayIcon(playing) {
  const play = $(".icon-play", els.playBtn);
  const pause = $(".icon-pause", els.playBtn);
  if (!play || !pause) return;
  play.hidden = playing;
  pause.hidden = !playing;
  els.playBtn.setAttribute("aria-label", playing ? "暂停" : "播放");
}

async function playTake(item) {
  try {
    const response = await fetch(`/api/history/${item.id}/wav`);
    if (!response.ok) throw new Error("音频文件不存在");
    const raw = await response.arrayBuffer();
    const blob = new Blob([raw], { type: "audio/wav" });
    await setAudioBlob(blob, item);
    state.sampleRate = item.sample_rate || 24000;
    const duration = Number(item.duration) || state.audioEl.duration || 0;
    els.takeLabel.textContent = `${duration.toFixed(1)} 秒 · ${formatClock(item.created_at)}`;
    els.timeSub.textContent = `${state.sampleRate / 1000} kHz · ${formatTime(duration)}`;
    els.timecode.textContent = "00:00.0";
    wave.setPeaks(await peaksFromWav(raw, 220));
    wave.setProgress(0);
    await state.audioEl.play();
  } catch (error) {
    toast(error.message, "error");
  }
}

async function peaksFromWav(arrayBuffer, bars) {
  const Context = window.AudioContext || window.webkitAudioContext;
  const context = new Context();
  try {
    const decoded = await context.decodeAudioData(arrayBuffer.slice(0));
    const channel = decoded.getChannelData(0);
    const step = Math.max(1, Math.floor(channel.length / bars));
    const peaks = [];
    let max = 1;
    for (let index = 0; index < channel.length; index += step) {
      let peak = 0;
      const end = Math.min(channel.length, index + step);
      for (let cursor = index; cursor < end; cursor += 4) {
        const value = Math.abs(channel[cursor]);
        if (value > peak) peak = value;
      }
      peaks.push(peak);
      if (peak > max) max = peak;
    }
    return peaks.map((peak) => Math.min(1, peak / max));
  } catch {
    return [];
  } finally {
    context.close().catch(() => {});
  }
}

/* ------------------------------------------------------------------- history */
async function refreshHistory() {
  try {
    const data = await fetchJSON("/api/history?limit=60");
    state.history = data.items || [];
  } catch (error) {
    toast(error.message, "error");
    return;
  }
  const ids = new Set(state.history.map((item) => item.id));
  state.historySelected = new Set(
    Array.from(state.historySelected).filter((id) => ids.has(id))
  );
  renderHistory();
}

function updateHistorySelectionUI() {
  if (!els.historySelectAll) return;
  const ids = state.history.map((item) => item.id);
  const selected = ids.filter((id) => state.historySelected.has(id)).length;
  const all = ids.length > 0 && selected === ids.length;
  els.historySelectAll.checked = all;
  els.historySelectAll.indeterminate = selected > 0 && !all;
  els.historySelectedCount.textContent = selected ? `已选 ${selected} 条` : "";
  els.historySelectedCount.hidden = selected === 0;
  els.deleteHistoryBtn.disabled = selected === 0;
  els.exportHistoryBtn.disabled = selected === 0;
}

function renderHistory() {
  const list = els.historyList;
  list.replaceChildren();
  updateHistorySelectionUI();
  if (!state.history.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "还没有生成记录。写好台词后点「生成语音」。";
    list.appendChild(empty);
    return;
  }
  for (const item of state.history) {
    const article = document.createElement("article");
    article.className = "history-item";
    article.classList.toggle("is-selected", state.historySelected.has(item.id));

    const check = document.createElement("input");
    check.type = "checkbox";
    check.className = "select-box";
    check.checked = state.historySelected.has(item.id);
    check.setAttribute("aria-label", "选择这条记录");
    check.addEventListener("change", () => {
      if (check.checked) state.historySelected.add(item.id);
      else state.historySelected.delete(item.id);
      article.classList.toggle("is-selected", check.checked);
      updateHistorySelectionUI();
    });

    const main = document.createElement("div");
    main.className = "history-main";

    const text = document.createElement("p");
    text.className = "history-text";
    text.textContent = item.text;
    text.title = item.text;

    const meta = document.createElement("div");
    meta.className = "history-meta";
    const info = document.createElement("span");
    const parts = [`${Number(item.duration || 0).toFixed(1)}s`, formatClock(item.created_at)];
    if (item.voice_name) parts.push(item.voice_name);
    if (item.aborted) parts.push("中断");
    info.textContent = parts.join(" · ");
    const actions = document.createElement("div");
    actions.className = "history-actions";

    const play = document.createElement("button");
    play.type = "button";
    play.textContent = "播放";
    play.addEventListener("click", () => playTake(item));

    const download = document.createElement("a");
    download.className = "link-btn";
    download.textContent = "WAV";
    download.href = `/api/history/${item.id}/wav`;
    download.download = `breeze-${item.id}.wav`;
    download.style.color = "inherit";
    download.style.fontSize = "11px";

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "delete";
    remove.textContent = "删除";
    remove.addEventListener("click", async () => {
      if (!window.confirm("删除这条录音？")) return;
      try {
        await fetchJSON(`/api/history/${item.id}`, { method: "DELETE" });
        state.historySelected.delete(item.id);
        await refreshHistory();
        toast("已删除");
      } catch (error) {
        toast(error.message, "error");
      }
    });

    actions.append(play, download, remove);
    meta.append(info, actions);
    main.append(text, meta);
    article.append(check, main);
    list.appendChild(article);
  }
}

async function deleteSelectedHistory() {
  const ids = Array.from(state.historySelected);
  if (!ids.length) return;
  if (!window.confirm(`删除选中的 ${ids.length} 条记录？音频文件会一起删除，无法恢复。`)) return;
  try {
    const result = await fetchJSON("/api/history/batch/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    state.historySelected.clear();
    await refreshHistory();
    toast(`已删除 ${result.deleted || ids.length} 条记录`, "success");
  } catch (error) {
    toast(error.message, "error");
  }
}

async function exportSelectedHistory() {
  const ids = Array.from(state.historySelected);
  if (!ids.length) return;
  els.exportHistoryBtn.disabled = true;
  try {
    const response = await fetch("/api/history/batch/wav", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || payload.detail || `导出失败（${response.status}）`);
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "breeze-history.zip";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(`已导出 ${ids.length} 条音频`, "success");
  } catch (error) {
    toast(error.message, "error");
  } finally {
    updateHistorySelectionUI();
  }
}

/* ------------------------------------------------------------------ generate */
function resetTakeUI() {
  if (state.live) {
    state.live.stop();
    state.live = null;
  }
  state.pcmParts = [];
  state.pcmBytes = 0;
  state.requestId = null;
  state.streamDuration = 0;
  state.peaks = [];
  state.progress = 0;
  wave.setPeaks([]);
  wave.setProgress(0);
  els.waveHint.hidden = false;
  els.timecode.textContent = "00:00.0";
  els.downloadWav.classList.add("disabled");
  els.downloadMp3.classList.add("disabled");
  els.downloadWav.removeAttribute("href");
  els.downloadMp3.removeAttribute("href");
  els.playBtn.disabled = true;
  els.takeLabel.textContent = "本次录音";
  els.liveStatus.classList.remove("error");
  if (state.audioEl) {
    stopAudio();
    state.audioEl = null;
  }
  if (state.audioUrl) {
    URL.revokeObjectURL(state.audioUrl);
    state.audioUrl = null;
  }
  state.audioMeta = null;
}

function setBusy(busy) {
  state.generating = busy;
  els.stopBtn.hidden = !busy;
  els.generateBtn.disabled = busy || !engineReady();
  els.generateBtn.querySelector("span").textContent = busy ? "生成中…" : "生成语音";
  els.liveStatus.classList.toggle("recording", busy);
  if (busy) {
    els.liveStatus.textContent = "正在生成 · 0.0 秒音频";
    els.takeLabel.textContent = "正在生成";
  }
}

function collectPcm(chunk, carry) {
  const merged = new Uint8Array(carry.length + chunk.length);
  merged.set(carry);
  merged.set(chunk, carry.length);
  const even = merged.length & ~1;
  if (even) {
    const copy = merged.slice(0, even);
    state.pcmParts.push(copy);
    state.pcmBytes += even;
    const view = new Int16Array(copy.buffer, copy.byteOffset, even / 2);
    state.live?.enqueue(view);
    pushLivePeaks(view, state.sampleRate);
    state.streamDuration += view.length / state.sampleRate;
  }
  return merged.slice(even);
}

async function generate() {
  if (state.generating) return;
  const text = els.text.value.trim();
  if (!text) {
    toast("先写一句台词", "error");
    els.text.focus();
    return;
  }
  if (!engineReady()) {
    toast("推理引擎还没就绪", "error");
    return;
  }
  if (state.mode !== "design" && !state.voiceId && !state.refFile) {
    toast("请上传参考音频，或从音色库选择一个音色", "error");
    return;
  }
  if (state.mode !== "design" && !state.voiceId && !els.refText.value.trim()) {
    toast("请填写参考音频的逐字文稿", "error");
    els.refText.focus();
    return;
  }
  if (state.mode === "direction" && !els.instruction.value.trim()) {
    toast("导演模式需要一句情绪或节奏指令", "error");
    els.instruction.focus();
    return;
  }

  const form = new FormData();
  form.append("text", text);
  form.append("instruction", els.instruction.value.trim());
  form.append("cfg_scale", els.cfg.value);
  form.append("seed", els.seed.value || "42");
  form.append("mode", state.mode);
  form.append("temperature", els.temperature.value);
  form.append("top_k", els.topk.value);
  form.append("split_chars", els.splitChars.value);
  if (state.voiceId) form.append("voice_id", state.voiceId);
  if (state.refFile) {
    form.append("ref_audio", state.refFile);
    form.append("ref_text", els.refText.value.trim());
  }

  resetTakeUI();
  setBusy(true);
  state.streamStarted = performance.now();
  state.controller = new AbortController();

  // Create the audio context inside the click gesture; browsers suspend
  // contexts created after an await.
  if (els.autoplay.checked) {
    try {
      state.live = new LivePlayer(state.sampleRate);
      await state.live.resume();
    } catch {
      state.live = null;
    }
  }

  try {
    const response = await fetch("/api/speech", {
      method: "POST",
      body: form,
      signal: state.controller.signal,
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || payload.detail || `生成失败（${response.status}）`);
    }
    state.requestId = response.headers.get("X-Request-Id");
    state.sampleRate = Number(response.headers.get("X-Sample-Rate")) || 24000;
    els.timeSub.textContent = `${state.sampleRate / 1000} kHz · 单声道 · 生成中`;

    const reader = response.body.getReader();
    let carry = new Uint8Array(0);
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value || !value.length) continue;
      carry = collectPcm(value, carry);
      els.waveHint.hidden = true;
      els.timecode.textContent = formatTime(state.streamDuration);
      els.liveStatus.textContent = `正在生成 · ${state.streamDuration.toFixed(1)} 秒音频`;
      wave.setProgress(1);
    }
    if (carry.length) {
      // Trailing odd byte; ignore it.
    }
    finishTake();
  } catch (error) {
    if (error.name === "AbortError") {
      els.liveStatus.classList.remove("error");
      els.liveStatus.textContent = "已停止生成";
      toast("已停止");
      refreshHistory();
    } else {
      els.liveStatus.classList.add("error");
      els.liveStatus.textContent = error.message;
      toast(error.message, "error");
    }
    state.live?.stop();
    state.live = null;
  } finally {
    setBusy(false);
    state.controller = null;
    els.stopBtn.hidden = true;
  }
}

async function finishTake() {
  const bytes = mergePcm();
  if (!bytes.byteLength) {
    throw new Error("没有收到音频数据");
  }
  const blob = encodeWav(bytes, state.sampleRate);
  const elapsed = (performance.now() - state.streamStarted) / 1000;
  const duration = bytes.byteLength / 2 / state.sampleRate;

  wave.setPeaks(computePeaksFromPcm(bytes, state.sampleRate, 220));
  wave.setProgress(0);
  els.timecode.textContent = formatTime(duration);
  els.timeSub.textContent = `${state.sampleRate / 1000} kHz · ${formatTime(duration)}`;
  els.takeLabel.textContent = `${duration.toFixed(1)} 秒 · 用时 ${elapsed.toFixed(1)} 秒`;
  els.liveStatus.classList.remove("recording", "error");
  els.liveStatus.textContent = `生成完成 · ${duration.toFixed(1)} 秒音频，用时 ${elapsed.toFixed(1)} 秒`;

  await setAudioBlob(blob, { duration });
  if (state.requestId) {
    enableDownload(els.downloadWav, `/api/history/${state.requestId}/wav`, `breeze-${state.requestId}.wav`);
    if (state.config?.ffmpeg) {
      enableDownload(els.downloadMp3, `/api/history/${state.requestId}/mp3`, `breeze-${state.requestId}.mp3`);
    }
  } else {
    const localUrl = URL.createObjectURL(blob);
    const link = els.downloadWav;
    link.href = localUrl;
    link.download = "breeze.wav";
    link.classList.remove("disabled");
  }

  // The live stream may still be playing; let it finish, but stop it if the
  // user presses play (which replays from the beginning).
  state.liveFinishedAt = performance.now();
  refreshHistory();
  setTimeout(refreshHistory, 700);
  setTimeout(refreshHistory, 2000);
}

function enableDownload(link, href, filename) {
  link.href = href;
  link.download = filename;
  link.classList.remove("disabled");
}

function mergePcm() {
  const merged = new Uint8Array(state.pcmBytes);
  let offset = 0;
  for (const part of state.pcmParts) {
    merged.set(part, offset);
    offset += part.length;
  }
  return merged;
}

function encodeWav(pcmBytes, sampleRate) {
  const buffer = new ArrayBuffer(44 + pcmBytes.byteLength);
  const view = new DataView(buffer);
  const writeString = (offset, value) => {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(offset + index, value.charCodeAt(index));
    }
  };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + pcmBytes.byteLength, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, pcmBytes.byteLength, true);
  new Uint8Array(buffer, 44).set(pcmBytes);
  return new Blob([buffer], { type: "audio/wav" });
}

function stopGeneration() {
  if (!state.generating) return;
  state.controller?.abort();
  state.live?.stop();
  state.live = null;
}

/* -------------------------------------------------------------------- events */
function bindEvents() {
  els.text.addEventListener("input", () => {
    els.charCount.textContent = `${els.text.value.length} 字`;
    const seconds = estimateSeconds(els.text.value);
    els.estimateText.textContent = seconds ? `约 ${Math.max(1, Math.round(seconds))} 秒` : "约 0 秒";
    els.langText.textContent = els.text.value.trim()
      ? isChinese(els.text.value)
        ? "中文"
        : "英文"
      : "自动识别语言";
    renderEventChips();
  });

  els.sampleBtn.addEventListener("click", () => {
    const sample = SAMPLES[Math.floor(Math.random() * SAMPLES.length)];
    els.text.value = sample;
    els.text.dispatchEvent(new Event("input", { bubbles: true }));
    els.text.focus();
  });

  els.modeTabs.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-mode]");
    if (button) setMode(button.dataset.mode);
  });

  els.shuffleBtn.addEventListener("click", () => {
    const list = presetCandidates();
    state.presetOffset = (state.presetOffset + 3) % Math.max(1, list.length);
    renderPresets();
  });

  els.savePromptBtn.addEventListener("click", () => {
    if (!els.instruction.value.trim()) {
      toast("先写一句声音描述", "error");
      els.instruction.focus();
      return;
    }
    openPromptEditor(null);
  });
  els.promptLibraryBtn.addEventListener("click", openPromptLibrary);
  els.newPromptBtn.addEventListener("click", () => openPromptEditor(null));
  $$("[data-close-prompt-library]").forEach((button) => {
    button.addEventListener("click", () => els.promptLibraryDialog.close());
  });
  $$("[data-close-prompt-dialog]").forEach((button) => {
    button.addEventListener("click", () => els.promptDialog.close());
  });
  els.promptModeFilter.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-prompt-mode]");
    if (button) setPromptFilter(button.dataset.promptMode);
  });
  els.promptSearch.addEventListener("input", () => {
    state.promptQuery = els.promptSearch.value;
    renderPromptList();
  });
  els.promptSelectAll.addEventListener("change", () => {
    const items = state.prompts.filter(promptMatchesFilter);
    for (const prompt of items) {
      if (els.promptSelectAll.checked) state.promptSelected.add(prompt.id);
      else state.promptSelected.delete(prompt.id);
    }
    renderPromptList();
  });
  els.deletePromptsBtn.addEventListener("click", deleteSelectedPrompts);
  els.promptForm.addEventListener("submit", (event) => {
    event.preventDefault();
    savePrompt();
  });

  els.cfg.addEventListener("input", () => {
    state.cfgTouched = true;
    updateCfgLabel();
  });
  els.temperature.addEventListener("input", () => {
    const value = Number(els.temperature.value);
    els.temperatureValue.textContent = value ? value.toFixed(2) : "默认";
  });
  els.topk.addEventListener("input", () => {
    const value = Number(els.topk.value);
    els.topkValue.textContent = value ? String(value) : "默认";
  });
  els.splitChars.addEventListener("input", () => {
    const value = Number(els.splitChars.value);
    els.splitValue.textContent = value < 0 ? "默认" : value === 0 ? "整段" : `${value} 字`;
  });

  els.seedRandomBtn.addEventListener("click", () => {
    els.seed.value = String(Math.floor(Math.random() * 100000));
  });

  els.generateBtn.addEventListener("click", generate);
  els.stopBtn.addEventListener("click", stopGeneration);

  els.playBtn.addEventListener("click", async () => {
    if (!state.audioEl) return;
    if (state.live) {
      state.live.stop();
      state.live = null;
    }
    if (state.audioEl.paused) {
      try { await state.audioEl.play(); } catch (error) { toast(error.message, "error"); }
    } else {
      state.audioEl.pause();
    }
  });

  els.engineNoticeAction.addEventListener("click", handleNoticeAction);
  els.settingsBtn.addEventListener("click", openSettings);
  els.engineChip.addEventListener("click", openSettings);
  els.refreshStatusBtn.addEventListener("click", refreshStatus);
  $$("[data-engine-action]").forEach((button) => {
    button.addEventListener("click", () => runEngineAction(button.dataset.engineAction));
  });

  els.panelTabs.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-pane]");
    if (!button) return;
    $$("#panelTabs button").forEach((item) => {
      const active = item === button;
      item.classList.toggle("active", active);
      item.setAttribute("aria-selected", active ? "true" : "false");
    });
    els.paramsPane.hidden = button.dataset.pane !== "params";
    els.historyPane.hidden = button.dataset.pane !== "history";
  });

  els.refreshHistoryBtn.addEventListener("click", refreshHistory);
  els.historySelectAll.addEventListener("change", () => {
    for (const item of state.history) {
      if (els.historySelectAll.checked) state.historySelected.add(item.id);
      else state.historySelected.delete(item.id);
    }
    renderHistory();
  });
  els.deleteHistoryBtn.addEventListener("click", deleteSelectedHistory);
  els.exportHistoryBtn.addEventListener("click", exportSelectedHistory);

  els.dropzone.addEventListener("click", (event) => {
    if (event.target.closest("#recordBtn")) return;
    if (state.refFile) return;
    els.refFileInput.click();
  });
  els.dropzone.addEventListener("keydown", (event) => {
    if ((event.key === "Enter" || event.key === " ") && !state.refFile) {
      event.preventDefault();
      els.refFileInput.click();
    }
  });
  els.refFileInput.addEventListener("change", () => {
    const file = els.refFileInput.files?.[0];
    if (file) setReferenceFile(file);
  });
  ["dragenter", "dragover"].forEach((name) => {
    els.dropzone.addEventListener(name, (event) => {
      event.preventDefault();
      els.dropzone.classList.add("dragover");
    });
  });
  ["dragleave", "drop"].forEach((name) => {
    els.dropzone.addEventListener(name, (event) => {
      event.preventDefault();
      els.dropzone.classList.remove("dragover");
    });
  });
  els.dropzone.addEventListener("drop", (event) => {
    const file = event.dataTransfer?.files?.[0];
    if (file) {
      setReferenceFile(file);
      els.dropSub.textContent = `${formatBytes(file.size)} · 请确认下方文稿与音频一致`;
    }
  });

  els.clearRefBtn.addEventListener("click", () => {
    clearReference();
    els.refHint.textContent = "10 秒左右、干净、无背景音乐";
  });
  els.recordBtn.addEventListener("click", toggleRecording);

  els.voiceSelect.addEventListener("change", () => {
    if (els.voiceSelect.value) selectVoice(els.voiceSelect.value);
    else {
      state.voiceId = "";
      els.refHint.textContent = "10 秒左右、干净、无背景音乐";
    }
  });

  els.voiceLibraryBtn.addEventListener("click", openVoiceLibrary);
  $$("[data-close-voice-library]").forEach((button) => {
    button.addEventListener("click", () => els.voiceLibraryDialog.close());
  });
  els.voiceLibraryDialog.addEventListener("close", stopVoicePreview);
  els.voiceSearch.addEventListener("input", () => {
    state.voiceFilter = els.voiceSearch.value;
    renderVoiceList();
  });
  els.voiceSelectAll.addEventListener("change", () => {
    const items = state.voices.filter(voiceMatchesFilter);
    for (const voice of items) {
      if (els.voiceSelectAll.checked) state.voiceSelected.add(voice.id);
      else state.voiceSelected.delete(voice.id);
    }
    renderVoiceList();
  });
  els.deleteVoicesBtn.addEventListener("click", deleteSelectedVoices);
  $$("[data-close-voice-edit]").forEach((button) => {
    button.addEventListener("click", () => els.voiceEditDialog.close());
  });
  els.voiceEditForm.addEventListener("submit", (event) => {
    event.preventDefault();
    saveVoiceEdit();
  });

  $$("[data-close-voice-dialog]").forEach((button) => {
    button.addEventListener("click", () => els.voiceDialog.close());
  });

  els.saveVoiceBtn.addEventListener("click", () => {
    if (!state.refFile) {
      toast("先上传或录制一段参考音频", "error");
      return;
    }
    if (!els.refText.value.trim()) {
      toast("先填写逐字文稿", "error");
      return;
    }
    els.voiceName.value = "";
    els.voiceTranscript.value = els.refText.value.trim();
    els.voiceDialog.showModal();
    setTimeout(() => els.voiceName.focus(), 30);
  });

  els.voiceForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!state.refFile) return;
    const form = new FormData();
    form.append("name", els.voiceName.value.trim() || "未命名音色");
    form.append("transcript", els.voiceTranscript.value.trim());
    form.append("instruction", els.instruction.value.trim());
    form.append("audio", state.refFile);
    els.confirmSaveVoice.disabled = true;
    try {
      const voice = await fetchJSON("/api/voices", { method: "POST", body: form });
      await refreshVoices();
      els.voiceSelect.value = voice.id;
      state.voiceId = voice.id;
      toast("已保存到音色库", "success");
      els.voiceDialog.close();
    } catch (error) {
      toast(error.message, "error");
    } finally {
      els.confirmSaveVoice.disabled = false;
    }
  });

  els.settingsDialog.addEventListener("close", refreshStatus);

  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      if (state.generating) return;
      generate();
    }
    if (event.key === "Escape" && state.generating) stopGeneration();
  });
}

/* ---------------------------------------------------------------------- init */
async function loadConfig() {
  try {
    state.config = await fetchJSON("/api/config");
    const caps = state.config.capabilities || {};
    const tempParam = els.temperature.closest(".param");
    if (tempParam) tempParam.hidden = !caps.temperature;
    const topkParam = els.topk.closest(".param");
    if (topkParam) topkParam.hidden = !caps.top_k;
    const splitParam = els.splitChars.closest(".param");
    if (splitParam) splitParam.hidden = !caps.split_chars;
    els.advanced.hidden = !(caps.temperature || caps.top_k || caps.split_chars);
    els.downloadMp3.hidden = !state.config.ffmpeg;
  } catch (error) {
    toast(error.message, "error");
  }
}

async function init() {
  cacheElements();
  if (new URLSearchParams(window.location.search).has("nofx")) {
    document.body.classList.add("nofx");
  }
  wave.init(els.wave);
  bindEvents();
  renderEventChips();
  renderPresets();
  setMode("design");
  els.charCount.textContent = "0 字";
  els.temperatureValue.textContent = "默认";
  els.topkValue.textContent = "默认";
  els.splitValue.textContent = "默认";
  if (!els.liveStatus.textContent) els.liveStatus.textContent = "准备就绪";

  await loadConfig();
  await Promise.all([refreshStatus(), refreshHistory(), refreshVoices(), refreshPrompts()]);

  setInterval(() => {
    if (!document.hidden) refreshStatus();
  }, 4000);

  setInterval(() => {
    if (!state.generating) return;
    els.timecode.textContent = formatTime(state.streamDuration);
  }, 120);
}

init();
