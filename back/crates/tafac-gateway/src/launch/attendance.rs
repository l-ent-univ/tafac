// The attendance QR of an APSOLU site (SIUAPS): a link whose visit, signed
// in, records the presence. The site is a Moodle of its own behind the
// federation: signed in to as Moodle is (moodle.rs), the SAML message handed
// to the browser, which then makes the visit.

use tonapi_config::{ResolvedUniversity, Sso};
use tonapi_http::Browser;
use url::Url;

use super::moodle::{self, Federated, Prepared};
use super::walk::Relay;

const QR_PATH: &str = "/local/apsolu/attendance/qrcode.php";

// A QR is an untrusted input: only the site's own attendance link passes,
// rebuilt from its keycode, so anything else on it is dropped
// (src/attendanceQr.js, the page's same check).
pub(crate) fn link(written: &str, origin: &Url) -> Option<Url> {
    let url = Url::parse(written).ok()?;
    if url.origin() != origin.origin() || url.path() != QR_PATH {
        return None;
    }
    let (_, keycode) = url.query_pairs().find(|(name, value)| name == "keycode" && !value.is_empty())?;
    let mut link = origin.join(QR_PATH).ok()?;
    link.query_pairs_mut().append_pair("keycode", &keycode);
    Some(link)
}

// The university's name for the federation (its IdP's entity id).
pub(crate) fn idp(settings: &ResolvedUniversity) -> Option<&str> {
    let Sso::Cas(cas) = &settings.university.sso else { return None };
    Some(cas.saml.as_ref()?.idp_entity_id.as_str())
}

pub(crate) async fn prepare(browser: &mut Browser, relay: &Relay<'_>, origin: &Url, idp: &str, link: &Url) -> Prepared {
    // The site's discovery, told the university, so it asks nothing.
    let (Ok(mut start), Ok(mut target)) = (origin.join("Shibboleth.sso/DS"), origin.join("auth/shibboleth/index.php")) else { return Prepared::Broken };
    target.query_pairs_mut().append_pair("target", link.as_str());
    start.query_pairs_mut().append_pair("providerId", idp).append_pair("target", target.as_str());
    let site = Federated { base: origin.clone(), idp: idp.to_string() };
    match moodle::walk_from(browser, relay, &site, start).await {
        Prepared::Handoff(mut handoff) => {
            // The site's RelayState names a cookie this gateway was given,
            // not the browser: given as an address, the browser is sent there
            // instead of to the site's home.
            handoff.fields.retain(|(name, _)| name != "RelayState");
            handoff.fields.push(("RelayState".to_string(), target.to_string()));
            Prepared::Handoff(handoff)
        }
        other => other,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn site() -> Url {
        Url::parse("https://sport.exemple.test").unwrap()
    }

    #[test]
    fn the_attendance_link_passes_rebuilt_from_its_keycode_alone() {
        let qr = "https://sport.exemple.test/local/apsolu/attendance/qrcode.php?keycode=abc123";
        assert_eq!(link(qr, &site()).unwrap().as_str(), qr);
        assert_eq!(link(&format!("{qr}&next=https://ailleurs.test#x"), &site()).unwrap().as_str(), qr);
    }

    #[test]
    fn anything_else_is_refused() {
        for written in [
            "https://ailleurs.test/local/apsolu/attendance/qrcode.php?keycode=abc",
            "https://sport.exemple.test.ailleurs.test/local/apsolu/attendance/qrcode.php?keycode=abc",
            "http://sport.exemple.test/local/apsolu/attendance/qrcode.php?keycode=abc",
            "https://sport.exemple.test/login/index.php?keycode=abc",
            "https://sport.exemple.test/local/apsolu/attendance/qrcode.php?id=3",
            "https://sport.exemple.test/local/apsolu/attendance/qrcode.php?keycode=",
            "pas une adresse",
            "",
        ] {
            assert!(link(written, &site()).is_none(), "{written}");
        }
    }
}
