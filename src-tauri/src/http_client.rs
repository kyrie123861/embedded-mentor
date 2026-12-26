//! Windows 原生 WinHTTP 客户端与 SSE 流式解析引擎
//! - 全部大模型 API 请求走 Rust 后端，彻底绕过 WebView2 CORS 限制
//! - 自动遵循 Windows 系统代理（localhost/127.0.0.1 直连不走代理，保证 Ollama 稳定）
//! - 支持 OpenAI 兼容协议与 Anthropic 协议的测试连接与真实 SSE 流式输出

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::ffi::c_void;
use std::time::Instant;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LlmTestResult {
    pub ok: bool,
    pub status: u16,
    pub latency_ms: u128,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LlmChatResult {
    pub content: String,
    pub tokens_used: u64,
    pub status: u16,
    pub latency_ms: u128,
    pub streamed: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedUrl {
    pub is_https: bool,
    pub host: String,
    pub port: u16,
    pub path_and_query: String,
}

pub fn parse_http_url(raw: &str) -> Result<ParsedUrl, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("接口地址不能为空".into());
    }
    let (is_https, rest) = if let Some(r) = trimmed.strip_prefix("https://") {
        (true, r)
    } else if let Some(r) = trimmed.strip_prefix("http://") {
        (false, r)
    } else {
        return Err("接口地址必须以 http:// 或 https:// 开头".into());
    };

    let (authority, path_and_query) = match rest.find('/') {
        Some(idx) => (&rest[..idx], rest[idx..].to_string()),
        None => match rest.find('?') {
            Some(idx) => (&rest[..idx], format!("/{}", &rest[idx..])),
            None => (rest, "/".to_string()),
        },
    };

    if authority.is_empty() {
        return Err("接口地址缺少主机名".into());
    }

    let default_port = if is_https { 443 } else { 80 };
    let (host, port) = if authority.starts_with('[') {
        // IPv6 literal: [::1]:11434 or [::1]
        let end = authority
            .find(']')
            .ok_or_else(|| "IPv6 主机格式无效".to_string())?;
        let h = &authority[1..end];
        let tail = &authority[end + 1..];
        if let Some(p_str) = tail.strip_prefix(':') {
            let p = p_str
                .parse::<u16>()
                .map_err(|_| format!("无效端口号: {p_str}"))?;
            (h.to_string(), p)
        } else {
            (h.to_string(), default_port)
        }
    } else if let Some((h, p_str)) = authority.rsplit_once(':') {
        let p = p_str
            .parse::<u16>()
            .map_err(|_| format!("无效端口号: {p_str}"))?;
        (h.to_string(), p)
    } else {
        (authority.to_string(), default_port)
    };

    if host.is_empty() {
        return Err("接口地址主机名为空".into());
    }

    Ok(ParsedUrl {
        is_https,
        host,
        port,
        path_and_query,
    })
}

pub fn build_endpoint_url(base_url: &str, api_format: &str) -> Result<String, String> {
    let clean = base_url.trim().trim_end_matches('/');
    if clean.is_empty() {
        return Err("接口地址不能为空".into());
    }
    if api_format.eq_ignore_ascii_case("anthropic") {
        if clean.ends_with("/messages") {
            Ok(clean.to_string())
        } else {
            Ok(format!("{clean}/messages"))
        }
    } else if clean.ends_with("/chat/completions") {
        Ok(clean.to_string())
    } else {
        Ok(format!("{clean}/chat/completions"))
    }
}

pub fn scrub_secret(text: &str, secret: &str) -> String {
    let s = secret.trim();
    if s.len() >= 6 && text.contains(s) {
        text.replace(s, "***")
    } else {
        text.to_string()
    }
}

fn is_localhost(host: &str) -> bool {
    let h = host.to_ascii_lowercase();
    h == "localhost" || h == "127.0.0.1" || h == "::1"
}

