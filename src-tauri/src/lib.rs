mod http_client;

use http_client::{execute_llm_chat_stream, execute_llm_test, LlmChatResult, LlmTestResult};
use keyring::Entry;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serialport::SerialPort;
use std::collections::HashMap;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State};

const KEYRING_SERVICE: &str = "com.embeddedmentor.workbench.providers";
const STATE_KV_KEY: &str = "root_v23";

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// 优先按 UTF-8 解码；若非合法 UTF-8，在 Windows 下自动回退系统 ANSI 代码页（如中文 Windows 的 GBK/CP936）
#[cfg(windows)]
fn decode_console_bytes(bytes: &[u8]) -> String {
    if bytes.is_empty() {
        return String::new();
    }
    if let Ok(s) = std::str::from_utf8(bytes) {
        return s.to_string();
    }
    const CP_ACP: u32 = 0;
    extern "system" {
        fn MultiByteToWideChar(
            code_page: u32,
            dw_flags: u32,
            lp_multi_byte_str: *const u8,
            cb_multi_byte: i32,
            lp_wide_char_str: *mut u16,
            cch_wide_char: i32,
        ) -> i32;
    }
    unsafe {
        let len = MultiByteToWideChar(
            CP_ACP,
            0,
            bytes.as_ptr(),
            bytes.len() as i32,
            std::ptr::null_mut(),
            0,
        );
        if len > 0 {
            let mut wide = vec![0u16; len as usize];
            let written = MultiByteToWideChar(
                CP_ACP,
                0,
                bytes.as_ptr(),
                bytes.len() as i32,
                wide.as_mut_ptr(),
                len,
            );
            if written > 0 {
                return String::from_utf16_lossy(&wide[..written as usize]);
            }
        }
    }
    String::from_utf8_lossy(bytes).to_string()
}

#[cfg(not(windows))]
fn decode_console_bytes(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes).to_string()
}

/// 增量流式字节解码：妥善处理跨串口分片的多字节 UTF-8 与 GBK 汉字，不产生乱码
fn decode_stream_chunk(pending: &mut Vec<u8>, incoming: &[u8]) -> String {
    pending.extend_from_slice(incoming);
    if pending.is_empty() {
        return String::new();
    }

    // 优先按 UTF-8 增量解码
    match std::str::from_utf8(pending) {
        Ok(s) => {
            let out = s.to_string();
            pending.clear();
            return out;
        }
        Err(e) => {
            let valid_up_to = e.valid_up_to();
            if e.error_len().is_none() {
                // 尾部存在未传完的多字节 UTF-8 序列（1~3 字节），先输出合法前缀，剩余留待下一包
                let mut out = String::new();
                if valid_up_to > 0 {
                    out.push_str(std::str::from_utf8(&pending[..valid_up_to]).unwrap_or(""));
                }
                let tail = pending[valid_up_to..].to_vec();
                *pending = tail;
                return out;
            }
        }
    }

    // 非合法 UTF-8：按中文 Windows GBK/CP936 双字节边界处理
    // 若末尾为悬空的 GBK 首字节（0x81..=0xFE）且非配对双字节，留待下一包
    let mut keep_tail = 0usize;
    let mut i = 0usize;
    while i < pending.len() {
        let b = pending[i];
        if b < 0x80 {
            i += 1;
        } else if (0x81..=0xFE).contains(&b) {
            if i + 1 < pending.len() {
                i += 2;
            } else {
                keep_tail = 1;
                break;
            }
        } else {
            i += 1;
        }
    }
    let decode_len = pending.len() - keep_tail;
    let out = if decode_len > 0 {
        decode_console_bytes(&pending[..decode_len])
    } else {
        String::new()
    };
    let tail = pending[decode_len..].to_vec();
    *pending = tail;
    out
}

pub struct SerialState {
    port: Arc<Mutex<Option<Box<dyn SerialPort>>>>,
    generation: Arc<AtomicU64>,
    reader_handle: Mutex<Option<thread::JoinHandle<()>>>,
}

impl Default for SerialState {
    fn default() -> Self {
        Self {
            port: Arc::new(Mutex::new(None)),
            generation: Arc::new(AtomicU64::new(0)),
            reader_handle: Mutex::new(None),
        }
    }
}

pub struct CommandState {
    running_pid: Arc<Mutex<Option<u32>>>,
    cancelled: Arc<AtomicBool>,
}

