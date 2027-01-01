// Logins and requests. Tokens stay in Rust, except StreamElements', which its socket needs in the page.

use crate::secrets;
use crate::storage::log;
use base64::engine::general_purpose::URL_SAFE_NO_PAD as B64URL;
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_opener::OpenerExt;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

// a public client has no secret, so the id can be in the code

const TWITCH_CLIENT_ID: &str = "4m3nuqjxsh7i77pmmhicljsoomghwd";
const TWITCH_SCOPES: &str = "user:read:chat user:write:chat user:read:emotes \
moderator:manage:announcements moderator:manage:shoutouts moderator:manage:chat_settings \
moderator:manage:banned_users moderator:manage:chat_messages moderator:manage:shield_mode \
moderator:read:followers channel:moderate channel:manage:redemptions channel:manage:polls \
channel:manage:predictions channel:manage:raids channel:manage:broadcast channel:edit:commercial \
channel:read:subscriptions channel:read:hype_train channel:read:goals channel:read:ads bits:read clips:edit \
moderator:read:chatters moderation:read channel:read:vips channel:manage:moderators channel:manage:vips \
moderator:manage:automod moderator:read:suspicious_users \
moderator:manage:warnings user:manage:chat_color user:manage:blocked_users user:manage:whispers";
const KICK_SCOPES: &str = "user:read channel:read channel:write channel:rewards:read channel:rewards:write chat:write moderation:ban moderation:chat_message:manage kicks:read";

#[derive(Clone, Copy, PartialEq, Eq, Hash, Debug)]
enum Service { Twitch, Kick, Youtube, StreamElements, Streamlabs, BuyMeACoffee, Fourthwall }

impl Service {
    fn parse(s: &str) -> Result<Self, String> {
        Ok(match s {
            "twitch" => Self::Twitch,
            "kick" => Self::Kick,
            "youtube" => Self::Youtube,
            "streamelements" => Self::StreamElements,
            "streamlabs" => Self::Streamlabs,
            "buymeacoffee" => Self::BuyMeACoffee,
            "fourthwall" => Self::Fourthwall,
            _ => return Err(format!("Unknown service: {s}")),
        })
    }
    fn key(self) -> &'static str {
        match self {
            Self::Twitch => "twitch",
            Self::Kick => "kick",
            Self::Youtube => "youtube",
            Self::StreamElements => "streamelements",
            Self::Streamlabs => "streamlabs",
            Self::BuyMeACoffee => "buymeacoffee",
            Self::Fourthwall => "fourthwall",
        }
    }
    fn label(self) -> &'static str {
        match self {
            Self::Twitch => "Twitch",
            Self::Kick => "Kick",
            Self::Youtube => "YouTube",
            Self::StreamElements => "StreamElements",
            Self::Streamlabs => "Streamlabs",
            Self::BuyMeACoffee => "Buy Me a Coffee",
            Self::Fourthwall => "Fourthwall",
        }
    }

    // the only hosts this token is ever sent to

    fn hosts(self) -> &'static [&'static str] {
        match self {
            Self::Twitch => &["api.twitch.tv", "id.twitch.tv"],
            Self::Kick => &["api.kick.com"],
            Self::Youtube => &["www.googleapis.com", "youtube.googleapis.com"],
            Self::StreamElements => &["api.streamelements.com"],
            Self::Streamlabs => &["streamlabs.com"],
            Self::BuyMeACoffee => &["developers.buymeacoffee.com"],
            Self::Fourthwall => &["api.fourthwall.com"],
        }
    }
    fn token_url(self) -> &'static str {
        match self {
            Self::Twitch => "https://id.twitch.tv/oauth2/token",
            Self::Kick => "https://id.kick.com/oauth/token",
            Self::Youtube => "https://oauth2.googleapis.com/token",

            // website logins and pasted tokens can't be refreshed

            Self::StreamElements | Self::Streamlabs | Self::BuyMeACoffee | Self::Fourthwall => "",
        }
    }
    fn header(self, host: &str, access: &str) -> String {
        match self {
            Self::Twitch if host == "id.twitch.tv" => format!("OAuth {access}"),

            // the shop's API login, already base64

            Self::Fourthwall => format!("Basic {access}"),
            _ => format!("Bearer {access}"),
        }
    }
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Tokens {
    access: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    refresh: Option<String>,

    // Streamlabs tokens never expire

    #[serde(default = "never")]
    expires_at: f64,
}

