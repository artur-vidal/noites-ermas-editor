// Noites Ermas desktop: a window around the live site.
//
// The window opens the bundled boot page (boot/index.html). It checks that the site answers,
// then hands the window over to it; without internet it shows "Sem conexão" with a retry
// button. Everything the players see after that is the site itself, so every deploy to main
// reaches the app on the next open or reload, with no reinstall.
//
// The site gets no access to Tauri: no capability names its URL, so it can't call any native
// command. Native work (the update check) runs here in Rust.

// No console window behind the app in release builds on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{
    webview::NewWindowResponse, window::Color, AppHandle, Manager, Url, WebviewUrl,
    WebviewWindowBuilder,
};
use tauri_plugin_opener::OpenerExt;

const SITE_ORIGIN: &str = "https://noites-ermas.tutav.workers.dev";
const SITE_HOST: &str = "noites-ermas.tutav.workers.dev";

/// Where Tauri serves the bundled boot page on each platform.
#[cfg(windows)]
const BOOT_URL: &str = "http://tauri.localhost/index.html";
#[cfg(not(windows))]
const BOOT_URL: &str = "tauri://localhost/index.html";

/// The boot page's real address: under `tauri dev` it comes from the CLI's dev server.
fn boot_url(app: &AppHandle) -> Url {
    if tauri::is_dev() {
        if let Some(dev) = &app.config().build.dev_url {
            if let Ok(url) = dev.join("index.html") {
                return url;
            }
        }
    }
    Url::parse(BOOT_URL).expect("BOOT_URL is a valid URL")
}

/// The desk colour (--desk), so the window never flashes white while a page loads.
const DESK: Color = Color(5, 11, 18, 255);

/// The offline-safe reload (see reload.js), with the site and boot addresses filled in.
fn init_script(boot: &Url) -> String {
    include_str!("reload.js")
        .replace("__SITE__", SITE_ORIGIN)
        .replace("__BOOT__", boot.as_str())
}

/// Pages that stay inside the app window: the site, the boot page and in-page URLs.
fn stays_in_app(url: &Url, boot: &Url) -> bool {
    match url.scheme() {
        "about" | "blob" | "data" => true,
        "https" if url.host_str() == Some(SITE_HOST) => true,
        _ => url.origin() == boot.origin(),
    }
}

/// Opens web and e-mail links in the player's own browser or mail app.
fn open_outside(app: &AppHandle, url: &Url) {
    if matches!(url.scheme(), "http" | "https" | "mailto") {
        let _ = app.opener().open_url(url.as_str(), None::<&str>);
    }
}

fn create_main_window(app: &AppHandle) -> tauri::Result<()> {
    let boot = boot_url(app);
    let nav_app = app.clone();
    let popup_app = app.clone();
    WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("Noites Ermas")
        .inner_size(1280.0, 820.0)
        .min_inner_size(800.0, 560.0)
        .center()
        .background_color(DESK)
        .initialization_script(init_script(&boot))
        .on_navigation(move |url| {
            if stays_in_app(url, &boot) {
                return true;
            }
            open_outside(&nav_app, url);
            false
        })
        // Links with target="_blank" open in the browser, never in a second app window.
        .on_new_window(move |url, _features| {
            open_outside(&popup_app, &url);
            NewWindowResponse::Deny
        })
        .build()?;
    Ok(())
}

/// Asks once per launch whether to install a newer release of the app itself (its window,
/// icon, name). Changes to the site never need this: they arrive on reload.
#[cfg(not(debug_assertions))]
fn check_for_update(app: AppHandle) {
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
    use tauri_plugin_updater::UpdaterExt;

    tauri::async_runtime::spawn(async move {
        let Ok(updater) = app.updater() else { return };
        // No internet or no release yet: try again on the next launch.
        let Ok(Some(update)) = updater.check().await else {
            return;
        };

        let asking = app.clone();
        asking
            .dialog()
            .message(format!(
                "Há uma versão nova do aplicativo ({}). Atualizar agora? Ele fecha e abre de novo sozinho.",
                update.version
            ))
            .title("Noites Ermas")
            .buttons(MessageDialogButtons::OkCancelCustom(
                "Atualizar".into(),
                "Depois".into(),
            ))
            .show(move |accepted| {
                if !accepted {
                    return;
                }
                tauri::async_runtime::spawn(async move {
                    if update.download_and_install(|_, _| {}, || {}).await.is_ok() {
                        app.restart();
                    }
                });
            });
    });
}

fn main() {
    tauri::Builder::default()
        // Opening the app a second time focuses the window that is already open.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            create_main_window(app.handle())?;
            #[cfg(not(debug_assertions))]
            check_for_update(app.handle().clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("failed to start Noites Ermas");
}
