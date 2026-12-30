use tauri::{Manager, WebviewWindow};

/// Resize the main window into a compact mini-player (or back).
/// The frontend calls this through `window.__TAURI__.core.invoke`.
#[tauri::command]
fn set_mini_player(window: WebviewWindow, mini: bool) -> Result<(), String> {
    let (width, height) = if mini { (380.0, 560.0) } else { (1280.0, 820.0) };
    window
        .set_size(tauri::LogicalSize::new(width, height))
        .map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![set_mini_player])
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_title("Music App");
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Music App");
}
