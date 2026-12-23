//! Voliteľný priečinok custom/ v údajoch aplikácie (mimo inštalácie, aktualizácia ho neprepíše).
//! Windows: %APPDATA%\com.viaimagia.pdfproviewer\custom
//! macOS:   ~/Library/Application Support/com.viaimagia.pdfproviewer/custom
//! Program z neho len číta dáta. Kontrola obsahu je v src/custom.ts.
use std::path::{Path, PathBuf};
use tauri::{ipc::Response, AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

const CONFIG: &str = "custom.json";
const EXT: &[&str] = &["json", "png", "jpg", "jpeg", "svg"];
const MAX_BYTES: u64 = 2 * 1024 * 1024;

fn dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map(|d| d.join("custom")).map_err(|e| e.to_string())
}

/// Prečíta súbor priamo z priečinka `base`. Názov nesmie obsahovať cestu a súbor nesmie viesť (odkazom) inam.
fn read_from(base: &Path, name: &str) -> Result<Vec<u8>, String> {
    let ext_ok = Path::new(name)
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| EXT.iter().any(|a| e.eq_ignore_ascii_case(a)));
    if !ext_ok || name.contains(['/', '\\', ':']) {
        return Err("nepovolený názov súboru".into());
    }
    let root = base.canonicalize().map_err(|e| e.to_string())?;
    let file = root.join(name).canonicalize().map_err(|e| e.to_string())?;
    if file.parent() != Some(root.as_path()) {
        return Err("súbor je mimo priečinka custom".into());
    }
    let meta = std::fs::metadata(&file).map_err(|e| e.to_string())?;
    if !meta.is_file() {
        return Err("nie je to súbor".into());
    }
    if meta.len() > MAX_BYTES {
        return Err("súbor je väčší ako 2 MB".into());
    }
    std::fs::read(&file).map_err(|e| e.to_string())
}

/// Je odkaz naozaj uvedený v custom.json (about.credits[].url) a je bezpečného typu?
fn link_allowed(config: &[u8], url: &str) -> bool {
    if !(url.starts_with("https://") || url.starts_with("mailto:")) {
        return false;
    }
    let config = config.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(config);
    let Ok(v) = serde_json::from_slice::<serde_json::Value>(config) else {
        return false;
    };
    v["about"]["credits"]
        .as_array()
        .is_some_and(|a| a.iter().any(|c| c["url"].as_str().map(str::trim) == Some(url)))
}

#[tauri::command]
pub fn custom_exists(app: AppHandle) -> bool {
    dir(&app).map(|d| d.is_dir()).unwrap_or(false)
}

#[tauri::command]
pub fn custom_read(app: AppHandle, name: String) -> Result<Response, String> {
    read_from(&dir(&app)?, &name).map(Response::new)
}

/// Výsledok posledného načítania custom/ (prepíše sa pri každom štarte).
/// Windows: %LOCALAPPDATA%\com.viaimagia.pdfproviewer\logs\custom.log, macOS: ~/Library/Logs/com.viaimagia.pdfproviewer/custom.log
#[tauri::command]
pub fn custom_log(app: AppHandle, text: String) -> Result<(), String> {
    let d = app.path().app_log_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    std::fs::write(d.join("custom.log"), text).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn custom_open_link(app: AppHandle, url: String) -> Result<(), String> {
    if !link_allowed(&read_from(&dir(&app)?, CONFIG)?, &url) {
        return Err("Odkaz nie je v custom.json.".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cita_len_z_priecinka() {
        let t = std::env::temp_dir().join(format!("via-custom-{}", std::process::id()));
        let base = t.join("custom");
        std::fs::create_dir_all(&base).unwrap();
        std::fs::write(t.join("tajne.json"), "x").unwrap();
        std::fs::write(base.join("custom.json"), "{}").unwrap();
        std::fs::write(base.join("skript.js"), "x").unwrap();
        std::fs::write(base.join("velky.png"), vec![0u8; MAX_BYTES as usize + 1]).unwrap();
        assert_eq!(read_from(&base, "custom.json").unwrap(), b"{}");
        for n in ["../tajne.json", "..\\tajne.json", "C:x.json", "skript.js", "velky.png", "chyba.png", "", ".json"] {
            assert!(read_from(&base, n).is_err(), "{n}");
        }
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(t.join("tajne.json"), base.join("odkaz.json")).unwrap();
            assert!(read_from(&base, "odkaz.json").is_err());
        }
        std::fs::remove_dir_all(&t).unwrap();
    }

    #[test]
    fn otvori_len_odkaz_z_konfiguracie() {
        let c = "\u{feff}{\"about\":{\"credits\":[{\"url\":\"https://example.com\"},{\"url\":\"file:///x\"}]}}".as_bytes();
        assert!(link_allowed(c, "https://example.com"));
        assert!(!link_allowed(c, "https://example.org"));
        assert!(!link_allowed(c, "file:///x"));
        assert!(!link_allowed(b"{zle", "https://example.com"));
    }
}