impl Default for CommandState {
    fn default() -> Self {
        Self {
            running_pid: Arc::new(Mutex::new(None)),
            cancelled: Arc::new(AtomicBool::new(false)),
        }
    }
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectSourceSample {
    pub file: String,
    pub rel_path: String,
    pub content: String,
}

#[derive(Debug, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ProjectKeyParams {
    pub clock_mhz: Option<String>,
    pub baud_rates: Vec<u32>,
    pub timer_configs: Vec<String>,
    pub dma_channels: Vec<String>,
    pub i2c_speeds: Vec<String>,
    pub spi_modes: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectProfile {
    pub chip: String,
    pub build_cmd: String,
    pub flash_cmd: String,
    pub serial_port: String,
    pub baud_rate: u32,
    pub peripherals: Vec<String>,
    pub structure_summary: String,
    pub detected_files: Vec<String>,
    pub key_params: Option<ProjectKeyParams>,
    pub source_samples: Option<Vec<ProjectSourceSample>>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedProjectResult {
    pub project_type: String,
    pub suggested_name: String,
    pub profile: ProjectProfile,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandExecResult {
    pub success: bool,
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
    pub duration_ms: u128,
    pub timed_out: bool,
    pub cancelled: bool,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileTreeNode {
    pub name: String,
    pub path: String,
    pub rel_path: String,
    pub is_dir: bool,
    pub children: Option<Vec<FileTreeNode>>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SerialPortInfo {
    pub name: String,
    pub label: String,
}

pub struct FreshSessionState {
    pub is_fresh: bool,
    pub fresh_db_path: Option<PathBuf>,
    pub fresh_keys: Mutex<HashMap<String, String>>,
}

impl FreshSessionState {
    pub fn from_env() -> Self {
        let is_fresh = std::env::args().any(|a| a == "--fresh");
        let fresh_db_path = if is_fresh {
            let p = resolve_app_db_path(Path::new(""), true, std::process::id());
            cleanup_fresh_db(&p);
            Some(p)
        } else {
            None
        };
        Self {
            is_fresh,
            fresh_db_path,
            fresh_keys: Mutex::new(HashMap::new()),
        }
    }
}

fn resolve_app_db_path(normal_dir: &Path, fresh_mode: bool, pid: u32) -> PathBuf {
    if fresh_mode {
        std::env::temp_dir().join(format!("embedded_mentor_fresh_{pid}.db"))
    } else {
        normal_dir.join("embedded_mentor.db")
    }
}

fn cleanup_fresh_db(path: &Path) {
    let _ = fs::remove_file(path);
    let mut wal = path.as_os_str().to_os_string();
    wal.push("-wal");
    let _ = fs::remove_file(PathBuf::from(wal));
    let mut shm = path.as_os_str().to_os_string();
    shm.push("-shm");
    let _ = fs::remove_file(PathBuf::from(shm));
}

fn db_path(app: &AppHandle, fresh: &FreshSessionState) -> Result<PathBuf, String> {
    if fresh.is_fresh {
        if let Some(ref p) = fresh.fresh_db_path {
            if let Some(parent) = p.parent() {
                fs::create_dir_all(parent).map_err(|e| format!("创建临时数据目录失败: {e}"))?;
            }
            return Ok(p.clone());
        }
    }
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("无法获取应用数据目录: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("创建数据目录失败: {e}"))?;
    Ok(resolve_app_db_path(&dir, false, std::process::id()))
}

fn open_db_at(path: &Path) -> Result<Connection, String> {
    let conn = Connection::open(path).map_err(|e| format!("打开 SQLite 失败: {e}"))?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS app_state_kv (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );",
    )
    .map_err(|e| format!("初始化 SQLite 表失败: {e}"))?;
    Ok(conn)
}

fn save_state_to_db(path: &Path, json_state: &str) -> Result<(), String> {
    let conn = open_db_at(path)?;
    conn.execute(
        "INSERT INTO app_state_kv (key, value, updated_at) VALUES (?1, ?2, CURRENT_TIMESTAMP)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP",
        params![STATE_KV_KEY, json_state],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

fn load_state_from_db(path: &Path) -> Result<Option<String>, String> {
    let conn = open_db_at(path)?;
    let mut stmt = conn
        .prepare("SELECT value FROM app_state_kv WHERE key = ?1")
        .map_err(|e| e.to_string())?;
    let mut rows = stmt.query(params![STATE_KV_KEY]).map_err(|e| e.to_string())?;
    if let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let val: String = row.get(0).map_err(|e| e.to_string())?;
        Ok(Some(val))
    } else {
        Ok(None)
    }
}

fn clear_state_in_db(path: &Path) -> Result<(), String> {
    let conn = open_db_at(path)?;
    conn.execute("DELETE FROM app_state_kv", [])
        .map_err(|e| e.to_string())?;
    Ok(())
}

fn set_provider_key_internal(provider_id: &str, api_key: &str) -> Result<(), String> {
    let entry = Entry::new(KEYRING_SERVICE, provider_id).map_err(|e| e.to_string())?;
    entry.set_password(api_key).map_err(|e| e.to_string())
}

fn delete_provider_key_internal(provider_id: &str) -> Result<(), String> {
    let entry = Entry::new(KEYRING_SERVICE, provider_id).map_err(|e| e.to_string())?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn set_provider_key(
    provider_id: String,
    api_key: String,
    fresh: State<'_, FreshSessionState>,
) -> Result<(), String> {
    if fresh.is_fresh {
        let mut map = fresh.fresh_keys.lock().map_err(|e| e.to_string())?;
        map.insert(provider_id, api_key);
        return Ok(());
    }
    set_provider_key_internal(&provider_id, &api_key)
}

fn read_provider_key_internal(provider_id: &str) -> Result<Option<String>, String> {
    let entry = Entry::new(KEYRING_SERVICE, provider_id).map_err(|e| e.to_string())?;
    match entry.get_password() {
        Ok(secret) => Ok(Some(secret)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

fn read_provider_key_for_session(
    provider_id: &str,
    fresh: &FreshSessionState,
) -> Result<Option<String>, String> {
    if fresh.is_fresh {
        let map = fresh.fresh_keys.lock().map_err(|e| e.to_string())?;
        return Ok(map.get(provider_id).cloned());
    }
    read_provider_key_internal(provider_id)
}

/// 前端禁止获取明文 API Key，后端只暴露布尔状态查询
#[tauri::command]
fn has_provider_key(
    provider_id: String,
    fresh: State<'_, FreshSessionState>,
) -> Result<bool, String> {
    Ok(matches!(
        read_provider_key_for_session(&provider_id, &fresh)?,
        Some(secret) if !secret.trim().is_empty()
    ))
}

#[tauri::command]
fn delete_provider_key(
    provider_id: String,
    fresh: State<'_, FreshSessionState>,
) -> Result<(), String> {
    if fresh.is_fresh {
        let mut map = fresh.fresh_keys.lock().map_err(|e| e.to_string())?;
        map.remove(&provider_id);
        return Ok(());
    }
    delete_provider_key_internal(&provider_id)
}

#[tauri::command]
fn save_app_state(
    app: AppHandle,
    json_state: String,
    fresh: State<'_, FreshSessionState>,
) -> Result<(), String> {
    let path = db_path(&app, &fresh)?;
    save_state_to_db(&path, &json_state)
}

#[tauri::command]
fn load_app_state(
    app: AppHandle,
    fresh: State<'_, FreshSessionState>,
) -> Result<Option<String>, String> {
    let path = db_path(&app, &fresh)?;
    load_state_from_db(&path)
}

#[tauri::command]
fn clear_app_state(
    app: AppHandle,
    fresh: State<'_, FreshSessionState>,
) -> Result<(), String> {
    let path = db_path(&app, &fresh)?;
    clear_state_in_db(&path)
}

// ---------- 文件树、源码读写（对标 Embedist 真 IDE 骨架） ----------
const SKIP_DIRS: &[&str] = &[
    ".git",
    "node_modules",
    "target",
    "build",
    ".pio",
    ".vscode",
    "__pycache__",
    "dist",
    "Debug",
    "Release",
    "Objects",
    "Listings",
];

fn build_tree_recursive(root: &Path, dir: &Path, depth: usize) -> Vec<FileTreeNode> {
    if depth > 4 {
        return vec![];
    }
    let mut dirs = Vec::new();
    let mut files = Vec::new();
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten().take(120) {
            let p = entry.path();
            let name = match entry.file_name().to_str() {
                Some(s) => s.to_string(),
                None => continue,
            };
            let rel_path = p
                .strip_prefix(root)
                .unwrap_or(&p)
                .to_string_lossy()
                .replace('\\', "/");
            if p.is_dir() {
                if SKIP_DIRS.iter().any(|s| s.eq_ignore_ascii_case(&name)) {
                    continue;
                }
                let children = build_tree_recursive(root, &p, depth + 1);
                dirs.push(FileTreeNode {
                    name,
                    path: p.to_string_lossy().to_string(),
                    rel_path,
                    is_dir: true,
                    children: Some(children),
                });
            } else {
                files.push(FileTreeNode {
                    name,
                    path: p.to_string_lossy().to_string(),
                    rel_path,
                    is_dir: false,
                    children: None,
                });
            }
        }
    }
    dirs.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    files.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    dirs.extend(files);
    dirs
}

#[tauri::command]
fn list_project_tree(root_path: String) -> Result<Vec<FileTreeNode>, String> {
    let root = Path::new(&root_path);
    if !root.exists() || !root.is_dir() {
        return Ok(vec![]);
    }
    Ok(build_tree_recursive(root, root, 0))
}

#[tauri::command]
fn read_project_file(path: String) -> Result<String, String> {
    let meta = fs::metadata(&path).map_err(|e| format!("无法读取文件信息: {e}"))?;
    if meta.len() > 2 * 1024 * 1024 {
        return Err("文件超过 2MB，暂不支持在内置编辑器中直接打开".into());
    }
    fs::read_to_string(&path).map_err(|e| format!("读取文件失败: {e}"))
}

#[tauri::command]
fn check_workspace_conflicts(
    root_path: String,
    rel_paths: Vec<String>,
) -> Result<Vec<String>, String> {
    let trimmed = root_path.trim();
    if trimmed.is_empty() {
        return Ok(vec![]);
    }
    let root = Path::new(trimmed);
    if !root.exists() {
        return Ok(vec![]);
    }
    let mut conflicts = Vec::new();
    for rel in rel_paths {
        let norm = rel.trim().trim_start_matches(['/', '\\']);
        if norm.is_empty() {
            continue;
        }
        let target = root.join(norm.replace('/', "\\"));
        if target.exists() {
            conflicts.push(norm.replace('\\', "/"));
        }
    }
    Ok(conflicts)
}

#[tauri::command]
fn path_exists_dir(path: String) -> bool {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return false;
    }
    let p = Path::new(trimmed);
    p.exists() && p.is_dir()
}

#[tauri::command]
fn init_project_workspace(
    root_path: String,
    project_name: String,
    chip: String,
    project_type: String,
) -> Result<String, String> {
    let trimmed = root_path.trim();
    if trimmed.is_empty() {
        return Err("未指定工程目录，请先选择一个真实文件夹".into());
    }
    let root = Path::new(trimmed);
    fs::create_dir_all(root).map_err(|e| {
        format!("无法创建工程目录「{trimmed}」：{e}（请检查磁盘权限或换一个可写目录）")
    })?;

    // 若目录内尚无源码文件，生成可编辑的真落盘初始骨架（绝不覆盖已有文件）
    let has_any_file = fs::read_dir(root)
        .map(|mut rd| rd.next().is_some())
        .unwrap_or(false);

    if !has_any_file {
        let safe_chip = if chip.trim().is_empty() {
            "STM32 / Generic MCU"
        } else {
            chip.trim()
        };
        let safe_name = if project_name.trim().is_empty() {
            "embedded_project"
        } else {
            project_name.trim()
        };
        let src_dir = root.join("Core").join("Src");
        fs::create_dir_all(&src_dir)
            .map_err(|e| format!("创建工程子目录失败：{e}"))?;

        let main_c = src_dir.join("main.c");
        if !main_c.exists() {
            let content = format!(
                "/* {} ({}) 主程序入口 */\n#include <stdint.h>\n#include <stdio.h>\n\nint main(void) {{\n    // 初始化系统时钟与串口外设\n    printf(\"[BOOT_OK] {} ready\\r\\n\");\n    while (1) {{\n        // 主循环任务\n    }}\n}}\n",
                safe_name, safe_chip, safe_chip
            );
            fs::write(&main_c, content)
                .map_err(|e| format!("写入初始 main.c 失败：{e}"))?;
        }

        let uart_c = src_dir.join("uart_proto.c");
        if !uart_c.exists() {
            let content = "#include <stdint.h>\n#include <stddef.h>\n\n#define BUF_SIZE 256\nstatic uint8_t rx_buf[BUF_SIZE];\nstatic volatile uint16_t write_pos = 0;\nstatic uint16_t read_pos = 0;\n\nvoid uart_idle_process(void) {\n    uint16_t len = (write_pos >= read_pos)\n        ? (write_pos - read_pos)\n        : (BUF_SIZE - read_pos + write_pos);\n    if (len == 0) return;\n    read_pos = write_pos;\n}\n";
            fs::write(&uart_c, content)
                .map_err(|e| format!("写入初始 uart_proto.c 失败：{e}"))?;
        }

        if project_type == "cmake" || project_type == "generic" || project_type == "stm32cubeide" {
            let cmake = root.join("CMakeLists.txt");
            if !cmake.exists() {
                let content = "cmake_minimum_required(VERSION 3.20)\nproject(embedded_firmware C)\nadd_executable(firmware.elf Core/Src/main.c Core/Src/uart_proto.c)\n";
                fs::write(&cmake, content)
                    .map_err(|e| format!("写入 CMakeLists.txt 失败：{e}"))?;
            }
        }
    }

    let final_path = fs::canonicalize(root)
        .map(|p| {
            let s = p.to_string_lossy().to_string();
            s.strip_prefix(r"\\?\").unwrap_or(&s).to_string()
        })
        .unwrap_or_else(|_| root.to_string_lossy().to_string());

    Ok(final_path)
}

#[tauri::command]
fn write_project_file(path: String, content: String) -> Result<(), String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("文件路径为空（当前为未落盘草稿），请点击「另存为」或「绑定文件夹落盘」".into());
    }
    let target = Path::new(trimmed);
    let parent = match target.parent() {
        Some(p) if !p.as_os_str().is_empty() => p,
        _ => {
            return Err(format!(
                "目标路径「{trimmed}」无效，请使用「另存为」选择真实目录"
            ));
        }
    };
    if !parent.exists() {
        return Err(format!(
            "保存失败：目录「{}」不存在（工程可能尚未落盘或原文件夹已被移动）。请点击工具栏「另存为」或「绑定目录落盘」。",
            parent.display()
        ));
    }
    fs::write(target, content).map_err(|e| match e.kind() {
        std::io::ErrorKind::PermissionDenied => {
            format!("保存失败：无权写入「{trimmed}」（文件可能只读或被占用），请尝试「另存为」到其他目录")
        }
        std::io::ErrorKind::NotFound => {
            format!("保存失败：目标路径「{trimmed}」不存在，请点击「另存为」或「绑定目录落盘」")
        }
        _ => format!("保存文件失败（{trimmed}）：{e}"),
    })
}

#[tauri::command]
fn write_text_file(path: String, content: String) -> Result<String, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("导出/保存路径不能为空".into());
    }
    let target = Path::new(trimmed);
    if let Some(parent) = target.parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("创建目标目录「{}」失败：{e}", parent.display()))?;
        }
    }
    fs::write(target, content)
        .map_err(|e| format!("写入文件「{trimmed}」失败：{e}"))?;
    Ok(trimmed.to_string())
}

#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("文件路径不能为空".into());
    }
    let meta = fs::metadata(trimmed)
        .map_err(|e| format!("无法访问文件「{trimmed}」：{e}"))?;
    if meta.len() > 10 * 1024 * 1024 {
        return Err("文本文件超过 10MB 限制".into());
    }
    let bytes = fs::read(trimmed).map_err(|e| format!("读取文件「{trimmed}」失败：{e}"))?;
    Ok(decode_console_bytes(&bytes))
}

fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0];
        let b1 = if chunk.len() > 1 { chunk[1] } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] } else { 0 };
        let n = ((b0 as u32) << 16) | ((b1 as u32) << 8) | (b2 as u32);
        out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((n >> 6) & 0x3F) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(n & 0x3F) as usize] as char
        } else {
            '='
        });
    }
    out
}

#[tauri::command]
fn read_binary_file_base64(path: String) -> Result<String, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("文件路径不能为空".into());
    }
    let meta = fs::metadata(trimmed)
        .map_err(|e| format!("无法访问文件「{trimmed}」：{e}"))?;
    if meta.len() > 40 * 1024 * 1024 {
        return Err("PDF 文件超过 40MB 限制，建议先拆分章节后再导入".into());
    }
    let bytes = fs::read(trimmed).map_err(|e| format!("读取二进制文件「{trimmed}」失败：{e}"))?;
    Ok(encode_base64(&bytes))
}

fn collect_top_entries(dir: &Path) -> Vec<String> {
    let mut out = Vec::new();
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten().take(80) {
            if let Some(name) = entry.file_name().to_str() {
                out.push(name.to_string());
            }
        }
    }
    out
}

fn collect_source_files_recursive(
    root: &Path,
    dir: &Path,
    depth: usize,
    out: &mut Vec<(String, String, PathBuf)>,
) {
    if depth > 4 || out.len() >= 45 {
        return;
    }
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            if out.len() >= 45 {
                break;
            }
            let p = entry.path();
            let name = match entry.file_name().to_str() {
                Some(s) => s.to_string(),
                None => continue,
            };
            if p.is_dir() {
                if SKIP_DIRS.iter().any(|s| s.eq_ignore_ascii_case(&name))
                    || name.eq_ignore_ascii_case("Drivers")
                    || name.eq_ignore_ascii_case("Middlewares")
                    || name.eq_ignore_ascii_case("CMSIS")
                {
                    continue;
                }
                collect_source_files_recursive(root, &p, depth + 1, out);
            } else {
                let lower = name.to_lowercase();
                let is_interesting = lower.ends_with(".c")
                    || lower.ends_with(".h")
                    || lower.ends_with(".cpp")
                    || lower.ends_with(".ino")
                    || lower.ends_with(".py")
                    || lower.ends_with(".uvprojx")
                    || lower == "cmakelists.txt"
                    || lower == "platformio.ini"
                    || lower == "sdkconfig";
                if is_interesting {
                    let rel = p
                        .strip_prefix(root)
                        .unwrap_or(&p)
                        .to_string_lossy()
                        .replace('\\', "/");
                    out.push((name, rel, p));
                }
            }
        }
    }
}

fn extract_after_eq_u32(line: &str) -> Option<u32> {
    let rhs = line.split('=').nth(1)?;
    let digits: String = rhs
        .chars()
        .skip_while(|c| !c.is_ascii_digit())
        .take_while(|c| c.is_ascii_digit())
        .collect();
    digits.parse::<u32>().ok()
}

fn extract_chip_token(text: &str) -> Option<String> {
    for raw in text.split(|c: char| !c.is_ascii_alphanumeric() && c != '-' && c != '_') {
        let up = raw.to_uppercase();
        if (up.starts_with("STM32") && up.len() >= 9 && up.len() <= 14)
            || (up.starts_with("ESP32") && up.len() >= 5 && up.len() <= 10)
            || (up.starts_with("GD32") && up.len() >= 8 && up.len() <= 13)
            || (up.starts_with("NRF52") && up.len() >= 7)
            || up.starts_with("RK3568")
            || up.starts_with("RP2040")
        {
            return Some(up);
        }
    }
    None
}

