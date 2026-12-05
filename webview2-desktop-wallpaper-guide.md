# Windows WebView2 嵌入桌面底層完整實作指南

本文件為一份**完全獨立的技術實作指南**，詳細說明如何在 Windows 10 與 Windows 11（含 24H2 及以上版本）中，將 **Microsoft Edge WebView2** 視窗嵌入到「**桌面圖示正下方、系統原生桌布之上**」，並涵蓋所有實戰必備的桌面操作、顯示控制、防覆蓋守衛、跨進程讀取圖示、自動暫停、異常自癒與退出還原邏輯。

---

## 1. 整體架構與 Windows 桌面視窗層級

要讓動態畫面成為桌布且不遮住桌面圖示，核心原理是建立一個**無邊框、不進工作列、不搶奪焦點**的原生視窗承載 WebView2，再透過 Win32 API 將其設為 Windows 桌面管理器的**子視窗（`WS_CHILD`）**。

Windows 10／Windows 11 23H2 與 **Windows 11 24H2 起**的桌面視窗結構有根本差異，宿主必須同時偵測並相容兩種結構：

```mermaid
flowchart TD
    subgraph Classic["經典結構（Win10 / Win11 23H2 及之前）"]
        C1["頂層 WorkerW A"] --> C2["SHELLDLL_DefView (圖示層)"]
        C2 --> C3["SysListView32 (桌面圖示列表)"]
        C4["頂層 WorkerW B (緊跟在 A 後面)"] --> C5["WebView2 宿主視窗 (WS_CHILD)"]
    end

    subgraph Raised["抬高的桌面（Windows 11 24H2+）"]
        R1["Progman (桌面管理器)"] --> R2["1. SHELLDLL_DefView (圖示層)"]
        R2 --> R3["SysListView32 (桌面圖示列表)"]
        R1 --> R4["2. WebView2 宿主視窗 (WS_CHILD + WS_EX_LAYERED)"]
        R1 --> R5["3. WorkerW (系統桌布層，推至最底)"]
    end
```

### 宿主與網頁的完整生命週期流程

```mermaid
sequenceDiagram
    participant Host as 桌面宿主 (WallpaperForm)
    participant Win as Windows Explorer (Progman / WorkerW)
    participant Web as WebView2 (HTML / WebGL 頁面)

    Host->>Host: 宣告 PerMonitorV2 DPI 感知與單實例 Mutex
    Host->>Win: FindWindow("Progman") 並偵測是否為 24H2+ 結構
    Host->>Win: SendMessageTimeout(0x052C, 0xD, 1) 觸發桌布層
    Host->>Win: 設定 WS_EX_LAYERED / WS_CHILD + SetParent + SetWindowPos
    Host->>Win: 註冊 SetWinEventHook 守住 Z-Order
    Host->>Web: EnsureCoreWebView2Async + 虛擬網域映射 (app.local)
    Host->>Web: Navigate("https://app.local/theme.html?wallpaper=1")
    Web-->>Host: postMessage("ready")
    Host->>Web: 推送初始設定、實體像素圖示座標、暫停狀態
    loop 定時輪詢 (400ms / 500ms)
        Host->>Win: EnsureZOrder() + 跨進程讀取 SysListView32 圖示
        Host->>Win: 檢查前景視窗是否最大化/全螢幕 (過濾 Cloaked 視窗)
        Host->>Web: 僅在有變更時推送 icons / pause JSON 訊息
    end
    Note over Host,Win: 退出時：UnhookWinEvent → SetParent(0) → RedrawWindow 恢復原桌布
```

---

## 2. 前置環境與 Manifest 設定（關鍵避坑）

在撰寫任何嵌入程式碼前，必須先準備好依賴套件、應用程式清單（`app.manifest`）與 DPI 感知設定。缺少任一項，在 Windows 11 24H2+ 或高分屏上都會出現**畫面完全畫不出來**或**座標嚴重偏移**的問題。

### 2.1 執行環境與 WebView2 依賴

- **系統**：Windows 10 / Windows 11（64 位元）
- **執行期**：系統需安裝 Microsoft Edge WebView2 Runtime（Win11 預設內建）
- **程式庫**（來自 NuGet 套件 `Microsoft.Web.WebView2`）：
  - `Microsoft.Web.WebView2.Core.dll`
  - `Microsoft.Web.WebView2.WinForms.dll`（若使用 WPF 則為對應的 WPF 套件）
  - `WebView2Loader.dll`（對應 `x64` 的原生載入器，須與 `.exe` 置於同目錄）

### 2.2 應用程式清單（`app.manifest`）

嵌入編譯後的執行檔（例如 `csc.exe /win32manifest:app.manifest` 或 `.csproj` 的 `<ApplicationManifest>`）：

