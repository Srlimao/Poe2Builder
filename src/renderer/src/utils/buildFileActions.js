import { useBuildStore, showAlert, showConfirm, showPob2ImportPrompt, executePob2Import } from '../store/useBuildStore';
import { loadBuildJson, exportBuildJson } from './buildSerializer';
import { parsePob2 } from './pob2Parser';
import { parseMaxroll } from './maxrollParser';

let currentFileHandle = null;

function sanitizeBuildFilename(name) {
  return name ? `${name.toLowerCase().replace(/[^a-z0-9_]/g, '') || 'new_build'}.build` : 'new_build.build';
}

function triggerJsonDownload(content, filename) {
  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(content, null, 4));
  const a = document.createElement('a');
  a.setAttribute("href", dataStr);
  a.setAttribute("download", filename);
  document.body.appendChild(a);
  a.click();
  a.remove();
  useBuildStore.getState().setIsDirty(false);
}

export function clearFileHandle() {
  currentFileHandle = null;
}

export async function handleNewBuild() {
  const { isDirty, resetToNewBuild } = useBuildStore.getState();
  if (isDirty) {
    const confirm = await showConfirm("Unsaved Changes", "You have unsaved changes. Create a new build anyway?");
    if (!confirm) return;
  }
  currentFileHandle = null;
  resetToNewBuild();
}

export async function handleOpenFile() {
  const {
    isDirty,
    setCurrentFilePath,
    setBuildState,
    setSelectedElement,
    setCurrentTreeIndex,
    setCurrentEquipmentSetIndex
  } = useBuildStore.getState();

  if (isDirty) {
    const confirm = await showConfirm("Unsaved Changes", "You have unsaved changes. Open another build anyway?");
    if (!confirm) return;
  }

  const applyLoadedBuild = (parsed, filename, handle = null) => {
    const loaded = loadBuildJson(parsed);
    if (!loaded) {
      throw new Error("File does not contain a valid build object.");
    }
    currentFileHandle = handle;
    setCurrentFilePath(filename);
    setBuildState(loaded);
    setSelectedElement(null);
    setCurrentTreeIndex(0);
    setCurrentEquipmentSetIndex(0);
  };

  if (window.showOpenFilePicker) {
    try {
      const [handle] = await window.showOpenFilePicker({
        id: 'poe2-builds',
        startIn: 'documents',
        types: [{
          description: 'PoE2 Build File',
          accept: { 'application/json': ['.build', '.json'] }
        }]
      });
      const file = await handle.getFile();
      const text = await file.text();
      const parsed = JSON.parse(text);
      applyLoadedBuild(parsed, file.name, handle);
    } catch (err) {
      if (err.name !== 'AbortError') {
        await showAlert("Invalid File", "Invalid JSON file selected or read failed.");
      }
    }
  } else {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.build, .json';
    input.onchange = (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (event) => {
        try {
          const parsed = JSON.parse(event.target.result);
          applyLoadedBuild(parsed, file.name, null);
        } catch (err) {
          await showAlert("Invalid File", "Invalid JSON file selected.");
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }
}

export async function handleSaveFile() {
  const { buildState, currentFilePath, setCurrentFilePath, setIsDirty } = useBuildStore.getState();
  const content = exportBuildJson(buildState);
  const dataStr = JSON.stringify(content, null, 4);

  if (currentFileHandle) {
    try {
      const writable = await currentFileHandle.createWritable();
      await writable.write(dataStr);
      await writable.close();
      setIsDirty(false);
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
      await showAlert("Save Failed", `Failed to save file: ${err.message}`);
      return;
    }
  }

  const filename = currentFilePath || sanitizeBuildFilename(buildState.name);
  if (window.showSaveFilePicker) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: filename,
        id: 'poe2-builds',
        startIn: 'documents',
        types: [{
          description: 'PoE2 Build File',
          accept: { 'application/json': ['.build'] }
        }]
      });
      const writable = await handle.createWritable();
      await writable.write(dataStr);
      await writable.close();
      currentFileHandle = handle;
      setCurrentFilePath(handle.name);
      setIsDirty(false);
    } catch (err) {
      if (err.name !== 'AbortError') {
        await showAlert("Save Failed", `Failed to save file: ${err.message}`);
      }
    }
  } else {
    triggerJsonDownload(content, filename);
  }
}