fn format_http_error(status: u16, body: &str, secret: &str) -> String {
    let clean_body = scrub_secret(body, secret);
    let snippet: String = clean_body.chars().take(160).collect();
    if status == 401 || status == 403 {
        return format!("鉴权失败 ({status})：API Key 无效、已过期或无模型权限");
    }
    if status == 402
        || clean_body.to_ascii_lowercase().contains("insufficient")
        || clean_body.to_ascii_lowercase().contains("balance")
        || clean_body.to_ascii_lowercase().contains("quota")
    {
        return format!("余额不足或额度耗尽 ({status})");
    }
    if status == 404 {
        return format!("接口地址或模型名不存在 (404)：{snippet}");
    }
    if status == 429 {
        return format!("请求频率超限或并发受限 (429)：{snippet}");
    }
    format!("服务端返回错误 ({status})：{snippet}")
}

#[cfg(windows)]
mod winhttp_impl {
    use super::*;

    const WINHTTP_ACCESS_TYPE_DEFAULT_PROXY: u32 = 0;
    const WINHTTP_ACCESS_TYPE_NO_PROXY: u32 = 1;
    const WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY: u32 = 4;
    const WINHTTP_FLAG_SECURE: u32 = 0x0080_0000;
    const WINHTTP_ADDREQ_FLAG_ADD: u32 = 0x2000_0000;
    const WINHTTP_ADDREQ_FLAG_REPLACE: u32 = 0x8000_0000;
    const WINHTTP_QUERY_STATUS_CODE: u32 = 19;
    const WINHTTP_QUERY_FLAG_NUMBER: u32 = 0x2000_0000;

    #[link(name = "winhttp")]
    extern "system" {
        fn WinHttpOpen(
            psz_agent_w: *const u16,
            dw_access_type: u32,
            psz_proxy_w: *const u16,
            psz_proxy_bypass_w: *const u16,
            dw_flags: u32,
        ) -> *mut c_void;
        fn WinHttpSetTimeouts(
            h_internet: *mut c_void,
            n_resolve_timeout: i32,
            n_connect_timeout: i32,
            n_send_timeout: i32,
            n_receive_timeout: i32,
        ) -> i32;
        fn WinHttpConnect(
            h_session: *mut c_void,
            pswz_server_name: *const u16,
            n_server_port: u16,
            dw_reserved: u32,
        ) -> *mut c_void;
        fn WinHttpOpenRequest(
            h_connect: *mut c_void,
            pwsz_verb: *const u16,
            pwsz_object_name: *const u16,
            pwsz_version: *const u16,
            pwsz_referrer: *const u16,
            ppwsz_accept_types: *const *const u16,
            dw_flags: u32,
        ) -> *mut c_void;
        fn WinHttpAddRequestHeaders(
            h_request: *mut c_void,
            lpsz_headers: *const u16,
            dw_headers_length: u32,
            dw_modifiers: u32,
        ) -> i32;
        fn WinHttpSendRequest(
            h_request: *mut c_void,
            lpsz_headers: *const u16,
            dw_headers_length: u32,
            lp_optional: *const c_void,
            dw_optional_length: u32,
            dw_total_length: u32,
            dw_context: usize,
        ) -> i32;
        fn WinHttpReceiveResponse(
            h_request: *mut c_void,
            lp_reserved: *mut c_void,
        ) -> i32;
        fn WinHttpQueryHeaders(
            h_request: *mut c_void,
            dw_info_level: u32,
            pwsz_name: *const u16,
            lp_buffer: *mut c_void,
            lpdw_buffer_length: *mut u32,
            lpdw_index: *mut u32,
        ) -> i32;
        fn WinHttpReadData(
            h_request: *mut c_void,
            lp_buffer: *mut c_void,
            dw_number_of_bytes_to_read: u32,
            lpdw_number_of_bytes_read: *mut u32,
        ) -> i32;
        fn WinHttpCloseHandle(h_internet: *mut c_void) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GetLastError() -> u32;
    }

    struct WinHttpHandle(*mut c_void);