1. **必須宣告支援 Windows 8–11（`supportedOS`）**：Windows 只有在程式清單明確宣告相容於 Windows 8 以上時，才允許子視窗同時使用 `WS_CHILD` 與 `WS_EX_LAYERED`（Win11 24H2+ 掛載到 `Progman` 必須依賴分層子視窗）。
2. **宣告 `PerMonitorV2` DPI 感知**：確保螢幕尺寸、視窗位置與桌面圖示矩形全部統一採用**實體像素（Physical Pixels）**。

```xml
<?xml version="1.0" encoding="utf-8" standalone="yes"?>
<assembly manifestVersion="1.0" xmlns="urn:schemas-microsoft-com:asm.v1">
  <assemblyIdentity version="1.0.0.0" name="DesktopWallpaperHost.app"/>
  <!-- 宣告支援 Windows 7–11：分層子視窗（WS_EX_LAYERED + WS_CHILD）必須有此宣告才會生效 -->
  <compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1">
    <application>
      <!-- Windows 10 / 11 -->
      <supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/>
      <!-- Windows 8.1 -->
      <supportedOS Id="{1f676c76-80e1-4239-95bb-83d0f6d0da78}"/>
      <!-- Windows 8 -->
      <supportedOS Id="{4a2f28e3-53b9-4441-ba9c-d69d4a4a6e38}"/>
      <!-- Windows 7 -->
      <supportedOS Id="{35138b9a-5d96-4fbd-8e2d-a2440225f93a}"/>
    </application>
  </compatibility>
  <application xmlns="urn:schemas-microsoft-com:asm.v3">
    <windowsSettings>
      <dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2</dpiAwareness>
    </windowsSettings>
  </application>
</assembly>
```

### 2.3 程式入口強制設定 DPI 感知

在 `Main()` 建立任何視窗之前呼叫（若舊版系統不支援 `SetProcessDpiAwarenessContext` 則回退至 `SetProcessDPIAware`）：

```csharp
// -4 = DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2
if (!Native.SetProcessDpiAwarenessContext(new IntPtr(-4)))
    Native.SetProcessDPIAware();
```

---

## 3. 建立無焦點宿主視窗與整合 WebView2

### 3.1 視窗屬性與 WebView2 控制項初始化

建立桌布視窗（`WallpaperForm : Form`）時需注意四件事：
1. 無邊框（`FormBorderStyle.None`）、不顯示於工作列（`ShowInTaskbar = false`）。
2. 覆寫 **`ShowWithoutActivation => true`**，防止視窗建立或重建時搶走使用者的前景焦點。
3. 指定獨立且可寫入的 **`UserDataFolder`**（例如 `%LOCALAPPDATA%\YourApp\WebView2`），避免安裝在唯讀目錄（如 `Program Files`）時 WebView2 初始化失敗。
4. 設定合適的 `BackColor` 與 `web.DefaultBackgroundColor`，減少頁面載入前的白屏閃爍。

```csharp
class WallpaperForm : Form
{
    readonly WebView2 web;
    readonly string pageDir;
    string page;
    bool shuttingDown;

    // 關鍵：顯示視窗時絕不搶占前景焦點
    protected override bool ShowWithoutActivation { get { return true; } }

    public WallpaperForm(string pageDir, string page, string userDataDir)
    {
        this.pageDir = pageDir;
        this.page = page;

        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        StartPosition = FormStartPosition.Manual;
        BackColor = Color.FromArgb(26, 163, 196);
        Text = "WallpaperHostWindow";

        web = new WebView2();
        web.Dock = DockStyle.Fill;
        web.DefaultBackgroundColor = BackColor;
        web.CreationProperties = new CoreWebView2CreationProperties();
        web.CreationProperties.UserDataFolder = Path.Combine(userDataDir, "WebView2");
        Controls.Add(web);
    }
}
```

### 3.2 掛載順序、虛擬網域映射與雙向通訊

在 `OnShown` 事件中，**必須先完成 `AttachToDesktop()` 嵌入桌面，再非同步初始化 WebView2**：

```csharp
protected override async void OnShown(EventArgs e)
{
    base.OnShown(e);
    try
    {
        if (!AttachToDesktop())
        {
            Close();
            return;
        }

        await web.EnsureCoreWebView2Async(null);
        if (shuttingDown || IsDisposed) return;

        var core = web.CoreWebView2;

        // 將本機資料夾映射成 HTTPS 虛擬主機：支援 ES Module、Fetch、WebGL 貼圖，徹底避開 file:// CORS 限制
        core.SetVirtualHostNameToFolderMapping(
            "app.local",
            pageDir,
            CoreWebView2HostResourceAccessKind.Allow
        );

        // 停用不應出現在桌布上的瀏覽器預設 UI
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.IsZoomControlEnabled = false;

        // 接收前端網頁訊息（握手 ready 後再推送初始設定、圖示座標與暫停狀態）
        core.WebMessageReceived += (s, a) =>
        {
            string msg = null;
            try { msg = a.TryGetWebMessageAsString(); } catch { }
            if (msg == "ready")
            {
                Post(GetInitialSettingsJson());
                lastIcons = "";
                lastPause = -1;
                PollIcons();
                PollForeground();
            }
        };

        core.Navigate("https://app.local/" + page + "?wallpaper=1");
        iconTimer.Start();
        fgTimer.Start();
    }
    catch (Exception ex)
    {
        if (shuttingDown || IsDisposed) return; // 啟動途中被系統銷毀：交由外層重試
        // 記錄錯誤日誌並處理失敗
    }
}
```

