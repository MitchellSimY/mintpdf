//! Runs llama-server as a child process, locked down to this computer.
//!
//! - Listens on 127.0.0.1 only, on a random free port, behind a random API key.
//! - Built-in web UI, agent tools, slot monitoring and network downloads are off.
//! - `LLAMA_*` environment variables are removed so nothing on the machine can
//!   re-enable those features.
//! - The process is tied to MintPDF: killed when MintPDF stops, even on a crash
//!   (Windows job object, Linux parent-death signal; on macOS, on normal exit).

use serde::Serialize;
use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};

const LOG_LINES: usize = 300;

/// A GPU or other device llama.cpp can run on.
#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Device {
    pub id: String,
    pub name: String,
    pub memory_mib: Option<u64>,
}

pub struct Server {
    child: Child,
    pub port: u16,
    pub api_key: String,
    pub model_id: String,
    pub log: Arc<Mutex<VecDeque<String>>>,
    pub last_used: Arc<Mutex<Instant>>,
}

pub struct LaunchOptions<'a> {
    pub server: &'a Path,
    pub model: &'a Path,
    pub model_id: &'a str,
    pub context: u32,
}

fn command(server: &Path) -> Command {
    let mut cmd = Command::new(server);
    if let Some(dir) = server.parent() {
        cmd.current_dir(dir); // llama.cpp's libraries sit next to the executable
    }
    for (key, _) in std::env::vars_os() {
        if key
            .to_string_lossy()
            .to_ascii_uppercase()
            .starts_with("LLAMA_")
        {
            cmd.env_remove(key);
        }
    }
    cmd.stdin(Stdio::null()).kill_on_drop(true);
    #[cfg(windows)]
    cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW: no console window pops up
    #[cfg(target_os = "linux")]
    unsafe {
        cmd.pre_exec(|| {
            // Die with MintPDF.
            libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGKILL);
            Ok(())
        });
    }
    cmd
}

/// Lists the devices llama.cpp can use (`llama-server --list-devices`).
pub async fn list_devices(server: &Path) -> Vec<Device> {
    let output = command(server)
        .arg("--list-devices")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .output()
        .await;
    let Ok(output) = output else {
        return Vec::new();
    };
    let text = format!(
        "{}\n{}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
    parse_devices(&text)
}

/// Parses lines like `  Vulkan0: NVIDIA GeForce RTX 3070 Ti (8231 MiB, 7335 MiB free)`.
pub fn parse_devices(text: &str) -> Vec<Device> {
    let mut devices = Vec::new();
    let mut in_list = false;
    for line in text.lines() {
        if line.trim_start().starts_with("Available devices") {
            in_list = true;
            continue;
        }
        if !in_list {
            continue;
        }
        let Some((id, rest)) = line.trim().split_once(": ") else {
            continue;
        };
        if id.contains(' ') || id.is_empty() {
            continue;
        }
        let (name, memory_mib) = match rest.rsplit_once(" (") {
            Some((name, mem)) => (
                name.trim().to_string(),
                mem.split_whitespace().next().and_then(|n| n.parse().ok()),
            ),
            None => (rest.trim().to_string(), None),
        };
        devices.push(Device {
            id: id.to_string(),
            name,
            memory_mib,
        });
    }
    devices
}

fn free_port() -> std::io::Result<u16> {
    Ok(std::net::TcpListener::bind("127.0.0.1:0")?
        .local_addr()?
        .port())
}

fn random_key() -> String {
    let bytes: [u8; 24] = rand::random();
    hex::encode(bytes)
}

impl Server {
    pub async fn start(opts: LaunchOptions<'_>) -> Result<Server, String> {
        let port = free_port().map_err(|e| e.to_string())?;
        let api_key = random_key();

        let mut cmd = command(opts.server);
        cmd.arg("--model")
            .arg(opts.model)
            .args(["--host", "127.0.0.1", "--port", &port.to_string()])
            .args(["--api-key", &api_key])
            .args(["--ctx-size", &opts.context.to_string()])
            .args(["--parallel", "1"])
            .args(["--reasoning", "off"])
            .args([
                "--no-ui",
                "--no-agent",
                "--offline",
                "--no-mmproj",
                "--no-slots",
            ])
            // No browser page may call the engine.
            .args([
                "--cors-origins",
                "https://mintpdf.invalid",
                "--no-cors-credentials",
            ])
            .args(["--log-colors", "off"])
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());

        let mut child = cmd
            .spawn()
            .map_err(|e| format!("Couldn't start the AI engine: {e}"))?;
        tie_to_this_process(&child);

        let log = Arc::new(Mutex::new(VecDeque::new()));
        for stream in [
            child
                .stdout
                .take()
                .map(|s| Box::new(s) as Box<dyn tokio::io::AsyncRead + Send + Unpin>),
            child
                .stderr
                .take()
                .map(|s| Box::new(s) as Box<dyn tokio::io::AsyncRead + Send + Unpin>),
        ]
        .into_iter()
        .flatten()
        {
            let log = log.clone();
            tauri::async_runtime::spawn(async move {
                let mut lines = BufReader::new(stream).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let mut log = log.lock().unwrap();
                    if log.len() >= LOG_LINES {
                        log.pop_front();
                    }
                    log.push_back(line);
                }
            });
        }

        let mut server = Server {
            child,
            port,
            api_key,
            model_id: opts.model_id.to_string(),
            log,
            last_used: Arc::new(Mutex::new(Instant::now())),
        };
        server.wait_until_ready().await?;
        Ok(server)
    }

    pub fn base_url(&self) -> String {
        format!("http://127.0.0.1:{}", self.port)
    }

    /// Polls /health until the model is loaded (up to 3 minutes for big models on slow disks).
    async fn wait_until_ready(&mut self) -> Result<(), String> {
        let client = reqwest::Client::new();
        let url = format!("{}/health", self.base_url());
        let deadline = Instant::now() + Duration::from_secs(180);
        while Instant::now() < deadline {
            if let Ok(Some(status)) = self.child.try_wait() {
                return Err(format!(
                    "The AI engine stopped while loading ({status}).\n{}",
                    self.recent_log(12)
                ));
            }
            if let Ok(r) = client
                .get(&url)
                .timeout(Duration::from_secs(2))
                .send()
                .await
            {
                if r.status().is_success() {
                    return Ok(());
                }
            }
            tokio::time::sleep(Duration::from_millis(300)).await;
        }
        self.stop().await;
        Err("The AI engine took too long to load the model.".into())
    }

    pub fn is_running(&mut self) -> bool {
        matches!(self.child.try_wait(), Ok(None))
    }

    pub async fn stop(&mut self) {
        self.child.kill().await.ok();
    }

    pub fn touch(&self) {
        *self.last_used.lock().unwrap() = Instant::now();
    }

    pub fn idle_for(&self) -> Duration {
        self.last_used.lock().unwrap().elapsed()
    }

    pub fn recent_log(&self, lines: usize) -> String {
        let log = self.log.lock().unwrap();
        log.iter()
            .skip(log.len().saturating_sub(lines))
            .cloned()
            .collect::<Vec<_>>()
            .join("\n")
    }
}