fn analyze_project_sources(
    root: &Path,
) -> (Option<String>, Vec<String>, ProjectKeyParams, Vec<ProjectSourceSample>, usize) {
    let mut found = Vec::new();
    collect_source_files_recursive(root, root, 0, &mut found);
    let total_src = found.len();

    let mut detected_chip: Option<String> = None;
    let mut periph_set: Vec<String> = Vec::new();
    let mut add_periph = |p: &str| {
        if !periph_set.iter().any(|x| x == p) {
            periph_set.push(p.to_string());
        }
    };

    let mut key_params = ProjectKeyParams::default();
    let mut samples: Vec<(i32, ProjectSourceSample)> = Vec::new();

    for (name, rel, path) in &found {
        let meta = match fs::metadata(path) {
            Ok(m) if m.len() <= 512 * 1024 => m,
            _ => continue,
        };
        let _ = meta;
        let content = match fs::read_to_string(path) {
            Ok(s) => s,
            Err(_) => continue,
        };

        // 1. 提取芯片型号
        if detected_chip.is_none() {
            if name.to_lowercase().ends_with(".uvprojx") {
                if let Some(pos) = content.find("<Device>") {
                    let rest = &content[pos + 8..];
                    if let Some(end) = rest.find("</Device>") {
                        let dev = rest[..end].trim();
                        if !dev.is_empty() {
                            detected_chip = Some(dev.to_string());
                        }
                    }
                }
            }
            if detected_chip.is_none() {
                detected_chip = extract_chip_token(&content);
            }
        }

        // 2. 提取外设清单
        let up = content.to_uppercase();
        if up.contains("USART") || up.contains("HAL_UART") || up.contains("UART_") {
            add_periph("USART/UART");
        }
        if up.contains("DMA1_") || up.contains("DMA2_") || up.contains("HAL_DMA") || up.contains("HDMA") {
            add_periph("DMA");
        }
        if up.contains("HAL_TIM") || up.contains("TIM_OC") || up.contains("TIM1") || up.contains("TIM2") || up.contains("TIM3") {
            add_periph("TIM/PWM");
        }
        if up.contains("HAL_I2C") || up.contains("I2C1") || up.contains("I2C_MASTER") {
            add_periph("I2C");
        }
        if up.contains("HAL_SPI") || up.contains("SPI1") || up.contains("SPI_BUS") {
            add_periph("SPI");
        }
        if up.contains("HAL_ADC") || up.contains("ADC1") {
            add_periph("ADC");
        }
        if up.contains("HAL_GPIO") || up.contains("GPIO_PIN") || up.contains("GPIO_SET") {
            add_periph("GPIO");
        }
        if up.contains("IWDG") || up.contains("WWDG") || up.contains("ESP_TASK_WDT") {
            add_periph("Watchdog");
        }
        if up.contains("FREERTOS") || up.contains("XTASKCREATE") {
            add_periph("FreeRTOS");
        }

        // 3. 提取关键参数（时钟/波特率/定时器/DMA通道/I2C速率）
        let mut last_psc: Option<u32> = None;
        for line in content.lines() {
            let trimmed = line.trim();
            if key_params.clock_mhz.is_none() {
                if trimmed.contains("72000000") || trimmed.contains("RCC_PLL_MUL9") {
                    key_params.clock_mhz = Some("72 MHz".into());
                } else if trimmed.contains("168000000") {
                    key_params.clock_mhz = Some("168 MHz".into());
                } else if trimmed.contains("84000000") {
                    key_params.clock_mhz = Some("84 MHz".into());
                } else if trimmed.contains("CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ=240") || trimmed.contains("240000000") {
                    key_params.clock_mhz = Some("240 MHz".into());
                } else if trimmed.contains("CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ=160") {
                    key_params.clock_mhz = Some("160 MHz".into());
                }
            }

            if trimmed.contains("BaudRate") || trimmed.contains("baud_rate") {
                if let Some(b) = extract_after_eq_u32(trimmed) {
                    if (1200..=3000000).contains(&b) && !key_params.baud_rates.contains(&b) {
                        key_params.baud_rates.push(b);
                    }
                }
            }

            if trimmed.contains("Prescaler") {
                last_psc = extract_after_eq_u32(trimmed);
            }
            if trimmed.contains("Period") {
                if let Some(arr) = extract_after_eq_u32(trimmed) {
                    let cfg = match last_psc {
                        Some(psc) => format!("PSC={psc}, ARR={arr}"),
                        None => format!("ARR={arr}"),
                    };
                    if !key_params.timer_configs.contains(&cfg) && key_params.timer_configs.len() < 4 {
                        key_params.timer_configs.push(cfg);
                    }
                    last_psc = None;
                }
            }

            if trimmed.contains("DMA1_Channel") || trimmed.contains("DMA2_Stream") || trimmed.contains("DMA_CIRCULAR") {
                for tok in trimmed.split(|c: char| !c.is_ascii_alphanumeric() && c != '_') {
                    if (tok.starts_with("DMA1_Channel") || tok.starts_with("DMA2_Stream") || tok == "DMA_CIRCULAR" || tok == "DMA_NORMAL")
                        && !key_params.dma_channels.iter().any(|x| x == tok)
                        && key_params.dma_channels.len() < 6
                    {
                        key_params.dma_channels.push(tok.to_string());
                    }
                }
            }

            if trimmed.contains("ClockSpeed") || trimmed.contains("clk_speed") {
                if let Some(spd) = extract_after_eq_u32(trimmed) {
                    let label = if spd >= 1000 { format!("{} kHz", spd / 1000) } else { format!("{spd} Hz") };
                    if !key_params.i2c_speeds.contains(&label) && key_params.i2c_speeds.len() < 3 {
                        key_params.i2c_speeds.push(label);
                    }
                }
            }
        }

        // 4. 挑选最具代表性的真实源码文件供前端自动出题
        let lower = name.to_lowercase();
        if lower.ends_with(".c") || lower.ends_with(".cpp") || lower.ends_with(".ino") || lower.ends_with(".py") {
            let mut priority = 10;
            if lower.starts_with("main.") { priority += 100; }
            if lower.contains("usart") || lower.contains("uart") { priority += 60; }
            if lower.contains("dma") { priority += 55; }
            if lower.contains("tim") || lower.contains("pwm") { priority += 50; }
            if lower.contains("i2c") || lower.contains("spi") { priority += 45; }
            if lower.contains("_it.") { priority += 40; }
            let snippet: String = content.chars().take(3200).collect();
            samples.push((
                priority,
                ProjectSourceSample {
                    file: name.clone(),
                    rel_path: rel.clone(),
                    content: snippet,
                },
            ));
        }
    }

    samples.sort_by(|a, b| b.0.cmp(&a.0));
    let top_samples = samples.into_iter().take(6).map(|(_, s)| s).collect();

    (detected_chip, periph_set, key_params, top_samples, total_src)
}

#[tauri::command]
fn detect_hardware_project(path: String) -> Result<DetectedProjectResult, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err("请先选择或填写本地工程目录路径".into());
    }
    let root = Path::new(trimmed);
    if !root.exists() || !root.is_dir() {
        return Err(format!(
            "导入失败：工程目录「{trimmed}」不存在或不是有效文件夹，请核对路径后重试（系统不会在导入模式下自动创建目录）。"
        ));
    }

    let suggested_name = root
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("硬件工程")
        .to_string();

    let files = collect_top_entries(root);
    let find_ext = |ext: &str| {
        files
            .iter()
            .find(|f| f.to_lowercase().ends_with(ext))
            .cloned()
    };
    let has_ext = |ext: &str| find_ext(ext).is_some();
    let has_name = |name: &str| files.iter().any(|f| f.eq_ignore_ascii_case(name));

    let (project_type, default_chip, build_cmd, flash_cmd, default_peripherals): (
        &str,
        &str,
        String,
        String,
        Vec<String>,
    ) = if let Some(uvproj) = find_ext(".uvprojx") {
        (
            "keil",
            "STM32 / ARM Cortex-M (Keil MDK)",
            format!("UV4.exe -b \"{uvproj}\" -o build.log"),
            format!("UV4.exe -f \"{uvproj}\" -o flash.log"),
            vec!["USART".into(), "GPIO".into(), "TIM".into()],
        )
    } else if has_name("platformio.ini") {
        (
            "platformio",
            "PlatformIO Target MCU",
            "pio run".into(),
            "pio run -t upload".into(),
            vec!["UART".into(), "I2C".into(), "SPI".into()],
        )
    } else if has_name("package.xml") || root.join("src").join("package.xml").exists() {
        (
            "ros2",
            "Linux / ROS 2 Workspace",
            "colcon build --symlink-install".into(),
            "ros2 launch bringup.launch.py".into(),
            vec!["UART".into(), "USB".into(), "ROS2 Topics".into()],
        )
    } else if has_name("sdkconfig") || has_name("idf_component.yml") {
        (
            "esp-idf",
            "Espressif ESP32 (ESP-IDF)",
            "idf.py build".into(),
            "idf.py flash".into(),
            vec!["UART0".into(), "Wi-Fi".into(), "I2C".into()],
        )
    } else if has_name("CMakeLists.txt") {
        (
            "cmake",
            "STM32 / Embedded CMake Target",
            "cmake --build build".into(),
            "openocd -f interface/stlink.cfg -f target/stm32f1x.cfg -c \"program build/firmware.elf verify reset exit\"".into(),
            vec!["USART1".into(), "TIM".into(), "DMA".into()],
        )
    } else if has_name(".cproject") || has_name(".project") {
        (
            "stm32cubeide",
            "STM32CubeIDE Project",
            "make -C Debug all".into(),
            "STM32_Programmer_CLI -c port=SWD -w Debug/firmware.elf -v -rst".into(),
            vec!["USART".into(), "TIM".into(), "I2C".into()],
        )
    } else if has_ext(".ino") {
        (
            "arduino",
            "Arduino Sketch",
            "arduino-cli compile".into(),
            "arduino-cli upload".into(),
            vec!["Serial".into(), "GPIO".into()],
        )
    } else if has_ext(".kicad_pro") {
        (
            "kicad",
            "KiCad Hardware Schematic / PCB",
            "".into(),
            "".into(),
            vec!["Schematic".into(), "PCB".into()],
        )
    } else {
        ("generic", "通用硬件工程（已安全降级）", "".into(), "".into(), vec![])
    };

    let (scanned_chip, scanned_periphs, key_params, source_samples, total_src) =
        analyze_project_sources(root);

    let final_chip = scanned_chip.unwrap_or_else(|| default_chip.to_string());
    let final_peripherals = if !scanned_periphs.is_empty() {
        scanned_periphs
    } else {
        default_peripherals
    };
    let final_baud = key_params.baud_rates.first().copied().unwrap_or(115200);

    let mut param_notes = Vec::new();
    if let Some(ref clk) = key_params.clock_mhz {
        param_notes.push(format!("主频 {clk}"));
    }
    if !key_params.baud_rates.is_empty() {
        param_notes.push(format!("波特率 {} bps", final_baud));
    }
    if !key_params.timer_configs.is_empty() {
        param_notes.push(format!("定时器 {}", key_params.timer_configs.join(" / ")));
    }
    if !key_params.dma_channels.is_empty() {
        param_notes.push(format!("DMA {}", key_params.dma_channels.join(", ")));
    }

    let summary = if files.is_empty() {
        format!("目录暂未读取到特征文件，已按「{}」模式建立档案。", project_type)
    } else {
        format!(
            "识别为 {} 工程（芯片：{}），扫描 {} 个源码/配置文件；外设：[{}]；关键参数：{}。",
            project_type,
            final_chip,
            total_src,
            if final_peripherals.is_empty() {
                "待识别".into()
            } else {
                final_peripherals.join(", ")
            },
            if param_notes.is_empty() {
                "默认配置".into()
            } else {
                param_notes.join(" · ")
            }
        )
    };

    Ok(DetectedProjectResult {
        project_type: project_type.into(),
        suggested_name,
        profile: ProjectProfile {
            chip: final_chip,
            build_cmd: build_cmd.into(),
            flash_cmd: flash_cmd.into(),
            serial_port: "".into(),
            baud_rate: final_baud,
            peripherals: final_peripherals,
            structure_summary: summary,
            detected_files: files.into_iter().take(12).collect(),
            key_params: Some(key_params),
            source_samples: Some(source_samples),
        },
    })
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct HwCmdOutputPayload {
    run_id: String,
    stream: String,
    chunk: String,
}