### 3.3 前端網頁端接線邏輯

前端頁面透過 `window.chrome.webview` 與宿主雙向溝通，並將宿主送來的**實體像素**除以 `window.devicePixelRatio` 還原為 CSS 像素：

```javascript
(function initWallpaperBridge() {
  const host = window.chrome && window.chrome.webview;
  if (!host) return;

  host.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.t === 'pause') {
      paused = !!m.v;
    } else if (m.t === 'settings') {
      applySettings(m.v || {});
    } else if (m.t === 'icons') {
      const dpr = window.devicePixelRatio || 1; // 物理像素 → CSS 像素
      const icons = m.vis
        ? m.r.map(([l, t, r, b]) => ({
            x: l / dpr,
            y: t / dpr,
            w: (r - l) / dpr,
            h: (b - t) / dpr,
          }))
        : [];
      onIconsUpdated(icons);
    }
  });

  // 頁面初始化並註冊好監聽器後，主動通知宿主開始下發資料
  host.postMessage('ready');
})();
```

---

## 4. 尋找並觸發建立桌面桌布層

### 4.1 觸發檔案總管生成 `WorkerW`

系統剛開機或尚未套用動態桌布時，Explorer 可能還沒建立桌布專用的 `WorkerW` 層。透過對 `Progman` 發送未公開訊息 **`0x052C`** 可要求系統建立：

```csharp
// 請檔案總管生成桌布層（只發一次 wParam=0xD, lParam=1；切勿接著發 0xD, 0，那會把剛生成的 WorkerW 刪掉）
static void RequestWorkerW(IntPtr progman, Func<bool> ready)
{
    IntPtr res;
    Native.SendMessageTimeout(progman, 0x052C, new IntPtr(0xD), new IntPtr(1), 0, 1000, out res);

    // 系統生成 WorkerW 可能是非同步的，最多輪詢等待 2 秒
    for (int i = 0; i < 20 && !ready(); i++)
        Thread.Sleep(100);
}
```

### 4.2 偵測兩種桌面結構

1. 先以 `FindWindow("Progman", null)` 找到 `progman`。
2. 再以 `FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null)` 判斷圖示層是否直接是 `Progman` 的子視窗：
   - **有找到 `defView`（`raised == true`）→ Windows 11 24H2+「抬高的桌面」**：
     - `Progman` 底下同時掛著 `SHELLDLL_DefView`（圖示層）與系統桌布層 `WorkerW`。
     - 若直接把視窗掛進 `WorkerW`，當使用者啟用桌布幻燈片或 Windows 聚焦換圖時，`WorkerW` 會被系統銷毀重建，導致宿主視窗一起消失。
     - **最佳做法**：直接掛為 **`Progman` 的分層子視窗（`WS_EX_LAYERED` + `WS_CHILD`）**，緊跟在 `SHELLDLL_DefView` 正下方、系統 `WorkerW` 之上。
   - **沒找到 `defView`（`raised == false`）→ Win10 / Win11 23H2 經典結構**：
     - `SHELLDLL_DefView` 位於某個頂層 `WorkerW` 內，而它後面緊跟著負責畫桌布的頂層 `WorkerW`。
     - 用 `EnumWindows` 找出內含 `SHELLDLL_DefView` 的頂層視窗 `host`，再以 `FindWindowEx(IntPtr.Zero, host, "WorkerW", null)` 取得緊跟在後的 `WorkerW` 作為父視窗。

```csharp
static IntPtr FindClassicWorker()
{
    IntPtr host = IntPtr.Zero;
    Native.EnumWindows((h, l) =>
    {
        if (Native.FindWindowEx(h, IntPtr.Zero, "SHELLDLL_DefView", null) != IntPtr.Zero)
        {
            host = h;
            return false; // 找到包含圖示層的視窗即停止
        }
        return true;
    }, IntPtr.Zero);

    return host != IntPtr.Zero
        ? Native.FindWindowEx(IntPtr.Zero, host, "WorkerW", null)
        : IntPtr.Zero;
}
```

---

## 5. 嵌入、視窗樣式與座標／層級對齊（完整 `AttachToDesktop`）

確認桌面結構後，須依序完成以下動作：

1. **分層子視窗（僅 24H2+ `raised` 模式必須）**：
   - `Progman` 本身沒有可供普通子視窗直接繪製的合成表面，必須加上 `WS_EX_LAYERED` 並呼叫 `SetLayeredWindowAttributes(Handle, 0, 255, LWA_ALPHA)`（完全不透明），畫面才能顯示。
