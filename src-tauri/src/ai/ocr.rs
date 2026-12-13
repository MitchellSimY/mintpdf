//! OCR language packs for Tesseract (run in the UI with tesseract.js).
//! Packs are data, not code: downloaded on request, pinned by SHA-256, and
//! handed to the UI as bytes.

use super::download::{download_verified, Expected};
use super::AiState;
use serde::Serialize;
use std::path::PathBuf;
use tauri::State;
use tokio_util::sync::CancellationToken;

pub struct OcrLanguage {
    pub code: &'static str,
    pub name: &'static str,
    pub size: u64,
    pub sha256: &'static str,
}

/// "4.0.0_best_int" LSTM models from the @tesseract.js-data packages (Apache-2.0), version 1.0.0.
pub const LANGUAGES: &[OcrLanguage] = &[
    OcrLanguage {
        code: "eng",
        name: "English",
        size: 2952873,
        sha256: "45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91",
    },
    OcrLanguage {
        code: "spa",
        name: "Spanish",
        size: 2100190,
        sha256: "40be52f97b5d4eb7460073dc1f94cd546b27150333c0bf854ed7e7132db6bceb",
    },
    OcrLanguage {
        code: "fra",
        name: "French",
        size: 707406,
        sha256: "d611139672b3752c7097e671e4a1d9209dfd37f2aeb081ef6487fba3351e9255",
    },
    OcrLanguage {
        code: "deu",
        name: "German",
        size: 1333102,
        sha256: "306c4280d0cbed46fbff727486bd43b92730181bae80f56941a091f363bdf28b",
    },
    OcrLanguage {
        code: "por",
        name: "Portuguese",
        size: 1392239,
        sha256: "dacebc1386ddaaf8389f81094236cca0d690897cde693d48cbdaa881c86e2b4c",
    },
    OcrLanguage {
        code: "ita",
        name: "Italian",
        size: 1660998,
        sha256: "f702fcfad297ce028ede3626d1467b67939f23ff23595f9badd54681cf25a4d3",
    },
    OcrLanguage {
        code: "nld",
        name: "Dutch",
        size: 3005696,
        sha256: "a2d904b6ddc4feb0d31ecfcd7361a554102e7aa2e278c54f4fc029e0d0815571",
    },
    OcrLanguage {
        code: "pol",
        name: "Polish",
        size: 2642356,
        sha256: "a20fdec4ff99d8f8e84c708da3e42a4e935c26863055a0ed88aef5c66a59b91b",
    },
    OcrLanguage {
        code: "rus",
        name: "Russian",
        size: 2679598,
        sha256: "f51f5edc992249ff9b70a227b22f242dfa47b2b1bbc7ae0ea74908640c101f6a",
    },
    OcrLanguage {
        code: "ukr",
        name: "Ukrainian",
        size: 2114206,
        sha256: "ea2789a0ad99ff84bfd252a7410a1e8661a7bc5acaa41573d23b54b71446aa4c",
    },
    OcrLanguage {
        code: "tur",
        name: "Turkish",
        size: 2141291,
        sha256: "384ba0dc28040451b7818d7d60e0a88df0d3003fa5a01d713a468779bc3d8c04",
    },
    OcrLanguage {
        code: "chi_sim",
        name: "Chinese (Simplified)",
        size: 1718768,
        sha256: "b8a23f10c7de500891eb458a8adc9cc58ab7f242f08b7d149f5e9aea4ad5db7c",
    },
    OcrLanguage {
        code: "chi_tra",
        name: "Chinese (Traditional)",
        size: 1656239,
        sha256: "11fe2610dab05d8a880d02f193ce70203f4c4bbe061b987d5529a2c038a22743",
    },
    OcrLanguage {
        code: "jpn",
        name: "Japanese",
        size: 2030256,
        sha256: "2b63ebfbf1484de4a08ce53b29ef98a1c17658a93cbd38acb665d7d316d0be88",
    },
    OcrLanguage {
        code: "kor",
        name: "Korean",
        size: 1572336,
        sha256: "78c21276ab14c9bb734d83be1055d9fe5469a4e7e977c51ad385be5737e61126",
    },
    OcrLanguage {
        code: "ara",
        name: "Arabic",
        size: 1661906,
        sha256: "f4746c44b02342dd5b3d4f0198000f47d7c49f1a229e63e0f436c0592dcd9639",
    },
    OcrLanguage {
        code: "hin",
        name: "Hindi",
        size: 1389692,
        sha256: "f3b6a0d320df38d886178cdd727b90dbf9df3db053adb32bd9cf73f0463cda07",
    },
];