fn kill_process_tree(pid: u32) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = Command::new("taskkill")
            .args(["/F", "/T", "/PID", &pid.to_string()])
            .creation_flags(CREATE_NO_WINDOW)
            .output();
    }
}

fn execute_hardware_command_blocking<F>(
    cwd: &str,
    command: &str,
    timeout_secs: u64,
    running_pid: Arc<Mutex<Option<u32>>>,
    cancelled: Arc<AtomicBool>,
    on_output: F,
) -> Result<CommandExecResult, String>
where
    F: Fn(&str, &str) + Send + Sync + 'static,
{
    let clean_cmd = command.trim();
    if clean_cmd.is_empty() {
        return Ok(CommandExecResult {
            success: false,
            exit_code: -1,
            stdout: String::new(),
            stderr: "构建/烧录命令为空，请先在工程档案中配置对应命令。".into(),
            duration_ms: 0,
            timed_out: false,
            cancelled: false,
        });
    }

    let clean_cwd = cwd.trim();
    if clean_cwd.is_empty() || !Path::new(clean_cwd).is_dir() {
        return Ok(CommandExecResult {
            success: false,
            exit_code: -1,
            stdout: String::new(),
            stderr: format!(
                "工程目录不存在或尚未落盘（{}），请先在编辑器中点击「绑定目录落盘」或导入真实本地工程后再执行命令。",
                if clean_cwd.is_empty() { "未绑定目录" } else { clean_cwd }
            ),
            duration_ms: 0,
            timed_out: false,
            cancelled: false,
        });
    }

    // CMake 缺失 build 目录前置引导
    let lower_cmd = clean_cmd.to_ascii_lowercase();
    if lower_cmd.contains("cmake") && lower_cmd.contains("--build") {
        let tokens: Vec<&str> = clean_cmd.split_whitespace().collect();
        if let Some(pos) = tokens.iter().position(|t| t.eq_ignore_ascii_case("--build")) {
            if let Some(build_dir_name) = tokens.get(pos + 1) {
                let bdir = Path::new(clean_cwd).join(build_dir_name.trim_matches('"'));
                if !bdir.exists() {
                    let msg = format!(
                        "未检测到 CMake 构建目录「{}」。请先在工程根目录执行 CMake configure 生成构建目录，例如：\n  cmake -S . -B {} -G Ninja\n（或 cmake -S . -B {}），然后再执行编译。",
                        build_dir_name, build_dir_name, build_dir_name
                    );
                    on_output("stderr", &msg);
                    return Ok(CommandExecResult {
                        success: false,
                        exit_code: -1,
                        stdout: String::new(),
                        stderr: msg,
                        duration_ms: 0,
                        timed_out: false,
                        cancelled: false,
                    });
                }
            }
        }
    }

    cancelled.store(false, Ordering::SeqCst);
    let start = Instant::now();
    let mut cmd = Command::new("cmd");
    cmd.args(["/C", clean_cmd])
        .current_dir(clean_cwd)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = cmd.spawn().map_err(|e| format!("启动子进程失败: {e}"))?;
    let pid = child.id();
    if let Ok(mut g) = running_pid.lock() {
        *g = Some(pid);
    }

    let cb = Arc::new(on_output);
    let stdout_pipe = child.stdout.take();
    let stderr_pipe = child.stderr.take();

    let cb_out = Arc::clone(&cb);
    let out_thread = thread::spawn(move || {
        let mut collected = String::new();
        if let Some(mut reader) = stdout_pipe {
            let mut buf = [0u8; 1024];
            let mut pending = Vec::new();
            loop {
                match reader.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => {
                        let chunk = decode_stream_chunk(&mut pending, &buf[..n]);
                        if !chunk.is_empty() {
                            collected.push_str(&chunk);
                            cb_out("stdout", &chunk);
                        }
                    }
                    Err(_) => break,
                }
            }
            if !pending.is_empty() {
                let tail = decode_console_bytes(&pending);
                collected.push_str(&tail);
                cb_out("stdout", &tail);
            }
        }
        collected
    });

    let cb_err = Arc::clone(&cb);
    let err_thread = thread::spawn(move || {
        let mut collected = String::new();
        if let Some(mut reader) = stderr_pipe {
            let mut buf = [0u8; 1024];
            let mut pending = Vec::new();
            loop {
                match reader.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => {
                        let chunk = decode_stream_chunk(&mut pending, &buf[..n]);
                        if !chunk.is_empty() {
                            collected.push_str(&chunk);
                            cb_err("stderr", &chunk);
                        }
                    }
                    Err(_) => break,
                }
            }
            if !pending.is_empty() {
                let tail = decode_console_bytes(&pending);
                collected.push_str(&tail);
                cb_err("stderr", &tail);
            }
        }
        collected
    });

    let limit = Duration::from_secs(timeout_secs.clamp(2, 600));
    let mut timed_out = false;
    let mut was_cancelled = false;
    let mut exit_code: i32 = -1;
    let mut success = false;

    loop {
        if cancelled.load(Ordering::SeqCst) {
            was_cancelled = true;
            kill_process_tree(pid);
            let _ = child.kill();
            let _ = child.wait();
            break;
        }
        if start.elapsed() >= limit {
            timed_out = true;
            kill_process_tree(pid);
            let _ = child.kill();
            let _ = child.wait();
            break;
        }
        match child.try_wait() {
            Ok(Some(status)) => {
                success = status.success();
                exit_code = status.code().unwrap_or(-1);
                break;
            }
            Ok(None) => thread::sleep(Duration::from_millis(50)),
            Err(_) => break,
        }
    }

    if let Ok(mut g) = running_pid.lock() {
        *g = None;
    }

    let stdout_str = out_thread.join().unwrap_or_default();
    let mut stderr_str = err_thread.join().unwrap_or_default();
    if was_cancelled {
        let notice = "\n[已取消] 用户已手动中止当前构建/烧录命令。";
        stderr_str.push_str(notice);
        cb("stderr", notice);
    } else if timed_out {
        let notice = format!("\n[超时] 命令执行超过 {} 秒已自动中止。", limit.as_secs());
        stderr_str.push_str(&notice);
        cb("stderr", &notice);
    }

    Ok(CommandExecResult {
        success: success && !was_cancelled && !timed_out,
        exit_code,
        stdout: stdout_str,
        stderr: stderr_str,
        duration_ms: start.elapsed().as_millis(),
        timed_out,
        cancelled: was_cancelled,
    })
}

#[tauri::command]
async fn run_hardware_command(
    app: AppHandle,
    state: State<'_, CommandState>,
    run_id: String,
    cwd: String,
    command: String,
    timeout_secs: Option<u64>,
) -> Result<CommandExecResult, String> {
    let running_pid = Arc::clone(&state.running_pid);
    let cancelled = Arc::clone(&state.cancelled);
    let timeout = timeout_secs.unwrap_or(120);
    tauri::async_runtime::spawn_blocking(move || {
        execute_hardware_command_blocking(
            &cwd,
            &command,
            timeout,
            running_pid,
            cancelled,
            move |stream, chunk| {
                let _ = app.emit(
                    "hw-cmd-output",
                    HwCmdOutputPayload {
                        run_id: run_id.clone(),
                        stream: stream.to_string(),
                        chunk: chunk.to_string(),
                    },
                );
            },
        )
    })
    .await
    .map_err(|e| format!("命令执行线程异常: {e}"))?
}

#[tauri::command]
fn cancel_hardware_command(state: State<'_, CommandState>) -> Result<bool, String> {
    state.cancelled.store(true, Ordering::SeqCst);
    let pid_opt = state.running_pid.lock().map_err(|e| e.to_string())?.take();
    if let Some(pid) = pid_opt {
        kill_process_tree(pid);
        Ok(true)
    } else {
        Ok(false)
    }
}

