// Tafac's own data (the tafac-bde crate), answered here for a session the
// gateway holds: the person is the session's university and login. What
// the routes do is the crate's, tested there.

use super::*;

const ME: &str = "/__ent_auth/bde/me";
const ASSOCIATIONS: &str = "/__ent_auth/bde/admin/associations";

fn bde() -> tafac_bde::Bde {
    tafac_bde::Bde::in_memory(tafac_bde::read_admins("univ-rennes:jdoe"))
}

#[test]
fn the_session_says_who_asks_and_the_university_is_asked_nothing() {
    let campus = campus();
    let gateway = campus.gateway().with_bde(bde());
    let response = block_on(gateway.answer(&asked(&GET, ME, &NO_HEADERS, b""), || Some(campus.alive()), never)).expect("answered here");
    assert_eq!(response.status(), 200);
    assert_eq!(body_of(&response), serde_json::json!({ "university": "univ-rennes", "login": "jdoe", "admin": true, "manages": [] }));
    // A body read and written: an association made by the admin.
    let mut headers = HeaderMap::new();
    headers.insert(CONTENT_TYPE, "application/json".parse().unwrap());
    let body = br#"{"university":"univ-rennes","establishment":"iutlan","name":"BDE"}"#;
    let response = block_on(gateway.answer(&asked(&POST, ASSOCIATIONS, &headers, body), || Some(campus.alive()), never)).unwrap();
    assert_eq!(response.status(), 201);
    assert!(Gateway::reads_body(&POST, ASSOCIATIONS));
    assert!(campus.seen.lock().unwrap().is_empty());
}

#[test]
fn nobody_signed_in_is_refused_and_a_gateway_without_the_database_has_no_such_route() {
    let campus = campus();
    let gateway = campus.server_gateway().with_bde(bde());
    assert_eq!(nobodys(&gateway, &GET, ME, &NO_HEADERS, b"", None).0, 401);
    // The apps: no database, nothing kept here.
    let response = block_on(campus.gateway().answer(&asked(&GET, ME, &NO_HEADERS, b""), || Some(campus.alive()), never)).unwrap();
    assert_eq!(response.status(), 404);
    // Never for a session signed in to read only (Tafac's MCP server).
    assert!(!crate::routes::read_only_may_ask(crate::routes::Moved::Bde));
}

#[test]
fn a_change_from_another_site_or_not_said_to_be_json_is_refused() {
    let campus = campus();
    let gateway = campus.gateway().with_bde(bde());
    let body = br#"{"university":"univ-rennes","name":"BDE"}"#;
    let answer = |pairs: &[(&'static str, &'static str)]| {
        let mut headers = HeaderMap::new();
        for (name, value) in pairs {
            headers.append(*name, value.parse().unwrap());
        }
        block_on(gateway.answer(&asked(&POST, ASSOCIATIONS, &headers, body), || Some(campus.alive()), never)).unwrap().status().as_u16()
    };
    assert_eq!(answer(&[("content-type", "application/json"), ("sec-fetch-site", "cross-site")]), 403);
    assert_eq!(answer(&[("content-type", "application/json"), ("sec-fetch-site", "same-site")]), 403);
    assert_eq!(answer(&[("content-type", "text/plain"), ("sec-fetch-site", "same-origin")]), 415);
    assert_eq!(answer(&[("sec-fetch-site", "same-origin")]), 415);
    assert_eq!(answer(&[("content-type", "application/json; charset=utf-8"), ("sec-fetch-site", "same-origin")]), 201);
    // A read, from anywhere: nothing changes.
    let mut headers = HeaderMap::new();
    headers.insert("sec-fetch-site", "cross-site".parse().unwrap());
    assert_eq!(block_on(gateway.answer(&asked(&GET, ME, &headers, b""), || Some(campus.alive()), never)).unwrap().status(), 200);
}

#[test]
fn a_bdes_change_may_carry_its_wallpaper_and_the_rest_keeps_nodes_limit() {
    use http::Method;
    assert_eq!(crate::Gateway::body_limit(&Method::PATCH, "/__ent_auth/bde/admin/associations/1"), crate::Gateway::BDE_BODY_BYTES);
    assert_eq!(crate::Gateway::body_limit(&Method::POST, "/__ent_auth/login"), crate::Gateway::NODE_BODY_BYTES);
    // A wallpaper of tafac-bde's largest, in base64 and its JSON, fits.
    assert!(crate::Gateway::BDE_BODY_BYTES as usize > tafac_bde::MAX_WALLPAPER_BYTES.div_ceil(3) * 4 + 1024);
    assert_eq!(crate::Gateway::BDE_BODY_BYTES, tafac_bde::MAX_REQUEST_BYTES);
}