    impl Drop for WinHttpHandle {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    WinHttpCloseHandle(self.0);
                }
            }
        }
    }

    fn to_wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn explain_winhttp_error(stage: &str, code: u32) -> String {
        let hint = match code {
            12002 => "请求或响应超时，请检查网络连接或代理配置",
            12007 => "域名解析失败，请检查接口地址拼写或 DNS/网络",
            12017 => "操作已取消",
            12029 => "无法连接到服务器（请确认地址/端口正确、服务已启动或代理可用）",
            12030 => "与服务器的连接被中断或重置",
            12038 | 12044 | 12045 | 12175 => "HTTPS/TLS 安全握手失败（请检查系统时间、证书或代理配置）",
            12152 => "服务器返回了无效的 HTTP 响应",
            _ => "网络通信失败，请检查接口地址与网络代理设置",
        };
        format!("{stage}：{hint} (WinHTTP {code})")
    }

    pub fn post_json_streaming<F>(
        url: &str,
        headers: &[(String, String)],
        body_bytes: &[u8],
        receive_timeout_ms: i32,
        mut on_chunk: F,
    ) -> Result<(u16, Vec<u8>), String>
    where
        F: FnMut(&[u8]),
    {
        let parsed = parse_http_url(url)?;
        let agent = to_wide("EmbeddedMentor/2.4.8");

        let h_session = unsafe {
            let access_type = if is_localhost(&parsed.host) {
                WINHTTP_ACCESS_TYPE_NO_PROXY
            } else {
                WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY
            };
            let mut h = WinHttpOpen(
                agent.as_ptr(),
                access_type,
                std::ptr::null(),
                std::ptr::null(),
                0,
            );
            if h.is_null() && access_type == WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY {
                h = WinHttpOpen(
                    agent.as_ptr(),
                    WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                    std::ptr::null(),
                    std::ptr::null(),
                    0,
                );
            }
            if h.is_null() {
                h = WinHttpOpen(
                    agent.as_ptr(),
                    WINHTTP_ACCESS_TYPE_NO_PROXY,
                    std::ptr::null(),
                    std::ptr::null(),
                    0,
                );
            }
            if h.is_null() {
                return Err(explain_winhttp_error("初始化 HTTP 会话失败", GetLastError()));
            }
            WinHttpSetTimeouts(h, 15_000, 15_000, 30_000, receive_timeout_ms);
            WinHttpHandle(h)
        };

        let host_w = to_wide(&parsed.host);
        let h_connect = unsafe {
            let h = WinHttpConnect(h_session.0, host_w.as_ptr(), parsed.port, 0);
            if h.is_null() {
                return Err(explain_winhttp_error("建立主机连接失败", GetLastError()));
            }
            WinHttpHandle(h)
        };

        let method_w = to_wide("POST");
        let path_w = to_wide(&parsed.path_and_query);
        let flags = if parsed.is_https { WINHTTP_FLAG_SECURE } else { 0 };
        let h_request = unsafe {
            let h = WinHttpOpenRequest(
                h_connect.0,
                method_w.as_ptr(),
                path_w.as_ptr(),
                std::ptr::null(),
                std::ptr::null(),
                std::ptr::null(),
                flags,
            );
            if h.is_null() {
                return Err(explain_winhttp_error("创建 HTTP 请求失败", GetLastError()));
            }
            WinHttpHandle(h)
        };

        // 添加请求头（禁用压缩保证 SSE 实时分片）
        let mut all_headers = String::from("Accept-Encoding: identity\r\n");
        for (k, v) in headers {
            all_headers.push_str(k);
            all_headers.push_str(": ");
            all_headers.push_str(v);
            all_headers.push_str("\r\n");
        }
        let headers_w = to_wide(&all_headers);
        unsafe {
            let ok = WinHttpAddRequestHeaders(
                h_request.0,
                headers_w.as_ptr(),
                u32::MAX,
                WINHTTP_ADDREQ_FLAG_ADD | WINHTTP_ADDREQ_FLAG_REPLACE,
            );
            if ok == 0 {
                return Err(explain_winhttp_error("设置请求头失败", GetLastError()));
            }

            let body_len = body_bytes.len() as u32;
            let body_ptr = if body_len > 0 {
                body_bytes.as_ptr() as *const c_void
            } else {
                std::ptr::null()
            };
            let sent = WinHttpSendRequest(
                h_request.0,
                std::ptr::null(),
                0,
                body_ptr,
                body_len,
                body_len,
                0,
            );
            if sent == 0 {
                return Err(explain_winhttp_error("发送请求失败", GetLastError()));
            }

            let recv = WinHttpReceiveResponse(h_request.0, std::ptr::null_mut());
            if recv == 0 {
                return Err(explain_winhttp_error("接收响应失败", GetLastError()));
            }

            let mut status_code: u32 = 0;
            let mut status_len: u32 = std::mem::size_of::<u32>() as u32;
            let mut idx: u32 = 0;
            let q_ok = WinHttpQueryHeaders(
                h_request.0,
                WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                std::ptr::null(),
                (&mut status_code as *mut u32) as *mut c_void,
                &mut status_len,
                &mut idx,
            );
            if q_ok == 0 {
                return Err(explain_winhttp_error("读取状态码失败", GetLastError()));
            }

            let mut raw = Vec::new();
            let mut buf = [0u8; 4096];
            loop {
                let mut read_len: u32 = 0;
                let r_ok = WinHttpReadData(
                    h_request.0,
                    buf.as_mut_ptr() as *mut c_void,
                    buf.len() as u32,
                    &mut read_len,
                );
                if r_ok == 0 {
                    return Err(explain_winhttp_error("读取响应流失败", GetLastError()));
                }
                if read_len == 0 {
                    break;
                }
                let slice = &buf[..read_len as usize];
                raw.extend_from_slice(slice);
                on_chunk(slice);
            }

            Ok((status_code as u16, raw))
        }
    }
}

