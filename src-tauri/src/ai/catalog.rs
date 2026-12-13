//! What MintPDF can download: the llama.cpp engine for this platform and the
//! curated models. Every file is pinned by size and SHA-256.

use serde::Serialize;

/// llama.cpp stable release and the build it corresponds to.
pub const LLAMA_VERSION: &str = "v1.1.1";
pub const LLAMA_BUILD: &str = "b12977";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ArchiveKind {
    Zip,
    TarGz,
}

#[derive(Clone, Debug)]
pub struct RuntimePackage {
    pub url: &'static str,
    pub file_name: &'static str,
    pub sha256: &'static str,
    pub size: u64,
    pub kind: ArchiveKind,
    /// How the engine runs on this platform, shown to the user.
    pub backend: &'static str,
}

macro_rules! runtime {
    ($file:literal, $sha:literal, $size:literal, $kind:expr, $backend:literal) => {
        Some(RuntimePackage {
            url: concat!(
                "https://github.com/ggml-org/llama.cpp/releases/download/b12977/",
                $file
            ),
            file_name: $file,
            sha256: $sha,
            size: $size,
            kind: $kind,
            backend: $backend,
        })
    };
}

/// The llama.cpp build for the platform MintPDF was compiled for.
/// Vulkan builds also include the CPU backend, so they work without a GPU.
pub fn runtime_package() -> Option<RuntimePackage> {
    use ArchiveKind::*;
    if cfg!(all(target_os = "windows", target_arch = "x86_64")) {
        runtime!(
            "llama-b12977-bin-win-vulkan-x64.zip",
            "7eb25d19b6279242eadcd6bca45a1ffb2660b7de7fe074014ae6e2dc739c511f",
            38599391,
            Zip,
            "GPU (Vulkan) with CPU fallback"
        )
    } else if cfg!(all(target_os = "windows", target_arch = "aarch64")) {
        runtime!(
            "llama-b12977-bin-win-vulkan-arm64.zip",
            "11536dfbebeeecb78a628d7d25cc21cc620f685e90d1493b8cbf334078f79563",
            26096892,
            Zip,
            "GPU (Vulkan) with CPU fallback"
        )
    } else if cfg!(all(target_os = "macos", target_arch = "aarch64")) {
        runtime!(
            "llama-b12977-bin-macos-arm64.tar.gz",
            "3eca6041c3a4e1a42c56136c34b88c55f5dc52028b8947f3e688548de1d7b1c9",
            17066377,
            TarGz,
            "Apple GPU (Metal)"
        )
    } else if cfg!(all(target_os = "macos", target_arch = "x86_64")) {
        runtime!(
            "llama-b12977-bin-macos-x64.tar.gz",
            "3c8fd1a9910907f13bb47481499222bad2ad47d23772347cb1c16663ace83a0f",
            12780508,
            TarGz,
            "CPU"
        )
    } else if cfg!(all(target_os = "linux", target_arch = "x86_64")) {
        runtime!(
            "llama-b12977-bin-ubuntu-vulkan-x64.tar.gz",
            "0c594d3959fc30b3bec61f7a6a488552bc78d97f3793ebd9e96400a4c168381a",
            36505403,
            TarGz,
            "GPU (Vulkan) with CPU fallback"
        )
    } else if cfg!(all(target_os = "linux", target_arch = "aarch64")) {
        runtime!(
            "llama-b12977-bin-ubuntu-vulkan-arm64.tar.gz",
            "de471cf4f19b56cf41e08ea224ab821977a5d04073e493719e1b37fea0148611",
            29302450,
            TarGz,
            "GPU (Vulkan) with CPU fallback"
        )
    } else {
        None
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelInfo {
    pub id: &'static str,
    pub name: &'static str,
    pub tier: &'static str,
    pub description: &'static str,
    pub file_name: &'static str,
    pub url: &'static str,
    pub size: u64,
    pub sha256: &'static str,
    /// Below this much RAM the model won't run well.
    pub min_ram_gb: u64,
    /// The model is recommended from this much RAM.
    pub recommended_ram_gb: u64,
    /// Context window MintPDF runs the model with, in tokens.
    pub context: u32,
    pub license: &'static str,
    pub source: &'static str,
}

/// Curated models, smallest first. All Apache-2.0 (Qwen 3.5, 4-bit Q4_K_M quantization).
pub const MODELS: &[ModelInfo] = &[
    ModelInfo {
        id: "qwen3.5-2b",
        name: "Qwen 3.5 2B",
        tier: "Light",
        description: "Fast on almost any computer. Good for summaries and simple questions.",
        file_name: "Qwen3.5-2B-Q4_K_M.gguf",
        url: "https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/f6d5376be1edb4d416d56da11e5397a961aca8ae/Qwen3.5-2B-Q4_K_M.gguf",
        size: 1_280_835_840,
        sha256: "aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223",
        min_ram_gb: 6,
        recommended_ram_gb: 8,
        context: 16_384,
        license: "Apache-2.0",
        source: "huggingface.co/unsloth/Qwen3.5-2B-GGUF",
    },
    ModelInfo {
        id: "qwen3.5-4b",
        name: "Qwen 3.5 4B",
        tier: "Balanced",
        description: "Noticeably better answers, still quick on most laptops.",
        file_name: "Qwen3.5-4B-Q4_K_M.gguf",
        url: "https://huggingface.co/ggml-org/Qwen3.5-4B-GGUF/resolve/8d43d974efc48399cb58957ad49c8b26bf5a109c/Qwen3.5-4B-Q4_K_M.gguf",
        size: 3_032_091_584,
        sha256: "217002fa8008ef4fc6d548353a3aebef055a96e6ff8e0e2c0953ef8254a89c14",
        min_ram_gb: 12,
        recommended_ram_gb: 16,
        context: 32_768,
        license: "Apache-2.0",
        source: "huggingface.co/ggml-org/Qwen3.5-4B-GGUF",
    },
    ModelInfo {
        id: "qwen3.5-9b",
        name: "Qwen 3.5 9B",
        tier: "Best",
        description: "The most capable. Best with a recent GPU or Apple silicon.",
        file_name: "Qwen3.5-9B-Q4_K_M.gguf",
        url: "https://huggingface.co/unsloth/Qwen3.5-9B-GGUF/resolve/3885219b6810b007914f3a7950a8d1b469d598a5/Qwen3.5-9B-Q4_K_M.gguf",
        size: 5_680_522_464,
        sha256: "03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8",
        min_ram_gb: 16,
        recommended_ram_gb: 24,
        context: 32_768,
        license: "Apache-2.0",
        source: "huggingface.co/unsloth/Qwen3.5-9B-GGUF",
    },
];

pub fn model(id: &str) -> Option<&'static ModelInfo> {
    MODELS.iter().find(|m| m.id == id)
}

/// The best model for this much RAM: the largest whose recommendation is met,
/// else the smallest that can run at all.
pub fn recommended_model(total_ram_bytes: u64) -> Option<&'static ModelInfo> {
    let gb = total_ram_bytes / (1024 * 1024 * 1024);
    // Machines report slightly less than their nominal RAM (16 GB shows as ~15.8).
    let gb = gb + 1;
    MODELS
        .iter()
        .rev()
        .find(|m| gb >= m.recommended_ram_gb)
        .or_else(|| MODELS.iter().find(|m| gb >= m.min_ram_gb))
}