// the year 2255

fn never() -> f64 {
    9e15
}

fn now_ms() -> f64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as f64).unwrap_or(0.0)
}

fn load_tokens(s: Service) -> Option<Tokens> {
    secrets::get(&format!("{}.tokens", s.key())).and_then(|t| serde_json::from_str(&t).ok())
}

fn save_tokens(s: Service, t: Option<&Tokens>) {
    let text = t.and_then(|t| serde_json::to_string(t).ok());
    let _ = secrets::set(&format!("{}.tokens", s.key()), text.as_deref());
}

fn client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(Duration::from_secs(15))
            .user_agent(concat!("Multichat-Control/", env!("CARGO_PKG_VERSION")))
            .build()
            .expect("http client")
    })
}

struct Creds { id: String, secret: Option<String> }

fn built_in(s: Service) -> Option<Creds> {
    let (id, secret) = match s {
        Service::Youtube => (option_env!("NNF_YOUTUBE_CLIENT_ID"), option_env!("NNF_YOUTUBE_CLIENT_SECRET")),
        Service::Kick => (option_env!("NNF_KICK_CLIENT_ID"), option_env!("NNF_KICK_CLIENT_SECRET")),

        // StreamElements and Streamlabs log in on their website, see sitelogin.rs

        Service::Twitch | Service::BuyMeACoffee | Service::StreamElements | Service::Streamlabs | Service::Fourthwall => return None,
    };
    match (id, secret) {
        (Some(id), Some(secret)) if !id.is_empty() && !secret.is_empty() => Some(Creds { id: id.into(), secret: Some(secret.into()) }),
        _ => None,
    }
}

fn creds(s: Service) -> Option<Creds> {
    match s {
        Service::Twitch => Some(Creds { id: TWITCH_CLIENT_ID.into(), secret: None }),
        _ => built_in(s),
    }
}

static REFRESHING: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

fn changed(app: &AppHandle, s: Service, logged_in: bool) {
    let _ = app.emit("auth:changed", json!({ "service": s.key(), "loggedIn": logged_in }));
}

fn error_text(body: &Value, fallback: &str) -> String {
    for k in ["message", "error_description"] {
        if let Some(t) = body.get(k).and_then(|v| v.as_str()) {
            return t.to_string();
        }
    }
    if let Some(t) = body.get("error").and_then(|e| e.get("message").and_then(|m| m.as_str()).or_else(|| e.as_str())) {
        return t.to_string();
    }
    fallback.to_string()
}

fn tokens_from(body: &Value, old_refresh: Option<String>) -> Result<Tokens, String> {
    let access = body.get("access_token").and_then(|v| v.as_str()).ok_or("The login server sent no token.")?;
    let expires = body.get("expires_in").and_then(|v| v.as_f64()).filter(|v| *v > 0.0);
    Ok(Tokens {
        access: access.to_string(),
        refresh: body.get("refresh_token").and_then(|v| v.as_str()).map(String::from).or(old_refresh),
        expires_at: expires.map_or_else(never, |e| now_ms() + e * 1000.0),
    })
}

// `stale` is the token that failed. If another request already refreshed it, use that one.

async fn refresh(app: &AppHandle, s: Service, stale: Option<&str>) -> Result<Tokens, String> {
    let _guard = REFRESHING.lock().await;
    let current = load_tokens(s).ok_or_else(|| format!("Not logged in to {}.", s.label()))?;
    let fresh_enough = current.expires_at - 60_000.0 > now_ms();
    if fresh_enough && stale.is_none_or(|old| old != current.access) {
        return Ok(current);
    }
    let refresh_token = current.refresh.clone().ok_or_else(|| format!("Your {} login expired. Please log in again.", s.label()))?;
    let c = creds(s).ok_or_else(|| format!("{} login isn't set up.", s.label()))?;
    let mut form = vec![("grant_type", "refresh_token".to_string()), ("refresh_token", refresh_token), ("client_id", c.id)];
    if let Some(secret) = c.secret {
        form.push(("client_secret", secret));
    }
    let res = client().post(s.token_url()).form(&form).send().await.map_err(|e| e.to_string())?;
    let status = res.status();
    let body: Value = res.json().await.unwrap_or(Value::Null);
    if status.is_client_error() {

        // revoked or too old: forget it so the app asks again

        save_tokens(s, None);
        changed(app, s, false);
        log(s.key(), &format!("login expired: {}", error_text(&body, status.as_str())));
        return Err(format!("Your {} login expired. Please log in again.", s.label()));
    }
    if !status.is_success() {
        return Err(error_text(&body, &format!("{} error {}", s.label(), status.as_u16())));
    }
    let t = tokens_from(&body, current.refresh)?;
    save_tokens(s, Some(&t));
    Ok(t)
}