#[cfg(windows)]
fn tie_to_this_process(child: &Child) {
    use std::sync::OnceLock;
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
        SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
        JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };

    struct Job(HANDLE);
    unsafe impl Send for Job {}
    unsafe impl Sync for Job {}

    // One job for the app's lifetime. Windows closes its handle when MintPDF exits
    // for any reason, which kills every process assigned to it.
    static JOB: OnceLock<Option<Job>> = OnceLock::new();
    let job = JOB.get_or_init(|| unsafe {
        let handle = CreateJobObjectW(std::ptr::null(), std::ptr::null());
        if handle.is_null() {
            return None;
        }
        let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
        let ok = SetInformationJobObject(
            handle,
            JobObjectExtendedLimitInformation,
            &info as *const _ as *const _,
            std::mem::size_of_val(&info) as u32,
        );
        if ok == 0 {
            CloseHandle(handle);
            return None;
        }
        Some(Job(handle))
    });
    if let (Some(job), Some(process)) = (job, child.raw_handle()) {
        unsafe { AssignProcessToJobObject(job.0, process as HANDLE) };
    }
}

#[cfg(not(windows))]
fn tie_to_this_process(_: &Child) {}

/// Where a model file lives.
pub fn model_path(ai_dir: &Path, file_name: &str) -> PathBuf {
    ai_dir.join("models").join(file_name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_device_list() {
        let text = "ggml_vulkan: Found 1 Vulkan devices:\nAvailable devices:\n  Vulkan0: NVIDIA GeForce RTX 3070 Ti (8231 MiB, 7335 MiB free)\n  Metal: Apple M2 (16384 MiB, 12000 MiB free)\n";
        assert_eq!(
            parse_devices(text),
            vec![
                Device {
                    id: "Vulkan0".into(),
                    name: "NVIDIA GeForce RTX 3070 Ti".into(),
                    memory_mib: Some(8231)
                },
                Device {
                    id: "Metal".into(),
                    name: "Apple M2".into(),
                    memory_mib: Some(16384)
                },
            ]
        );
        assert!(parse_devices("Available devices:\n").is_empty());
    }

    #[test]
    fn random_keys_differ() {
        let (a, b) = (random_key(), random_key());
        assert_eq!(a.len(), 48);
        assert_ne!(a, b);
    }
}
