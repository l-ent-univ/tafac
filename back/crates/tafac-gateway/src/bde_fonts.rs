// A BDE's title font, from Google Fonts (tafac-bde's title_font_asked):
// the family's CSS asked of fonts.googleapis.com as a browser would (so it
// lists WOFF2 files), its Latin face's file then fetched from
// fonts.gstatic.com. Only the server asks Google, once, when a BDE picks
// the font: the students' browsers get the file from tafac.fr (the page's
// font-src is 'self', and the privacy policy says Google sees nothing of
// them).

use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use tafac_bde::{FontRefusal, MAX_FONT_BYTES};

const CSS: &str = "https://fonts.googleapis.com/css2";
const FILES: &str = "https://fonts.gstatic.com/";
// Google lists WOFF2 files to a browser that reads them.
const BROWSER: &str = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

// The one client every font is asked with, made at the first: the panel's
// list asks many previews in a row, over the connections it keeps open.
fn client() -> Result<&'static reqwest::Client, FontRefusal> {
    static CLIENT: OnceLock<Option<reqwest::Client>> = OnceLock::new();
    CLIENT
        .get_or_init(|| reqwest::Client::builder().timeout(Duration::from_secs(10)).user_agent(BROWSER).redirect(reqwest::redirect::Policy::none()).build().ok())
        .as_ref()
        .ok_or(FontRefusal::Unavailable)
}

// The CSS of `family` (`extra`: Google's other parameters, &text=…): its
// bold, else its one weight; Google answers 400 for a family it hasn't, or
// a weight the family hasn't (a one-weight display font).
async fn css(client: &reqwest::Client, family: &str, extra: &str) -> Result<String, FontRefusal> {
    let name = family.replace(' ', "+");
    for query in [format!("{name}:wght@700"), name.clone()] {
        let response = client.get(format!("{CSS}?family={query}{extra}&display=swap")).send().await.map_err(|_| FontRefusal::Unavailable)?;
        match response.status().as_u16() {
            200 => return response.text().await.map_err(|_| FontRefusal::Unavailable),
            400 => continue,
            _ => return Err(FontRefusal::Unavailable),
        }
    }
    Err(FontRefusal::NotFound)
}

async fn file(client: &reqwest::Client, url: String) -> Result<Vec<u8>, FontRefusal> {
    let response = client.get(url).send().await.map_err(|_| FontRefusal::Unavailable)?;
    if !response.status().is_success() || response.content_length().is_some_and(|length| length > MAX_FONT_BYTES as u64) {
        return Err(FontRefusal::Unavailable);
    }
    let bytes = response.bytes().await.map_err(|_| FontRefusal::Unavailable)?;
    if bytes.len() > MAX_FONT_BYTES || !bytes.starts_with(b"wOF2") {
        return Err(FontRefusal::Unavailable);
    }
    Ok(bytes.to_vec())
}

// The panel's previews: `text`'s letters only (Google's &text=, a few kB),
// kept here (the list asks the same ones again as it scrolls): 600 at
// most, all forgotten past that. A family Google hasn't is kept too.
const PREVIEWS_KEPT: usize = 600;
type Previews = Mutex<HashMap<(String, String), Result<Vec<u8>, ()>>>;
fn previews() -> &'static Previews {
    static PREVIEWS: OnceLock<Previews> = OnceLock::new();
    PREVIEWS.get_or_init(|| Mutex::new(HashMap::new()))
}

// The letters a preview is asked for: each once, in order (the same name's
// previews are one), 40 at most, none unseen (no control character).
pub fn preview_letters(text: &str) -> Option<String> {
    let mut letters: Vec<char> = text.chars().filter(|character| !character.is_whitespace()).collect();
    letters.sort_unstable();
    letters.dedup();
    let valid = (1..=40).contains(&letters.len()) && !letters.iter().any(|character| character.is_control());
    valid.then(|| letters.into_iter().collect())
}

// `letters` (preview_letters') in `family`.
pub async fn preview(family: &str, letters: &str) -> Result<Vec<u8>, FontRefusal> {
    let key = (family.to_string(), letters.to_string());
    if let Some(kept) = previews().lock().ok().and_then(|kept| kept.get(&key).cloned()) {
        return kept.map_err(|_| FontRefusal::NotFound);
    }
    let client = client()?;
    let text: String = url::form_urlencoded::byte_serialize(letters.as_bytes()).collect();
    let fetched = match css(client, family, &format!("&text={text}")).await {
        Ok(css) => file(client, latin_face(&css).ok_or(FontRefusal::Unavailable)?).await,
        Err(refusal) => Err(refusal),
    };
    // Kept: a font, or Google's « no such family »; not a failure to ask.
    if !matches!(fetched, Err(FontRefusal::Unavailable)) {
        if let Ok(mut kept) = previews().lock() {
            if kept.len() >= PREVIEWS_KEPT {
                kept.clear();
            }
            kept.insert(key, fetched.clone().map_err(|_| ()));
        }
    }
    fetched
}