async fn fresh(app: &AppHandle, s: Service) -> Result<Tokens, String> {
    let t = load_tokens(s).ok_or_else(|| format!("Not logged in to {}.", s.label()))?;
    if t.expires_at - 60_000.0 > now_ms() { Ok(t) } else { refresh(app, s, Some(&t.access)).await }
}

#[derive(Serialize)]
pub struct HttpReply { status: u16, body: String }

fn checked_url(url: &str) -> Result<url::Url, String> {
    let u = url::Url::parse(url).map_err(|_| "Bad address.".to_string())?;
    if u.scheme() != "https" {
        return Err("Only secure (https) addresses are allowed.".into());
    }
    Ok(u)
}

async fn send(method: &str, url: &url::Url, headers: &HashMap<String, String>, body: Option<&String>, auth: Option<(&str, &str)>) -> Result<HttpReply, String> {
    let method = reqwest::Method::from_bytes(method.to_ascii_uppercase().as_bytes()).map_err(|_| "Bad method.".to_string())?;
    let mut req = client().request(method, url.clone());
    for (k, v) in headers {
        if !k.eq_ignore_ascii_case("authorization") {
            req = req.header(k, v);
        }
    }
    if let Some((name, value)) = auth {
        req = req.header(name, value);
    }
    if let Some(b) = body {
        req = req.body(b.clone());
    }
    let res = req.send().await.map_err(|e| if e.is_timeout() { "The request timed out.".to_string() } else { e.to_string() })?;
    let status = res.status().as_u16();
    Ok(HttpReply { status, body: res.text().await.unwrap_or_default() })
}

#[tauri::command]
pub async fn api_request(app: AppHandle, service: String, method: String, url: String, headers: Option<HashMap<String, String>>, body: Option<String>) -> Result<HttpReply, String> {
    let s = Service::parse(&service)?;
    let u = checked_url(&url)?;
    let host = u.host_str().unwrap_or_default().to_string();
    if !s.hosts().contains(&host.as_str()) {
        return Err(format!("{} tokens are only sent to {}.", s.label(), s.hosts().join(", ")));
    }
    let mut headers = headers.unwrap_or_default();
    if s == Service::Twitch {
        if let Some(c) = creds(s) {
            headers.insert("Client-Id".into(), c.id);
        }
    }
    let t = fresh(&app, s).await?;
    let reply = send(&method, &u, &headers, body.as_ref(), Some(("Authorization", &s.header(&host, &t.access)))).await?;

    // Pasted tokens can't renew. Pass the 401 on, one hiccup shouldn't log anyone out.

    if reply.status != 401 || t.refresh.is_none() {
        return Ok(reply);
    }
    let t = refresh(&app, s, Some(&t.access)).await?;
    send(&method, &u, &headers, body.as_ref(), Some(("Authorization", &s.header(&host, &t.access)))).await
}

// The webview can't make these requests itself, most of these servers send no CORS headers.

#[tauri::command]
pub async fn net_fetch(method: String, url: String, headers: Option<HashMap<String, String>>, body: Option<String>) -> Result<HttpReply, String> {
    let u = checked_url(&url)?;
    send(&method, &u, &headers.unwrap_or_default(), body.as_ref(), None).await
}

fn cancel_flag(s: Service) -> &'static AtomicBool {
    static FLAGS: [AtomicBool; 7] = [const { AtomicBool::new(false) }; 7];
    &FLAGS[s as usize]
}