2. **轉換為子視窗並掛入父視窗**：
   - 移除 `WS_POPUP | WS_CAPTION | WS_THICKFRAME`，加上 `WS_CHILD | WS_VISIBLE`。
   - 呼叫 `SetParent(Handle, parentHwnd)`。
3. **座標轉換與 Z-Order 對齊**：
   - 多螢幕環境下父視窗左上角未必是 `(0, 0)`，必須以 `ScreenToClient(parentHwnd, ref pt)` 把主螢幕實體座標轉為父視窗客戶區座標。
   - 呼叫 `SetWindowPos` 定位至 `insertAfter`（24H2+ 為 `defView` 正下方；經典結構為 `IntPtr.Zero`），並帶入 `SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_FRAMECHANGED`。
4. **註冊 `SetWinEventHook`**：
   - 針對 24H2+ 監聽 Explorer 重排視窗事件，即時修正 Z-Order。

### 完整實作程式碼

```csharp
Rectangle screen;
IntPtr parentHwnd, insertAfter, zAnchor;
bool raised;
IntPtr winEventHook;
Native.WinEventDelegate winEventProc; // 必須存為類別欄位，防止被 GC 回收！

bool AttachToDesktop()
{
    screen = Screen.PrimaryScreen.Bounds; // PerMonitorV2 下為物理像素
    IntPtr progman = Native.FindWindow("Progman", null);
    if (progman == IntPtr.Zero) return false;

    IntPtr defView = Native.FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);
    raised = (defView != IntPtr.Zero);

    if (raised)
    {
        // Win11 24H2+：確保系統 WorkerW 已建立
        if (Native.FindWindowEx(progman, IntPtr.Zero, "WorkerW", null) == IntPtr.Zero)
            RequestWorkerW(progman, () => Native.FindWindowEx(progman, IntPtr.Zero, "WorkerW", null) != IntPtr.Zero);

        parentHwnd = progman;
        insertAfter = defView;
        zAnchor = defView;

        // Progman 沒有可供普通子視窗繪製的表面 → 必須設為分層子視窗（需搭配 app.manifest 的 Win8+ supportedOS）
        int ex = Native.GetWindowLong(Handle, Native.GWL_EXSTYLE);
        Native.SetWindowLong(Handle, Native.GWL_EXSTYLE, ex | Native.WS_EX_LAYERED);
        Native.SetLayeredWindowAttributes(Handle, 0, 255, Native.LWA_ALPHA);
    }
    else
    {
        // Win10 / Win11 23H2 經典結構：掛入頂層桌布 WorkerW
        IntPtr worker = FindClassicWorker();
        if (worker == IntPtr.Zero)
        {
            RequestWorkerW(progman, () => FindClassicWorker() != IntPtr.Zero);
            worker = FindClassicWorker();
        }
        if (worker == IntPtr.Zero) return false;

        parentHwnd = worker;
        insertAfter = IntPtr.Zero;
        zAnchor = IntPtr.Zero;
    }

    // 1. 改為子視窗樣式並建立父子關係
    int style = Native.GetWindowLong(Handle, Native.GWL_STYLE);
    style = (style & ~(Native.WS_POPUP | Native.WS_CAPTION | Native.WS_THICKFRAME))
          | Native.WS_CHILD
          | Native.WS_VISIBLE;
    Native.SetWindowLong(Handle, Native.GWL_STYLE, style);
    Native.SetParent(Handle, parentHwnd);

    // 2. 螢幕實體座標 → 父視窗客戶區座標，並套用尺寸與 Z-Order（不搶焦點）
    var pt = new Native.POINT { X = screen.X, Y = screen.Y };
    Native.ScreenToClient(parentHwnd, ref pt);
    Native.SetWindowPos(
        Handle,
        insertAfter,
        pt.X, pt.Y,
        screen.Width, screen.Height,
        Native.SWP_NOACTIVATE | Native.SWP_SHOWWINDOW | Native.SWP_FRAMECHANGED
    );
    EnsureZOrder();

    // 3. Win11 24H2+：監聽 Explorer 視窗建立/重排事件，防止系統換桌布把我們蓋掉
    if (raised)
    {
        uint pid;
        Native.GetWindowThreadProcessId(progman, out pid);
        winEventProc = (hook, ev, hwnd, idObject, idChild, thread, time) =>
        {
            if (idObject == 0 && !shuttingDown && IsHandleCreated)
                EnsureZOrder();
        };
        winEventHook = Native.SetWinEventHook(
            0x8000, // EVENT_OBJECT_CREATE
            0x8004, // EVENT_OBJECT_REORDER
            IntPtr.Zero,
            winEventProc,
            pid,
            0,
            0       // WINEVENT_OUTOFCONTEXT
        );
    }

    return true;
}
```

---

## 6. 防止層級被蓋掉與異常自癒機制

桌面環境會隨使用者操作或系統背景任務動態變化，需具備三層防護：

### 6.1 守住 Z-Order 順序（`EnsureZOrder`）

