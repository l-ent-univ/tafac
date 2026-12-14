// A BDE's latest Instagram posts, as deploy/instagram/fetch.py leaves them
// in <DATA_DIR>/instagram (docs/BDE.md): per account, a folder named after
// its username with
//
//   posts.json      { fetchedAt, posts: [{ shortcode, takenAt, caption,
//                   video }] }, newest first (times in ms)
//   <shortcode>.jpg each post's image, shrunk
//
// Nothing is fetched here: what's missing or unreadable is no post. The one
// thing written is a request, when the panel sets an account: an empty file
// named after it in wanted/, which fetch.py looks for every minute and
// fetches at once (not at its next round, hours later).

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

// As many as the card shows, at most.
pub(crate) const SHOWN: usize = 6;
const MAX_CAPTION: usize = 280;
// A shrunk image is far under this (fetch.py: 640 pixels at most).
const MAX_IMAGE_BYTES: u64 = 1024 * 1024;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Fetched {
    #[serde(default)]
    posts: Vec<FetchedPost>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct FetchedPost {
    shortcode: String,
    #[serde(default)]
    taken_at: Option<i64>,
    #[serde(default)]
    caption: Option<String>,
    #[serde(default)]
    video: bool,
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Post {
    pub shortcode: String,
    // The post on Instagram.
    pub url: String,
    // Its image, from Tafac (the route under /associations/<id>/instagram).
    pub image: String,
    pub taken_at: Option<i64>,
    pub caption: Option<String>,
    pub video: bool,
}

// The folder of an account, for a username Instagram could have: 1 to 30
// letters, digits, « . » and « _ », no « . » first or last nor two in a row.
// None for any other, so a name can't lead out of `dir`.
fn folder(dir: &Path, username: &str) -> Option<PathBuf> {
    let valid = (1..=30).contains(&username.len())
        && username.bytes().all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'.' || byte == b'_')
        && !username.starts_with('.')
        && !username.ends_with('.')
        && !username.contains("..");
    valid.then(|| dir.join(username))
}

// Instagram's post codes: letters, digits, « - » and « _ ».
fn is_shortcode(value: &str) -> bool {
    (1..=64).contains(&value.len()) && value.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

fn image_path(dir: &Path, username: &str, shortcode: &str) -> Option<PathBuf> {
    let folder = folder(dir, username)?;
    is_shortcode(shortcode).then(|| folder.join(format!("{shortcode}.jpg")))
}

// The posts of `username`, for the BDE `id`: those whose image is there.
pub(crate) fn posts(dir: &Path, id: i64, username: &str) -> Vec<Post> {
    let Some(folder) = folder(dir, username) else { return Vec::new() };
    let Ok(text) = fs::read(folder.join("posts.json")) else { return Vec::new() };
    let Ok(fetched) = serde_json::from_slice::<Fetched>(&text) else { return Vec::new() };
    fetched
        .posts
        .into_iter()
        .filter(|post| is_shortcode(&post.shortcode) && folder.join(format!("{}.jpg", post.shortcode)).is_file())
        .take(SHOWN)
        .map(|post| Post {
            url: format!("https://www.instagram.com/p/{}/", post.shortcode),
            image: format!("/__ent_auth/bde/associations/{id}/instagram/{}", post.shortcode),
            caption: post.caption.map(|caption| caption.chars().take(MAX_CAPTION).collect::<String>()).filter(|caption| !caption.trim().is_empty()),
            taken_at: post.taken_at,
            video: post.video,
            shortcode: post.shortcode,
        })
        .collect()
}

// Asks fetch.py for `username`'s posts now: wanted/<username>.
pub(crate) fn want(dir: &Path, username: &str) -> std::io::Result<()> {
    let wanted = dir.join("wanted");
    let Some(file) = folder(&wanted, username) else { return Ok(()) };
    fs::create_dir_all(&wanted)?;
    fs::write(file, b"")
}

// A post's image, if it is one: a JPEG, not too big.
pub(crate) fn image(dir: &Path, username: &str, shortcode: &str) -> Option<Vec<u8>> {
    let path = image_path(dir, username, shortcode)?;
    if fs::metadata(&path).ok()?.len() > MAX_IMAGE_BYTES {
        return None;
    }
    let bytes = fs::read(path).ok()?;
    bytes.starts_with(&[0xFF, 0xD8, 0xFF]).then_some(bytes)
}