fn random_b64(n: usize) -> String {
    let mut bytes = vec![0u8; n];
    rand::fill(&mut bytes[..]);
    B64URL.encode(bytes)
}

async fn post_form(url: &str, form: &[(&str, String)]) -> Result<(u16, Value), String> {
    let res = client().post(url).form(form).send().await.map_err(|e| e.to_string())?;
    let status = res.status().as_u16();
    Ok((status, res.json().await.unwrap_or(Value::Null)))
}

// Twitch shows a code, the user confirms it on twitch.tv.

async fn twitch_login(app: &AppHandle) -> Result<Tokens, String> {
    let id = TWITCH_CLIENT_ID.to_string();
    let (status, d) = post_form("https://id.twitch.tv/oauth2/device", &[("client_id", id.clone()), ("scopes", TWITCH_SCOPES.into())]).await?;
    if status >= 400 {
        return Err(error_text(&d, "Twitch refused the login."));
    }
    let code = d["user_code"].as_str().unwrap_or_default().to_string();
    let url = d["verification_uri"].as_str().unwrap_or("https://www.twitch.tv/activate").to_string();
    let device = d["device_code"].as_str().unwrap_or_default().to_string();
    let interval = d["interval"].as_u64().unwrap_or(5).max(1);
    let deadline = Instant::now() + Duration::from_secs(d["expires_in"].as_u64().unwrap_or(1800));
    let _ = app.emit("auth:device", json!({ "service": "twitch", "code": code, "url": url }));
    while Instant::now() < deadline {
        tokio::time::sleep(Duration::from_secs(interval)).await;
        if cancel_flag(Service::Twitch).swap(false, Ordering::SeqCst) {
            return Err("Login cancelled.".into());
        }
        let (status, t) = post_form("https://id.twitch.tv/oauth2/token", &[
            ("client_id", id.clone()),
            ("scopes", TWITCH_SCOPES.into()),
            ("device_code", device.clone()),
            ("grant_type", "urn:ietf:params:oauth:grant-type:device_code".into()),
        ]).await?;
        if status < 300 {
            return tokens_from(&t, None);
        }
        if error_text(&t, "").contains("authorization_pending") {
            continue;
        }
        return Err(error_text(&t, "Twitch refused the login."));
    }
    Err("The login code expired. Please try again.".into())
}