當 Windows 11 24H2+ 切換桌布（幻燈片、Windows 聚焦）或系統重新排版時，Explorer 會將新的系統 `WorkerW` 移至上層蓋住動態桌布。透過 `SetWinEventHook` 即時觸發，並搭配 400ms 輪詢兜底呼叫 `EnsureZOrder()`：

```csharp
void EnsureZOrder()
{
    if (!raised || zAnchor == IntPtr.Zero || !Native.IsWindow(zAnchor)) return;

    // 1. 檢查 zAnchor（SHELLDLL_DefView）的「下一個視窗 (GW_HWNDNEXT = 2)」是否仍為自己
    if (Native.GetWindow(zAnchor, 2) != Handle)
    {
        Native.SetWindowPos(
            Handle, zAnchor, 0, 0, 0, 0,
            Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOACTIVATE
        );
    }

    // 2. 將 Progman 下所有系統 WorkerW 推到最底層 (HWND_BOTTOM = 1)
    for (IntPtr w = Native.FindWindowEx(parentHwnd, IntPtr.Zero, "WorkerW", null);
         w != IntPtr.Zero;
         w = Native.FindWindowEx(parentHwnd, w, "WorkerW", null))
    {
        if (Native.GetWindow(w, 2) != IntPtr.Zero) // 若它後面還有視窗，表示不在最底
        {
            Native.SetWindowPos(
                w, new IntPtr(1), 0, 0, 0, 0,
                Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOACTIVATE
            );
        }
    }
}
```

### 6.2 Explorer 重建桌布層時的自動重掛與熔斷

當檔案總管重啟，或系統重建桌布層（如經典模式按 `Win+D`／切換主題）導致父視窗銷毀時，我們的子視窗會連帶收到 `HandleDestroyed`。

在最外層的 `ApplicationContext` 中監聽 `HandleDestroyed`，於 1 秒後重建視窗，並加入**「1 分鐘內超過 5 次即熔斷」**機制防止與系統無限拉扯：

```csharp
readonly Queue<DateTime> restarts = new Queue<DateTime>();
WallpaperForm form, dead;
DateTime nextStart = DateTime.MaxValue;
bool exiting;

void StartForm()
{
    nextStart = DateTime.MaxValue;
    form = new WallpaperForm(pageDir, currentPage, dataDir);
    form.HandleDestroyed += OnFormGone;
    form.Show();
}

void OnFormGone(object sender, EventArgs e)
{
    var f = (WallpaperForm)sender;
    if (f != form) return;
    form = null;
    dead = f; // 延後到 Timer 再 Dispose，避免在銷毀回呼中重入
    if (exiting) return;

    // 統計過去 60 秒內的重建次數
    restarts.Enqueue(DateTime.Now);
    while (restarts.Count > 0 && (DateTime.Now - restarts.Peek()).TotalSeconds > 60)
        restarts.Dequeue();

    if (restarts.Count > 5)
    {
        // 熔斷：停止重試並退出，避免與 Explorer 陷入死循環
        Exit();
        return;
    }

    // 1 秒後由外層 Watch Timer 自動重新掛載
    nextStart = DateTime.Now.AddSeconds(1);
}

// 在 500ms 的 Watch Timer 中執行：
void Watch()
{
    if (dead != null) { try { dead.Dispose(); } catch { } dead = null; }
    if (form == null && !exiting && DateTime.Now >= nextStart) StartForm();
}
```

### 6.3 應對 WebView2 背景更新或進程崩潰

Edge WebView2 Runtime 在背景自動更新或瀏覽器子進程被結束後，`web.CoreWebView2` 屬性仍不為 `null`，但底層 COM 物件已失效，任何呼叫皆會拋出 `InvalidOperationException` 或 `COMException`。

安全包裝所有對 `CoreWebView2` 的呼叫，失敗時主動銷毀視窗，交由上方的 `HandleDestroyed` 機制 1 秒後自動重建：

```csharp
public void Post(string json)
{
    if (web.CoreWebView2 == null) return;
    try
    {
        web.CoreWebView2.PostWebMessageAsString(json);
    }
    catch (InvalidOperationException) { WebDead(); }
    catch (COMException) { WebDead(); }
}

void WebDead()
{
    if (shuttingDown) return;
    Shutdown(); // 觸發 HandleDestroyed → 1 秒後重建整個桌布視窗
}
```

---

## 7. 必要的常駐桌面功能實作

### 7.1 跨進程讀取真實桌面圖示座標（`IconReader`）

桌面圖示存放在 `explorer.exe` 的 `SysListView32` 控制項中。由於 `LVM_GETITEMRECT` 的參數是一個記憶體指標，直接傳遞本進程的記憶體位址會導致 Explorer 讀取無效位址或崩潰，必須在 Explorer 進程內以 `VirtualAllocEx` 配置共享緩衝區。

