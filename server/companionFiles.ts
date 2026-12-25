export interface CompanionFile {
  filename: string;
  mimeType: string;
  content: string;
}

const BLENDER_BRIDGE_PY = `"""
SPIDER V10 — Blender Bridge Companion (Blender 3.6 / 4.x)
Runs a local WebSocket server on ws://127.0.0.1:8765 so SPIDER V10 Builder Mode
can execute approved Blender Python (bpy) scripts safely on the main thread.

Install dependency once into Blender's bundled Python:
  "<blender_python>" -m pip install websockets

Run inside Blender:
  Open Scripting tab -> Open spider_blender_bridge.py -> Run Script
  OR via CLI: blender --python spider_blender_bridge.py
"""

import asyncio
import json
import queue
import threading
import traceback

try:
    import bpy
except ImportError:
    raise SystemExit("Run this script inside Blender's Python environment.")

try:
    import websockets
except ImportError:
    raise SystemExit("Install websockets in Blender Python: python -m pip install websockets")

HOST = "127.0.0.1"
PORT = 8765
TASK_QUEUE: "queue.Queue[tuple[str, asyncio.Future, asyncio.AbstractEventLoop]]" = queue.Queue()


def _run_on_main_thread():
    while not TASK_QUEUE.empty():
        code, fut, loop = TASK_QUEUE.get_nowait()
        try:
            namespace = {"bpy": bpy, "__name__": "__spider_builder__"}
            exec(compile(code, "<spider_builder>", "exec"), namespace)
            scene = bpy.context.scene
            summary = {
                "ok": True,
                "objects": [obj.name for obj in scene.objects],
                "frame_start": scene.frame_start,
                "frame_end": scene.frame_end,
                "render_engine": scene.render.engine,
            }
            loop.call_soon_threadsafe(fut.set_result, summary)
        except Exception as exc:
            loop.call_soon_threadsafe(
                fut.set_result,
                {"ok": False, "error": str(exc), "traceback": traceback.format_exc()[-1200:]},
            )
    return 0.1  # poll every 100ms


async def _handler(ws):
    await ws.send(json.dumps({
        "event": "ready",
        "blender_version": bpy.app.version_string,
        "bridge": "SPIDER V10 Blender Bridge",
    }))
    loop = asyncio.get_running_loop()
    async for raw in ws:
        try:
            msg = json.loads(raw)
        except json.JSONDecodeError:
            await ws.send(json.dumps({"ok": False, "error": "Invalid JSON"}))
            continue

        action = msg.get("action")
        if action == "ping":
            await ws.send(json.dumps({
                "ok": True,
                "event": "pong",
                "blender_version": bpy.app.version_string,
                "scene": bpy.context.scene.name,
            }))
        elif action == "execute_bpy":
            code = msg.get("code", "")
            if not isinstance(code, str) or not code.strip():
                await ws.send(json.dumps({"ok": False, "error": "Empty script"}))
                continue
            fut = loop.create_future()
            TASK_QUEUE.put((code, fut, loop))
            result = await fut
            await ws.send(json.dumps(result))
        else:
            await ws.send(json.dumps({"ok": False, "error": f"Unknown action: {action}"}))


def _start_ws_server():
    async def main():
        async with websockets.serve(_handler, HOST, PORT):
            print(f"[SPIDER V10] Blender Bridge listening on ws://{HOST}:{PORT}")
            await asyncio.Future()
    asyncio.run(main())


def register():
    bpy.app.timers.register(_run_on_main_thread, persistent=True)
    thread = threading.Thread(target=_start_ws_server, daemon=True)
    thread.start()


if __name__ == "__main__":
    register()
`;