#[cfg(not(windows))]
mod winhttp_impl {
    pub fn post_json_streaming<F>(
        _url: &str,
        _headers: &[(String, String)],
        _body_bytes: &[u8],
        _receive_timeout_ms: i32,
        _on_chunk: F,
    ) -> Result<(u16, Vec<u8>), String>
    where
        F: FnMut(&[u8]),
    {
        Err("当前仅支持 Windows WinHTTP 后端通路".into())
    }
}

fn build_auth_headers(api_format: &str, api_key: &str) -> Vec<(String, String)> {
    let mut headers = vec![("Content-Type".into(), "application/json".into())];
    if api_format.eq_ignore_ascii_case("anthropic") {
        headers.push(("x-api-key".into(), api_key.to_string()));
        headers.push(("anthropic-version".into(), "2023-06-01".into()));
    } else if !api_key.is_empty() {
        headers.push(("Authorization".into(), format!("Bearer {api_key}")));
    }
    headers
}

/// 真实后端连接测试（通过 Rust WinHTTP 直连，不经前端 fetch）
pub fn execute_llm_test(
    base_url: &str,
    model: &str,
    api_format: &str,
    api_key: &str,
) -> LlmTestResult {
    let start = Instant::now();
    let endpoint = match build_endpoint_url(base_url, api_format) {
        Ok(u) => u,
        Err(e) => {
            return LlmTestResult {
                ok: false,
                status: 0,
                latency_ms: 0,
                message: e,
            };
        }
    };

    let clean_model = model.trim();
    if clean_model.is_empty() {
        return LlmTestResult {
            ok: false,
            status: 0,
            latency_ms: 0,
            message: "请先填写模型名称".into(),
        };
    }

    let payload = if api_format.eq_ignore_ascii_case("anthropic") {
        serde_json::json!({
            "model": clean_model,
            "max_tokens": 16,
            "messages": [{ "role": "user", "content": "ping" }]
        })
    } else {
        serde_json::json!({
            "model": clean_model,
            "max_tokens": 16,
            "messages": [{ "role": "user", "content": "ping" }]
        })
    };

    let body_bytes = payload.to_string().into_bytes();
    let headers = build_auth_headers(api_format, api_key);

    match winhttp_impl::post_json_streaming(&endpoint, &headers, &body_bytes, 25_000, |_| {}) {
        Ok((status, raw)) => {
            let latency_ms = start.elapsed().as_millis();
            if (200..300).contains(&status) {
                LlmTestResult {
                    ok: true,
                    status,
                    latency_ms,
                    message: format!("连接成功 ({latency_ms}ms · HTTP {status})"),
                }
            } else {
                let text = String::from_utf8_lossy(&raw);
                LlmTestResult {
                    ok: false,
                    status,
                    latency_ms,
                    message: format_http_error(status, &text, api_key),
                }
            }
        }
        Err(e) => LlmTestResult {
            ok: false,
            status: 0,
            latency_ms: start.elapsed().as_millis(),
            message: scrub_secret(&e, api_key),
        },
    }
}