struct Loopback { authorize: &'static str, port: u16, host: &'static str, path: &'static str, scope: &'static str, extra: &'static [(&'static str, &'static str)] }

// Kick and YouTube only

fn loopback_of(s: Service) -> Loopback {
    match s {
        Service::Kick => Loopback { authorize: "https://id.kick.com/oauth/authorize", port: 53682, host: "localhost", path: "/callback", scope: KICK_SCOPES, extra: &[] },
        _ => Loopback {
            authorize: "https://accounts.google.com/o/oauth2/v2/auth", port: 0, host: "127.0.0.1", path: "/callback",
            scope: "https://www.googleapis.com/auth/youtube.force-ssl", extra: &[("access_type", "offline"), ("prompt", "consent")],
        },
    }
}

fn page(ok: bool) -> String {
    let text = if ok { "Login complete. You can close this tab." } else { "Login failed. Please return to the app and try again." };
    format!("<!doctype html><meta charset=\"utf-8\"><title>MultichatControl</title><body style=\"background:#150a3c;color:#fff;font:18px sans-serif;display:grid;place-items:center;height:90vh\"><div>{text}</div>")
}

// Waits for the login on a local port. PKCE and state keep other requests out.

async fn loopback_login(app: &AppHandle, s: Service) -> Result<Tokens, String> {
    let c = creds(s).ok_or_else(|| format!("This copy of the app has no {} login built in yet.", s.label()))?;
    let cfg = loopback_of(s);
    let verifier = random_b64(48);
    let challenge = B64URL.encode(Sha256::digest(verifier.as_bytes()));
    let state = random_b64(24);
    let listener = TcpListener::bind(("127.0.0.1", cfg.port)).await.map_err(|e| {
        if e.kind() == std::io::ErrorKind::AddrInUse { format!("Login port {} is in use by another program.", cfg.port) } else { e.to_string() }
    })?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let redirect = format!("http://{}:{}{}", cfg.host, port, cfg.path);
    let mut url = url::Url::parse(cfg.authorize).map_err(|e| e.to_string())?;
    {
        let mut q = url.query_pairs_mut();
        q.append_pair("client_id", &c.id).append_pair("scope", cfg.scope);
        for (k, v) in cfg.extra {
            q.append_pair(k, v);
        }
        q.append_pair("redirect_uri", &redirect).append_pair("response_type", "code").append_pair("state", &state)
            .append_pair("code_challenge", &challenge).append_pair("code_challenge_method", "S256");
    }
    app.opener().open_url(url.as_str(), None::<&str>).map_err(|e| e.to_string())?;
    let deadline = Instant::now() + Duration::from_secs(300);
    let code = loop {
        if cancel_flag(s).swap(false, Ordering::SeqCst) {
            return Err("Login cancelled.".into());
        }
        if Instant::now() > deadline {
            return Err("Login timed out.".into());
        }
        let Ok(Ok((mut stream, _))) = tokio::time::timeout(Duration::from_millis(500), listener.accept()).await else { continue };
        let mut buf = vec![0u8; 8192];
        let n = tokio::time::timeout(Duration::from_secs(5), stream.read(&mut buf)).await.ok().and_then(|r| r.ok()).unwrap_or(0);
        let request = String::from_utf8_lossy(&buf[..n]);
        let target = request.lines().next().and_then(|l| l.split_whitespace().nth(1)).unwrap_or("/");
        let parsed = url::Url::parse(&format!("http://localhost{target}")).ok();
        let Some(parsed) = parsed.filter(|p| p.path() == cfg.path) else {
            let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").await;
            continue;
        };
        let q: HashMap<String, String> = parsed.query_pairs().into_owned().collect();
        let ok = q.contains_key("code") && q.get("state") == Some(&state);
        let html = page(ok);
        let head = format!("HTTP/1.1 {}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", if ok { "200 OK" } else { "400 Bad Request" }, html.len());
        let _ = stream.write_all(head.as_bytes()).await;
        let _ = stream.write_all(html.as_bytes()).await;
        if ok {
            break q["code"].clone();
        }
        if let Some(why) = q.get("error_description").or_else(|| q.get("error")) {
            let declined = why == "access_denied";
            return Err(if declined {
                "Login was declined in the browser.".into()
            } else {
                why.clone()
            });
        }
    };
    drop(listener);
    let mut form = vec![
        ("grant_type", "authorization_code".to_string()), ("code", code), ("code_verifier", verifier),
        ("redirect_uri", redirect), ("client_id", c.id),
    ];
    if let Some(secret) = c.secret {
        form.push(("client_secret", secret));
    }
    let (status, body) = post_form(s.token_url(), &form).await?;
    if status >= 400 {
        return Err(error_text(&body, &format!("{} refused the login.", s.label())));
    }
    tokens_from(&body, None)
}

#[tauri::command]
pub async fn auth_login(app: AppHandle, service: String) -> Result<(), String> {
    let s = Service::parse(&service)?;
    cancel_flag(s).store(false, Ordering::SeqCst);
    let t = match s {
        Service::Twitch => twitch_login(&app).await?,
        Service::BuyMeACoffee => return Err("Buy Me a Coffee connects with a token: paste it in Settings.".into()),
        Service::StreamElements | Service::Streamlabs | Service::Fourthwall => return Err("This service logs in through its website: use Log in in Settings.".into()),
        Service::Kick | Service::Youtube => loopback_login(&app, s).await?,
    };
    save_tokens(s, Some(&t));
    log(s.key(), "logged in");
    changed(&app, s, true);
    Ok(())
}

// Buy Me a Coffee has no OAuth. Try the token once, so a typo shows up right away.

#[tauri::command]
pub async fn auth_set_token(app: AppHandle, service: String, token: String) -> Result<(), String> {
    let s = Service::parse(&service)?;
    if s != Service::BuyMeACoffee {
        return Err("This service logs in through the browser.".into());
    }
    let token: String = token.trim().trim_start_matches("Bearer ").chars().filter(|c| !c.is_whitespace()).collect();
    if token.len() < 20 {
        return Err("That doesn't look like a Buy Me a Coffee token. Copy the whole token and try again.".into());
    }
    let u = checked_url("https://developers.buymeacoffee.com/api/v1/supporters?page=1")?;
    let reply = send("GET", &u, &HashMap::new(), None, Some(("Authorization", &s.header("", &token)))).await?;
    match reply.status {

        // BMC answers 404 on new pages without supporters

        200..=299 | 404 => {}
        401 | 403 => return Err("Buy Me a Coffee didn't accept that token. Make a new one and paste it again.".into()),
        code => return Err(format!("Buy Me a Coffee answered with error {code}. Try again in a minute.")),
    }
    save_tokens(s, Some(&Tokens { access: token, refresh: None, expires_at: never() }));
    log(s.key(), "connected with a token");
    changed(&app, s, true);
    Ok(())
}

#[tauri::command]
pub fn auth_cancel(service: String) -> Result<(), String> {
    cancel_flag(Service::parse(&service)?).store(true, Ordering::SeqCst);
    Ok(())
}

// just being polite, logging out works without it

async fn revoke(s: Service) {
    let Some(t) = load_tokens(s) else { return };
    let request = match s {
        Service::Twitch => Some(("https://id.twitch.tv/oauth2/revoke", vec![("client_id", creds(s).map(|c| c.id).unwrap_or_default()), ("token", t.access)])),
        Service::Youtube => t.refresh.map(|r| ("https://oauth2.googleapis.com/revoke", vec![("token", r)])),
        Service::Kick => Some(("https://id.kick.com/oauth/revoke", vec![("token", t.access), ("token_type_hint", "access_token".to_string())])),
        _ => None,
    };
    if let Some((url, form)) = request {
        let mut request = client().post(url).form(&form);

        // Kick wants the app's own login here, and ends both tokens at once

        if s == Service::Kick {
            let Some(c) = creds(s) else { return };
            request = request.basic_auth(c.id, c.secret);
        }
        match request.send().await {
            Ok(r) if !r.status().is_success() => log(s.key(), &format!("the website did not end the login: {}", r.status())),
            Err(_) => log(s.key(), "could not reach the website to end the login"),
            _ => {}
        }
    }
}

// Every login and key at once, and the websites' cookies with them.

#[tauri::command]
pub async fn logins_reset(app: AppHandle) -> Result<(), String> {
    let all = async { tokio::join!(revoke(Service::Twitch), revoke(Service::Youtube), revoke(Service::Kick)) };
    let _ = tokio::time::timeout(Duration::from_secs(6), all).await;
    for (label, w) in app.webview_windows() {
        if label != "main" {
            let _ = w.destroy();
        }
    }
    crate::panel::close(&app);
    crate::raid::close(&app);
    secrets::clear()?;
    let main = app.get_webview("main").ok_or("The window is gone.")?;
    main.clear_all_browsing_data().map_err(|e| e.to_string())?;

    // clearing runs in the background, so wait until the cookies are gone

    for _ in 0..30 {
        tokio::time::sleep(Duration::from_millis(200)).await;
        if main.cookies().is_ok_and(|c| c.is_empty()) {
            log("app", "logins, keys and cookies deleted");
            return Ok(());
        }
    }
    Err("Some website logins couldn't be deleted. Please try again.".into())
}

#[tauri::command]
pub async fn auth_logout(app: AppHandle, service: String) -> Result<(), String> {
    let s = Service::parse(&service)?;
    revoke(s).await;
    save_tokens(s, None);

    // sign out on the website too, so the next login starts fresh

    if matches!(s, Service::StreamElements | Service::Streamlabs | Service::Fourthwall) {
        crate::sitelogin::site_logout(&app, s.key()).await;
    }
    log(s.key(), "logged out");
    changed(&app, s, false);
    Ok(())
}

// StreamElements' key is a JWT with its own expiry, Streamlabs' never expires.

pub(crate) fn save_site_login(app: &AppHandle, service: &str, key: &str) -> Result<(), String> {
    let s = Service::parse(service)?;
    if !matches!(s, Service::StreamElements | Service::Streamlabs | Service::Fourthwall) || key.len() < 16 || key.len() > 4096 {
        return Err("That login didn't work. Try again.".into());
    }
    let expires_at = if s == Service::StreamElements {
        key.split('.')
            .nth(1)
            .and_then(|p| B64URL.decode(p.trim_end_matches('=')).ok())
            .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
            .and_then(|v| v.get("exp").and_then(|e| e.as_f64()))
            .map(|e| e * 1000.0)
            .unwrap_or_else(never)
    } else {
        never()
    };
    save_tokens(s, Some(&Tokens { access: key.to_string(), refresh: None, expires_at }));
    changed(app, s, true);
    Ok(())
}

// Try the login once before saving, so a bad one fails now and not later.

pub(crate) async fn check_fourthwall(key: &str) -> Result<(), String> {
    if key.len() < 16 || key.len() > 1024 || !key.chars().all(|c| c.is_ascii_alphanumeric() || "+/=".contains(c)) {
        return Err("That login didn't work. Try again.".into());
    }
    let u = checked_url("https://api.fourthwall.com/open-api/v1.0/shops/current")?;
    let reply = send("GET", &u, &HashMap::new(), None, Some(("Authorization", &Service::Fourthwall.header("", key)))).await?;
    match reply.status {
        200..=299 => Ok(()),
        401 | 403 => Err("Fourthwall didn't accept the shop's API login. Check Settings > For developers on Fourthwall and try again.".into()),
        code => Err(format!("Fourthwall answered with error {code}. Try again in a minute.")),
    }
}

// only for Streamlabs' hidden page

pub(crate) fn site_key(service: &str) -> Option<String> {
    load_tokens(Service::parse(service).ok()?).map(|t| t.access)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthState { logged_in: bool, configured: bool }

#[tauri::command]
pub fn auth_state(service: String) -> Result<AuthState, String> {
    let s = Service::parse(&service)?;

    // no developer app needed for these

    let configured = matches!(s, Service::BuyMeACoffee | Service::StreamElements | Service::Streamlabs | Service::Fourthwall) || creds(s).is_some();
    Ok(AuthState { logged_in: load_tokens(s).is_some(), configured })
}

#[tauri::command]
pub fn built_in_logins() -> Value {
    json!({ "youtube": built_in(Service::Youtube).is_some() })
}

// StreamElements wants its token inside the socket message. No other token leaves Rust.

#[tauri::command]
pub async fn socket_token(app: AppHandle, service: String) -> Result<String, String> {
    let s = Service::parse(&service)?;
    if s != Service::StreamElements {
        return Err("Not available for this service.".into());
    }
    Ok(fresh(&app, s).await?.access)
}

// OBS, Streamer.bot and Speaker.bot share this: base64(sha256(base64(sha256(password + salt)) + challenge)).

fn challenge_answer(secret_name: &str, salt: &str, challenge: &str) -> String {
    let password = secrets::get(secret_name).unwrap_or_default();
    let b64 = base64::engine::general_purpose::STANDARD;
    let secret = b64.encode(Sha256::digest(format!("{password}{salt}").as_bytes()));
    b64.encode(Sha256::digest(format!("{secret}{challenge}").as_bytes()))
}

#[tauri::command]
pub fn obs_auth(salt: String, challenge: String) -> String {
    challenge_answer("obs.password", &salt, &challenge)
}

#[tauri::command]
pub fn sb_auth(salt: String, challenge: String) -> String {
    challenge_answer("streamerbot.password", &salt, &challenge)
}

// Streamlabs Desktop wants the token itself, so Rust builds the whole message.

#[tauri::command]
pub fn slobs_auth(id: u32) -> Option<String> {
    let token = secrets::get("streamlabs.token")?;
    Some(serde_json::json!({ "jsonrpc": "2.0", "id": id, "method": "auth", "params": { "resource": "TcpServerService", "args": [token] } }).to_string())
}

// refreshed first if it's about to expire, never leaves Rust

pub(crate) async fn access_token(app: &AppHandle, service: &str) -> Result<String, String> {
    Ok(fresh(app, Service::parse(service)?).await?.access)
}

pub(crate) async fn renew(app: &AppHandle, service: &str, stale: &str) -> Result<(), String> {
    refresh(app, Service::parse(service)?, Some(stale)).await.map(|_| ())
}