export async function handleSaveFileAs() {
  const { buildState, setCurrentFilePath, setIsDirty } = useBuildStore.getState();
  const content = exportBuildJson(buildState);
  const filename = sanitizeBuildFilename(buildState.name);

  if (window.showSaveFilePicker) {
    try {
      const dataStr = JSON.stringify(content, null, 4);
      const handle = await window.showSaveFilePicker({
        suggestedName: filename,
        id: 'poe2-builds',
        startIn: 'documents',
        types: [{
          description: 'PoE2 Build File',
          accept: { 'application/json': ['.build'] }
        }]
      });
      const writable = await handle.createWritable();
      await writable.write(dataStr);
      await writable.close();
      currentFileHandle = handle;
      setCurrentFilePath(handle.name);
      setIsDirty(false);
    } catch (err) {
      if (err.name !== 'AbortError') {
        await showAlert("Save Failed", `Failed to save file: ${err.message}`);
      }
    }
  } else {
    triggerJsonDownload(content, filename);
  }
}

export function normalizePob2Url(url) {
  let fetchUrl = url.trim();
  try {
    const urlObj = new URL(fetchUrl);
    if ((urlObj.hostname === 'pobb.in' || urlObj.hostname === 'www.pobb.in' || urlObj.hostname === 'poe2db.tw') && !fetchUrl.endsWith('/raw')) {
      fetchUrl = fetchUrl.replace(/\/+$/, '') + '/raw';
    } else if (urlObj.hostname === 'pastebin.com' && !fetchUrl.includes('/raw/')) {
      fetchUrl = fetchUrl.replace('pastebin.com/', 'pastebin.com/raw/');
    } else if (urlObj.hostname === 'poe.ninja' && !fetchUrl.includes('/raw/')) {
      if (fetchUrl.includes('/poe2/pob/')) {
        fetchUrl = fetchUrl.replace('/poe2/pob/', '/pob/raw/');
      } else if (fetchUrl.includes('/pob/')) {
        fetchUrl = fetchUrl.replace('/pob/', '/pob/raw/');
      }
    } else if (urlObj.hostname === 'maxroll.gg' || urlObj.hostname === 'www.maxroll.gg') {
      const m = urlObj.pathname.match(/\/poe2\/planner\/([a-zA-Z0-9_-]+)/);
      if (m) {
        fetchUrl = `https://planners.maxroll.gg/profiles/load/poe2/${m[1]}`;
      }
    }
  } catch (e) {
    // Let proxy/fetch report invalid URL error
  }
  return fetchUrl;
}

export async function parseImportedBuild(rawPayload) {
  const trimmed = String(rawPayload || '').trim();
  if (trimmed.startsWith('{')) {
    return parseMaxroll(trimmed);
  }
  return parsePob2(trimmed);
}

export async function handleImportPob2() {
  const inputs = await showPob2ImportPrompt();
  if (!inputs) return;

  let { code, url } = inputs;
  code = (code || "").trim();
  url = (url || "").trim();

  if (!code && !url) return;

  if (url) {
    try {
      const fetchUrl = normalizePob2Url(url);
      const response = await fetch(`/api/pob2/fetch?url=${encodeURIComponent(fetchUrl)}`);
      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        throw new Error(errText || `HTTP error ${response.status}`);
      }
      code = await response.text();
    } catch (e) {
      await showAlert("Error", "Could not fetch build from URL: " + e.message);
      return;
    }
  }

  try {
    const result = await parseImportedBuild(code);
    await executePob2Import(result);
  } catch (err) {
    await showAlert("Error", "Failed to parse or import: " + err.message);
  }
}