```csharp
class IconReader : IDisposable
{
    IntPtr listView, proc, mem;

    static IntPtr FindListView()
    {
        IntPtr defView = IntPtr.Zero;
        IntPtr progman = Native.FindWindow("Progman", null);
        if (progman != IntPtr.Zero)
            defView = Native.FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null);

        if (defView == IntPtr.Zero)
        {
            Native.EnumWindows((h, l) =>
            {
                IntPtr d = Native.FindWindowEx(h, IntPtr.Zero, "SHELLDLL_DefView", null);
                if (d != IntPtr.Zero) { defView = d; return false; }
                return true;
            }, IntPtr.Zero);
        }
        return defView == IntPtr.Zero
            ? IntPtr.Zero
            : Native.FindWindowEx(defView, IntPtr.Zero, "SysListView32", null);
    }

    bool Open()
    {
        Close();
        listView = FindListView();
        if (listView == IntPtr.Zero) return false;

        uint pid;
        Native.GetWindowThreadProcessId(listView, out pid);
        // 0x0008 VM_OPERATION | 0x0010 VM_READ | 0x0020 VM_WRITE
        proc = Native.OpenProcess(0x0008 | 0x0010 | 0x0020, false, pid);
        if (proc == IntPtr.Zero) return false;

        // 0x1000 MEM_COMMIT | 0x2000 MEM_RESERVE, 0x04 PAGE_READWRITE
        mem = Native.VirtualAllocEx(proc, IntPtr.Zero, new IntPtr(64), 0x1000 | 0x2000, 0x04);
        return mem != IntPtr.Zero;
    }

    public List<Native.RECT> Read(out bool visible)
    {
        visible = false;
        if (listView == IntPtr.Zero || mem == IntPtr.Zero || !Native.IsWindow(listView))
            if (!Open()) return null;

        // 檢查使用者是否勾選「隱藏桌面圖示」
        visible = Native.IsWindowVisible(listView);
        var result = new List<Native.RECT>();
        if (!visible) return result;

        int count = (int)Native.SendMessage(listView, 0x1004 /* LVM_GETITEMCOUNT */, IntPtr.Zero, IntPtr.Zero);
        var origin = new Native.POINT();
        Native.ClientToScreen(listView, ref origin);

        for (int i = 0; i < count; i++)
        {
            // Left = 0 (LVIR_BOUNDS)：讀取「圖示 + 檔名文字」的完整外接矩形
            var r = new Native.RECT();
            IntPtr n;
            if (!Native.WriteProcessMemory(proc, mem, ref r, 16, out n)) { Close(); return null; }
            Native.SendMessage(listView, 0x100E /* LVM_GETITEMRECT */, new IntPtr(i), mem);
            if (!Native.ReadProcessMemory(proc, mem, out r, 16, out n)) { Close(); return null; }

            r.Left += origin.X;
            r.Right += origin.X;
            r.Top += origin.Y;
            r.Bottom += origin.Y;
            result.Add(r);
        }
        return result;
    }

    void Close()
    {
        if (mem != IntPtr.Zero && proc != IntPtr.Zero)
            Native.VirtualFreeEx(proc, mem, IntPtr.Zero, 0x8000 /* MEM_RELEASE */);
        if (proc != IntPtr.Zero)
            Native.CloseHandle(proc);
        mem = proc = IntPtr.Zero;
    }

    public void Dispose() { Close(); }
}
```

> **效能建議**：以 400ms 輪詢呼叫 `reader.Read(out visible)`，減去 `screen.X / screen.Y` 轉為主螢幕相對實體像素後序列化為 JSON，**與上次字串比對確實有變化時才推送給 WebView2**。

### 7.2 前台最大化／全螢幕自動暫停（含 `DWMWA_CLOAKED` 過濾）

當使用者打開全螢幕遊戲、影片或最大化瀏覽器遮住桌面時，應主動通知網頁暫停動畫迴圈（如停止 `requestAnimationFrame` 繪製）以釋放內顯與 CPU 資源。

每 500ms 執行一次檢測：

```csharp
int lastPause = -1;
bool manualPause;

void PollForeground()
{
    if (web.CoreWebView2 == null) return;
    bool pause = manualPause;

    IntPtr fg = Native.GetForegroundWindow();
    int cloaked = 0;

    // 必須同時過濾：無前景視窗、自己、不可見視窗、被 DWM 隱藏 (Cloaked) 的 UWP / 虛擬桌面視窗
    if (!pause
        && fg != IntPtr.Zero
        && fg != Handle
        && Native.IsWindowVisible(fg)
        && (Native.DwmGetWindowAttribute(fg, 14 /* DWMWA_CLOAKED */, out cloaked, 4) != 0 || cloaked == 0))
    {
        var cls = new StringBuilder(64);
        Native.GetClassName(fg, cls, 64);
        string c = cls.ToString();

        // 排除 Windows 桌面與工作列外殼視窗
        if (c != "Progman" && c != "WorkerW" && c != "Shell_TrayWnd" && c != "Shell_SecondaryTrayWnd")
        {
            Native.RECT wr;
            Native.GetWindowRect(fg, out wr);
            bool coversScreen = wr.Left <= screen.Left && wr.Top <= screen.Top
                             && wr.Right >= screen.Right && wr.Bottom >= screen.Bottom;
            int cx = (wr.Left + wr.Right) / 2;
            int cy = (wr.Top + wr.Bottom) / 2;

            // 前景視窗中心位於主螢幕內，且為全螢幕覆蓋或最大化狀態 → 暫停
            if (screen.Contains(cx, cy) && (coversScreen || Native.IsZoomed(fg)))
                pause = true;
        }
    }

    int state = pause ? 1 : 0;
    if (state == lastPause) return;
    lastPause = state;
    Post("{\"t\":\"pause\",\"v\":" + (pause ? "true" : "false") + "}");
}
```

