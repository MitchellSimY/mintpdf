mod ai;
mod files;
mod open;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        // Must be registered first: a second launch hands its files to this one and exits.
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            open::focus_main_window(app);
            open::deliver(app, open::pdf_args(argv));
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .register_asynchronous_uri_scheme_protocol("mintpdf-ocr", |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            tauri::async_runtime::spawn_blocking(move || {
                responder.respond(ai::ocr::serve(&app, &request))
            });
        })
        .setup(|app| {
            let ai_dir = app.path().app_data_dir()?.join("ai");
            app.manage(ai::AiState::new(ai_dir));
            app.manage(open::OpenState::default());
            ai::spawn_idle_watcher(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            files::read_file,
            files::write_file,
            files::existing_paths,
            open::launch_files,
            ai::ai_status,
            ai::ai_download_model,
            ai::ai_cancel_download,
            ai::ai_delete_model,
            ai::ai_set_active_model,
            ai::ai_start,
            ai::ai_stop,
            ai::ai_chat,
            ai::ai_cancel_chat,
            ai::ai_remove_all,
            ai::ai_engine_log,
            ai::ocr::ocr_languages,
            ai::ocr::ocr_download_language,
        ])
        .build(tauri::generate_context!())
        .expect("error while building MintPDF");

    app.run(|handle, event| match event {
        // macOS: a PDF was opened with MintPDF (Finder, Dock icon, "Open With").
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Opened { urls } => {
            let files = urls
                .iter()
                .filter_map(|url| url.to_file_path().ok())
                .map(|p| p.to_string_lossy().into_owned())
                .filter(|p| p.to_lowercase().ends_with(".pdf"))
                .collect();
            open::deliver(handle, files);
        }
        tauri::RunEvent::Exit => {
            // Don't leave the AI engine running after MintPDF closes.
            let state = handle.state::<ai::AiState>();
            tauri::async_runtime::block_on(state.shutdown());
        }
        _ => {}
    });
}
