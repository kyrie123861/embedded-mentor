use keyring::Entry;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serialport::SerialPort;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, State};

const KEYRING_SERVICE: &str = "com.embeddedmentor.workbench.providers";

pub struct SerialState {
    port: Arc<Mutex<Option<Box<dyn SerialPort>>>>,
    running: Arc<AtomicBool>,
}

impl Default for SerialState {
    fn default() -> Self {
        Self {
            port: Arc::new(Mutex::new(None)),
            running: Arc::new(AtomicBool::new(false)),
        }
    }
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

fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("无法获取应用数据目录: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("创建数据目录失败: {e}"))?;
    Ok(dir.join("embedded_mentor.db"))
}

fn open_db(app: &AppHandle) -> Result<Connection, String> {
    let path = db_path(app)?;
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

#[tauri::command]
fn set_provider_key(provider_id: String, api_key: String) -> Result<(), String> {
    let entry = Entry::new(KEYRING_SERVICE, &provider_id).map_err(|e| e.to_string())?;
    entry.set_password(&api_key).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_provider_key(provider_id: String) -> Result<Option<String>, String> {
    let entry = Entry::new(KEYRING_SERVICE, &provider_id).map_err(|e| e.to_string())?;
    match entry.get_password() {
        Ok(secret) => Ok(Some(secret)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn delete_provider_key(provider_id: String) -> Result<(), String> {
    let entry = Entry::new(KEYRING_SERVICE, &provider_id).map_err(|e| e.to_string())?;
    match entry.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn save_app_state(app: AppHandle, json_state: String) -> Result<(), String> {
    let conn = open_db(&app)?;
    conn.execute(
        "INSERT INTO app_state_kv (key, value, updated_at) VALUES ('root_v1', ?1, CURRENT_TIMESTAMP)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP",
        params![json_state],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn load_app_state(app: AppHandle) -> Result<Option<String>, String> {
    let conn = open_db(&app)?;
    let mut stmt = conn
        .prepare("SELECT value FROM app_state_kv WHERE key = 'root_v1'")
        .map_err(|e| e.to_string())?;
    let mut rows = stmt.query([]).map_err(|e| e.to_string())?;
    if let Some(row) = rows.next().map_err(|e| e.to_string())? {
        let val: String = row.get(0).map_err(|e| e.to_string())?;
        Ok(Some(val))
    } else {
        Ok(None)
    }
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
fn write_project_file(path: String, content: String) -> Result<(), String> {
    fs::write(&path, content).map_err(|e| format!("保存文件失败: {e}"))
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

#[tauri::command]
fn detect_hardware_project(path: String) -> Result<DetectedProjectResult, String> {
    let root = Path::new(&path);
    let suggested_name = root
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("硬件工程")
        .to_string();

    let files = if root.exists() && root.is_dir() {
        collect_top_entries(root)
    } else {
        vec![]
    };

    let has_ext = |ext: &str| files.iter().any(|f| f.to_lowercase().ends_with(ext));
    let has_name = |name: &str| files.iter().any(|f| f.eq_ignore_ascii_case(name));

    let (project_type, chip, build_cmd, flash_cmd, peripherals) = if has_ext(".uvprojx") {
        (
            "keil",
            "STM32 / ARM Cortex-M (Keil MDK)",
            "UV4.exe -b project.uvprojx -o build.log",
            "UV4.exe -f project.uvprojx -o flash.log",
            vec!["USART".into(), "GPIO".into(), "TIM".into()],
        )
    } else if has_name("platformio.ini") {
        (
            "platformio",
            "PlatformIO Target MCU",
            "pio run",
            "pio run -t upload",
            vec!["UART".into(), "I2C".into(), "SPI".into()],
        )
    } else if has_name("package.xml") || root.join("src").join("package.xml").exists() {
        (
            "ros2",
            "Linux / ROS 2 Workspace",
            "colcon build --symlink-install",
            "ros2 launch bringup.launch.py",
            vec!["UART".into(), "USB".into(), "ROS2 Topics".into()],
        )
    } else if has_name("sdkconfig") || has_name("idf_component.yml") {
        (
            "esp-idf",
            "Espressif ESP32 (ESP-IDF)",
            "idf.py build",
            "idf.py flash",
            vec!["UART0".into(), "Wi-Fi".into(), "I2C".into()],
        )
    } else if has_name("CMakeLists.txt") {
        (
            "cmake",
            "STM32 / Embedded CMake Target",
            "cmake --build build",
            "openocd -f interface/stlink.cfg -f target/stm32f1x.cfg -c \"program build/firmware.elf verify reset exit\"",
            vec!["USART1".into(), "TIM".into(), "DMA".into()],
        )
    } else if has_name(".cproject") || has_name(".project") {
        (
            "stm32cubeide",
            "STM32CubeIDE Project",
            "make -C Debug all",
            "STM32_Programmer_CLI -c port=SWD -w Debug/firmware.elf -v -rst",
            vec!["USART".into(), "TIM".into(), "I2C".into()],
        )
    } else if has_ext(".ino") {
        (
            "arduino",
            "Arduino Sketch",
            "arduino-cli compile",
            "arduino-cli upload -p COM3",
            vec!["Serial".into(), "GPIO".into()],
        )
    } else if has_ext(".kicad_pro") {
        (
            "kicad",
            "KiCad Hardware Schematic / PCB",
            "",
            "",
            vec!["Schematic".into(), "PCB".into()],
        )
    } else {
        ("generic", "通用硬件工程（已安全降级）", "", "", vec![])
    };

    let summary = if files.is_empty() {
        format!("目录暂未读取到特征文件，已按「{}」模式建立档案。", project_type)
    } else {
        format!(
            "扫描到 {} 个顶层条目（{}），识别为 {} 工程。",
            files.len(),
            files.iter().take(5).cloned().collect::<Vec<_>>().join(", "),
            project_type
        )
    };

    Ok(DetectedProjectResult {
        project_type: project_type.into(),
        suggested_name,
        profile: ProjectProfile {
            chip: chip.into(),
            build_cmd: build_cmd.into(),
            flash_cmd: flash_cmd.into(),
            serial_port: "COM4".into(),
            baud_rate: 115200,
            peripherals,
            structure_summary: summary,
            detected_files: files.into_iter().take(12).collect(),
        },
    })
}

#[tauri::command]
fn run_hardware_command(cwd: String, command: String) -> Result<CommandExecResult, String> {
    if command.trim().is_empty() {
        return Ok(CommandExecResult {
            success: false,
            exit_code: -1,
            stdout: String::new(),
            stderr: "命令为空，请先在工程档案中配置构建或烧录命令。".into(),
            duration_ms: 0,
        });
    }

    let start = Instant::now();
    let mut cmd = Command::new("cmd");
    cmd.args(["/C", &command]);
    if Path::new(&cwd).exists() {
        cmd.current_dir(&cwd);
    }

    let output = cmd.output().map_err(|e| format!("启动子进程失败: {e}"))?;
    let duration_ms = start.elapsed().as_millis();

    Ok(CommandExecResult {
        success: output.status.success(),
        exit_code: output.status.code().unwrap_or(-1),
        stdout: String::from_utf8_lossy(&output.stdout).to_string(),
        stderr: String::from_utf8_lossy(&output.stderr).to_string(),
        duration_ms,
    })
}

#[tauri::command]
fn pick_project_folder() -> Result<Option<String>, String> {
    let script = "Add-Type -AssemblyName System.Windows.Forms; $f = New-Object System.Windows.Forms.FolderBrowserDialog; $f.Description = '选择硬件工程根目录'; if ($f.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $f.SelectedPath }";
    let output = Command::new("powershell")
        .args(["-NoProfile", "-STA", "-Command", script])
        .output()
        .map_err(|e| format!("打开目录选择框失败: {e}"))?;
    let path = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if path.is_empty() {
        Ok(None)
    } else {
        Ok(Some(path))
    }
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

#[tauri::command]
fn serial_open(
    app: AppHandle,
    state: State<'_, SerialState>,
    port: String,
    baud_rate: u32,
) -> Result<(), String> {
    // 先关闭旧连接
    state.running.store(false, Ordering::SeqCst);
    {
        let mut guard = state.port.lock().map_err(|e| e.to_string())?;
        *guard = None;
    }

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

    state.running.store(true, Ordering::SeqCst);
    let running = Arc::clone(&state.running);

    thread::spawn(move || {
        let mut buf = [0u8; 1024];
        while running.load(Ordering::SeqCst) {
            match reader.read(&mut buf) {
                Ok(n) if n > 0 => {
                    let chunk = String::from_utf8_lossy(&buf[..n]).to_string();
                    let _ = app.emit("serial-data", chunk);
                }
                Ok(_) => {}
                Err(ref e) if e.kind() == std::io::ErrorKind::TimedOut => {}
                Err(e) => {
                    let _ = app.emit("serial-error", format!("串口读取中断: {e}"));
                    running.store(false, Ordering::SeqCst);
                    break;
                }
            }
        }
    });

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
    state.running.store(false, Ordering::SeqCst);
    let mut guard = state.port.lock().map_err(|e| e.to_string())?;
    *guard = None;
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(SerialState::default())
        .invoke_handler(tauri::generate_handler![
            set_provider_key,
            get_provider_key,
            delete_provider_key,
            save_app_state,
            load_app_state,
            list_project_tree,
            read_project_file,
            write_project_file,
            detect_hardware_project,
            pick_project_folder,
            run_hardware_command,
            list_serial_ports,
            serial_open,
            serial_send,
            serial_close,
            serial_save_log
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
