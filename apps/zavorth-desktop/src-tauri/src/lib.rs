use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize)]
pub struct ZavorthDaemonStatus {
    pub running: bool,
    pub port: u16,
    pub version: String,
}

#[tauri::command]
fn get_daemon_status() -> ZavorthDaemonStatus {
    ZavorthDaemonStatus {
        running: true,
        port: 33333,
        version: "2.0.0".to_string(),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![get_daemon_status])
        .run(tauri::generate_context!())
        .expect("error while running Zavorth desktop application");
}
