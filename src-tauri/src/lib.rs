use tauri::ipc::Response;

mod custom;

const READ_EXT: &[&str] = &["pdf", "p12", "pfx", "png", "jpg", "jpeg"];
const WRITE_EXT: &[&str] = &["pdf", "png", "jpg", "jpeg", "zip", "txt", "docx"];

fn has_ext(p: &std::path::Path, allowed: &[&str]) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| allowed.iter().any(|a| e.eq_ignore_ascii_case(a)))
        .unwrap_or(false)
}

/// Načíta súbor z disku (PDF, certifikát .p12/.pfx, obrázok) a vráti jeho bajty do rozhrania.
#[tauri::command]
fn read_file(path: String) -> Result<Response, String> {
    let p = std::path::Path::new(&path);
    if !has_ext(p, READ_EXT) {
        return Err("Nepodporovaný typ súboru.".into());
    }
    std::fs::read(p)
        .map(Response::new)
        .map_err(|e| format!("Súbor sa nepodarilo prečítať: {e}"))
}

/// Zapíše bajty do súboru. Cesta prichádza v hlavičke `x-path` (percentovo kódovaná), dáta v tele požiadavky.
#[tauri::command]
fn write_file(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    let raw = request
        .headers()
        .get("x-path")
        .and_then(|v| v.to_str().ok())
        .ok_or("Chýba cesta k súboru")?;
    let path = percent_encoding::percent_decode_str(raw)
        .decode_utf8()
        .map_err(|e| e.to_string())?
        .to_string();
    let p = std::path::Path::new(&path);
    if !has_ext(p, WRITE_EXT) {
        return Err("Nepodporovaný typ súboru na uloženie.".into());
    }
    match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => {
            std::fs::write(p, bytes).map_err(|e| format!("Súbor sa nepodarilo uložiť: {e}"))
        }
        _ => Err("Neplatné dáta na uloženie.".into()),
    }
}

/// Cesta k PDF, ktoré sa odovzdalo aplikácii pri spustení (dvojklik, „Otvoriť v programe“).
#[tauri::command]
fn startup_file() -> Option<String> {
    std::env::args()
        .skip(1)
        .find(|a| a.to_lowercase().ends_with(".pdf"))
}

/// Odkaz z PDF: povolené sú len webové a e-mailové adresy.
fn document_link_allowed(url: &str) -> bool {
    tauri::Url::parse(url).is_ok_and(|u| matches!(u.scheme(), "http" | "https" | "mailto"))
}

#[tauri::command]
fn open_document_link(app: tauri::AppHandle, url: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    if !document_link_allowed(&url) {
        return Err("nepodporovaný typ odkazu".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

/// Okno programu smie zobrazovať len samotný program, nikdy nie webovú stránku.
fn navigation_allowed(url: &tauri::Url) -> bool {
    match url.scheme() {
        "tauri" | "about" | "blob" | "data" => true,
        "http" | "https" => match url.host_str() {
            Some("tauri.localhost") => true,
            Some("localhost") => cfg!(debug_assertions), // vývojový server
            _ => false,
        },
        _ => false,
    }
}

/// Natívny tlačový dialóg okna.
#[tauri::command]
fn print_window(window: tauri::WebviewWindow) -> Result<(), String> {
    window.print().map_err(|e| e.to_string())
}

pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(
            tauri::plugin::Builder::<tauri::Wry>::new("navigacia")
                .on_navigation(|_, url| navigation_allowed(url))
                .build(),
        )
        .setup(|_app| {
            // Automatické aktualizácie z GitHub Releases (podpis overený verejným kľúčom z tauri.conf.json).
            #[cfg(desktop)]
            _app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![read_file, write_file, startup_file, print_window, open_document_link,
            custom::custom_exists, custom::custom_read, custom::custom_log, custom::custom_open_link])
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn okno_ostane_v_programe() {
        let ok = |u: &str| navigation_allowed(&tauri::Url::parse(u).unwrap());
        assert!(ok("tauri://localhost/index.html"));
        assert!(ok("http://tauri.localhost/help/index.html?theme=dark#k3"));
        assert!(ok("about:blank"));
        for u in ["https://example.com/", "http://example.com/", "http://tauri.localhost.example.com/", "file:///C:/x.html"] {
            assert!(!ok(u), "{u}");
        }
    }

    #[test]
    fn odkazy_z_dokumentu() {
        assert!(document_link_allowed("https://example.com/a?b=c"));
        assert!(document_link_allowed("mailto:a@example.com"));
        for u in ["file:///C:/Windows/System32/calc.exe", "javascript:alert(1)", "calc.exe", "ms-settings:", ""] {
            assert!(!document_link_allowed(u), "{u}");
        }
    }
}