#[cfg(test)]
mod tests {
    use super::*;

    const GB: u64 = 1024 * 1024 * 1024;

    #[test]
    fn recommends_by_ram() {
        assert_eq!(recommended_model(4 * GB), None);
        assert_eq!(recommended_model(6 * GB).unwrap().id, "qwen3.5-2b");
        assert_eq!(recommended_model(8 * GB).unwrap().id, "qwen3.5-2b");
        // A "16 GB" machine usually reports a little under 16.
        assert_eq!(
            recommended_model(16 * GB - 300_000_000).unwrap().id,
            "qwen3.5-4b"
        );
        assert_eq!(recommended_model(32 * GB).unwrap().id, "qwen3.5-9b");
    }

    #[test]
    fn catalog_is_well_formed() {
        assert!(
            runtime_package().is_some(),
            "no llama.cpp build for this platform"
        );
        for m in MODELS {
            assert_eq!(m.sha256.len(), 64, "{}", m.id);
            assert!(m.url.ends_with(m.file_name), "{}", m.id);
            assert!(m.url.starts_with("https://huggingface.co/"), "{}", m.id);
            assert!(m.min_ram_gb <= m.recommended_ram_gb, "{}", m.id);
        }
        let runtime = runtime_package().unwrap();
        assert_eq!(runtime.sha256.len(), 64);
        assert!(runtime.url.ends_with(runtime.file_name));
        assert!(runtime.url.contains(LLAMA_BUILD));
    }
}