fn extract_sse_delta(api_format: &str, data_json: &str) -> (Option<String>, Option<u64>) {
    let val: Value = match serde_json::from_str(data_json) {
        Ok(v) => v,
        Err(_) => return (None, None),
    };

    if api_format.eq_ignore_ascii_case("anthropic") {
        let ev_type = val.get("type").and_then(|v| v.as_str()).unwrap_or("");
        if ev_type == "content_block_delta" {
            let delta = val
                .get("delta")
                .and_then(|d| d.get("text"))
                .and_then(|t| t.as_str())
                .map(|s| s.to_string());
            return (delta, None);
        }
        if ev_type == "message_delta" {
            let out_tok = val
                .get("usage")
                .and_then(|u| u.get("output_tokens"))
                .and_then(|n| n.as_u64());
            return (None, out_tok);
        }
        return (None, None);
    }

    // OpenAI 兼容 SSE chunk
    let tokens = val
        .get("usage")
        .and_then(|u| u.get("total_tokens"))
        .and_then(|n| n.as_u64());

    let delta_text = val
        .get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c0| {
            c0.get("delta")
                .and_then(|d| d.get("content"))
                .and_then(|t| t.as_str())
                .or_else(|| {
                    c0.get("message")
                        .and_then(|m| m.get("content"))
                        .and_then(|t| t.as_str())
                })
        })
        .map(|s| s.to_string());

    (delta_text, tokens)
}

fn extract_non_stream_json(api_format: &str, raw_text: &str) -> Option<(String, u64)> {
    let val: Value = serde_json::from_str(raw_text).ok()?;
    if api_format.eq_ignore_ascii_case("anthropic") {
        let content = val
            .get("content")
            .and_then(|c| c.get(0))
            .and_then(|c0| c0.get("text"))
            .and_then(|t| t.as_str())?
            .to_string();
        let in_tok = val
            .get("usage")
            .and_then(|u| u.get("input_tokens"))
            .and_then(|n| n.as_u64())
            .unwrap_or(0);
        let out_tok = val
            .get("usage")
            .and_then(|u| u.get("output_tokens"))
            .and_then(|n| n.as_u64())
            .unwrap_or(0);
        return Some((content, in_tok + out_tok));
    }

    let content = val
        .get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c0| c0.get("message"))
        .and_then(|m| m.get("content"))
        .and_then(|t| t.as_str())?
        .to_string();
    let tokens = val
        .get("usage")
        .and_then(|u| u.get("total_tokens"))
        .and_then(|n| n.as_u64())
        .unwrap_or(0);
    Some((content, tokens))
}