#[test]
fn a_bdes_events_are_written_from_tafacs_page_and_read_by_its_students() {
    let campus = campus();
    let gateway = campus.gateway().with_bde(bde());
    let mut json = HeaderMap::new();
    json.insert(CONTENT_TYPE, "application/json".parse().unwrap());
    json.insert("sec-fetch-site", "same-origin".parse().unwrap());
    let made = block_on(gateway.answer(&asked(&POST, ASSOCIATIONS, &json, br#"{"university":"univ-rennes","establishment":"iutlan","name":"BDE"}"#), || Some(campus.alive()), never)).unwrap();
    let id = body_of(&made)["association"]["id"].as_i64().unwrap();
    let events = format!("{ASSOCIATIONS}/{id}/events");
    let start = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis() as i64 + 86_400_000;
    let body = serde_json::to_vec(&serde_json::json!({ "title": "Soirée", "start": start, "end": start + 3_600_000 })).unwrap();
    assert!(Gateway::reads_body(&POST, &events));
    // From another site: refused, nothing kept.
    let mut elsewhere = json.clone();
    elsewhere.insert("sec-fetch-site", "cross-site".parse().unwrap());
    assert_eq!(block_on(gateway.answer(&asked(&POST, &events, &elsewhere, &body), || Some(campus.alive()), never)).unwrap().status(), 403);
    let response = block_on(gateway.answer(&asked(&POST, &events, &json, &body), || Some(campus.alive()), never)).unwrap();
    assert_eq!(response.status(), 201);
    let read = block_on(gateway.answer(&asked(&GET, "/__ent_auth/bde/association?establishment=iutlan", &NO_HEADERS, b""), || Some(campus.alive()), never)).unwrap();
    assert_eq!(body_of(&read)["events"][0]["title"], "Soirée");
    assert!(campus.seen.lock().unwrap().is_empty());
}

#[test]
fn going_to_an_event_is_said_from_tafacs_page_only() {
    let campus = campus();
    let gateway = campus.gateway().with_bde(bde().with_attendance_secret(b"secret"));
    let mut json = HeaderMap::new();
    json.insert(CONTENT_TYPE, "application/json".parse().unwrap());
    json.insert("sec-fetch-site", "same-origin".parse().unwrap());
    let made = block_on(gateway.answer(&asked(&POST, ASSOCIATIONS, &json, br#"{"university":"univ-rennes","establishment":"iutlan","name":"BDE"}"#), || Some(campus.alive()), never)).unwrap();
    let id = body_of(&made)["association"]["id"].as_i64().unwrap();
    let start = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_millis() as i64 + 86_400_000;
    let body = serde_json::to_vec(&serde_json::json!({ "title": "Soirée", "start": start, "end": start + 3_600_000 })).unwrap();
    let made = block_on(gateway.answer(&asked(&POST, &format!("{ASSOCIATIONS}/{id}/events"), &json, &body), || Some(campus.alive()), never)).unwrap();
    let event = body_of(&made)["event"]["id"].as_i64().unwrap();
    let going = format!("/__ent_auth/bde/association/events/{event}/going?establishment=iutlan");
    let mut elsewhere = json.clone();
    elsewhere.insert("sec-fetch-site", "cross-site".parse().unwrap());
    assert_eq!(block_on(gateway.answer(&asked(&http::Method::PUT, &going, &elsewhere, br#"{"going":true}"#), || Some(campus.alive()), never)).unwrap().status(), 403);
    let response = block_on(gateway.answer(&asked(&http::Method::PUT, &going, &json, br#"{"going":true}"#), || Some(campus.alive()), never)).unwrap();
    assert_eq!((response.status().as_u16(), body_of(&response)), (200, serde_json::json!({ "going": true })));
    let read = block_on(gateway.answer(&asked(&GET, "/__ent_auth/bde/association?establishment=iutlan", &NO_HEADERS, b""), || Some(campus.alive()), never)).unwrap();
    assert_eq!((body_of(&read)["events"][0]["going"].clone(), body_of(&read)["events"][0].get("goingCount").is_none()), (serde_json::json!(true), true));
    assert!(campus.seen.lock().unwrap().is_empty());
}

// The database answers off the async workers (gateway/mod.rs:
// off_the_workers): a font's checks and the previews' gate go that way
// too, before Google is asked anything.
#[test]
fn a_title_font_is_checked_and_previews_gated_before_google_is_asked() {
    let campus = campus();
    let gateway = campus.gateway().with_bde(bde());
    let mut json = HeaderMap::new();
    json.insert(CONTENT_TYPE, "application/json".parse().unwrap());
    json.insert("sec-fetch-site", "same-origin".parse().unwrap());
    let status = |gateway: &Gateway, method: &http::Method, path: &str, body: &[u8]| block_on(gateway.answer(&asked(method, path, &json, body), || Some(campus.alive()), never)).unwrap().status().as_u16();
    // No such BDE, then a family that isn't a name: refused here.
    assert_eq!(status(&gateway, &http::Method::PUT, &format!("{ASSOCIATIONS}/999/title-font"), br#"{"family":"Lobster"}"#), 404);
    assert_eq!(status(&gateway, &POST, ASSOCIATIONS, br#"{"university":"univ-rennes","establishment":"iutlan","name":"BDE"}"#), 201);
    assert_eq!(status(&gateway, &http::Method::PUT, &format!("{ASSOCIATIONS}/1/title-font"), br#"{"family":"<script>"}"#), 400);
    // A preview without its letters; and no preview for who isn't of the panel.
    assert_eq!(status(&gateway, &GET, "/__ent_auth/bde/admin/font-preview?family=Lobster", b""), 400);
    let students = campus.gateway().with_bde(tafac_bde::Bde::in_memory(Vec::new()));
    assert_eq!(status(&students, &GET, "/__ent_auth/bde/admin/font-preview?family=Lobster&text=BDE", b""), 403);
    assert!(campus.seen.lock().unwrap().is_empty());
}

#[test]
fn requests_coming_together_are_each_answered() {
    let campus = campus();
    let gateway = campus.gateway().with_bde(bde());
    let together = (0..24).map(|_| async { gateway.answer(&asked(&GET, ME, &NO_HEADERS, b""), || Some(campus.alive()), never).await.unwrap().status().as_u16() });
    assert_eq!(block_on(futures_util::future::join_all(together)), [200; 24]);
}
