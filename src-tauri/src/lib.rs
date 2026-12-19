use tauri::ipc::Response;

/// Načíta PDF súbor z disku a vráti jeho bajty do rozhrania.
/// Povolené sú iba súbory s príponou .pdf.
#[tauri::command]
fn read_pdf(path: String) -> Result<Response, String> {
    let p = std::path::Path::new(&path);
    let is_pdf = p
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("pdf"))
        .unwrap_or(false);
    if !is_pdf {
        return Err("Podporované sú iba súbory .pdf".into());
    }
    std::fs::read(p)
        .map(Response::new)
        .map_err(|e| format!("Súbor sa nepodarilo prečítať: {e}"))
}

/// Cesta k PDF, ktoré sa odovzdalo aplikácii pri spustení (dvojklik, „Otvoriť v programe“).
#[tauri::command]
fn startup_file() -> Option<String> {
    std::env::args()
        .skip(1)
        .find(|a| a.to_lowercase().ends_with(".pdf"))
}

/// Natívny tlačový dialóg okna.
#[tauri::command]
fn print_window(window: tauri::WebviewWindow) -> Result<(), String> {
    window.print().map_err(|e| e.to_string())
}

pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![read_pdf, startup_file, print_window])
        .build(tauri::generate_context!())
        .expect("chyba pri vytváraní aplikácie");

    app.run(|_handle, _event| {
        // macOS: otvorenie PDF cez Finder, keď aplikácia už beží.
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Opened { urls } = &_event {
            use tauri::Emitter;
            for u in urls {
                if let Ok(path) = u.to_file_path() {
                    let _ = _handle.emit("open-file", path.to_string_lossy().to_string());
                }
            }
        }
    });
}