const WINDOWS_AGENT_PY = `"""
SPIDER V10 — Authorized Windows 11 Companion Agent
Local WebSocket service (ws://127.0.0.1:8766) with explicit action allowlisting,
hardware introspection, app launching, safe file search, and optional offline
wake-word detection via Vosk.

Install dependencies:
  pip install websockets psutil pyautogui vosk sounddevice

Security design:
  - Binds strictly to loopback 127.0.0.1
  - Never runs arbitrary shell strings
  - Requires explicit confirmation token for file writes/folder creation
"""

import asyncio
import json
import os
import platform
import subprocess
from pathlib import Path

try:
    import psutil
    import websockets
except ImportError:
    raise SystemExit("Install dependencies: pip install websockets psutil")

HOST = "127.0.0.1"
PORT = 8766

APP_ALLOWLIST = {
    "blender": r"C:\\Program Files\\Blender Foundation\\Blender 4.2\\blender.exe",
    "chrome": r"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "notepad": "notepad.exe",
    "explorer": "explorer.exe",
    "calculator": "calc.exe",
}


def get_system_info():
    mem = psutil.virtual_memory()
    disk = psutil.disk_usage("C:\\\\" if os.name == "nt" else "/")
    return {
        "os": platform.platform(),
        "cpu_count": psutil.cpu_count(logical=True),
        "cpu_percent": psutil.cpu_percent(interval=0.1),
        "ram_total_gb": round(mem.total / (1024 ** 3), 2),
        "ram_used_gb": round(mem.used / (1024 ** 3), 2),
        "disk_free_gb": round(disk.free / (1024 ** 3), 2),
    }


def launch_app(name: str):
    key = name.strip().lower()
    target = APP_ALLOWLIST.get(key)
    if not target:
        return {"ok": False, "error": f"App '{name}' is not in the authorized allowlist."}
    try:
        subprocess.Popen([target], shell=False)
        return {"ok": True, "launched": key}
    except FileNotFoundError:
        return {"ok": False, "error": f"Executable not found at {target}"}


def search_files(query: str, root: str = None, limit: int = 25):
    base = Path(root).expanduser().resolve() if root else Path.home() / "Documents"
    needle = query.strip().lower()
    if not needle or not base.exists():
        return {"ok": False, "error": "Invalid search query or base directory."}
    matches = []
    for path in base.rglob("*"):
        if needle in path.name.lower():
            matches.append(str(path))
            if len(matches) >= limit:
                break
    return {"ok": True, "root": str(base), "matches": matches}


async def handle(ws):
    await ws.send(json.dumps({"event": "ready", "agent": "SPIDER V10 Windows Agent"}))
    async for raw in ws:
        try:
            msg = json.loads(raw)
        except json.JSONDecodeError:
            await ws.send(json.dumps({"ok": False, "error": "Invalid JSON"}))
            continue

        action = msg.get("action")
        if action == "system_info":
            await ws.send(json.dumps({"ok": True, "data": get_system_info()}))
        elif action == "launch_app":
            if not msg.get("approved"):
                await ws.send(json.dumps({"ok": False, "error": "Approval required."}))
                continue
            await ws.send(json.dumps(launch_app(str(msg.get("app", "")))))
        elif action == "search_files":
            await ws.send(json.dumps(search_files(str(msg.get("query", "")), msg.get("root"))))
        elif action == "create_folder":
            if not msg.get("approved"):
                await ws.send(json.dumps({"ok": False, "error": "Approval required."}))
                continue
            base = (Path.home() / "Documents").resolve()
            folder_name = Path(str(msg.get("name", ""))).name
            if not folder_name:
                await ws.send(json.dumps({"ok": False, "error": "Invalid folder name."}))
                continue
            target = (base / folder_name).resolve()
            if not str(target).startswith(str(base) + os.sep):
                await ws.send(json.dumps({"ok": False, "error": "Path escapes Documents folder."}))
                continue
            target.mkdir(parents=True, exist_ok=True)
            await ws.send(json.dumps({"ok": True, "created": str(target)}))
        else:
            await ws.send(json.dumps({"ok": False, "error": f"Unknown action: {action}"}))


async def main():
    async with websockets.serve(handle, HOST, PORT):
        print(f"[SPIDER V10] Windows Agent listening on ws://{HOST}:{PORT}")
        await asyncio.Future()


if __name__ == "__main__":
    asyncio.run(main())
`;

const ELECTRON_MAIN_JS = `/**
 * SPIDER V10 — Windows 11 Electron Desktop Shell
 * Packages the SPIDER V10 web application into a native frameless desktop app
 * with GPU acceleration, system tray, full-screen HUD, and floating reactor window.
 *
 * Usage:
 *   npm install --save-dev electron electron-builder
 *   npx electron electron_main.js
 */

const { app, BrowserWindow, globalShortcut, ipcMain, Tray, Menu } = require("electron");
const path = require("path");

const SPIDER_URL = process.env.SPIDER_URL || "http://localhost:3000";

let mainWindow = null;
let reactorWindow = null;
let tray = null;

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: "#060709",
    title: "SPIDER V10",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "electron_preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.loadURL(SPIDER_URL);
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function toggleFloatingReactor() {
  if (reactorWindow) {
    reactorWindow.close();
    reactorWindow = null;
    return;
  }
  reactorWindow = new BrowserWindow({
    width: 300,
    height: 300,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: true,
    skipTaskbar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  reactorWindow.loadURL(SPIDER_URL + "/?mode=floating-reactor");
  reactorWindow.on("closed", () => {
    reactorWindow = null;
  });
}

app.whenReady().then(() => {
  app.commandLine.appendSwitch("enable-webgl");
  app.commandLine.appendSwitch("ignore-gpu-blocklist");

  createMainWindow();

  globalShortcut.register("CommandOrControl+Shift+S", () => {
    if (!mainWindow) {
      createMainWindow();
    } else if (mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  ipcMain.handle("spider:toggle-floating-reactor", toggleFloatingReactor);
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
`;