// The WOFF2 file of `family` (a name tafac-bde's font_family let through:
// letters, digits, spaces): its bold, else its one weight.
pub async fn google_font(family: &str) -> Result<Vec<u8>, FontRefusal> {
    let client = client()?;
    let css = css(client, family, "").await?;
    let url = latin_face(&css).ok_or(FontRefusal::Unavailable)?;
    file(client, url).await
}

// The WOFF2 file of the CSS's Latin face (Google says each face's subset
// in a comment before it: `/* latin */`; French's accents are in it), else
// its first; only one of Google's (fonts.gstatic.com).
pub(crate) fn latin_face(css: &str) -> Option<String> {
    let parts: Vec<&str> = css.split("@font-face").collect();
    let faces: Vec<(Option<&str>, &str)> = (1..parts.len())
        .filter_map(|index| {
            let before = parts[index - 1];
            let subset = before.rfind("/*").and_then(|start| before[start + 2..].split("*/").next()).map(str::trim);
            let block = parts[index];
            // WOFF2 as the CSS says (a subset's address has no extension).
            let source = block.split("src:").nth(1)?.split(';').next()?;
            if !source.contains("format('woff2')") {
                return None;
            }
            let url = source.split("url(").nth(1)?.split(')').next()?.trim_matches(['\'', '"']);
            Some((subset, url))
        })
        .collect();
    let (_, url) = faces.iter().find(|(subset, _)| *subset == Some("latin")).or_else(|| faces.first())?;
    (url.starts_with(FILES) && !url.contains(['"', '\'', ' ', '\\', '<', '>'])).then(|| url.to_string())
}

#[cfg(test)]
mod tests {
    use super::latin_face;

    #[test]
    fn the_latin_face_is_taken_and_only_from_google() {
        let css = "/* cyrillic */\n@font-face {\n  font-family: 'Bricolage Grotesque';\n  src: url(https://fonts.gstatic.com/s/b/v1/cyr.woff2) format('woff2');\n}\n/* latin-ext */\n@font-face {\n  src: url(https://fonts.gstatic.com/s/b/v1/ext.woff2) format('woff2');\n}\n/* latin */\n@font-face {\n  src: url(https://fonts.gstatic.com/s/b/v1/latin.woff2) format('woff2');\n}\n";
        assert_eq!(latin_face(css).as_deref(), Some("https://fonts.gstatic.com/s/b/v1/latin.woff2"));
        // One face, no subset said: that one.
        assert_eq!(latin_face("@font-face {\n  src: url(https://fonts.gstatic.com/s/x/v1/x.woff2) format('woff2');\n}").as_deref(), Some("https://fonts.gstatic.com/s/x/v1/x.woff2"));
        // Elsewhere than Google's, or not WOFF2: none.
        assert_eq!(latin_face("/* latin */\n@font-face { src: url(https://evil.example/x.woff2) format('woff2'); }"), None);
        assert_eq!(latin_face("/* latin */\n@font-face { src: url(https://fonts.gstatic.com/s/x.ttf) format('truetype'); }"), None);
        // A few letters' file: its address has no extension.
        assert_eq!(
            latin_face("@font-face {\n  src: url(https://fonts.gstatic.com/l/font?kit=abc&skey=d&v=v32) format('woff2');\n  unicode-range: U+42;\n}").as_deref(),
            Some("https://fonts.gstatic.com/l/font?kit=abc&skey=d&v=v32")
        );
        assert_eq!(latin_face("nothing"), None);
    }

    #[test]
    fn a_previews_letters_are_each_once_and_few() {
        use super::preview_letters;
        assert_eq!(preview_letters("BDE MMI Spark").as_deref(), Some("BDEIMSakpr"));
        assert_eq!(preview_letters("   "), None);
        assert_eq!(preview_letters("a\u{7}"), None);
        assert_eq!(preview_letters(&('a'..='z').chain('A'..='Z').collect::<String>()), None);
    }

    #[test]
    fn every_font_is_asked_with_the_same_client() {
        let (first, second) = (super::client().unwrap(), super::client().unwrap());
        assert!(std::ptr::eq(first, second));
    }

    // Google itself, on request only (cargo test -- --ignored): a family
    // with a bold, one with a single weight, one that isn't.
    #[tokio::test]
    #[ignore]
    async fn google_gives_a_familys_woff2_and_says_when_there_is_none() {
        use tafac_bde::FontRefusal;
        for family in ["Bricolage Grotesque", "Lobster"] {
            let font = super::google_font(family).await.unwrap();
            assert!(font.starts_with(b"wOF2") && font.len() > 1000, "{family}: {} bytes", font.len());
        }
        assert_eq!(super::google_font("Not A Font At All").await, Err(FontRefusal::NotFound));
        let preview = super::preview("Lobster", "BDEMSakpr").await.unwrap();
        assert!(preview.starts_with(b"wOF2") && preview.len() < 20_000, "{} bytes", preview.len());
    }
}
