//! What this computer has, for choosing and running a model.

use serde::Serialize;
use std::path::Path;
use sysinfo::System;

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Hardware {
    pub total_ram: u64,
    pub available_ram: u64,
    pub cpu: String,
    pub cpu_cores: usize,
    pub os: String,
    pub arch: &'static str,
    /// Free space where models are stored.
    pub free_disk: u64,
}

pub fn detect(storage_dir: &Path) -> Hardware {
    let mut sys = System::new();
    sys.refresh_memory();
    sys.refresh_cpu_all();
    let cpu = sys
        .cpus()
        .first()
        .map(|c| c.brand().trim().to_string())
        .filter(|b| !b.is_empty())
        .unwrap_or_else(|| "Unknown CPU".into());

    Hardware {
        total_ram: sys.total_memory(),
        available_ram: sys.available_memory(),
        cpu,
        cpu_cores: System::physical_core_count().unwrap_or_else(|| sys.cpus().len()),
        os: System::long_os_version().unwrap_or_else(|| std::env::consts::OS.into()),
        arch: std::env::consts::ARCH,
        free_disk: free_space(storage_dir),
    }
}

/// Free bytes on the disk holding `dir` (checks the nearest existing parent).
pub fn free_space(dir: &Path) -> u64 {
    let mut probe = Some(dir);
    while let Some(p) = probe {
        if p.exists() {
            return fs4::available_space(p).unwrap_or(0);
        }
        probe = p.parent();
    }
    0
}