/// 真实后端流式对话请求（SSE 增量回调 + 非流式 JSON 自动兼容降级）
pub fn execute_llm_chat_stream<F>(
    base_url: &str,
    model: &str,
    api_format: &str,
    api_key: &str,
    system_prompt: &str,
    user_prompt: &str,
    mut on_delta: F,
) -> Result<LlmChatResult, String>
where
    F: FnMut(&str),
{
    let start = Instant::now();
    let endpoint = build_endpoint_url(base_url, api_format)?;
    let clean_model = model.trim();
    if clean_model.is_empty() {
        return Err("未配置模型名称，请先在系统设置中填写模型名".into());
    }

    let payload = if api_format.eq_ignore_ascii_case("anthropic") {
        serde_json::json!({
            "model": clean_model,
            "max_tokens": 1536,
            "stream": true,
            "system": system_prompt,
            "messages": [{ "role": "user", "content": user_prompt }]
        })
    } else {
        serde_json::json!({
            "model": clean_model,
            "temperature": 0.25,
            "stream": true,
            "messages": [
                { "role": "system", "content": system_prompt },
                { "role": "user", "content": user_prompt }
            ]
        })
    };

    let body_bytes = payload.to_string().into_bytes();
    let mut headers = build_auth_headers(api_format, api_key);
    headers.push(("Accept".into(), "text/event-stream, application/json".into()));

    let mut line_bytes: Vec<u8> = Vec::new();
    let mut full_content = String::new();
    let mut tokens_used: u64 = 0;
    let mut seen_sse = false;

    let (status, raw) = winhttp_impl::post_json_streaming(
        &endpoint,
        &headers,
        &body_bytes,
        90_000,
        |chunk| {
            line_bytes.extend_from_slice(chunk);
            while let Some(pos) = line_bytes.iter().position(|&b| b == b'\n') {
                let mut line_vec: Vec<u8> = line_bytes.drain(..=pos).collect();
                if line_vec.last() == Some(&b'\n') {
                    line_vec.pop();
                }
                if line_vec.last() == Some(&b'\r') {
                    line_vec.pop();
                }
                let line = String::from_utf8_lossy(&line_vec);
                let trimmed = line.trim();
                if let Some(data) = trimmed.strip_prefix("data:") {
                    seen_sse = true;
                    let data_str = data.trim();
                    if data_str.is_empty() || data_str == "[DONE]" {
                        continue;
                    }
                    let (delta_opt, tok_opt) = extract_sse_delta(api_format, data_str);
                    if let Some(tok) = tok_opt {
                        tokens_used = tokens_used.max(tok);
                    }
                    if let Some(delta) = delta_opt {
                        if !delta.is_empty() {
                            full_content.push_str(&delta);
                            on_delta(&delta);
                        }
                    }
                }
            }
        },
    )
    .map_err(|e| scrub_secret(&e, api_key))?;

    let latency_ms = start.elapsed().as_millis();
    if !(200..300).contains(&status) {
        let err_body = String::from_utf8_lossy(&raw);
        return Err(format_http_error(status, &err_body, api_key));
    }

    // 处理末尾未带换行符的残留 SSE 行
    if !line_bytes.is_empty() {
        let tail = String::from_utf8_lossy(&line_bytes);
        if let Some(data) = tail.trim().strip_prefix("data:") {
            seen_sse = true;
            let data_str = data.trim();
            if !data_str.is_empty() && data_str != "[DONE]" {
                let (delta_opt, tok_opt) = extract_sse_delta(api_format, data_str);
                if let Some(tok) = tok_opt {
                    tokens_used = tokens_used.max(tok);
                }
                if let Some(delta) = delta_opt {
                    if !delta.is_empty() {
                        full_content.push_str(&delta);
                        on_delta(&delta);
                    }
                }
            }
        }
    }

    // 若服务端忽略 stream:true 直接返回整段 JSON，则自动解析并回调一次
    if !seen_sse || full_content.is_empty() {
        let raw_text = String::from_utf8_lossy(&raw);
        if let Some((content, tok)) = extract_non_stream_json(api_format, &raw_text) {
            if !content.is_empty() {
                if full_content.is_empty() {
                    on_delta(&content);
                }
                full_content = content;
                if tok > 0 {
                    tokens_used = tok;
                }
            }
        }
    }

    if full_content.is_empty() {
        return Err("模型服务返回了空回复，请检查所选模型名或服务状态".into());
    }

    if tokens_used == 0 {
        tokens_used = ((system_prompt.chars().count()
            + user_prompt.chars().count()
            + full_content.chars().count()) as u64
            / 2)
            .max(1);
    }

    Ok(LlmChatResult {
        content: full_content,
        tokens_used,
        status,
        latency_ms,
        streamed: seen_sse,
    })
}