fn ps_escape_single(s: &str) -> String {
    s.replace('\'', "''")
}

#[tauri::command]
fn pick_project_folder() -> Result<Option<String>, String> {
    let script = "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); Add-Type -AssemblyName System.Windows.Forms; $f = New-Object System.Windows.Forms.FolderBrowserDialog; $f.Description = '选择硬件工程根目录'; $f.ShowNewFolderButton = $true; if ($f.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $f.SelectedPath }";
    let mut cmd = Command::new("powershell");
    cmd.args(["-NoProfile", "-STA", "-Command", script]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let output = cmd
        .output()
        .map_err(|e| format!("打开目录选择框失败: {e}"))?;
    let path = decode_console_bytes(&output.stdout).trim().to_string();
    if path.is_empty() {
        Ok(None)
    } else {
        Ok(Some(path))
    }
}

#[tauri::command]
fn pick_open_file(title: String, filter: String) -> Result<Option<String>, String> {
    let t = ps_escape_single(if title.trim().is_empty() { "选择文件" } else { &title });
    let flt = ps_escape_single(if filter.trim().is_empty() {
        "所有文件 (*.*)|*.*"
    } else {
        &filter
    });
    let script = format!(
        "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.OpenFileDialog; $d.Title = '{t}'; $d.Filter = '{flt}'; if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {{ Write-Output $d.FileName }}"
    );
    let mut cmd = Command::new("powershell");
    cmd.args(["-NoProfile", "-STA", "-Command", &script]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let output = cmd
        .output()
        .map_err(|e| format!("打开文件选择框失败: {e}"))?;
    let path = decode_console_bytes(&output.stdout).trim().to_string();
    if path.is_empty() {
        Ok(None)
    } else {
        Ok(Some(path))
    }
}

#[tauri::command]
fn pick_save_file(
    title: String,
    default_name: String,
    filter: String,
) -> Result<Option<String>, String> {
    let t = ps_escape_single(if title.trim().is_empty() { "另存为" } else { &title });
    let dn = ps_escape_single(&default_name);
    let flt = ps_escape_single(if filter.trim().is_empty() {
        "所有文件 (*.*)|*.*"
    } else {
        &filter
    });
    let script = format!(
        "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.SaveFileDialog; $d.Title = '{t}'; $d.FileName = '{dn}'; $d.Filter = '{flt}'; $d.OverwritePrompt = $true; if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {{ Write-Output $d.FileName }}"
    );
    let mut cmd = Command::new("powershell");
    cmd.args(["-NoProfile", "-STA", "-Command", &script]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let output = cmd
        .output()
        .map_err(|e| format!("打开保存对话框失败: {e}"))?;
    let path = decode_console_bytes(&output.stdout).trim().to_string();
    if path.is_empty() {
        Ok(None)
    } else {
        Ok(Some(path))
    }
}

// ---------- 大模型 Rust 后端直连通路（测试连接 + SSE 流式对话） ----------
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LlmStreamChunkPayload {
    request_id: String,
    delta: String,
}

#[tauri::command]
async fn llm_test_connection(
    provider_id: String,
    base_url: String,
    model: String,
    api_format: String,
    preset: String,
    override_key: Option<String>,
    fresh: State<'_, FreshSessionState>,
) -> Result<LlmTestResult, String> {
    let key = match override_key.map(|k| k.trim().to_string()).filter(|k| !k.is_empty()) {
        Some(k) => k,
        None => read_provider_key_for_session(&provider_id, &fresh)
            .unwrap_or(None)
            .unwrap_or_default(),
    };
    tauri::async_runtime::spawn_blocking(move || {
        if preset != "ollama" && key.is_empty() {
            return LlmTestResult {
                ok: false,
                status: 0,
                latency_ms: 0,
                message: "未配置 API Key，请先填写并保存密钥后再测试连接".into(),
            };
        }
        execute_llm_test(&base_url, &model, &api_format, &key)
    })
    .await
    .map_err(|e| format!("测试连接线程异常: {e}"))
}

#[tauri::command]
async fn llm_chat_stream(
    app: AppHandle,
    request_id: String,
    provider_id: String,
    base_url: String,
    model: String,
    api_format: String,
    preset: String,
    system_prompt: String,
    user_prompt: String,
    fresh: State<'_, FreshSessionState>,
) -> Result<LlmChatResult, String> {
    let key = read_provider_key_for_session(&provider_id, &fresh)
        .unwrap_or(None)
        .unwrap_or_default();
    tauri::async_runtime::spawn_blocking(move || {
        if preset != "ollama" && key.is_empty() {
            return Err("当前主用模型未配置 API Key，请前往「系统设置」填写密钥".into());
        }
        execute_llm_chat_stream(
            &base_url,
            &model,
            &api_format,
            &key,
            &system_prompt,
            &user_prompt,
            |delta| {
                let _ = app.emit(
                    "llm-stream-chunk",
                    LlmStreamChunkPayload {
                        request_id: request_id.clone(),
                        delta: delta.to_string(),
                    },
                );
            },
        )
    })
    .await
    .map_err(|e| format!("模型对话线程异常: {e}"))?
}

// ---------- 真实串口监视器（对标 Embedist 底部实时串口流） ----------
#[tauri::command]
fn list_serial_ports() -> Result<Vec<SerialPortInfo>, String> {
    let ports = serialport::available_ports().map_err(|e| format!("扫描串口失败: {e}"))?;
    let mut result = Vec::new();
    for p in ports {
        let desc = match p.port_type {
            serialport::SerialPortType::UsbPort(info) => {
                let prod = info.product.unwrap_or_else(|| "USB Serial".into());
                format!("{} ({})", p.port_name, prod)
            }
            _ => p.port_name.clone(),
        };
        result.push(SerialPortInfo {
            name: p.port_name,
            label: desc,
        });
    }
    Ok(result)
}

fn stop_serial_internal(state: &SerialState) -> Result<u64, String> {
    let next_gen = state.generation.fetch_add(1, Ordering::SeqCst) + 1;
    {
        let mut guard = state.port.lock().map_err(|e| e.to_string())?;
        *guard = None;
    }
    let old_handle = {
        let mut hguard = state.reader_handle.lock().map_err(|e| e.to_string())?;
        hguard.take()
    };
    if let Some(handle) = old_handle {
        let _ = handle.join();
    }
    Ok(next_gen)
}

#[tauri::command]
fn serial_open(
    app: AppHandle,
    state: State<'_, SerialState>,
    port: String,
    baud_rate: u32,
) -> Result<(), String> {
    // 递增连接代次并 join 旧读线程，彻底消除重连竞态与端口句柄残留占用
    let my_gen = stop_serial_internal(&state)?;

    let opened = serialport::new(&port, baud_rate)
        .timeout(Duration::from_millis(80))
        .open()
        .map_err(|e| format!("无法打开串口 {port} @ {baud_rate}: {e}"))?;

    let mut reader = opened
        .try_clone()
        .map_err(|e| format!("克隆串口读句柄失败: {e}"))?;

    {
        let mut guard = state.port.lock().map_err(|e| e.to_string())?;
        *guard = Some(opened);
    }

    let gen_ref = Arc::clone(&state.generation);
    let handle = thread::spawn(move || {
        let mut buf = [0u8; 1024];
        let mut pending: Vec<u8> = Vec::new();
        while gen_ref.load(Ordering::SeqCst) == my_gen {
            match reader.read(&mut buf) {
                Ok(n) if n > 0 => {
                    if gen_ref.load(Ordering::SeqCst) != my_gen {
                        break;
                    }
                    let chunk = decode_stream_chunk(&mut pending, &buf[..n]);
                    if !chunk.is_empty() {
                        let _ = app.emit("serial-data", chunk);
                    }
                }
                Ok(_) => {}
                Err(ref e) if e.kind() == std::io::ErrorKind::TimedOut => {}
                Err(e) => {
                    if gen_ref.load(Ordering::SeqCst) == my_gen {
                        let _ = app.emit("serial-error", format!("串口读取中断: {e}"));
                    }
                    break;
                }
            }
        }
    });

    {
        let mut hguard = state.reader_handle.lock().map_err(|e| e.to_string())?;
        *hguard = Some(handle);
    }

    Ok(())
}

#[tauri::command]
fn serial_send(state: State<'_, SerialState>, data: String) -> Result<(), String> {
    let mut guard = state.port.lock().map_err(|e| e.to_string())?;
    if let Some(ref mut port) = *guard {
        port.write_all(data.as_bytes())
            .map_err(|e| format!("串口发送失败: {e}"))?;
        let _ = port.flush();
        Ok(())
    } else {
        Err("串口未连接".into())
    }
}

#[tauri::command]
fn serial_close(state: State<'_, SerialState>) -> Result<(), String> {
    let _ = stop_serial_internal(&state)?;
    Ok(())
}

#[tauri::command]
fn serial_save_log(app: AppHandle, project_name: String, content: String) -> Result<String, String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("serial_logs");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let safe_name: String = project_name
        .chars()
        .map(|c| if c.is_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let file_path = dir.join(format!("{}_{}.log", safe_name, ts));
    fs::write(&file_path, content).map_err(|e| format!("写入串口日志失败: {e}"))?;
    Ok(file_path.to_string_lossy().to_string())
}

/// 实机 exe 内置真 IO 通路自检（`embedded-mentor.exe --self-test-io`）
fn run_self_test_io() -> Result<(), String> {
    use std::net::TcpListener;

    let tmp_root = std::env::temp_dir().join(format!(
        "embedded_mentor_selftest_{}",
        std::process::id()
    ));
    let _ = fs::remove_dir_all(&tmp_root);
    fs::create_dir_all(&tmp_root).map_err(|e| format!("创建临时自检目录失败: {e}"))?;

    // 1. 新建工程落盘 + 改代码保存 + os-error-3 友好错误
    let proj_dir = tmp_root.join("new_stm32_proj");
    let canonical = init_project_workspace(
        proj_dir.to_string_lossy().to_string(),
        "STM32 测试工程".into(),
        "STM32F407".into(),
        "cmake".into(),
    )?;
    assert!(path_exists_dir(canonical.clone()), "新工程目录应真实存在");
    let tree = list_project_tree(canonical.clone())?;
    assert!(!tree.is_empty(), "文件树不应为空");
    let main_c_path = Path::new(&canonical).join("Core").join("Src").join("main.c");
    let orig = read_project_file(main_c_path.to_string_lossy().to_string())?;
    assert!(orig.contains("[BOOT_OK]"), "初始 main.c 内容异常");
    let edited = format!("{orig}\n// saved_by_real_io_test\n");
    write_project_file(main_c_path.to_string_lossy().to_string(), edited.clone())?;
    let read_back = fs::read_to_string(&main_c_path).map_err(|e| e.to_string())?;
    assert_eq!(read_back, edited, "磁盘回读应与保存内容完全一致");

    // 验证不存在目录时返回可读中文引导而非裸 os error 3
    let bad_path = tmp_root.join("non_existent_dir").join("a.c");
    let bad_res = write_project_file(bad_path.to_string_lossy().to_string(), "x".into());
    assert!(
        bad_res
            .as_ref()
            .err()
            .map(|e| e.contains("不存在") && e.contains("另存为"))
            .unwrap_or(false),
        "缺失目录应给出中文补救提示，实际: {:?}",
        bad_res
    );
    println!("[PASS IO-1] 文件落盘/读写/不存在目录友好报错与补救校验通过 ({canonical})");

    // 2. Rust WinHTTP 后端真 HTTP 测试连接 + 真 SSE 流式对话 + 401 错误映射
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| format!("绑定本地测试端口失败: {e}"))?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let srv_handle = thread::spawn(move || {
        for _ in 0..3 {
            if let Ok((mut stream, _)) = listener.accept() {
                let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
                let mut req_bytes = Vec::new();
                let mut tmp = [0u8; 2048];
                let mut header_end: Option<usize> = None;
                let mut content_len: usize = 0;
                loop {
                    match stream.read(&mut tmp) {
                        Ok(0) => break,
                        Ok(n) => {
                            req_bytes.extend_from_slice(&tmp[..n]);
                            if header_end.is_none() {
                                if let Some(pos) = req_bytes
                                    .windows(4)
                                    .position(|w| w == b"\r\n\r\n")
                                {
                                    let h_end = pos + 4;
                                    header_end = Some(h_end);
                                    let hdrs = String::from_utf8_lossy(&req_bytes[..h_end]);
                                    for line in hdrs.lines() {
                                        if let Some((k, v)) = line.split_once(':') {
                                            if k.trim().eq_ignore_ascii_case("content-length") {
                                                content_len = v.trim().parse::<usize>().unwrap_or(0);
                                            }
                                        }
                                    }
                                }
                            }
                            if let Some(h_end) = header_end {
                                if req_bytes.len() >= h_end + content_len {
                                    break;
                                }
                            }
                        }
                        Err(_) => break,
                    }
                }
                let req_str = String::from_utf8_lossy(&req_bytes);
                if req_str.contains("Bearer invalid-key") {
                    let resp = "HTTP/1.1 401 Unauthorized\r\nContent-Type: application/json\r\nContent-Length: 27\r\nConnection: close\r\n\r\n{\"error\":\"invalid_api_key\"}";
                    let _ = stream.write_all(resp.as_bytes());
                } else if req_str.contains("\"stream\":true") {
                    let header = "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\n";
                    let _ = stream.write_all(header.as_bytes());
                    let _ = stream.flush();
                    let chunks = [
                        "data: {\"choices\":[{\"delta\":{\"content\":\"【结论】\"}}]}\n\n",
                        "data: {\"choices\":[{\"delta\":{\"content\":\"请检查 DMA CNDTR 与 IDLE 中断。\"}}]}\n\n",
                        "data: {\"choices\":[{\"delta\":{\"content\":\"\"}}],\"usage\":{\"total_tokens\":42}}\n\n",
                        "data: [DONE]\n\n",
                    ];
                    for c in chunks {
                        let _ = stream.write_all(c.as_bytes());
                        let _ = stream.flush();
                        thread::sleep(Duration::from_millis(15));
                    }
                } else {
                    let body = "{\"choices\":[{\"message\":{\"content\":\"pong\"}}]}";
                    let resp = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        body.len(),
                        body
                    );
                    let _ = stream.write_all(resp.as_bytes());
                }
            }
        }
    });

    let base_url = format!("http://127.0.0.1:{port}/v1");
    let ok_test = execute_llm_test(&base_url, "deepseek-chat", "openai", "sk-real-test-key");
    assert!(ok_test.ok && ok_test.status == 200, "WinHTTP 200 测试连接失败: {:?}", ok_test);

    let err_test = execute_llm_test(&base_url, "deepseek-chat", "openai", "invalid-key");
    assert!(
        !err_test.ok && err_test.status == 401 && err_test.message.contains("鉴权失败"),
        "WinHTTP 401 映射异常: {:?}",
        err_test
    );

    let mut streamed_chunks = Vec::new();
    let chat_res = execute_llm_chat_stream(
        &base_url,
        "deepseek-chat",
        "openai",
        "sk-real-test-key",
        "system",
        "DMA 串口怎么配",
        |delta| streamed_chunks.push(delta.to_string()),
    )?;
    assert!(chat_res.streamed, "应识别为真实 SSE 流式响应");
    assert!(streamed_chunks.len() >= 2, "应收到多分片流式回调，实际: {:?}", streamed_chunks);
    assert!(chat_res.content.contains("DMA CNDTR"), "流式拼接内容异常: {}", chat_res.content);
    assert_eq!(chat_res.tokens_used, 42);
    let _ = srv_handle.join();
    println!(
        "[PASS IO-2] Rust WinHTTP 后端直连测试(200/401) + 真 SSE 分片流式对话({}片, {}tok) 通过",
        streamed_chunks.len(),
        chat_res.tokens_used
    );

    // 3. Windows 凭据管理器加密读写删除闭环（仅暴露布尔 has_provider_key，不向前端暴露明文）
    let test_prov_id = format!("selftest-prov-{}", std::process::id());
    set_provider_key_internal(&test_prov_id, "sk-keyring-selftest-998877")?;
    let loaded_key = read_provider_key_internal(&test_prov_id)?;
    assert_eq!(loaded_key.as_deref(), Some("sk-keyring-selftest-998877"));
    delete_provider_key_internal(&test_prov_id)?;
    assert!(
        read_provider_key_internal(&test_prov_id)?.is_none(),
        "删除后凭据必须不存在"
    );
    println!("[PASS IO-3] Windows 凭据管理器 (keyring) 写入/布尔查询/删除闭环通过（无前端明文接口）");

    // 4. 题库文本读取 + PDF 二进制 Base64 读取 + 数据导出写入 + 目录覆盖冲突检测
    let sample_md = tmp_root.join("bank.md");
    write_text_file(sample_md.to_string_lossy().to_string(), "\u{FEFF}# 测试题库\n内容".into())?;
    let read_md = read_text_file(sample_md.to_string_lossy().to_string())?;
    assert!(read_md.contains("测试题库"));

    let sample_pdf = tmp_root.join("manual.pdf");
    fs::write(&sample_pdf, b"%PDF-1.4\n%test-binary").map_err(|e| e.to_string())?;
    let b64 = read_binary_file_base64(sample_pdf.to_string_lossy().to_string())?;
    assert!(b64.starts_with("JVBERi0xLjQ"), "PDF Base64 编码异常: {b64}");

    let export_csv = tmp_root.join("exports").join("devices.csv");
    write_text_file(export_csv.to_string_lossy().to_string(), "型号,数量\nSTM32,1\n".into())?;
    assert!(export_csv.exists());

    let conflicts = check_workspace_conflicts(
        canonical.clone(),
        vec!["Core/Src/main.c".into(), "Core/Src/new_file.c".into()],
    )?;
    assert_eq!(conflicts, vec!["Core/Src/main.c".to_string()], "冲突检测应准确返回已有文件列表");
    println!("[PASS IO-4] 题库读取 / PDF 二进制读取 / 数据导出 / 绑定目录覆盖冲突检测通过");

    // 5. 串口枚举 + 多字节中文 UTF-8 逐字节拆包无乱码解码
    let ports = list_serial_ports()?;
    let split_source = "中文串口日志[VERIFY_PASS]\r\n";
    let mut pending = Vec::new();
    let mut decoded_all = String::new();
    for b in split_source.as_bytes() {
        decoded_all.push_str(&decode_stream_chunk(&mut pending, &[*b]));
    }
    assert!(pending.is_empty(), "完整字节流结束后 pending 应为空");
    assert_eq!(decoded_all, split_source, "逐字节拆包多字节中文解码不得产生乱码");
    println!(
        "[PASS IO-5] 系统串口枚举({}) + 逐字节拆包中文 UTF-8 解码零乱码通过",
        ports.len()
    );

    // 6. 导入不存在目录拦截 + Keil 实际 .uvprojx 识别 + 异步流式命令执行 + CMake 缺 build 引导 + 超时中止
    let missing_dir = tmp_root.join("never_create_this_dir");
    let detect_missing = detect_hardware_project(missing_dir.to_string_lossy().to_string());
    assert!(detect_missing.is_err(), "导入不存在目录必须报错");
    assert!(!missing_dir.exists(), "导入模式绝不得自动创建不存在的目录");

    let keil_dir = tmp_root.join("keil_real_proj");
    fs::create_dir_all(&keil_dir).map_err(|e| e.to_string())?;
    fs::write(keil_dir.join("MotorCtrl_F407.uvprojx"), "<Device>STM32F407VGT6</Device>")
        .map_err(|e| e.to_string())?;
    let keil_det = detect_hardware_project(keil_dir.to_string_lossy().to_string())?;
    assert_eq!(keil_det.project_type, "keil");
    assert!(
        keil_det.profile.build_cmd.contains("MotorCtrl_F407.uvprojx"),
        "Keil 编译命令应使用实际 .uvprojx 文件名，实际: {}",
        keil_det.profile.build_cmd
    );

    let streamed_cmd_chunks = Arc::new(Mutex::new(Vec::<String>::new()));
    let sc_clone = Arc::clone(&streamed_cmd_chunks);
    let cmd_ok = execute_hardware_command_blocking(
        &canonical,
        "echo BUILD_IO_OK",
        15,
        Arc::new(Mutex::new(None)),
        Arc::new(AtomicBool::new(false)),
        move |_s, c| {
            if let Ok(mut g) = sc_clone.lock() {
                g.push(c.to_string());
            }
        },
    )?;
    assert!(cmd_ok.success && cmd_ok.stdout.contains("BUILD_IO_OK"));
    assert!(
        !streamed_cmd_chunks.lock().unwrap().is_empty(),
        "命令输出应实时回传"
    );

    let cmd_cmake_missing = execute_hardware_command_blocking(
        &canonical,
        "cmake --build build",
        15,
        Arc::new(Mutex::new(None)),
        Arc::new(AtomicBool::new(false)),
        |_s, _c| {},
    )?;
    assert!(
        !cmd_cmake_missing.success
            && cmd_cmake_missing.stderr.contains("cmake -S . -B build"),
        "CMake 缺 build 目录应给出 configure 引导，实际: {}",
        cmd_cmake_missing.stderr
    );

    let cmd_bad_cwd = execute_hardware_command_blocking(
        &tmp_root.join("missing_proj").to_string_lossy(),
        "echo SHOULD_NOT_RUN",
        15,
        Arc::new(Mutex::new(None)),
        Arc::new(AtomicBool::new(false)),
        |_s, _c| {},
    )?;
    assert!(!cmd_bad_cwd.success && cmd_bad_cwd.stderr.contains("不存在"));

    let cmd_timeout = execute_hardware_command_blocking(
        &canonical,
        "ping -n 6 127.0.0.1 >nul",
        2,
        Arc::new(Mutex::new(None)),
        Arc::new(AtomicBool::new(false)),
        |_s, _c| {},
    )?;
    assert!(cmd_timeout.timed_out && !cmd_timeout.success, "超时命令必须自动中止");
    println!("[PASS IO-6] 不存在目录拦截/Keil真文件名/实时流式输出/CMake缺build引导/超时中止全部通过");

    // 7. --fresh 隔离临时数据库与正式数据库互不覆盖闭环验证
    let normal_data_dir = tmp_root.join("normal_appdata");
    fs::create_dir_all(&normal_data_dir).map_err(|e| e.to_string())?;
    let normal_db = resolve_app_db_path(&normal_data_dir, false, std::process::id());
    let fresh_db = resolve_app_db_path(&normal_data_dir, true, std::process::id());
    assert_ne!(normal_db, fresh_db, "--fresh 必须使用与正式库隔离的临时数据库路径");
    cleanup_fresh_db(&fresh_db);

    let normal_payload = r#"{"projects":[{"id":"p-real","name":"我的真实工程"}],"providers":[{"id":"prov-custom-1","name":"我的供应商","hasKey":true}]}"#;
    save_state_to_db(&normal_db, normal_payload)?;
    assert_eq!(load_state_from_db(&normal_db)?.as_deref(), Some(normal_payload));

    // 模拟 --fresh 启动：读取返回 None，写入演示工程，清空临时库并退出清理
    assert_eq!(load_state_from_db(&fresh_db)?, None, "--fresh 首次启动必须为干净空库");
    let demo_payload = r#"{"projects":[{"id":"p-demo","name":"LED_Flow"}],"providers":[]}"#;
    save_state_to_db(&fresh_db, demo_payload)?;
    assert_eq!(load_state_from_db(&fresh_db)?.as_deref(), Some(demo_payload));
    clear_state_in_db(&fresh_db)?;
    assert_eq!(load_state_from_db(&fresh_db)?, None);
    cleanup_fresh_db(&fresh_db);
    assert!(!fresh_db.exists(), "--fresh 退出清理后临时数据库文件必须被删除");

    // 再次正常启动：正式数据库中的供应商与项目完好无损
    assert_eq!(
        load_state_from_db(&normal_db)?.as_deref(),
        Some(normal_payload),
        "--fresh 全程读写与清理后，正式 app_state 必须完好无损"
    );
    println!("[PASS IO-7] --fresh 隔离临时数据库读写/退出清理与正式 app_state 零覆盖闭环通过");

    let _ = fs::remove_dir_all(&tmp_root);
    println!("=== ALL REAL EXE IO SELF-TESTS PASSED ===");
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    if std::env::args().any(|a| a == "--self-test-io") {
        match run_self_test_io() {
            Ok(()) => std::process::exit(0),
            Err(e) => {
                eprintln!("[FAIL IO SELF-TEST] {e}");
                std::process::exit(1);
            }
        }
    }
    if let Some(pos) = std::env::args().position(|a| a == "--probe-https") {
        let url = std::env::args()
            .nth(pos + 1)
            .unwrap_or_else(|| "https://api.deepseek.com/v1".into());
        let res = execute_llm_test(&url, "deepseek-chat", "openai", "sk-probe-invalid-key");
        println!(
            "[HTTPS-PROBE] url={} status={} latency={}ms ok={} msg={}",
            url, res.status, res.latency_ms, res.ok, res.message
        );
        std::process::exit(if res.status > 0 { 0 } else { 1 });
    }

    let app = tauri::Builder::default()
        .manage(SerialState::default())
        .manage(CommandState::default())
        .manage(FreshSessionState::from_env())
        .invoke_handler(tauri::generate_handler![
            set_provider_key,
            has_provider_key,
            delete_provider_key,
            save_app_state,
            load_app_state,
            clear_app_state,
            path_exists_dir,
            check_workspace_conflicts,
            init_project_workspace,
            list_project_tree,
            read_project_file,
            write_project_file,
            write_text_file,
            read_text_file,
            read_binary_file_base64,
            detect_hardware_project,
            pick_project_folder,
            pick_open_file,
            pick_save_file,
            run_hardware_command,
            cancel_hardware_command,
            llm_test_connection,
            llm_chat_stream,
            list_serial_ports,
            serial_open,
            serial_send,
            serial_close,
            serial_save_log
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if let tauri::RunEvent::Exit = event {
            let fresh = app_handle.state::<FreshSessionState>();
            if let Some(ref p) = fresh.fresh_db_path {
                cleanup_fresh_db(p);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_real_io_end_to_end() {
        run_self_test_io().expect("real IO self-test should pass");
    }
}
