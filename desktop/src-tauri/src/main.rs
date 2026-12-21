//! Lokales Fenster. Die Seite kommt von der Coach-API auf diesem Rechner.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::net::{SocketAddr, TcpStream};
use std::time::Duration;

const DEFAULT_ORIGIN: &str = "http://127.0.0.1:9150";
const ALLOWED_PORTS: [u16; 3] = [9150, 8788, 5200];

fn origin_from_env() -> String {
    std::env::var("COACH_DESKTOP_ORIGIN").unwrap_or_else(|_| DEFAULT_ORIGIN.to_string())
}

fn loopback(host: &str) -> bool {
    host == "127.0.0.1" || host == "localhost"
}

fn parse_absolute(url: &str) -> Result<(String, u16, String), String> {
    let rest = url
        .trim()
        .strip_prefix("http://")
        .ok_or("Nur http:// auf diesem Rechner.")?;
    if rest.contains('#') || rest.contains('@') {
        return Err("Ungültige Adresse.".into());
    }
    let (authority, path) = match rest.split_once('/') {
        Some((authority, path)) => (authority, format!("/{path}")),
        None => (rest, "/".to_string()),
    };
    let (host, port_s) = authority.rsplit_once(':').ok_or("Port fehlt.")?;
    if host.is_empty() || host.contains(':') {
        return Err("Nur 127.0.0.1 oder localhost.".into());
    }
    let port: u16 = port_s.parse().map_err(|_| "Port ungültig.".to_string())?;
    Ok((host.to_string(), port, path))
}

fn parse_origin(origin: &str) -> Result<(String, u16), String> {
    let (host, port, path) = parse_absolute(&format!("{}/", origin.trim().trim_end_matches('/')))?;
    if path != "/" {
        return Err("COACH_DESKTOP_ORIGIN ist nur Schema, Host und Port.".into());
    }
    if !loopback(&host) || !ALLOWED_PORTS.contains(&port) {
        return Err("COACH_DESKTOP_ORIGIN muss die lokale Coach-API sein.".into());
    }
    Ok((host, port))
}

fn reject_path(path: &str) -> Result<(), String> {
    if path.chars().any(|c| c.is_whitespace() || c.is_control() || c == '\\') {
        return Err("Pfad enthält ungültige Zeichen.".into());
    }
    Ok(())
}

fn resolve(arg: Option<&str>, origin: &str) -> Result<String, String> {
    let origin = origin.trim().trim_end_matches('/');
    let (host, port) = parse_origin(origin)?;
    match arg.map(str::trim).filter(|s| !s.is_empty()) {
        None => Ok(format!("http://{host}:{port}/coach/centre")),
        Some(path) if path.starts_with('/') && !path.starts_with("//") => {
            reject_path(path)?;
            Ok(format!("http://{host}:{port}{path}"))
        }
        Some(url) => {
            let (host, port, path) = parse_absolute(url)?;
            if !loopback(&host) || !ALLOWED_PORTS.contains(&port) {
                return Err(
                    "Nur die lokale Coach-API (127.0.0.1, Port 9150, 8788 oder 5200).".into(),
                );
            }
            reject_path(&path)?;
            Ok(format!("http://{host}:{port}{path}"))
        }
    }
}

fn dial_addr(url: &str) -> Result<SocketAddr, String> {
    let (host, port, _) = parse_absolute(url)?;
    let ip = if host == "localhost" { "127.0.0.1" } else { host.as_str() };
    format!("{ip}:{port}")
        .parse()
        .map_err(|_| "Adresse lässt sich nicht prüfen.".to_string())
}

fn api_up(url: &str) -> bool {
    let Ok(addr) = dial_addr(url) else {
        return false;
    };
    TcpStream::connect_timeout(&addr, Duration::from_millis(400)).is_ok()
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.len() > 1 {
        eprintln!("Usage: coach desktop [pfad]");
        std::process::exit(2);
    }
    if matches!(args.first().map(String::as_str), Some("-h" | "--help")) {
        println!("Usage: coach desktop [pfad]");
        println!("Fenster auf den Coach Centre. Standard: /coach/centre");
        println!("Beispiel: coach desktop /coach/centre");
        return;
    }
    let target = match resolve(args.first().map(String::as_str), &origin_from_env()) {
        Ok(url) => url,
        Err(err) => {
            eprintln!("{err}");
            std::process::exit(2);
        }
    };
    let start_url = if api_up(&target) {
        let parsed = url::Url::parse(&target).expect("geprüfte Adresse");
        tauri::WebviewUrl::External(parsed)
    } else {
        tauri::WebviewUrl::App("index.html".into())
    };

    tauri::Builder::default()
        .setup(move |app| {
            tauri::WebviewWindowBuilder::new(app, "main", start_url)
                .title("Coach")
                .inner_size(1440.0, 900.0)
                .min_inner_size(960.0, 640.0)
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Coach-Fenster");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_is_hub() {
        assert_eq!(
            resolve(None, DEFAULT_ORIGIN).unwrap(),
            "http://127.0.0.1:9150/coach/centre"
        );
    }

    #[test]
    fn path_stays_on_origin() {
        assert_eq!(
            resolve(Some("/coach/centre"), DEFAULT_ORIGIN).unwrap(),
            "http://127.0.0.1:9150/coach/centre"
        );
    }

    #[test]
    fn absolute_loopback_ok() {
        assert_eq!(
            resolve(Some("http://localhost:8788/coach/"), DEFAULT_ORIGIN).unwrap(),
            "http://localhost:8788/coach/"
        );
    }

    #[test]
    fn rejects_other_hosts() {
        assert!(resolve(Some("https://vos-coach.web.app/"), DEFAULT_ORIGIN).is_err());
        assert!(resolve(Some("http://example.com:9150/"), DEFAULT_ORIGIN).is_err());
        assert!(resolve(Some("//evil.test/"), DEFAULT_ORIGIN).is_err());
        assert!(resolve(None, "http://1.2.3.4:9150").is_err());
        assert!(resolve(None, "http://127.0.0.1:80").is_err());
    }
}