### 7.3 單實例鎖定與命令列遠端控制

避免多個桌布實例同時掛在桌面互相疊加，並支援 `--exit`／`--settings` 等跨進程命令：

```csharp
const string MutexName = "MyWallpaperHost_Singleton";
const string ExitEventName = "MyWallpaperHost_Exit";
const string SettingsEventName = "MyWallpaperHost_Settings";

static void SignalRunningInstance(string eventName)
{
    Native.AllowSetForegroundWindow(-1); // 允許背景中的實例把設定視窗或選單帶到前景
    EventWaitHandle ev;
    if (EventWaitHandle.TryOpenExisting(eventName, out ev))
    {
        using (ev) ev.Set();
    }
}

// Main() 中：
if (args.Length > 0 && args[0] == "--exit") { SignalRunningInstance(ExitEventName); return; }

bool created;
var mutex = new Mutex(true, MutexName, out created);
if (!created)
{
    // 已在執行：喚醒既有實例打開設定視窗後退出
    SignalRunningInstance(SettingsEventName);
    return;
}
// ... Application.Run(...) 結束前務必保留參考：
GC.KeepAlive(mutex);
```

---

## 8. 優雅退出與恢復系統原桌布

退出時**不可直接強制終止進程**，否則桌布層可能殘留最後一幀畫面，或遺留未釋放的跨進程記憶體與系統 Hook。正確的退出流程不會修改使用者的 Windows 桌布設定（幻燈片／聚焦原樣保留），只讓 Explorer 重繪原桌布：

```csharp
public void Shutdown()
{
    if (shuttingDown) return;
    shuttingDown = true;

    // 1. 停止輪詢並釋放跨進程記憶體（VirtualFreeEx + CloseHandle）
    iconTimer.Stop();
    fgTimer.Stop();
    reader.Dispose();

    // 2. 記下父視窗並釋放 WebView2 控制項
    IntPtr parent = parentHwnd;
    try { web.Dispose(); } catch { }

    // 3. 解除父子掛載關係並隱藏視窗
    if (IsHandleCreated)
    {
        Native.SetParent(Handle, IntPtr.Zero);
        Hide();
    }

    // 4. 通知檔案總管立即重繪原生桌布
    if (parent != IntPtr.Zero && Native.IsWindow(parent))
    {
        // 0x1 RDW_INVALIDATE | 0x4 RDW_ERASE | 0x80 RDW_ALLCHILDREN | 0x100 RDW_UPDATENOW
        Native.RedrawWindow(parent, IntPtr.Zero, IntPtr.Zero, 0x1 | 0x4 | 0x80 | 0x100);
    }

    Close();
}

protected override void OnHandleDestroyed(EventArgs e)
{
    // 5. 務必卸載 WinEventHook
    if (winEventHook != IntPtr.Zero)
    {
        Native.UnhookWinEvent(winEventHook);
        winEventHook = IntPtr.Zero;
    }
    iconTimer.Stop();
    fgTimer.Stop();
    reader.Dispose();
    base.OnHandleDestroyed(e);
}
```

---

## 9. 完整 Win32 P/Invoke 宣告速查表

直接複製此 `Native` 類別即可支援上述所有桌面嵌入、層級守衛、圖示讀取、全螢幕偵測與退出還原功能：