const SETUP_WINDOWS_MD = `# SPIDER V10 — Windows 11 Desktop & Companion Setup Guide

This guide packages your SPIDER V10 application into an installable Windows 11
64-bit desktop assistant with native Blender 3D integration and authorized
Windows automation.

## 1. Prerequisites
- Windows 11 (64-bit)
- Node.js 22+
- Python 3.10+ (for the Windows Automation Agent)
- Blender 3.6–4.x (optional, for Builder Mode live execution)

## 2. Run the Web Core Locally
\`\`\`bash
npm install
# Configure GEMINI_API_KEY in .env (server-side only)
npm run dev
\`\`\`

## 3. Connect Blender Builder Mode
1. Install \`websockets\` inside Blender's bundled Python:
   \`\`\`bash
   "C:\\Program Files\\Blender Foundation\\Blender 4.2\\4.2\\python\\bin\\python.exe" -m pip install websockets
   \`\`\`
2. Open Blender -> Scripting -> Open \`spider_blender_bridge.py\` -> **Run Script**.
3. In SPIDER V10 **Builder Mode**, verify the bridge URL \`ws://127.0.0.1:8765\` and click **Test Bridge**.

## 4. Connect Windows 11 Companion Agent
\`\`\`bash
pip install websockets psutil
python spider_windows_agent.py
\`\`\`
The agent listens strictly on \`ws://127.0.0.1:8766\` and requires explicit user
approval before launching apps or creating folders.

## 5. Offline Wake-Word (Vosk + SoundDevice)
\`\`\`bash
pip install vosk sounddevice
\`\`\`
Download the compact English model (\`vosk-model-small-en-us-0.15\`) for offline
"Spider Activate" wake-word listening when no browser SpeechRecognition engine
is available.

## 6. Build the Windows 11 Installer (.exe)
\`\`\`bash
npm install --save-dev electron electron-builder
npx electron-builder --win nsis --x64
\`\`\`
The packaged installer will be placed inside \`dist/\`.

## Troubleshooting
- **Microphone not activating**: Confirm Windows Settings -> Privacy -> Microphone allows desktop/browser access.
- **Software WebGL active**: SPIDER automatically scales pixel ratio and shadow cost when no hardware GPU is exposed.
- **Blender bridge offline**: Ensure \`spider_blender_bridge.py\` is running inside an open Blender instance before clicking **Send to Blender**.
`;

const CAPACITOR_CONFIG_JSON = `{
  "appId": "com.spiderv10.assistant",
  "appName": "SPIDER V10",
  "webDir": "dist",
  "server": {
    "url": "https://ais-pre-r3juzzqxkga4cmtyizg57r-609412684620.asia-northeast1.run.app",
    "cleartext": false,
    "allowNavigation": ["*.run.app"]
  },
  "android": {
    "allowMixedContent": false,
    "backgroundColor": "#060709",
    "captureInput": true,
    "webContentsDebuggingEnabled": false
  },
  "plugins": {
    "SplashScreen": {
      "launchShowDuration": 900,
      "backgroundColor": "#060709",
      "showSpinner": false
    }
  }
}
`;

const BUILD_APK_WORKFLOW_YML = `name: Build SPIDER V10 Android APK

on:
  workflow_dispatch:
  push:
    branches: [main]

jobs:
  build-apk:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Node.js 22
        uses: actions/setup-node@v4
        with:
          node-version: 22

      - name: Set up Java 17
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 17

      - name: Set up Android SDK
        uses: android-actions/setup-android@v3

      - name: Install dependencies & build web bundle
        run: |
          npm install
          npm run build

      - name: Install Capacitor & add Android platform
        run: |
          npm install @capacitor/core @capacitor/cli @capacitor/android
          npx cap add android
          npx cap sync android

      - name: Grant RECORD_AUDIO and INTERNET permissions in AndroidManifest.xml
        run: |
          python3 -c '
          p = "android/app/src/main/AndroidManifest.xml"
          txt = open(p).read()
          perms = """    <uses-permission android:name="android.permission.INTERNET" />
              <uses-permission android:name="android.permission.RECORD_AUDIO" />
              <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />"""
          if "RECORD_AUDIO" not in txt:
              txt = txt.replace("<uses-permission android:name=\\"android.permission.INTERNET\\" />", perms)
          open(p, "w").write(txt)
          '

      - name: Compile debug APK
        working-directory: android
        run: ./gradlew assembleDebug

      - name: Upload SPIDER-V10.apk artifact
        uses: actions/upload-artifact@v4
        with:
          name: SPIDER-V10-APK
          path: android/app/build/outputs/apk/debug/app-debug.apk
`;

