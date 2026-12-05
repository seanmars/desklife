use crate::host::WallpaperHostState;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

pub const CONTROL_WINDOW_LABEL: &str = "main";

const MENU_OPEN_CONTROL: &str = "open_control";
const MENU_TOGGLE_PAUSE: &str = "toggle_pause";
const MENU_REATTACH: &str = "reattach";
const MENU_QUIT: &str = "quit";

pub fn open_or_focus_control_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window(CONTROL_WINDOW_LABEL) {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        return;
    }

    let _ = WebviewWindowBuilder::new(
        app,
        CONTROL_WINDOW_LABEL,
        WebviewUrl::App("index.html".into()),
    )
    .title("DeskLife 控制面板")
    .inner_size(860.0, 740.0)
    .center()
    .build();
}

pub fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let open_item = MenuItem::with_id(app, MENU_OPEN_CONTROL, "開啟控制面板", true, None::<&str>)?;
    let pause_item = MenuItem::with_id(app, MENU_TOGGLE_PAUSE, "暫停 / 恢復動畫", true, None::<&str>)?;
    let reattach_item = MenuItem::with_id(app, MENU_REATTACH, "重新掛載桌布", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, MENU_QUIT, "退出並還原桌布", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[&open_item, &pause_item, &reattach_item, &sep, &quit_item],
    )?;

    let mut builder = TrayIconBuilder::with_id("desklife-tray")
        .tooltip("DeskLife 動態桌布")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            MENU_OPEN_CONTROL => {
                open_or_focus_control_window(app);
            }
            MENU_TOGGLE_PAUSE => {
                let state = app.state::<WallpaperHostState>();
                let _ = state.toggle_manual_pause(app);
            }
            MENU_REATTACH => {
                let handle = app.clone();
                let _ = app.run_on_main_thread(move || {
                    let state = handle.state::<WallpaperHostState>();
                    let _ = state.attach_on_main_thread(&handle, true);
                });
            }
            MENU_QUIT => {
                let handle = app.clone();
                let _ = app.run_on_main_thread(move || {
                    let state = handle.state::<WallpaperHostState>();
                    state.mark_explicit_exit();
                    state.shutdown_on_main_thread(&handle);
                    handle.exit(0);
                });
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                open_or_focus_control_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    builder.build(app)?;
    Ok(())
}