```csharp
using System;
using System.Runtime.InteropServices;
using System.Text;

static class Native
{
    // 視窗樣式與分層常數
    public const int GWL_STYLE = -16, GWL_EXSTYLE = -20;
    public const int WS_CHILD = 0x40000000, WS_VISIBLE = 0x10000000;
    public const int WS_POPUP = unchecked((int)0x80000000);
    public const int WS_CAPTION = 0x00C00000, WS_THICKFRAME = 0x00040000;
    public const int WS_EX_LAYERED = 0x00080000;
    public const uint LWA_ALPHA = 0x2;

    // SetWindowPos 旗標
    public const uint SWP_NOSIZE = 0x0001, SWP_NOMOVE = 0x0002;
    public const uint SWP_NOACTIVATE = 0x0010, SWP_FRAMECHANGED = 0x0020, SWP_SHOWWINDOW = 0x0040;

    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    public delegate void WinEventDelegate(IntPtr hook, uint ev, IntPtr hwnd, int idObject, int idChild, uint thread, uint time);

    // DPI 感知與前景授權
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int pid);

    // 尋找視窗與觸發 WorkerW
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);
    [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, IntPtr l, uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);

    // 嵌入、樣式、座標與層級管理
    [DllImport("user32.dll")] public static extern IntPtr SetParent(IntPtr child, IntPtr parent);
    [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr h, int index);
    [DllImport("user32.dll")] public static extern int SetWindowLong(IntPtr h, int index, int value);
    [DllImport("user32.dll")] public static extern bool SetLayeredWindowAttributes(IntPtr h, uint key, byte alpha, uint flags);
    [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint cmd);
    [DllImport("user32.dll")] public static extern bool ScreenToClient(IntPtr h, ref POINT p);
    [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINT p);
    [DllImport("user32.dll")] public static extern bool RedrawWindow(IntPtr h, IntPtr rect, IntPtr rgn, uint flags);

    // 監聽 Explorer 視窗事件
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] public static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr mod, WinEventDelegate proc, uint pid, uint tid, uint flags);
    [DllImport("user32.dll")] public static extern bool UnhookWinEvent(IntPtr hook);

    // 前景全螢幕與可見性檢測
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attribute, out int value, int size);

    // 跨進程讀取桌面圖示
    [DllImport("kernel32.dll")] public static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll")] public static extern IntPtr VirtualAllocEx(IntPtr proc, IntPtr addr, IntPtr size, uint type, uint protect);
    [DllImport("kernel32.dll")] public static extern bool VirtualFreeEx(IntPtr proc, IntPtr addr, IntPtr size, uint type);
    [DllImport("kernel32.dll")] public static extern bool WriteProcessMemory(IntPtr proc, IntPtr addr, ref RECT buf, int size, out IntPtr written);
    [DllImport("kernel32.dll")] public static extern bool ReadProcessMemory(IntPtr proc, IntPtr addr, out RECT buf, int size, out IntPtr read);
}
```

---

## 10. 常見踩坑與排查清單

| 現象 | 常見原因 | 解法 |
| --- | --- | --- |
| **Win11 24H2+ 掛載後完全看不到畫面** | 1. 沒加 `WS_EX_LAYERED` 或沒呼叫 `SetLayeredWindowAttributes`<br>2. `app.manifest` 缺少 Win8–11 `supportedOS` GUID | 同時加上 `WS_EX_LAYERED`（alpha=255）與 manifest 的 `<compatibility>` 區塊。 |
| **發送 `0x052C` 後仍找不到 `WorkerW`** | 發了 `(0xD, 1)` 後又發 `(0xD, 0)`，或發完未等待就立刻查詢 | 僅發送一次 `(0xD, 1)`，並輪詢等待最多 2 秒。 |
| **執行一段時間後程式隨機閃退** | `SetWinEventHook` 傳入的 C# delegate 是區域變數，被 GC 回收 | 將 `WinEventDelegate` 存為物件成員欄位，直到 `UnhookWinEvent` 後才釋放。 |
| **高 DPI 螢幕下畫面只佔左上角一塊，或圖示對不上** | 宿主沒宣告 `PerMonitorV2`，或前端忘了除以 `window.devicePixelRatio` | 宿主統一以實體像素計算，前端收到圖示座標後除以 `devicePixelRatio` 轉為 CSS 像素。 |
| **啟動時搶走焦點，或無故進入暫停狀態** | 未覆寫 `ShowWithoutActivation`，或未排除自身／不可見／`DWMWA_CLOAKED` 視窗 | 覆寫 `ShowWithoutActivation => true`、`SetWindowPos` 帶 `SWP_NOACTIVATE`，前景偵測過濾 `fg == Handle`、`!IsWindowVisible` 與 `cloaked != 0`。 |
| **系統換桌布（幻燈片／焦點）後動態桌布被蓋住或消失** | 24H2+ 掛在會被重建的 `WorkerW` 裡，或新建的 `WorkerW` 跑到上層 | 24H2+ 改掛 `Progman`，用 `SetWinEventHook` + `EnsureZOrder()` 將自己拉回 `SHELLDLL_DefView` 下方並把 `WorkerW` 推至 `HWND_BOTTOM`。 |
| **退出程式後桌面殘留最後一幀髒畫面** | 直接關閉視窗，未脫離父視窗也未觸發重繪 | 退出前先 `SetParent(Handle, IntPtr.Zero)` + `Hide()`，再對原父視窗呼叫 `RedrawWindow`。 |
| **WebView2 長時間執行後停止更新或拋出 `COMException`** | Edge WebView2 Runtime 在背景自動更新導致原有進程終止 | 捕捉 `InvalidOperationException` / `COMException` 後呼叫 `Shutdown()`，由外層 `HandleDestroyed` 自動於 1 秒後重建。 |