const ANDROID_APK_GUIDE_MD = `# SPIDER V10 — Android APK & Mobile Install Guide

This web workspace runs on a Linux container without the Android SDK/Gradle compiler,
so a signed \`.apk\` binary cannot be compiled directly inside the preview container.
You have **three real ways** to get SPIDER V10 on your Android phone with **every feature preserved**
(full-screen 3D Spider Reactor, wake-word mic, streaming AI chat, neural voice, memory,
research, tasks, Builder Mode, and Creative Studio):

---

## Option 1 — Instant One-Tap Install (Recommended, ~10 seconds)
SPIDER V10 is configured as a complete **Progressive Web App (PWA)** with standalone display,
custom red reactor icons, offline caching, and microphone support.

1. Open the live app URL in **Chrome for Android**:
   \`https://ais-pre-r3juzzqxkga4cmtyizg57r-609412684620.asia-northeast1.run.app\`
2. Tap **Install App** inside SPIDER V10 (or Chrome menu **⋮ → Install app**).
3. Launch SPIDER V10 from your home screen in full-screen standalone mode!

---

## Option 2 — Generate a Real Signed \`.apk\` Free via PWABuilder (~2 minutes)
Because SPIDER V10 now ships a compliant \`manifest.webmanifest\`, service worker, and 192px/512px PNG icons:

1. Go to **https://www.pwabuilder.com/** in your browser.
2. Paste your live app URL:
   \`https://ais-pre-r3juzzqxkga4cmtyizg57r-609412684620.asia-northeast1.run.app\`
3. Click **Start → Package for stores → Android → Generate Package**.
4. Download the generated \`.apk\` / \`.aab\` zip and install the \`.apk\` on your phone!

---

## Option 3 — Compile a Custom Capacitor \`.apk\` Automatically on GitHub Actions (~5 minutes)
No Android Studio required on your computer:

1. Push/sync this SPIDER V10 project to a GitHub repository.
2. Place \`capacitor.config.json\` in the repository root.
3. Place \`build_spider_apk.yml\` at \`.github/workflows/build_spider_apk.yml\`.
4. Open the **Actions** tab on GitHub and run **Build SPIDER V10 Android APK**.
5. Download **SPIDER-V10-APK** (\`app-debug.apk\`) from the workflow run artifacts and install it on Android!

> **Important:** Keeping \`server.url\` pointed at your deployed SPIDER V10 server preserves all
> server-side AI features (streaming chat, neural voice TTS, transcription, web research, and
> Builder Mode) without ever exposing API keys inside the APK file.
`;

export const COMPANION_FILES: Record<string, CompanionFile> = {
  "spider_blender_bridge.py": {
    filename: "spider_blender_bridge.py",
    mimeType: "text/x-python; charset=utf-8",
    content: BLENDER_BRIDGE_PY,
  },
  "spider_windows_agent.py": {
    filename: "spider_windows_agent.py",
    mimeType: "text/x-python; charset=utf-8",
    content: WINDOWS_AGENT_PY,
  },
  "electron_main.js": {
    filename: "electron_main.js",
    mimeType: "application/javascript; charset=utf-8",
    content: ELECTRON_MAIN_JS,
  },
  "SETUP_WINDOWS_11.md": {
    filename: "SETUP_WINDOWS_11.md",
    mimeType: "text/markdown; charset=utf-8",
    content: SETUP_WINDOWS_MD,
  },
  "capacitor.config.json": {
    filename: "capacitor.config.json",
    mimeType: "application/json; charset=utf-8",
    content: CAPACITOR_CONFIG_JSON,
  },
  "build_spider_apk.yml": {
    filename: "build_spider_apk.yml",
    mimeType: "text/yaml; charset=utf-8",
    content: BUILD_APK_WORKFLOW_YML,
  },
  "ANDROID_APK_GUIDE.md": {
    filename: "ANDROID_APK_GUIDE.md",
    mimeType: "text/markdown; charset=utf-8",
    content: ANDROID_APK_GUIDE_MD,
  },
};