fn language(code: &str) -> Result<&'static OcrLanguage, String> {
    LANGUAGES
        .iter()
        .find(|l| l.code == code)
        .ok_or_else(|| format!("Unknown OCR language: {code}"))
}

fn url(lang: &OcrLanguage) -> String {
    format!(
        "https://cdn.jsdelivr.net/npm/@tesseract.js-data/{0}@1.0.0/4.0.0_best_int/{0}.traineddata.gz",
        lang.code
    )
}

fn path(state: &AiState, lang: &OcrLanguage) -> PathBuf {
    state
        .dir
        .join("ocr")
        .join(format!("{}.traineddata.gz", lang.code))
}

fn installed(state: &AiState, lang: &OcrLanguage) -> bool {
    std::fs::metadata(path(state, lang)).is_ok_and(|m| m.len() == lang.size)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrLanguageStatus {
    code: &'static str,
    name: &'static str,
    size: u64,
    installed: bool,
}

#[tauri::command]
pub fn ocr_languages(state: State<'_, AiState>) -> Vec<OcrLanguageStatus> {
    LANGUAGES
        .iter()
        .map(|l| OcrLanguageStatus {
            code: l.code,
            name: l.name,
            size: l.size,
            installed: installed(&state, l),
        })
        .collect()
}

/// Downloads a language pack if it isn't there yet.
#[tauri::command]
pub async fn ocr_download_language(state: State<'_, AiState>, code: String) -> Result<(), String> {
    let lang = language(&code)?;
    if installed(&state, lang) {
        return Ok(());
    }
    let url = url(lang);
    let expected = Expected {
        url: &url,
        size: lang.size,
        sha256: lang.sha256,
    };
    download_verified(
        &state.client,
        &expected,
        &path(&state, lang),
        &CancellationToken::new(),
        |_, _| {},
    )
    .await
    .map_err(|e| e.to_string())
}

/// Serves installed language packs to tesseract.js at `mintpdf-ocr://localhost/<code>.traineddata.gz`.
/// Only the catalog's file names are answered; anything else is a 404.
pub fn serve(
    app: &tauri::AppHandle,
    request: &tauri::http::Request<Vec<u8>>,
) -> tauri::http::Response<Vec<u8>> {
    use tauri::http::{header, Response, StatusCode};
    use tauri::Manager;

    let not_found = || {
        Response::builder()
            .status(StatusCode::NOT_FOUND)
            .body(Vec::new())
            .unwrap()
    };
    let name = request.uri().path().trim_start_matches('/');
    let Some(code) = name.strip_suffix(".traineddata.gz") else {
        return not_found();
    };
    let Ok(lang) = language(code) else {
        return not_found();
    };
    let state = app.state::<AiState>();
    match std::fs::read(path(&state, lang)) {
        Ok(bytes) => Response::builder()
            .header(header::CONTENT_TYPE, "application/octet-stream")
            // The OCR worker fetches from the app's own origin, which differs from this scheme's.
            .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
            .body(bytes)
            .unwrap(),
        Err(_) => not_found(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn languages_are_well_formed() {
        for l in LANGUAGES {
            assert_eq!(l.sha256.len(), 64, "{}", l.code);
            assert!(url(l).ends_with(&format!("/{}.traineddata.gz", l.code)));
        }
        assert!(language("eng").is_ok());
        assert!(language("../etc").is_err());
    }
}
