use http::Method;
use serde_json::{json, Value};

use super::*;

const PNG: &[u8] = b"\x89PNG\r\n\x1a\n0000";

fn bde() -> Bde {
    Bde::in_memory(read_admins("univ-rennes:Boss, nonsense, :nobody"))
}

fn boss() -> Person {
    Person::new("univ-rennes", "boss")
}

fn ask(bde: &Bde, person: &Person, method: Method, path: &str, body: Value) -> (u16, Value) {
    let body = if body.is_null() { Vec::new() } else { serde_json::to_vec(&body).unwrap() };
    let (query, path) = path.split_once('?').map_or(("", path), |(path, query)| (query, path));
    let response = bde.answer(person, &method, path, query, &body);
    let status = response.status().as_u16();
    (status, serde_json::from_slice(response.body()).unwrap_or(Value::Null))
}

#[test]
fn the_admins_named_are_read_in_lower_case_and_the_rest_left_out() {
    assert_eq!(read_admins(" univ-rennes:JDoe,univ-rennes-2:x  bad :y univ:"), vec![Person::new("univ-rennes", "jdoe"), Person::new("univ-rennes-2", "x")]);
}

#[test]
fn a_student_sees_who_they_are_and_not_the_panel() {
    let bde = bde();
    let student = Person::new("univ-rennes", " Student ");
    assert_eq!(ask(&bde, &student, Method::GET, "/me", Value::Null), (200, json!({ "university": "univ-rennes", "login": "student", "admin": false, "manages": [], "secretaryOf": [], "memberOf": [] })));
    assert_eq!(ask(&bde, &student, Method::GET, "/admin/associations", Value::Null).0, 403);
    assert_eq!(ask(&bde, &student, Method::GET, "/admin/roles", Value::Null).0, 403);
    assert_eq!(ask(&bde, &student, Method::POST, "/admin/associations", json!({ "university": "univ-rennes", "name": "BDE" })).0, 403);
    assert_eq!(ask(&bde, &boss(), Method::GET, "/me", Value::Null).1["admin"], true);
}

#[test]
fn a_student_gets_their_establishments_bde_else_their_universitys() {
    let bde = bde();
    let student = Person::new("univ-rennes", "student");
    assert_eq!(ask(&bde, &student, Method::GET, "/association?establishment=iutlan", Value::Null), (200, json!({ "association": null, "posts": [], "events": [] })));
    let (status, made) = ask(&bde, &boss(), Method::POST, "/admin/associations", json!({ "university": "univ-rennes", "establishment": null, "name": "  BDE   Rennes " }));
    assert_eq!(status, 201);
    assert_eq!(made["association"]["name"], "BDE Rennes");
    ask(&bde, &boss(), Method::POST, "/admin/associations", json!({ "university": "univ-rennes", "establishment": "iutlan", "name": "BDE Lannion" }));
    ask(&bde, &boss(), Method::POST, "/admin/associations", json!({ "university": "univ-rennes-2", "establishment": "iutlan", "name": "Elsewhere" }));
    assert_eq!(ask(&bde, &student, Method::GET, "/association?establishment=IUTLAN", Value::Null).1["association"]["name"], "BDE Lannion");
    assert_eq!(ask(&bde, &student, Method::GET, "/association?establishment=other", Value::Null).1["association"]["name"], "BDE Rennes");
    assert_eq!(ask(&bde, &student, Method::GET, "/association", Value::Null).1["association"]["name"], "BDE Rennes");
    // One per establishment.
    assert_eq!(ask(&bde, &boss(), Method::POST, "/admin/associations", json!({ "university": "univ-rennes", "establishment": "iutlan", "name": "Again" })), (409, json!({ "error": "duplicate" })));
}

#[test]
fn a_manager_changes_their_bdes_name_and_logo_and_nothing_else() {
    let bde = bde();
    let (_, made) = ask(&bde, &boss(), Method::POST, "/admin/associations", json!({ "university": "univ-rennes", "establishment": "iutlan", "name": "BDE" }));
    let id = made["association"]["id"].as_i64().unwrap();
    let (_, other) = ask(&bde, &boss(), Method::POST, "/admin/associations", json!({ "university": "univ-rennes", "establishment": "esir", "name": "Other" }));
    let other = other["association"]["id"].as_i64().unwrap();
    assert_eq!(ask(&bde, &boss(), Method::POST, "/admin/roles", json!({ "university": "univ-rennes", "login": "Manager", "role": "bde_manager", "associationId": id })).0, 201);
    // A manager without the association, or of one that doesn't exist.
    assert_eq!(ask(&bde, &boss(), Method::POST, "/admin/roles", json!({ "university": "univ-rennes", "login": "x", "role": "bde_manager" })).0, 400);
    assert_eq!(ask(&bde, &boss(), Method::POST, "/admin/roles", json!({ "university": "univ-rennes", "login": "x", "role": "bde_manager", "associationId": 99 })).0, 400);
    assert_eq!(ask(&bde, &boss(), Method::POST, "/admin/roles", json!({ "university": "univ-rennes", "login": "x", "role": "owner" })).0, 400);

    let manager = Person::new("univ-rennes", "manager");
    assert_eq!(ask(&bde, &manager, Method::GET, "/me", Value::Null).1["manages"], json!([id]));
    let (_, listed) = ask(&bde, &manager, Method::GET, "/admin/associations", Value::Null);
    assert_eq!(listed["associations"].as_array().unwrap().len(), 1);
    let logo = format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(PNG));
    let (status, changed) = ask(&bde, &manager, Method::PATCH, &format!("/admin/associations/{id}"), json!({ "name": "BDE IUT", "logo": logo }));
    assert_eq!(status, 200, "{changed}");
    assert_eq!(changed["association"]["name"], "BDE IUT");
    let address = changed["association"]["logo"].as_str().unwrap().to_string();
    let path = address.trim_start_matches("/__ent_auth/bde").split('?').next().unwrap();
    let response = bde.answer(&manager, &Method::GET, path, "", b"");
    assert_eq!((response.status().as_u16(), response.headers()["content-type"].to_str().unwrap(), response.body().as_slice()), (200, "image/png", PNG));

    assert_eq!(ask(&bde, &manager, Method::PATCH, &format!("/admin/associations/{id}"), json!({ "establishment": "esir" })).0, 403);
    assert_eq!(ask(&bde, &manager, Method::PATCH, &format!("/admin/associations/{other}"), json!({ "name": "Mine" })).0, 403);
    assert_eq!(ask(&bde, &manager, Method::DELETE, &format!("/admin/associations/{id}"), Value::Null).0, 403);
    assert_eq!(ask(&bde, &manager, Method::GET, "/admin/roles", Value::Null).0, 403);
    // Not an image, or not the image it says.
    assert_eq!(ask(&bde, &manager, Method::PATCH, &format!("/admin/associations/{id}"), json!({ "logo": "data:image/svg+xml;base64,PHN2Zz4=" })).0, 400);
    assert_eq!(ask(&bde, &manager, Method::PATCH, &format!("/admin/associations/{id}"), json!({ "logo": "data:image/png;base64,/9j/4AAQ" })).0, 400);
    let huge = format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(vec![0u8; MAX_LOGO_BYTES + 1]));
    assert_eq!(ask(&bde, &manager, Method::PATCH, &format!("/admin/associations/{id}"), json!({ "logo": huge })).0, 413);
    // A refused change makes none of the others.
    assert_eq!(ask(&bde, &manager, Method::PATCH, &format!("/admin/associations/{id}"), json!({ "name": "Changed", "logo": 3 })).0, 400);
    assert_eq!(ask(&bde, &manager, Method::GET, "/association?establishment=iutlan", Value::Null).1["association"]["name"], "BDE IUT");
    // The logo removed.
    let (_, removed) = ask(&bde, &manager, Method::PATCH, &format!("/admin/associations/{id}"), json!({ "logo": null }));
    assert_eq!(removed["association"]["logo"], Value::Null);
}

#[test]
fn an_admin_grants_and_takes_away_roles_but_not_those_named_at_start() {
    let bde = bde();
    let (status, granted) = ask(&bde, &boss(), Method::POST, "/admin/roles", json!({ "university": "univ-rennes", "login": "Second", "role": "admin" }));
    assert_eq!(status, 201);
    let second = Person::new("univ-rennes", "second");
    assert_eq!(ask(&bde, &second, Method::GET, "/me", Value::Null).1["admin"], true);
    assert_eq!(ask(&bde, &boss(), Method::POST, "/admin/roles", json!({ "university": "univ-rennes", "login": "second", "role": "admin" })).0, 409);
    let (_, roles) = ask(&bde, &second, Method::GET, "/admin/roles", Value::Null);
    let roles = roles["roles"].as_array().unwrap();
    assert_eq!((roles[0]["login"].as_str(), roles[0]["id"].is_null()), (Some("boss"), true));
    assert_eq!((roles[1]["login"].as_str(), roles[1]["grantedBy"].as_str()), (Some("second"), Some("univ-rennes:boss")));
    let id = granted["id"].as_i64().unwrap();
    assert_eq!(ask(&bde, &boss(), Method::DELETE, &format!("/admin/roles/{id}"), Value::Null).0, 200);
    assert_eq!(ask(&bde, &second, Method::GET, "/me", Value::Null).1["admin"], false);
    assert_eq!(ask(&bde, &boss(), Method::DELETE, &format!("/admin/roles/{id}"), Value::Null).0, 404);
}

#[test]
fn an_association_removed_takes_its_managers_with_it() {
    let bde = bde();
    let (_, made) = ask(&bde, &boss(), Method::POST, "/admin/associations", json!({ "university": "univ-rennes", "name": "BDE" }));
    let id = made["association"]["id"].as_i64().unwrap();
    ask(&bde, &boss(), Method::POST, "/admin/roles", json!({ "university": "univ-rennes", "login": "m", "role": "bde_manager", "associationId": id }));
    assert_eq!(ask(&bde, &boss(), Method::DELETE, &format!("/admin/associations/{id}"), Value::Null).0, 200);
    assert_eq!(ask(&bde, &Person::new("univ-rennes", "m"), Method::GET, "/me", Value::Null).1["manages"], json!([]));
}

#[test]
fn the_database_keeps_its_rows_when_opened_again() {
    let folder = std::env::temp_dir().join(format!("tafac-bde-{}-{}", std::process::id(), store::now_ms()));
    let path = folder.join("tafac.db");
    {
        let bde = Bde::open(&path, vec![boss()]).unwrap();
        ask(&bde, &boss(), Method::POST, "/admin/associations", json!({ "university": "univ-rennes", "name": "Kept" }));
    }
    let bde = Bde::open(&path, vec![]).unwrap();
    assert_eq!(ask(&bde, &boss(), Method::GET, "/association", Value::Null).1["association"]["name"], "Kept");
    let _ = std::fs::remove_dir_all(folder);
}

#[test]
fn a_student_gets_their_formations_bde_before_their_establishments() {
    let bde = bde();
    let student = Person::new("univ-rennes", "student");
    let make = |body: Value| ask(&bde, &boss(), Method::POST, "/admin/associations", body);
    assert_eq!(make(json!({ "university": "univ-rennes", "establishment": "iutlan", "name": "BDE IUT" })).0, 201);
    let (status, made) = make(json!({ "university": "univ-rennes", "establishment": "iutlan", "formation": "but-mmi", "formationLabel": " BUT  MMI ", "name": "BDE MMI" }));
    assert_eq!(status, 201);
    assert_eq!((made["association"]["formation"].as_str(), made["association"]["formationLabel"].as_str()), (Some("but-mmi"), Some("BUT MMI")));
    // The same formation of another establishment is another place.
    assert_eq!(make(json!({ "university": "univ-rennes", "establishment": "iutsaib", "formation": "but-mmi", "formationLabel": "BUT MMI", "name": "BDE MMI Saint-Brieuc" })).0, 201);
    assert_eq!(make(json!({ "university": "univ-rennes", "establishment": "iutlan", "formation": "but-mmi", "formationLabel": "BUT MMI", "name": "Again" })).0, 409);
    // A formation without its name, or a name that isn't a slug.
    assert_eq!(make(json!({ "university": "univ-rennes", "establishment": "iutlan", "formation": "but-info", "name": "X" })).0, 400);
    assert_eq!(make(json!({ "university": "univ-rennes", "establishment": "iutlan", "formation": "BUT Info!", "formationLabel": "BUT Info", "name": "X" })).0, 400);

    let found = |query: &str| ask(&bde, &student, Method::GET, &format!("/association?{query}"), Value::Null).1["association"]["name"].clone();
    assert_eq!(found("establishment=iutlan&formation=but-mmi"), "BDE MMI");
    assert_eq!(found("establishment=iutlan&formation=but-info"), "BDE IUT");
    assert_eq!(found("establishment=iutlan"), "BDE IUT");
    assert_eq!(found("establishment=iutsaib&formation=but-mmi"), "BDE MMI Saint-Brieuc");
    assert_eq!(found("establishment=iutsaib&formation=but-gea"), Value::Null);
    // Moved by an admin: its whole place given again.
    let id = made["association"]["id"].as_i64().unwrap();
    let (status, moved) = ask(&bde, &boss(), Method::PATCH, &format!("/admin/associations/{id}"), json!({ "establishment": "iutlan", "formation": "but-info", "formationLabel": "BUT Info" }));
    assert_eq!(status, 200, "{moved}");
    assert_eq!(found("establishment=iutlan&formation=but-info"), "BDE MMI");
    assert_eq!(ask(&bde, &boss(), Method::PATCH, &format!("/admin/associations/{id}"), json!({ "formation": "but-gea" })).0, 400);
}

#[test]
fn a_database_of_the_first_version_is_brought_up_to_date() {
    let folder = std::env::temp_dir().join(format!("tafac-bde-v1-{}-{}", std::process::id(), store::now_ms()));
    std::fs::create_dir_all(&folder).unwrap();
    let path = folder.join("tafac.db");
    {
        let old = rusqlite::Connection::open(&path).unwrap();
        old.execute_batch(store::STEPS[0]).unwrap();
        old.pragma_update(None, "user_version", 1).unwrap();
        old.execute("INSERT INTO associations (university, establishment, name, created_at, updated_at) VALUES ('univ-rennes', 'iutlan', 'Old', 0, 0)", []).unwrap();
    }
    let bde = Bde::open(&path, vec![boss()]).unwrap();
    let found = ask(&bde, &boss(), Method::GET, "/association?establishment=iutlan&formation=but-mmi", Value::Null).1;
    assert_eq!((found["association"]["name"].as_str(), &found["association"]["formation"]), (Some("Old"), &Value::Null));
    let _ = std::fs::remove_dir_all(folder);
}

#[test]
fn an_instagram_account_is_read_from_a_name_or_its_address() {
    for given in ["bde_mmi", "@BDE_MMI", " https://www.instagram.com/bde_mmi/ ", "instagram.com/bde_mmi?igsh=abc", "http://instagram.com/bde_mmi"] {
        assert_eq!(instagram_username(given).as_deref(), Some("bde_mmi"), "{given}");
    }
    for given in ["", "@", "bde mmi", "bde-mmi", "https://evil.example/instagram.com/x", "https://www.instagram.com/", &"a".repeat(31), "javascript:alert(1)", "..", ".bde", "bde.", "bde..mmi"] {
        assert_eq!(instagram_username(given), None, "{given}");
    }
}

#[test]
fn a_manager_sets_their_bdes_instagram() {
    let bde = bde();
    let (_, made) = ask(&bde, &boss(), Method::POST, "/admin/associations", json!({ "university": "univ-rennes", "establishment": "iutlan", "name": "BDE" }));
    let id = made["association"]["id"].as_i64().unwrap();
    ask(&bde, &boss(), Method::POST, "/admin/roles", json!({ "university": "univ-rennes", "login": "m", "role": "bde_manager", "associationId": id }));
    let manager = Person::new("univ-rennes", "m");
    let (status, changed) = ask(&bde, &manager, Method::PATCH, &format!("/admin/associations/{id}"), json!({ "instagram": "@BDE.Lannion" }));
    assert_eq!((status, changed["association"]["instagram"].as_str()), (200, Some("bde.lannion")));
    assert_eq!(ask(&bde, &manager, Method::PATCH, &format!("/admin/associations/{id}"), json!({ "instagram": "not a name" })).0, 400);
    let (_, listed) = ask(&bde, &manager, Method::GET, "/admin/associations", Value::Null);
    assert_eq!(listed["associations"][0]["instagram"], "bde.lannion");
    // No BDE by its number outside the panel: a student gets their own
    // (/association), nothing else.
    let student = Person::new("univ-rennes", "student");
    assert_eq!(ask(&bde, &student, Method::GET, &format!("/associations/{id}"), Value::Null).0, 404);
    // Removed.
    let (_, removed) = ask(&bde, &manager, Method::PATCH, &format!("/admin/associations/{id}"), json!({ "instagram": "" }));
    assert_eq!(removed["association"]["instagram"], Value::Null);
}

#[test]
fn a_manager_picks_a_theme_colour_or_goes_back_to_the_logos() {
    let bde = bde();
    let (_, made) = ask(&bde, &boss(), Method::POST, "/admin/associations", json!({ "university": "univ-rennes", "establishment": "iutlan", "name": "BDE" }));
    let id = made["association"]["id"].as_i64().unwrap();
    assert_eq!(made["association"]["themeColor"], Value::Null);
    let (status, changed) = ask(&bde, &boss(), Method::PATCH, &format!("/admin/associations/{id}"), json!({ "themeColor": "#E8508F" }));
    assert_eq!((status, changed["association"]["themeColor"].as_str()), (200, Some("#e8508f")));
    for wrong in [json!("e8508f"), json!("#e8508"), json!("#e8508fz"), json!("red"), json!(12)] {
        assert_eq!(ask(&bde, &boss(), Method::PATCH, &format!("/admin/associations/{id}"), json!({ "themeColor": wrong })).0, 400);
    }
    // The students get it with their BDE.
    let student = Person::new("univ-rennes", "student");
    let (_, found) = ask(&bde, &student, Method::GET, "/association?establishment=iutlan", Value::Null);
    assert_eq!(found["association"]["themeColor"], "#e8508f");
    // Back to the logo's.
    let (_, cleared) = ask(&bde, &boss(), Method::PATCH, &format!("/admin/associations/{id}"), json!({ "themeColor": null }));
    assert_eq!(cleared["association"]["themeColor"], Value::Null);
}

// A folder of its own for a test, emptied.
fn scratch(name: &str) -> std::path::PathBuf {
    let dir = std::env::temp_dir().join(format!("tafac-bde-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

const JPEG: &[u8] = &[0xFF, 0xD8, 0xFF, 0xE0, 0, 0];

#[test]
fn a_student_gets_their_bdes_latest_instagram_posts_and_their_images() {
    let dir = scratch("instagram");
    let account = dir.join("bde.lannion");
    std::fs::create_dir_all(&account).unwrap();
    std::fs::write(
        account.join("posts.json"),
        serde_json::to_vec(&json!({ "fetchedAt": 3, "posts": [
            { "shortcode": "New_1", "takenAt": 2, "caption": "Soirée jeudi", "video": false },
            { "shortcode": "NoImage", "takenAt": 1 },
            { "shortcode": "../../x", "takenAt": 1 },
            { "shortcode": "Old-2", "takenAt": 1, "caption": " ", "video": true },
        ] }))
        .unwrap(),
    )
    .unwrap();
    std::fs::write(account.join("New_1.jpg"), JPEG).unwrap();
    std::fs::write(account.join("Old-2.jpg"), JPEG).unwrap();
    std::fs::write(account.join("Fake.jpg"), b"<svg/>").unwrap();

    let bde = bde().with_instagram_dir(dir.clone());
    let (_, made) = ask(&bde, &boss(), Method::POST, "/admin/associations", json!({ "university": "univ-rennes", "establishment": "iutlan", "name": "BDE" }));
    let id = made["association"]["id"].as_i64().unwrap();
    let student = Person::new("univ-rennes", "student");
    // No account set: no posts.
    assert_eq!(ask(&bde, &student, Method::GET, "/association?establishment=iutlan", Value::Null).1["posts"], json!([]));

    ask(&bde, &boss(), Method::PATCH, &format!("/admin/associations/{id}"), json!({ "instagram": "bde.lannion" }));
    let (status, found) = ask(&bde, &student, Method::GET, "/association?establishment=iutlan", Value::Null);
    assert_eq!(status, 200);
    assert_eq!(
        found["posts"],
        json!([
            { "shortcode": "New_1", "url": "https://www.instagram.com/p/New_1/", "image": format!("/__ent_auth/bde/associations/{id}/instagram/New_1"), "takenAt": 2, "caption": "Soirée jeudi", "video": false },
            { "shortcode": "Old-2", "url": "https://www.instagram.com/p/Old-2/", "image": format!("/__ent_auth/bde/associations/{id}/instagram/Old-2"), "takenAt": 1, "caption": null, "video": true },
        ])
    );

    let image = bde.answer(&student, &Method::GET, &format!("/associations/{id}/instagram/New_1"), "", &[]);
    assert_eq!((image.status().as_u16(), image.headers()["content-type"].to_str().unwrap(), image.body().as_slice()), (200, "image/jpeg", JPEG));
    // Not a JPEG, not a code, not there, not this BDE's.
    for path in [format!("/associations/{id}/instagram/Fake"), format!("/associations/{id}/instagram/..%2Fx"), format!("/associations/{id}/instagram/Gone"), "/associations/999/instagram/New_1".to_string()] {
        assert_eq!(bde.answer(&student, &Method::GET, &path, "", &[]).status().as_u16(), 404, "{path}");
    }
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn setting_an_account_asks_for_its_posts_at_once() {
    let dir = scratch("wanted");
    let bde = bde().with_instagram_dir(dir.clone());
    let (_, made) = ask(&bde, &boss(), Method::POST, "/admin/associations", json!({ "university": "univ-rennes", "establishment": "iutlan", "name": "BDE" }));
    let id = made["association"]["id"].as_i64().unwrap();
    assert!(!dir.join("wanted").exists());
    ask(&bde, &boss(), Method::PATCH, &format!("/admin/associations/{id}"), json!({ "instagram": "@BDE.Lannion" }));
    assert!(dir.join("wanted").join("bde.lannion").is_file());
    // Removing it asks nothing.
    std::fs::remove_dir_all(dir.join("wanted")).unwrap();
    ask(&bde, &boss(), Method::PATCH, &format!("/admin/associations/{id}"), json!({ "instagram": "" }));
    assert!(!dir.join("wanted").exists());
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn a_manager_sets_their_pages_bio_and_wallpaper() {
    use base64::Engine;
    let bde = bde();
    let (_, made) = ask(&bde, &boss(), Method::POST, "/admin/associations", json!({ "university": "univ-rennes", "establishment": "iutlan", "name": "BDE" }));
    let id = made["association"]["id"].as_i64().unwrap();
    assert_eq!((made["association"]["bio"].clone(), made["association"]["wallpaper"].clone()), (Value::Null, Value::Null));
    ask(&bde, &boss(), Method::POST, "/admin/roles", json!({ "university": "univ-rennes", "login": "m", "role": "bde_manager", "associationId": id }));
    let manager = Person::new("univ-rennes", "m");
    let path = format!("/admin/associations/{id}");

    // The bio: tidied, 200 characters at most.
    let (status, changed) = ask(&bde, &manager, Method::PATCH, &path, json!({ "bio": "  Le BDE   du BUT Info-Com\n\n\n\nSoirées, sorties  " }));
    assert_eq!((status, changed["association"]["bio"].as_str()), (200, Some("Le BDE du BUT Info-Com\n\nSoirées, sorties")));
    assert_eq!(ask(&bde, &manager, Method::PATCH, &path, json!({ "bio": "a".repeat(201) })).0, 400);
    assert_eq!(ask(&bde, &manager, Method::PATCH, &path, json!({ "bio": "bell\u{7}" })).0, 400);

    // The wallpaper: a JPEG or a WebP, not a PNG, not too big.
    let jpeg = [0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3];
    let url = format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(jpeg));
    let (status, changed) = ask(&bde, &manager, Method::PATCH, &path, json!({ "wallpaper": url }));
    assert_eq!(status, 200);
    let address = changed["association"]["wallpaper"].as_str().unwrap().to_string();
    assert!(address.starts_with(&format!("/__ent_auth/bde/associations/{id}/wallpaper?v=")), "{address}");
    let student = Person::new("univ-rennes", "student");
    let image = bde.answer(&student, &Method::GET, &format!("/associations/{id}/wallpaper"), "", &[]);
    assert_eq!((image.status().as_u16(), image.headers()["content-type"].to_str().unwrap(), image.body().as_slice()), (200, "image/jpeg", jpeg.as_slice()));
    let png = format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(PNG));
    assert_eq!(ask(&bde, &manager, Method::PATCH, &path, json!({ "wallpaper": png })).0, 400);
    let huge = format!("data:image/webp;base64,{}", base64::engine::general_purpose::STANDARD.encode(vec![0u8; MAX_WALLPAPER_BYTES + 1]));
    assert_eq!(ask(&bde, &manager, Method::PATCH, &path, json!({ "wallpaper": huge })), (413, json!({ "error": "wallpaper_too_large" })));

    // The student sees both on their BDE; removed, neither.
    let (_, found) = ask(&bde, &student, Method::GET, "/association?establishment=iutlan", Value::Null);
    assert_eq!(found["association"]["bio"], "Le BDE du BUT Info-Com\n\nSoirées, sorties");
    assert!(found["association"]["wallpaper"].is_string());
    let (_, removed) = ask(&bde, &manager, Method::PATCH, &path, json!({ "bio": "", "wallpaper": null }));
    assert_eq!((removed["association"]["bio"].clone(), removed["association"]["wallpaper"].clone()), (Value::Null, Value::Null));
    assert_eq!(bde.answer(&student, &Method::GET, &format!("/associations/{id}/wallpaper"), "", &[]).status().as_u16(), 404);
}

#[test]
fn a_manager_picks_a_title_font_the_gateway_fetches_and_tafac_serves() {
    let bde = bde();
    let (_, made) = ask(&bde, &boss(), Method::POST, "/admin/associations", json!({ "university": "univ-rennes", "establishment": "iutlan", "name": "BDE" }));
    let id = made["association"]["id"].as_i64().unwrap();
    ask(&bde, &boss(), Method::POST, "/admin/roles", json!({ "university": "univ-rennes", "login": "m", "role": "bde_manager", "associationId": id }));
    let manager = Person::new("univ-rennes", "m");
    let student = Person::new("univ-rennes", "student");
    let path = format!("/admin/associations/{id}/title-font");
    let body = |family: &str| serde_json::to_vec(&json!({ "family": family })).unwrap();

    // Asked: the name tidied, for the manager only; other requests aren't.
    assert_eq!(bde.title_font_asked(&manager, &Method::PUT, &path, &body("  Bricolage   Grotesque ")).unwrap().ok(), Some((id, "Bricolage Grotesque".to_string())));
    assert_eq!(bde.title_font_asked(&student, &Method::PUT, &path, &body("Lobster")).unwrap().unwrap_err().status().as_u16(), 403);
    assert_eq!(bde.title_font_asked(&manager, &Method::PUT, &path, &body("Evil<script>")).unwrap().unwrap_err().status().as_u16(), 400);
    assert_eq!(bde.title_font_asked(&manager, &Method::PUT, "/admin/associations/999/title-font", &body("Lobster")).unwrap().unwrap_err().status().as_u16(), 404);
    assert!(bde.title_font_asked(&manager, &Method::PATCH, &format!("/admin/associations/{id}"), &body("Lobster")).is_none());

    // Fetched: kept if it's WOFF2; Google's refusals said.
    assert_eq!(bde.title_font_fetched(id, "Lobster", Err(FontRefusal::NotFound)).status().as_u16(), 404);
    assert_eq!(bde.title_font_fetched(id, "Lobster", Err(FontRefusal::Unavailable)).status().as_u16(), 502);
    assert_eq!(bde.title_font_fetched(id, "Lobster", Ok(b"<html>".to_vec())).status().as_u16(), 502);
    let font = b"wOF2\0\x01\0\0rest".to_vec();
    let kept = bde.title_font_fetched(id, "Bricolage Grotesque", Ok(font.clone()));
    let kept: Value = serde_json::from_slice(kept.body()).unwrap();
    assert_eq!(kept["association"]["titleFont"]["family"], "Bricolage Grotesque");
    let url = kept["association"]["titleFont"]["url"].as_str().unwrap().to_string();
    assert!(url.starts_with(&format!("/__ent_auth/bde/associations/{id}/title-font?v=")), "{url}");

    // Served to the student, from Tafac; removed by a PATCH.
    let served = bde.answer(&student, &Method::GET, &format!("/associations/{id}/title-font"), "", &[]);
    assert_eq!((served.status().as_u16(), served.headers()["content-type"].to_str().unwrap(), served.body().clone()), (200, "font/woff2", font));
    assert_eq!(ask(&bde, &student, Method::GET, "/association?establishment=iutlan", Value::Null).1["association"]["titleFont"]["family"], "Bricolage Grotesque");
    let (_, removed) = ask(&bde, &manager, Method::PATCH, &format!("/admin/associations/{id}"), json!({ "titleFont": null }));
    assert_eq!(removed["association"]["titleFont"], Value::Null);
    assert_eq!(bde.answer(&student, &Method::GET, &format!("/associations/{id}/title-font"), "", &[]).status().as_u16(), 404);
}

#[test]
fn only_the_panels_people_preview_fonts() {
    let bde = bde();
    let (_, made) = ask(&bde, &boss(), Method::POST, "/admin/associations", json!({ "university": "univ-rennes", "establishment": "iutlan", "name": "BDE" }));
    ask(&bde, &boss(), Method::POST, "/admin/roles", json!({ "university": "univ-rennes", "login": "m", "role": "bde_manager", "associationId": made["association"]["id"] }));
    assert!(bde.may_preview_fonts(&boss()));
    assert!(bde.may_preview_fonts(&Person::new("univ-rennes", "m")));
    assert!(!bde.may_preview_fonts(&Person::new("univ-rennes", "student")));
}

// ── Events ──────────────────────────────────────────────────────────────────

const HOUR: i64 = 60 * 60 * 1000;
const DAY: i64 = 24 * HOUR;

// A BDE at the IUT de Lannion's BUT MMI, its manager `m`; another at the
// IUT's whole, its manager `other`; the university's own.
fn bdes_with_managers(bde: &Bde) -> (i64, i64, i64) {
    let make = |body: Value| ask(bde, &boss(), Method::POST, "/admin/associations", body).1["association"]["id"].as_i64().unwrap();
    let mmi = make(json!({ "university": "univ-rennes", "establishment": "iutlan", "formation": "but-mmi", "formationLabel": "BUT MMI", "name": "BDE MMI" }));
    let iut = make(json!({ "university": "univ-rennes", "establishment": "iutlan", "name": "BDE IUT" }));
    let rennes = make(json!({ "university": "univ-rennes", "name": "BDE Rennes" }));
    ask(bde, &boss(), Method::POST, "/admin/roles", json!({ "university": "univ-rennes", "login": "m", "role": "bde_manager", "associationId": mmi }));
    ask(bde, &boss(), Method::POST, "/admin/roles", json!({ "university": "univ-rennes", "login": "other", "role": "bde_manager", "associationId": iut }));
    (mmi, iut, rennes)
}

fn soiree(start: i64) -> Value {
    json!({ "title": "  Soirée   de Noël ", "allDay": false, "start": start, "end": start + 4 * HOUR, "place": " Le Pixie ", "description": "Entrée libre\n\n\n\nVenez déguisés  " })
}

#[test]
fn a_manager_adds_changes_and_removes_their_bdes_events() {
    let bde = bde();
    let (mmi, iut, _) = bdes_with_managers(&bde);
    let manager = Person::new("univ-rennes", "m");
    let path = format!("/admin/associations/{mmi}/events");
    let start = store::now_ms() + 2 * DAY;

    let (status, made) = ask(&bde, &manager, Method::POST, &path, soiree(start));
    assert_eq!(status, 201, "{made}");
    let event = made["event"].clone();
    let id = event["id"].as_i64().unwrap();
    assert_eq!(
        event,
        json!({ "id": id, "title": "Soirée de Noël", "allDay": false, "start": start, "end": start + 4 * HOUR, "place": "Le Pixie", "description": "Entrée libre\n\nVenez déguisés", "wide": false, "internal": false, "ticketUrl": null, "goingCount": 0 })
    );
    assert_eq!(ask(&bde, &manager, Method::GET, &path, Value::Null).1["events"], json!([event]));

    // Changed whole: a day of its own now, without a place.
    let (status, changed) = ask(&bde, &manager, Method::PUT, &format!("{path}/{id}"), json!({ "title": "Journée ski", "allDay": true, "startDay": "2099-01-10", "endDay": "2099-01-10" }));
    assert_eq!(status, 400, "too far ahead: {changed}");
    let day = events::day_text((store::now_ms() + 3 * DAY).div_euclid(DAY));
    let (status, changed) = ask(&bde, &manager, Method::PUT, &format!("{path}/{id}"), json!({ "title": "Journée ski", "allDay": true, "startDay": day, "endDay": day, "place": "" }));
    assert_eq!(status, 200, "{changed}");
    assert_eq!(changed["event"], json!({ "id": id, "title": "Journée ski", "allDay": true, "startDay": day, "endDay": day, "place": null, "description": null, "wide": false, "internal": false, "ticketUrl": null, "goingCount": 0 }));

    // Not theirs: another BDE's manager, a student, through another BDE's
    // address.
    let other = Person::new("univ-rennes", "other");
    let student = Person::new("univ-rennes", "student");
    assert_eq!(ask(&bde, &other, Method::POST, &path, soiree(start)).0, 403);
    assert_eq!(ask(&bde, &other, Method::GET, &path, Value::Null).0, 403);
    assert_eq!(ask(&bde, &other, Method::DELETE, &format!("{path}/{id}"), Value::Null).0, 403);
    assert_eq!(ask(&bde, &student, Method::GET, &path, Value::Null).0, 403);
    assert_eq!(ask(&bde, &student, Method::POST, &path, soiree(start)).0, 403);
    assert_eq!(ask(&bde, &other, Method::PUT, &format!("/admin/associations/{iut}/events/{id}"), soiree(start)).0, 404);
    assert_eq!(ask(&bde, &other, Method::DELETE, &format!("/admin/associations/{iut}/events/{id}"), Value::Null).0, 404);
    assert_eq!(ask(&bde, &boss(), Method::GET, "/admin/associations/999/events", Value::Null).0, 404);

    // Removed, by an admin; once.
    assert_eq!(ask(&bde, &boss(), Method::DELETE, &format!("{path}/{id}"), Value::Null).0, 200);
    assert_eq!(ask(&bde, &boss(), Method::DELETE, &format!("{path}/{id}"), Value::Null).0, 404);
    assert_eq!(ask(&bde, &manager, Method::GET, &path, Value::Null).1["events"], json!([]));
}

#[test]
fn an_event_is_checked_before_it_is_kept() {
    let bde = bde();
    let (mmi, _, _) = bdes_with_managers(&bde);
    let path = format!("/admin/associations/{mmi}/events");
    let now = store::now_ms();
    let start = now + DAY;
    let send = |body: Value| ask(&bde, &boss(), Method::POST, &path, body);
    let with = |key: &str, value: Value| {
        let mut body = soiree(start);
        body[key] = value;
        body
    };

    for (body, code) in [
        (with("title", json!("   ")), "invalid"),
        (with("title", json!("a".repeat(81))), "invalid"),
        (with("title", json!(3)), "invalid"),
        (with("place", json!("p".repeat(81))), "invalid"),
        (with("description", json!("d".repeat(501))), "invalid"),
        (with("description", json!("bell\u{7}")), "invalid"),
        (with("allDay", json!("yes")), "invalid"),
        (with("start", json!("demain")), "invalid"),
        (with("start", json!(1.5)), "invalid"),
        // The end not after the start; longer than 14 days; over already;
        // more than a year ahead.
        (with("end", json!(start)), "event_dates"),
        (with("end", json!(start + 15 * DAY)), "event_dates"),
        (json!({ "title": "Passé", "start": now - 3 * HOUR, "end": now - HOUR }), "event_dates"),
        (json!({ "title": "Loin", "start": now + 400 * DAY, "end": now + 400 * DAY + HOUR }), "event_dates"),
        // Days that aren't, or the last before the first.
        (json!({ "title": "Jour", "allDay": true, "startDay": "2027-02-30", "endDay": "2027-02-30" }), "invalid"),
        (json!({ "title": "Jour", "allDay": true, "startDay": "10/01/2027", "endDay": "10/01/2027" }), "invalid"),
        (json!({ "title": "Jour", "allDay": true, "startDay": events::day_text(start.div_euclid(DAY) + 2), "endDay": events::day_text(start.div_euclid(DAY)) }), "event_dates"),
    ] {
        assert_eq!(send(body.clone()), (400, json!({ "error": code })), "{body}");
    }
    assert_eq!(ask(&bde, &boss(), Method::GET, &path, Value::Null).1["events"], json!([]));

    // 500 characters of description, 80 of title and place, 14 days: kept.
    let mut longest = with("description", json!("d".repeat(500)));
    longest["title"] = json!("t".repeat(80));
    longest["place"] = json!("p".repeat(80));
    longest["end"] = json!(start + 14 * DAY);
    assert_eq!(send(longest).0, 201);
    // Whole days: from the first to the last, as sent.
    let first = events::day_text(start.div_euclid(DAY));
    let last = events::day_text(start.div_euclid(DAY) + 2);
    let (status, made) = send(json!({ "title": "WEI", "allDay": true, "startDay": first, "endDay": last }));
    assert_eq!((status, made["event"]["startDay"].as_str(), made["event"]["endDay"].as_str()), (201, Some(first.as_str()), Some(last.as_str())));
}

#[test]
fn a_bde_holds_so_many_events_to_come() {
    let bde = bde();
    let (mmi, _, _) = bdes_with_managers(&bde);
    let path = format!("/admin/associations/{mmi}/events");
    let start = store::now_ms() + DAY;
    for index in 0..events::MAX_UPCOMING {
        assert_eq!(ask(&bde, &boss(), Method::POST, &path, soiree(start + index * HOUR)).0, 201);
    }
    assert_eq!(ask(&bde, &boss(), Method::POST, &path, soiree(start)), (409, json!({ "error": "too_many_events" })));
    // One removed: room for another.
    let first = ask(&bde, &boss(), Method::GET, &path, Value::Null).1["events"][0]["id"].as_i64().unwrap();
    ask(&bde, &boss(), Method::DELETE, &format!("{path}/{first}"), Value::Null);
    assert_eq!(ask(&bde, &boss(), Method::POST, &path, soiree(start)).0, 201);
}

#[test]
fn a_student_gets_the_events_of_their_own_bde_only() {
    let bde = bde();
    let (mmi, iut, rennes) = bdes_with_managers(&bde);
    let start = store::now_ms() + DAY;
    let add = |id: i64, title: &str| {
        let mut body = soiree(start);
        body["title"] = json!(title);
        assert_eq!(ask(&bde, &boss(), Method::POST, &format!("/admin/associations/{id}/events"), body).0, 201);
    };
    add(mmi, "MMI");
    add(iut, "IUT");
    add(rennes, "Rennes");
    let student = Person::new("univ-rennes", "student");
    let titles = |query: &str| {
        let (_, found) = ask(&bde, &student, Method::GET, &format!("/association?{query}"), Value::Null);
        found["events"].as_array().unwrap().iter().map(|event| event["title"].as_str().unwrap().to_string()).collect::<Vec<_>>()
    };
    // The BDE the student resolves to: its events, no other's.
    assert_eq!(titles("establishment=iutlan&formation=but-mmi"), ["MMI"]);
    assert_eq!(titles("establishment=iutlan&formation=but-info"), ["IUT"]);
    assert_eq!(titles("establishment=esir"), ["Rennes"]);
    // Another university's student: none of these.
    let elsewhere = Person::new("univ-rennes-2", "student");
    assert_eq!(ask(&bde, &elsewhere, Method::GET, "/association?establishment=iutlan&formation=but-mmi", Value::Null).1, json!({ "association": null, "posts": [], "events": [] }));
    // The BDE removed, its events with it.
    assert_eq!(ask(&bde, &boss(), Method::DELETE, &format!("/admin/associations/{mmi}"), Value::Null).0, 200);
    assert_eq!(titles("establishment=iutlan&formation=but-mmi"), ["IUT"]);
}

#[test]
fn an_internal_event_shows_to_its_bdes_managers_only() {
    let bde = attending();
    let (mmi, iut, _) = bdes_with_managers(&bde);
    let start = store::now_ms() + DAY;
    let internal = |id: i64, title: &str| {
        let (status, made) = ask(&bde, &boss(), Method::POST, &format!("/admin/associations/{id}/events"), json!({ "title": title, "allDay": false, "start": start, "end": start + HOUR, "internal": true }));
        assert_eq!((status, &made["event"]["internal"]), (201, &json!(true)), "{made}");
        made["event"]["id"].as_i64().unwrap()
    };
    let meeting = internal(mmi, "Réunion MMI");
    internal(iut, "Réunion IUT");
    event_of(&bde, mmi, start + HOUR);
    let events = |person: &Person, query: &str| ask(&bde, person, Method::GET, &format!("/association?{query}"), Value::Null).1["events"].as_array().unwrap().clone();
    let titles = |person: &Person, query: &str| events(person, query).iter().map(|event| event["title"].as_str().unwrap().to_string()).collect::<Vec<_>>();
    // A student of the BDE: its events for students only.
    let student = Person::new("univ-rennes", "student");
    assert_eq!(titles(&student, MMI), ["Soirée de Noël"]);
    // Its manager: those too, the internal ones with no « J'y vais ».
    let manager = Person::new("univ-rennes", "m");
    let theirs = events(&manager, MMI);
    assert_eq!(theirs.iter().map(|event| event["title"].as_str().unwrap()).collect::<Vec<_>>(), ["Réunion MMI", "Soirée de Noël"]);
    assert_eq!((theirs[0].get("going"), theirs[0].get("from"), &theirs[1]["going"]), (None, None, &json!(false)));
    // Wherever they are: a BDE they manage that isn't theirs, under its name.
    let elsewhere = events(&manager, "establishment=esir");
    assert_eq!((elsewhere.len(), &elsewhere[0]["title"], &elsewhere[0]["from"]["name"]), (1, &json!("Réunion MMI"), &json!("BDE MMI")));
    // Another BDE's manager: theirs, not this one's.
    assert_eq!(titles(&Person::new("univ-rennes", "other"), MMI), ["Réunion IUT", "Soirée de Noël"]);
    // No « J'y vais » on it.
    assert_eq!(going(&bde, &manager, meeting, MMI, true).0, 404);
    assert_eq!(going(&bde, &student, meeting, MMI, true).0, 404);
    // Its editor lists it.
    let (_, listed) = ask(&bde, &manager, Method::GET, &format!("/admin/associations/{mmi}/events"), Value::Null);
    assert_eq!(listed["events"].as_array().unwrap().len(), 2);
    // Never for the whole establishment too.
    assert_eq!(ask(&bde, &boss(), Method::POST, &format!("/admin/associations/{iut}/events"), json!({ "title": "X", "allDay": false, "start": start, "end": start + HOUR, "internal": true, "wide": true })).0, 400);
    assert_eq!(ask(&bde, &boss(), Method::POST, &format!("/admin/associations/{iut}/events"), json!({ "title": "X", "allDay": false, "start": start, "end": start + HOUR, "internal": 1 })).0, 400);
    // Made for students again: they see it.
    let (status, _) = ask(&bde, &manager, Method::PUT, &format!("/admin/associations/{mmi}/events/{meeting}"), json!({ "title": "Réunion MMI", "allDay": false, "start": start, "end": start + HOUR }));
    assert_eq!(status, 200);
    assert_eq!(titles(&student, MMI), ["Réunion MMI", "Soirée de Noël"]);
}

#[test]
fn a_student_gets_the_events_to_come_and_those_of_the_last_weeks() {
    let bde = bde();
    let (mmi, _, _) = bdes_with_managers(&bde);
    let now = store::now_ms();
    // Kept straight in the database: the routes refuse an event over.
    {
        let db = bde.db.lock().unwrap();
        for (title, start) in [("Long ago", now - 40 * DAY), ("Last week", now - 7 * DAY), ("Tonight", now + 2 * HOUR)] {
            let event = Event { id: 0, title: title.into(), all_day: false, start_ms: start, end_ms: start + HOUR, place: None, description: None, wide: false, internal: false, ticket_url: None };
            store::add_event(&db, mmi, &event, "test").unwrap();
        }
    }
    let student = Person::new("univ-rennes", "student");
    let (_, found) = ask(&bde, &student, Method::GET, "/association?establishment=iutlan&formation=but-mmi", Value::Null);
    let titles: Vec<_> = found["events"].as_array().unwrap().iter().map(|event| event["title"].as_str().unwrap()).collect();
    assert_eq!(titles, ["Last week", "Tonight"]);
    // The editor lists those to come.
    let (_, listed) = ask(&bde, &boss(), Method::GET, &format!("/admin/associations/{mmi}/events"), Value::Null);
    assert_eq!(listed["events"].as_array().unwrap().len(), 1);
}

#[test]
fn a_database_of_the_fifth_version_gets_events_and_keeps_its_rows() {
    let dir = scratch("v5");
    let path = dir.join("tafac.db");
    {
        let old = rusqlite::Connection::open(&path).unwrap();
        for step in &store::STEPS[..5] {
            old.execute_batch(step).unwrap();
        }
        old.pragma_update(None, "user_version", 5).unwrap();
        old.execute("INSERT INTO associations (university, establishment, name, bio, created_at, updated_at) VALUES ('univ-rennes', 'iutlan', 'Old', 'Bio', 0, 0)", []).unwrap();
        old.execute("INSERT INTO roles (university, login, role, association_id, granted_by, granted_at) VALUES ('univ-rennes', 'm', 'bde_manager', 1, 'x', 0)", []).unwrap();
    }
    let bde = Bde::open(&path, vec![]).unwrap();
    let manager = Person::new("univ-rennes", "m");
    let (_, found) = ask(&bde, &manager, Method::GET, "/association?establishment=iutlan", Value::Null);
    assert_eq!((found["association"]["name"].as_str(), found["association"]["bio"].as_str(), &found["events"]), (Some("Old"), Some("Bio"), &json!([])));
    assert_eq!(ask(&bde, &manager, Method::POST, "/admin/associations/1/events", soiree(store::now_ms() + DAY)).0, 201);
    let version: i64 = bde.db.lock().unwrap().pragma_query_value(None, "user_version", |row| row.get(0)).unwrap();
    assert_eq!(version, store::STEPS.len() as i64);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn days_are_read_and_written_as_the_calendar_has_them() {
    for (text, days) in [("2000-03-01", 11_017), ("2024-02-29", 19_782), ("2026-12-31", 20_818)] {
        assert_eq!(events::day_number(text), Some(days), "{text}");
        assert_eq!(events::day_text(days), text);
    }
    assert_eq!(events::day_text(0), "1970-01-01");
    for text in ["1999-12-31", "2101-01-01", "2025-02-29", "2026-13-01", "2026-00-10", "2026-1-01", "2026-01-1x", "+026-01-01"] {
        assert_eq!(events::day_number(text), None, "{text}");
    }
}

// ── « J'y vais » ────────────────────────────────────────────────────────────

const MMI: &str = "establishment=iutlan&formation=but-mmi";

fn attending() -> Bde {
    bde().with_attendance_secret(b"a secret of the server's")
}

// An event of `association`'s, starting `start`: its id.
fn event_of(bde: &Bde, association: i64, start: i64) -> i64 {
    let (status, made) = ask(bde, &boss(), Method::POST, &format!("/admin/associations/{association}/events"), soiree(start));
    assert_eq!(status, 201, "{made}");
    made["event"]["id"].as_i64().unwrap()
}

fn going(bde: &Bde, person: &Person, event: i64, query: &str, going: bool) -> (u16, Value) {
    ask(bde, person, Method::PUT, &format!("/association/events/{event}/going?{query}"), json!({ "going": going }))
}

#[test]
fn the_bde_reads_its_participants_by_formation_and_day_in_groups_of_three_or_more() {
    let bde = attending();
    let (mmi, _, _) = bdes_with_managers(&bde);
    let event = event_of(&bde, mmi, store::now_ms() + DAY);
    for login in ["a", "b", "c", "d"] {
        assert_eq!(going(&bde, &Person::new("univ-rennes", login), event, MMI, true).0, 200);
    }
    let (_, listed) = ask(&bde, &Person::new("univ-rennes", "m"), Method::GET, &format!("/admin/associations/{mmi}/events"), Value::Null);
    let attendance = &listed["events"][0]["attendance"];
    assert_eq!(attendance["total"], 4);
    // For its own students: no formations to break down.
    assert_eq!((&attendance["formations"], &attendance["others"]), (&json!([]), &json!(0)));
    assert_eq!(attendance["days"].as_array().unwrap().len(), 1);
    assert_eq!(attendance["days"][0]["count"], 4);
    assert!(!listed.to_string().contains("\"a\"") && !listed.to_string().contains("univ-rennes:"));
    // Two only: the total, nothing broken down.
    let quiet = event_of(&bde, mmi, store::now_ms() + 2 * DAY);
    for login in ["a", "b"] {
        going(&bde, &Person::new("univ-rennes", login), quiet, MMI, true);
    }
    let (_, listed) = ask(&bde, &Person::new("univ-rennes", "m"), Method::GET, &format!("/admin/associations/{mmi}/events"), Value::Null);
    let quiet = listed["events"].as_array().unwrap().iter().find(|found| found["id"] == quiet).unwrap().clone();
    assert_eq!(quiet["attendance"], json!({ "total": 2, "formations": [], "others": 0, "othersFew": false, "days": [] }));
}

#[test]
fn an_event_for_the_whole_establishment_reaches_its_other_students_and_says_their_formations() {
    let bde = attending();
    let (mmi, iut, _) = bdes_with_managers(&bde);
    let start = store::now_ms() + DAY;
    let (status, made) = ask(&bde, &boss(), Method::POST, &format!("/admin/associations/{iut}/events"), json!({ "title": "Gala de l'IUT", "allDay": false, "start": start, "end": start + 4 * HOUR, "wide": true }));
    assert_eq!((status, &made["event"]["wide"]), (201, &json!(true)));
    let gala = made["event"]["id"].as_i64().unwrap();
    let own = event_of(&bde, iut, start + DAY);
    assert_eq!(ask(&bde, &boss(), Method::POST, &format!("/admin/associations/{iut}/events"), json!({ "title": "X", "allDay": false, "start": start, "end": start + HOUR, "wide": "yes" })).0, 400);

    // A student of BUT MMI (their BDE: MMI's) sees the IUT's gala, with
    // the BDE it's from, not its event for its own students.
    let (_, found) = ask(&bde, &Person::new("univ-rennes", "a"), Method::GET, &format!("/association?{MMI}"), Value::Null);
    assert_eq!(found["association"]["id"], mmi);
    let listed = found["events"].as_array().unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!((&listed[0]["id"], &listed[0]["from"]["id"], &listed[0]["from"]["name"]), (&json!(gala), &json!(iut), &json!("BDE IUT")));
    assert!(listed.iter().all(|event| event["id"] != own));
    // Another establishment doesn't.
    let (_, elsewhere) = ask(&bde, &Person::new("univ-rennes", "z"), Method::GET, "/association?establishment=esir", Value::Null);
    assert!(elsewhere["events"].as_array().unwrap().iter().all(|event| event["id"] != gala));

    // They go: from three formations, each kept for the IUT's numbers.
    for (login, query) in [("a", MMI), ("b", MMI), ("c", MMI), ("d", "establishment=iutlan&formation=but-info"), ("e", "establishment=iutlan&formation=but-info"), ("f", "establishment=iutlan&formation=but-info"), ("g", "establishment=iutlan&formation=but-gea")] {
        assert_eq!(going(&bde, &Person::new("univ-rennes", login), gala, query, true).0, 200, "{login}");
    }
    assert_eq!(going(&bde, &Person::new("univ-rennes", "z"), gala, "establishment=esir", true).0, 404);
    let (_, events) = ask(&bde, &boss(), Method::GET, &format!("/admin/associations/{iut}/events"), Value::Null);
    let attendance = &events["events"].as_array().unwrap().iter().find(|event| event["id"] == gala).unwrap()["attendance"];
    assert_eq!(attendance["total"], 7);
    assert_eq!(attendance["formations"], json!([{ "formation": "but-info", "count": 3 }, { "formation": "but-mmi", "count": 3 }]));
    assert_eq!((&attendance["others"], &attendance["othersFew"]), (&json!(0), &json!(true)));
}

fn rows(bde: &Bde) -> Vec<(i64, Vec<u8>)> {
    let db = bde.db.lock().unwrap();
    let mut statement = db.prepare("SELECT event_id, attendee FROM attendances ORDER BY event_id").unwrap();
    let found = statement.query_map([], |row| Ok((row.get(0)?, row.get(1)?))).unwrap().collect::<rusqlite::Result<Vec<_>>>().unwrap();
    found
}

#[test]
fn a_student_says_they_go_and_only_their_own_state_leaves_the_server() {
    let bde = attending();
    let (mmi, _, _) = bdes_with_managers(&bde);
    let soon = event_of(&bde, mmi, store::now_ms() + DAY);
    let later = event_of(&bde, mmi, store::now_ms() + 3 * DAY);
    let (alice, bob) = (Person::new("univ-rennes", "Alice"), Person::new("univ-rennes", "bob"));

    assert_eq!(going(&bde, &alice, soon, MMI, true), (200, json!({ "going": true })));
    // Once per student, however often it's said.
    assert_eq!(going(&bde, &alice, soon, MMI, true), (200, json!({ "going": true })));
    assert_eq!(going(&bde, &bob, soon, MMI, true), (200, json!({ "going": true })));
    assert_eq!(going(&bde, &alice, later, MMI, true).0, 200);

    // Each student their own state, never how many go (the BDE's).
    let state = |person: &Person| {
        let (_, found) = ask(&bde, person, Method::GET, &format!("/association?{MMI}"), Value::Null);
        found["events"].as_array().unwrap().iter().map(|event| (event["going"].as_bool().unwrap(), event.get("goingCount").is_none() && event.get("attendance").is_none())).collect::<Vec<_>>()
    };
    assert_eq!(state(&alice), [(true, true), (true, true)]);
    assert_eq!(state(&bob), [(true, true), (false, true)]);
    assert_eq!(state(&Person::new("univ-rennes", "carol")), [(false, true), (false, true)]);
    // The editor: how many, never who.
    let (_, listed) = ask(&bde, &Person::new("univ-rennes", "m"), Method::GET, &format!("/admin/associations/{mmi}/events"), Value::Null);
    let counts: Vec<_> = listed["events"].as_array().unwrap().iter().map(|event| (event["goingCount"].as_i64(), event.get("going").is_none())).collect();
    assert_eq!(counts, [(Some(2), true), (Some(1), true)]);
    assert!(!listed.to_string().contains("alice") && !listed.to_string().contains("bob"));
    // Changed by its BDE: its count goes with it.
    let (_, changed) = ask(&bde, &boss(), Method::PUT, &format!("/admin/associations/{mmi}/events/{soon}"), soiree(store::now_ms() + 2 * DAY));
    assert_eq!(changed["event"]["goingCount"], 2);

    // Taken back.
    assert_eq!(going(&bde, &bob, soon, MMI, false), (200, json!({ "going": false })));
    assert_eq!(state(&bob), [(false, true), (false, true)]);

    // Kept: neither login, and the same student another key at each event.
    let kept = rows(&bde);
    assert_eq!(kept.len(), 2);
    for (_, attendee) in &kept {
        assert_eq!(attendee.len(), 32);
        assert!(!attendee.windows(5).any(|bytes| bytes == b"alice"));
    }
    assert_ne!(kept[0].1, kept[1].1);
}

#[test]
fn only_the_students_the_bde_resolves_for_mark_its_events() {
    let bde = attending();
    let (mmi, iut, _) = bdes_with_managers(&bde);
    let event = event_of(&bde, mmi, store::now_ms() + DAY);
    let student = Person::new("univ-rennes", "student");
    // Another formation's (whose BDE is the IUT's), the whole university's,
    // another university's: as if there were no such event.
    assert_eq!(going(&bde, &student, event, "establishment=iutlan&formation=but-info", true), (404, json!({ "error": "not_found" })));
    assert_eq!(going(&bde, &student, event, "establishment=esir", true).0, 404);
    assert_eq!(going(&bde, &Person::new("univ-rennes-2", "student"), event, MMI, true).0, 404);
    // The IUT's own event, for its students only.
    let theirs = event_of(&bde, iut, store::now_ms() + DAY);
    assert_eq!(going(&bde, &student, theirs, MMI, true).0, 404);
    assert_eq!(going(&bde, &student, theirs, "establishment=iutlan&formation=but-info", true).0, 200);
    // No such event, no number, a body that doesn't say.
    assert_eq!(going(&bde, &student, 999, MMI, true).0, 404);
    assert_eq!(ask(&bde, &student, Method::PUT, &format!("/association/events/x/going?{MMI}"), json!({ "going": true })).0, 404);
    assert_eq!(ask(&bde, &student, Method::PUT, &format!("/association/events/{event}/going?{MMI}"), json!({ "going": "yes" })), (400, json!({ "error": "invalid" })));
    assert_eq!(ask(&bde, &student, Method::POST, &format!("/association/events/{event}/going?{MMI}"), json!({ "going": true })).0, 404);
    assert_eq!(rows(&bde).len(), 1);
    // Without the server's key: no « J'y vais » at all.
    let keyless = self::bde();
    let (mmi, _, _) = bdes_with_managers(&keyless);
    let event = event_of(&keyless, mmi, store::now_ms() + DAY);
    assert_eq!(going(&keyless, &student, event, MMI, true).0, 404);
    assert_eq!(ask(&keyless, &student, Method::GET, &format!("/association?{MMI}"), Value::Null).1["events"][0]["going"], false);
}

#[test]
fn an_event_over_is_not_marked_and_its_marks_are_forgotten() {
    let bde = attending();
    let (mmi, _, _) = bdes_with_managers(&bde);
    let student = Person::new("univ-rennes", "student");
    let now = store::now_ms();
    // Kept straight in the database: the routes refuse an event over.
    let (past, ending) = {
        let db = bde.db.lock().unwrap();
        let add = |start: i64, end: i64| store::add_event(&db, mmi, &Event { id: 0, title: "Passé".into(), all_day: false, start_ms: start, end_ms: end, place: None, description: None, wide: false, internal: false, ticket_url: None }, "test").unwrap();
        (add(now - 3 * HOUR, now - HOUR), add(now - HOUR, now + 200))
    };
    assert_eq!(going(&bde, &student, past, MMI, true), (409, json!({ "error": "event_over" })));
    // Taken back, always.
    assert_eq!(going(&bde, &student, past, MMI, false).0, 200);
    // Marked while on; over, forgotten at the next round.
    assert_eq!(going(&bde, &student, ending, MMI, true).0, 200);
    std::thread::sleep(std::time::Duration::from_millis(250));
    bde.forgotten_at.store(0, Ordering::Relaxed);
    let (_, found) = ask(&bde, &student, Method::GET, &format!("/association?{MMI}"), Value::Null);
    assert_eq!(found["events"].as_array().unwrap().iter().map(|event| event["going"].as_bool().unwrap()).collect::<Vec<_>>(), [false, false]);
    assert!(rows(&bde).is_empty());
}

#[test]
fn marks_go_with_their_event_and_their_bde() {
    let bde = attending();
    let (mmi, _, _) = bdes_with_managers(&bde);
    let (first, second) = (event_of(&bde, mmi, store::now_ms() + DAY), event_of(&bde, mmi, store::now_ms() + 2 * DAY));
    for login in ["a", "b"] {
        for event in [first, second] {
            assert_eq!(going(&bde, &Person::new("univ-rennes", login), event, MMI, true).0, 200);
        }
    }
    assert_eq!(ask(&bde, &boss(), Method::DELETE, &format!("/admin/associations/{mmi}/events/{first}"), Value::Null).0, 200);
    assert_eq!(rows(&bde).iter().map(|(event, _)| *event).collect::<Vec<_>>(), [second, second]);
    assert_eq!(ask(&bde, &boss(), Method::DELETE, &format!("/admin/associations/{mmi}"), Value::Null).0, 200);
    assert!(rows(&bde).is_empty());
}

#[test]
fn another_secret_makes_the_marks_no_ones() {
    let dir = scratch("secret");
    let path = dir.join("tafac.db");
    let student = Person::new("univ-rennes", "student");
    let event = {
        let bde = Bde::open(&path, vec![boss()]).unwrap().with_attendance_secret(b"first");
        let (mmi, _, _) = bdes_with_managers(&bde);
        let event = event_of(&bde, mmi, store::now_ms() + DAY);
        assert_eq!(going(&bde, &student, event, MMI, true).0, 200);
        event
    };
    let bde = Bde::open(&path, vec![boss()]).unwrap().with_attendance_secret(b"second");
    let (_, found) = ask(&bde, &student, Method::GET, &format!("/association?{MMI}"), Value::Null);
    assert_eq!((found["events"][0]["id"].as_i64(), &found["events"][0]["going"]), (Some(event), &json!(false)));
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn a_database_of_the_seventh_version_gets_attendances_and_keeps_its_rows() {
    let dir = scratch("v7");
    let path = dir.join("tafac.db");
    let start = store::now_ms() + DAY;
    {
        let old = rusqlite::Connection::open(&path).unwrap();
        for step in &store::STEPS[..7] {
            old.execute_batch(step).unwrap();
        }
        old.pragma_update(None, "user_version", 7).unwrap();
        old.execute("INSERT INTO associations (university, establishment, formation, formation_label, name, theme_color, created_at, updated_at) VALUES ('univ-rennes', 'iutlan', 'but-mmi', 'BUT MMI', 'Old', '#ff8800', 0, 0)", []).unwrap();
        old.execute("INSERT INTO events (association_id, title, all_day, start_ms, end_ms, created_by, created_at, updated_at) VALUES (1, 'Kept', 0, ?1, ?2, 'x', 0, 0)", [start, start + HOUR]).unwrap();
    }
    let bde = Bde::open(&path, vec![]).unwrap().with_attendance_secret(b"key");
    let student = Person::new("univ-rennes", "student");
    let (_, found) = ask(&bde, &student, Method::GET, &format!("/association?{MMI}"), Value::Null);
    assert_eq!((found["association"]["themeColor"].as_str(), found["events"][0]["title"].as_str()), (Some("#ff8800"), Some("Kept")));
    assert_eq!(going(&bde, &student, 1, MMI, true), (200, json!({ "going": true })));
    let version: i64 = bde.db.lock().unwrap().pragma_query_value(None, "user_version", |row| row.get(0)).unwrap();
    assert_eq!(version, store::STEPS.len() as i64);
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn a_students_own_marks_come_with_every_event_they_see_their_bdes_and_the_others() {
    let bde = attending();
    let (mmi, iut, _) = bdes_with_managers(&bde);
    let start = store::now_ms() + DAY;
    let own = event_of(&bde, mmi, start);
    let quiet = event_of(&bde, mmi, start + 3 * DAY);
    let (_, made) = ask(&bde, &boss(), Method::POST, &format!("/admin/associations/{iut}/events"), json!({ "title": "Gala", "allDay": false, "start": start + DAY, "end": start + DAY + HOUR, "wide": true }));
    let gala = made["event"]["id"].as_i64().unwrap();
    let student = Person::new("univ-rennes", "student");
    for event in [own, gala] {
        assert_eq!(going(&bde, &student, event, MMI, true).0, 200);
    }
    // One answer, in order: each event with their own state, the other
    // BDE's with where it's from, none with how many go.
    let (_, found) = ask(&bde, &student, Method::GET, &format!("/association?{MMI}"), Value::Null);
    let seen: Vec<_> = found["events"].as_array().unwrap().iter().map(|event| (event["id"].as_i64().unwrap(), event["going"].as_bool().unwrap(), event["from"]["id"].as_i64())).collect();
    assert_eq!(seen, [(own, true, None), (gala, true, Some(iut)), (quiet, false, None)]);
    assert!(found["events"].as_array().unwrap().iter().all(|event| event.get("goingCount").is_none() && event.get("attendance").is_none()));
    // Another student's marks aren't theirs.
    let (_, other) = ask(&bde, &Person::new("univ-rennes", "other"), Method::GET, &format!("/association?{MMI}"), Value::Null);
    assert!(other["events"].as_array().unwrap().iter().all(|event| event["going"] == false));
    // The BDE's numbers, each event its own: one with none has no detail.
    let (_, listed) = ask(&bde, &boss(), Method::GET, &format!("/admin/associations/{mmi}/events"), Value::Null);
    let counts: Vec<_> = listed["events"].as_array().unwrap().iter().map(|event| (event["id"].as_i64().unwrap(), event["goingCount"].as_i64().unwrap(), event.get("attendance").is_some())).collect();
    assert_eq!(counts, [(own, 1, true), (quiet, 0, false)]);
    // No event asked about: nothing is asked of the database.
    assert!(store::going_among(&bde.db.lock().unwrap(), &[]).unwrap().is_empty());
}

#[test]
fn the_marks_have_a_secret_of_their_own_else_the_sessions() {
    const OWN: &str = "a secret of its own, 32 bytes or more";
    assert_eq!(attendance_secret("", "the sessions' secret"), Ok("the sessions' secret"));
    assert_eq!(attendance_secret("  \n", "the sessions' secret"), Ok("the sessions' secret"));
    assert_eq!(attendance_secret(&format!(" {OWN} "), "the sessions' secret"), Ok(OWN));
    // Too short to keep anything secret: said, never used.
    assert!(attendance_secret("short", "the sessions' secret").unwrap_err().contains("BDE_ATTENDANCE_SECRET is too short (5 bytes"));
    // Unset, a mark kept under the sessions' secret stays its student's.
    let dir = scratch("own-secret");
    let path = dir.join("tafac.db");
    let student = Person::new("univ-rennes", "student");
    {
        let bde = Bde::open(&path, vec![boss()]).unwrap().with_attendance_secret(b"the sessions' secret");
        let (mmi, _, _) = bdes_with_managers(&bde);
        let event = event_of(&bde, mmi, store::now_ms() + DAY);
        assert_eq!(going(&bde, &student, event, MMI, true).0, 200);
    }
    let going_with = |secret: &str| {
        let bde = Bde::open(&path, vec![boss()]).unwrap().with_attendance_secret(secret.as_bytes());
        ask(&bde, &student, Method::GET, &format!("/association?{MMI}"), Value::Null).1["events"][0]["going"].clone()
    };
    assert_eq!(going_with(attendance_secret("", "the sessions' secret").unwrap()), json!(true));
    assert_eq!(going_with(attendance_secret(OWN, "the sessions' secret").unwrap()), json!(false));
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn a_bdes_manager_names_its_secretaries_and_members_and_an_admin_its_managers() {
    let bde = bde();
    let (mmi, iut, _) = bdes_with_managers(&bde);
    let manager = Person::new("univ-rennes", "m");
    let team = |path_id: i64| format!("/admin/associations/{path_id}/team");
    // Its manager adds a secretary and a member, of the BDE's university.
    let (status, added) = ask(&bde, &manager, Method::POST, &team(mmi), json!({ "login": " Sec ", "role": "bde_secretary" }));
    assert_eq!((status, &added["role"]["login"], &added["role"]["university"]), (201, &json!("sec"), &json!("univ-rennes")), "{added}");
    assert_eq!(ask(&bde, &manager, Method::POST, &team(mmi), json!({ "login": "mem", "role": "bde_member" })).0, 201);
    // Not a manager, nor an admin, nor anything else; one role per BDE.
    assert_eq!(ask(&bde, &manager, Method::POST, &team(mmi), json!({ "login": "x", "role": "bde_manager" })).0, 403);
    assert_eq!(ask(&bde, &manager, Method::POST, &team(mmi), json!({ "login": "x", "role": "admin" })).0, 400);
    assert_eq!(ask(&bde, &manager, Method::POST, &team(mmi), json!({ "login": "mem", "role": "bde_secretary" })).0, 409);
    // Not in another BDE's team.
    assert_eq!(ask(&bde, &manager, Method::GET, &team(iut), Value::Null).0, 403);
    assert_eq!(ask(&bde, &manager, Method::POST, &team(iut), json!({ "login": "x", "role": "bde_member" })).0, 403);
    // The team, managers first.
    let (_, listed) = ask(&bde, &manager, Method::GET, &team(mmi), Value::Null);
    let rows: Vec<(&str, &str)> = listed["team"].as_array().unwrap().iter().map(|role| (role["login"].as_str().unwrap(), role["role"].as_str().unwrap())).collect();
    assert_eq!(rows, [("m", "bde_manager"), ("sec", "bde_secretary"), ("mem", "bde_member")]);
    let id_of_role = |login: &str| listed["team"].as_array().unwrap().iter().find(|role| role["login"] == login).unwrap()["id"].as_i64().unwrap();
    // /me says it.
    let secretary = Person::new("univ-rennes", "sec");
    let member = Person::new("univ-rennes", "mem");
    let (_, me) = ask(&bde, &secretary, Method::GET, "/me", Value::Null);
    assert_eq!((&me["manages"], &me["secretaryOf"], &me["memberOf"]), (&json!([]), &json!([mmi]), &json!([])));
    assert_eq!(ask(&bde, &member, Method::GET, "/me", Value::Null).1["memberOf"], json!([mmi]));
    // A manager can't take a manager away; an admin can, and add one.
    assert_eq!(ask(&bde, &manager, Method::DELETE, &format!("{}/{}", team(mmi), id_of_role("m")), Value::Null).0, 403);
    assert_eq!(ask(&bde, &boss(), Method::POST, &team(mmi), json!({ "login": "m2", "role": "bde_manager" })).0, 201);
    // A role of another BDE isn't taken away through this one.
    let (_, other_team) = ask(&bde, &boss(), Method::GET, &team(iut), Value::Null);
    let others = other_team["team"][0]["id"].as_i64().unwrap();
    assert_eq!(ask(&bde, &manager, Method::DELETE, &format!("{}/{others}", team(mmi)), Value::Null).0, 404);
    // A role changed: the member made secretary, and back; never to or
    // from a manager, but by an admin.
    let member_role = format!("{}/{}", team(mmi), id_of_role("mem"));
    let (status, changed) = ask(&bde, &manager, Method::PATCH, &member_role, json!({ "role": "bde_secretary" }));
    assert_eq!((status, &changed["role"]["role"]), (200, &json!("bde_secretary")), "{changed}");
    assert_eq!(ask(&bde, &member, Method::GET, "/me", Value::Null).1["secretaryOf"], json!([mmi]));
    assert_eq!(ask(&bde, &manager, Method::PATCH, &member_role, json!({ "role": "bde_member" })).0, 200);
    assert_eq!(ask(&bde, &manager, Method::PATCH, &member_role, json!({ "role": "bde_manager" })).0, 403);
    assert_eq!(ask(&bde, &manager, Method::PATCH, &member_role, json!({ "role": "admin" })).0, 400);
    assert_eq!(ask(&bde, &manager, Method::PATCH, &format!("{}/{}", team(mmi), id_of_role("m")), json!({ "role": "bde_member" })).0, 403);
    assert_eq!(ask(&bde, &manager, Method::PATCH, &format!("{}/{}", team(iut), id_of_role("mem")), json!({ "role": "bde_member" })).0, 403);
    assert_eq!(ask(&bde, &boss(), Method::PATCH, &format!("{}/{}", team(iut), id_of_role("mem")), json!({ "role": "bde_member" })).0, 404);
    // The member taken away.
    assert_eq!(ask(&bde, &manager, Method::DELETE, &format!("{}/{}", team(mmi), id_of_role("mem")), Value::Null).0, 200);
    assert_eq!(ask(&bde, &member, Method::GET, "/me", Value::Null).1["memberOf"], json!([]));
    // A BDE's role given by an admin: in a BDE of the person's university.
    let (_, elsewhere) = ask(&bde, &boss(), Method::POST, "/admin/associations", json!({ "university": "univ-rennes-2", "name": "R2" }));
    let elsewhere = elsewhere["association"]["id"].as_i64().unwrap();
    assert_eq!(ask(&bde, &boss(), Method::POST, "/admin/roles", json!({ "university": "univ-rennes", "login": "x", "role": "bde_member", "associationId": elsewhere })).0, 400);
    assert_eq!(ask(&bde, &boss(), Method::POST, "/admin/roles", json!({ "university": "univ-rennes", "login": "x", "role": "bde_member" })).0, 400);
    assert_eq!(ask(&bde, &boss(), Method::POST, "/admin/roles", json!({ "university": "univ-rennes", "login": "x", "role": "bde_secretary", "associationId": iut })).0, 201);
}

#[test]
fn a_secretary_runs_the_events_and_nothing_else_and_a_member_has_no_panel() {
    let bde = bde();
    let (mmi, iut, _) = bdes_with_managers(&bde);
    let manager = Person::new("univ-rennes", "m");
    ask(&bde, &manager, Method::POST, &format!("/admin/associations/{mmi}/team"), json!({ "login": "sec", "role": "bde_secretary" }));
    ask(&bde, &manager, Method::POST, &format!("/admin/associations/{mmi}/team"), json!({ "login": "mem", "role": "bde_member" }));
    let secretary = Person::new("univ-rennes", "sec");
    let member = Person::new("univ-rennes", "mem");
    // Its BDE in the list, and its events.
    let (status, listed) = ask(&bde, &secretary, Method::GET, "/admin/associations", Value::Null);
    assert_eq!((status, listed["associations"].as_array().unwrap().len()), (200, 1));
    let start = store::now_ms() + DAY;
    let (status, made) = ask(&bde, &secretary, Method::POST, &format!("/admin/associations/{mmi}/events"), soiree(start));
    assert_eq!(status, 201, "{made}");
    let event = made["event"]["id"].as_i64().unwrap();
    assert_eq!(ask(&bde, &secretary, Method::PUT, &format!("/admin/associations/{mmi}/events/{event}"), soiree(start + HOUR)).0, 200);
    assert_eq!(ask(&bde, &secretary, Method::GET, &format!("/admin/associations/{mmi}/events"), Value::Null).0, 200);
    assert_eq!(ask(&bde, &secretary, Method::DELETE, &format!("/admin/associations/{mmi}/events/{event}"), Value::Null).0, 200);
    // Not its page, its team, its font, nor another BDE's events.
    assert_eq!(ask(&bde, &secretary, Method::PATCH, &format!("/admin/associations/{mmi}"), json!({ "name": "Mine" })).0, 403);
    assert_eq!(ask(&bde, &secretary, Method::GET, &format!("/admin/associations/{mmi}/team"), Value::Null).0, 403);
    assert_eq!(ask(&bde, &secretary, Method::POST, &format!("/admin/associations/{mmi}/team"), json!({ "login": "x", "role": "bde_member" })).0, 403);
    let font = bde.title_font_asked(&secretary, &Method::PUT, &format!("/admin/associations/{mmi}/title-font"), br#"{"family":"Inter"}"#);
    assert_eq!(font.unwrap().unwrap_err().status().as_u16(), 403);
    assert!(!bde.may_preview_fonts(&secretary));
    assert_eq!(ask(&bde, &secretary, Method::POST, &format!("/admin/associations/{iut}/events"), soiree(start)).0, 403);
    assert_eq!(ask(&bde, &secretary, Method::GET, "/admin/roles", Value::Null).0, 403);
    // A member: no panel at all.
    assert_eq!(ask(&bde, &member, Method::GET, "/admin/associations", Value::Null).0, 403);
    assert_eq!(ask(&bde, &member, Method::GET, &format!("/admin/associations/{mmi}/events"), Value::Null).0, 403);
    assert_eq!(ask(&bde, &member, Method::POST, &format!("/admin/associations/{mmi}/events"), soiree(start)).0, 403);
}

#[test]
fn an_internal_event_shows_to_its_bdes_whole_team() {
    let bde = attending();
    let (mmi, _, _) = bdes_with_managers(&bde);
    let manager = Person::new("univ-rennes", "m");
    ask(&bde, &manager, Method::POST, &format!("/admin/associations/{mmi}/team"), json!({ "login": "sec", "role": "bde_secretary" }));
    ask(&bde, &manager, Method::POST, &format!("/admin/associations/{mmi}/team"), json!({ "login": "mem", "role": "bde_member" }));
    let start = store::now_ms() + DAY;
    let (status, _) = ask(&bde, &manager, Method::POST, &format!("/admin/associations/{mmi}/events"), json!({ "title": "Réunion", "allDay": false, "start": start, "end": start + HOUR, "internal": true }));
    assert_eq!(status, 201);
    let titles = |person: &Person, query: &str| {
        ask(&bde, person, Method::GET, &format!("/association?{query}"), Value::Null).1["events"].as_array().unwrap().iter().map(|event| event["title"].as_str().unwrap().to_string()).collect::<Vec<_>>()
    };
    for login in ["m", "sec", "mem"] {
        assert_eq!(titles(&Person::new("univ-rennes", login), MMI), ["Réunion"], "{login}");
        // Wherever their own formation is, under the BDE's name.
        assert_eq!(titles(&Person::new("univ-rennes", login), "establishment=esir"), ["Réunion"], "{login}");
    }
    assert!(titles(&Person::new("univ-rennes", "student"), MMI).is_empty());
    // An admin who isn't of it: not theirs.
    assert!(titles(&boss(), MMI).is_empty());
}

#[test]
fn a_database_of_the_eleventh_version_keeps_its_managers_and_takes_the_new_roles() {
    let path = scratch("eleventh");
    let file = path.join("tafac.db");
    {
        let old = rusqlite::Connection::open(&file).unwrap();
        for step in &store::STEPS[..11] {
            old.execute_batch(step).unwrap();
        }
        old.pragma_update(None, "user_version", 11).unwrap();
        old.execute("INSERT INTO associations (university, establishment, name, created_at, updated_at) VALUES ('univ-rennes', 'iutlan', 'BDE', 0, 0)", []).unwrap();
        old.execute("INSERT INTO roles (university, login, role, association_id, granted_by, granted_at) VALUES ('univ-rennes', 'm', 'bde_manager', 1, 'univ-rennes:boss', 5)", []).unwrap();
        old.execute("INSERT INTO roles (university, login, role, association_id, granted_by, granted_at) VALUES ('univ-rennes', 'a', 'admin', NULL, 'univ-rennes:boss', 6)", []).unwrap();
    }
    let bde = Bde::open(&file, Vec::new()).unwrap();
    assert_eq!(ask(&bde, &Person::new("univ-rennes", "m"), Method::GET, "/me", Value::Null).1["manages"], json!([1]));
    assert_eq!(ask(&bde, &Person::new("univ-rennes", "a"), Method::GET, "/me", Value::Null).1["admin"], true);
    let (_, roles) = ask(&bde, &Person::new("univ-rennes", "a"), Method::GET, "/admin/roles", Value::Null);
    assert_eq!(roles["roles"].as_array().unwrap().iter().map(|role| role["grantedAt"].as_i64().unwrap()).collect::<Vec<_>>(), [6, 5]);
    assert_eq!(ask(&bde, &Person::new("univ-rennes", "m"), Method::POST, "/admin/associations/1/team", json!({ "login": "mem", "role": "bde_member" })).0, 201);
    // Its association removed, its roles with it still.
    drop(bde);
    let bde = Bde::open(&file, Vec::new()).unwrap();
    assert_eq!(ask(&bde, &Person::new("univ-rennes", "a"), Method::DELETE, "/admin/associations/1", Value::Null).0, 200);
    assert_eq!(ask(&bde, &Person::new("univ-rennes", "mem"), Method::GET, "/me", Value::Null).1["memberOf"], json!([]));
    let _ = std::fs::remove_dir_all(path);
}

#[test]
fn a_member_link_lets_anyone_of_the_university_join_and_says_who_is_already_in() {
    let bde = bde();
    let (mmi, _, _) = bdes_with_managers(&bde);
    let manager = Person::new("univ-rennes", "m");
    let invitations = format!("/admin/associations/{mmi}/invitations");
    let (status, made) = ask(&bde, &manager, Method::PUT, &format!("{invitations}/bde_member"), Value::Null);
    assert_eq!(status, 200, "{made}");
    let token = made["invitation"]["token"].as_str().unwrap().to_string();
    assert_eq!(token.len(), 32);
    assert_eq!((&made["invitation"]["role"], &made["invitation"]["joined"]), (&json!("bde_member"), &json!(0)));
    // Read by a student: its BDE and their own place in it.
    let student = Person::new("univ-rennes", "Student");
    let (status, read) = ask(&bde, &student, Method::GET, &format!("/invitations/{token}"), Value::Null);
    assert_eq!((status, &read["role"], &read["association"]["name"], &read["current"]), (200, &json!("bde_member"), &json!("BDE MMI"), &Value::Null));
    // Joined: a member, given by the link's maker.
    let (status, joined) = ask(&bde, &student, Method::POST, &format!("/invitations/{token}"), json!({}));
    assert_eq!((status, &joined["joined"], &joined["associationId"]), (201, &json!(true), &json!(mmi)));
    assert_eq!(ask(&bde, &student, Method::GET, "/me", Value::Null).1["memberOf"], json!([mmi]));
    let (_, team) = ask(&bde, &manager, Method::GET, &format!("/admin/associations/{mmi}/team"), Value::Null);
    let theirs = team["team"].as_array().unwrap().iter().find(|role| role["login"] == "student").unwrap().clone();
    assert_eq!(theirs["grantedBy"], "univ-rennes:m");
    // Again: nothing changes, their role said. Another student joins too.
    assert_eq!(ask(&bde, &student, Method::POST, &format!("/invitations/{token}"), json!({})), (200, json!({ "role": "bde_member", "joined": false })));
    assert_eq!(ask(&bde, &Person::new("univ-rennes", "other2"), Method::POST, &format!("/invitations/{token}"), json!({})).0, 201);
    assert_eq!(ask(&bde, &manager, Method::GET, &invitations, Value::Null).1["invitations"][0]["joined"], 2);
    // The manager is already in: said so.
    assert_eq!(ask(&bde, &manager, Method::GET, &format!("/invitations/{token}"), Value::Null).1["current"], "bde_manager");
    // Another university's student: refused.
    assert_eq!(ask(&bde, &Person::new("univ-rennes-2", "x"), Method::POST, &format!("/invitations/{token}"), json!({})), (403, json!({ "error": "other_university" })));
    // A new link closes the last one.
    let (_, again) = ask(&bde, &manager, Method::PUT, &format!("{invitations}/bde_member"), Value::Null);
    assert_ne!(again["invitation"]["token"].as_str().unwrap(), token);
    assert_eq!(ask(&bde, &student, Method::GET, &format!("/invitations/{token}"), Value::Null).0, 404);
    // Closed: gone.
    let newer = again["invitation"]["token"].as_str().unwrap().to_string();
    assert_eq!(ask(&bde, &manager, Method::DELETE, &format!("{invitations}/bde_member"), Value::Null).0, 200);
    assert_eq!(ask(&bde, &Person::new("univ-rennes", "late"), Method::POST, &format!("/invitations/{newer}"), json!({})).0, 404);
    // Nonsense: no such link.
    for token in ["short", "has spaces in it, more than twenty", "../../admin/roles-xxxxxxxxxxxxxxx"] {
        assert_eq!(ask(&bde, &student, Method::GET, &format!("/invitations/{token}"), Value::Null).0, 404, "{token}");
    }
}

#[test]
fn a_secretary_or_manager_link_is_for_one_person_and_only_its_makers_make_it() {
    let bde = bde();
    let (mmi, iut, _) = bdes_with_managers(&bde);
    let manager = Person::new("univ-rennes", "m");
    let invitations = format!("/admin/associations/{mmi}/invitations");
    // A manager makes a secretary's, not a manager's; an admin both.
    assert_eq!(ask(&bde, &manager, Method::PUT, &format!("{invitations}/bde_manager"), Value::Null).0, 403);
    assert_eq!(ask(&bde, &manager, Method::PUT, &format!("{invitations}/admin"), Value::Null).0, 404);
    assert_eq!(ask(&bde, &manager, Method::PUT, &format!("/admin/associations/{iut}/invitations/bde_member"), Value::Null).0, 403);
    let (_, made) = ask(&bde, &manager, Method::PUT, &format!("{invitations}/bde_secretary"), Value::Null);
    let token = made["invitation"]["token"].as_str().unwrap().to_string();
    let (_, boss_made) = ask(&bde, &boss(), Method::PUT, &format!("{invitations}/bde_manager"), Value::Null);
    let manager_token = boss_made["invitation"]["token"].as_str().unwrap().to_string();
    // The manager's link is listed to the admin, not to the manager.
    let listed = |person: &Person| ask(&bde, person, Method::GET, &invitations, Value::Null).1["invitations"].as_array().unwrap().iter().map(|invitation| invitation["role"].as_str().unwrap().to_string()).collect::<Vec<_>>();
    assert_eq!(listed(&manager), ["bde_secretary"]);
    assert_eq!(listed(&boss()), ["bde_manager", "bde_secretary"]);
    // A secretary and a member can't make or read them.
    ask(&bde, &boss(), Method::POST, &format!("/admin/associations/{mmi}/team"), json!({ "login": "sec", "role": "bde_secretary" }));
    assert_eq!(ask(&bde, &Person::new("univ-rennes", "sec"), Method::GET, &invitations, Value::Null).0, 403);
    // One person: the link is gone once used.
    assert_eq!(ask(&bde, &Person::new("univ-rennes", "first"), Method::POST, &format!("/invitations/{token}"), json!({})).0, 201);
    assert_eq!(ask(&bde, &Person::new("univ-rennes", "second"), Method::POST, &format!("/invitations/{token}"), json!({})).0, 404);
    assert_eq!(ask(&bde, &Person::new("univ-rennes", "first"), Method::GET, "/me", Value::Null).1["secretaryOf"], json!([mmi]));
    assert_eq!(ask(&bde, &Person::new("univ-rennes", "chief"), Method::POST, &format!("/invitations/{manager_token}"), json!({})).0, 201);
    assert_eq!(ask(&bde, &Person::new("univ-rennes", "chief"), Method::GET, "/me", Value::Null).1["manages"], json!([mmi]));
    // Removed with their BDE.
    let (_, again) = ask(&bde, &manager, Method::PUT, &format!("{invitations}/bde_member"), Value::Null);
    let member_token = again["invitation"]["token"].as_str().unwrap().to_string();
    assert_eq!(ask(&bde, &boss(), Method::DELETE, &format!("/admin/associations/{mmi}"), Value::Null).0, 200);
    assert_eq!(ask(&bde, &Person::new("univ-rennes", "late"), Method::GET, &format!("/invitations/{member_token}"), Value::Null).0, 404);
}

#[test]
fn a_bde_has_two_responsables_at_most() {
    let bde = bde();
    let (mmi, _, _) = bdes_with_managers(&bde);
    let team = format!("/admin/associations/{mmi}/team");
    let full = (409, json!({ "error": "too_many_managers" }));
    // `m` is one; a second, then no third, whatever the way.
    assert_eq!(ask(&bde, &boss(), Method::POST, &team, json!({ "login": "m2", "role": "bde_manager" })).0, 201);
    assert_eq!(ask(&bde, &boss(), Method::POST, &team, json!({ "login": "m3", "role": "bde_manager" })), full);
    assert_eq!(ask(&bde, &boss(), Method::POST, "/admin/roles", json!({ "university": "univ-rennes", "login": "m3", "role": "bde_manager", "associationId": mmi })), full);
    assert_eq!(ask(&bde, &boss(), Method::PUT, &format!("/admin/associations/{mmi}/invitations/bde_manager"), Value::Null), full);
    let (_, added) = ask(&bde, &boss(), Method::POST, &team, json!({ "login": "mem", "role": "bde_member" }));
    let member = added["role"]["id"].as_i64().unwrap();
    assert_eq!(ask(&bde, &boss(), Method::PATCH, &format!("{team}/{member}"), json!({ "role": "bde_manager" })), full);
    // A link made while there was room: refused once full.
    let (_, listed) = ask(&bde, &boss(), Method::GET, &team, Value::Null);
    let second = listed["team"].as_array().unwrap().iter().find(|role| role["login"] == "m2").unwrap()["id"].as_i64().unwrap();
    assert_eq!(ask(&bde, &boss(), Method::DELETE, &format!("{team}/{second}"), Value::Null).0, 200);
    let (_, made) = ask(&bde, &boss(), Method::PUT, &format!("/admin/associations/{mmi}/invitations/bde_manager"), Value::Null);
    let token = made["invitation"]["token"].as_str().unwrap().to_string();
    assert_eq!(ask(&bde, &boss(), Method::POST, &team, json!({ "login": "m2", "role": "bde_manager" })).0, 201);
    assert_eq!(ask(&bde, &Person::new("univ-rennes", "late"), Method::POST, &format!("/invitations/{token}"), json!({})), full);
    // A manager stays one when their role is given again as it is.
    let (_, listed) = ask(&bde, &boss(), Method::GET, &team, Value::Null);
    let first = listed["team"][0]["id"].as_i64().unwrap();
    assert_eq!(ask(&bde, &boss(), Method::PATCH, &format!("{team}/{first}"), json!({ "role": "bde_manager" })).0, 200);
}

#[test]
fn an_event_has_a_ticket_link_https_only() {
    assert_eq!(events::ticket_url("https://www.helloasso.com/associations/bde/evenements/gala"), Some("https://www.helloasso.com/associations/bde/evenements/gala".into()));
    // « https:// » added when left out; spaces round it taken away.
    assert_eq!(events::ticket_url("  helloasso.com/gala?x=1  "), Some("https://helloasso.com/gala?x=1".into()));
    for refused in ["http://helloasso.com/gala", "javascript:alert(1)", "data:text/html,hi", "https://user:pw@helloasso.com", "https://127.0.0.1/x", "https://localhost/x", "https://hello asso.com", "ftp://x.fr/a", "https://.fr", ""] {
        assert_eq!(events::ticket_url(refused), None, "{refused}");
    }
    assert_eq!(events::ticket_url(&format!("https://a.fr/{}", "x".repeat(300))), None);

    let bde = bde();
    let (mmi, _, _) = bdes_with_managers(&bde);
    let manager = Person::new("univ-rennes", "m");
    let start = store::now_ms() + DAY;
    let mut gala = soiree(start);
    gala["ticketUrl"] = json!("helloasso.com/gala");
    let (status, made) = ask(&bde, &manager, Method::POST, &format!("/admin/associations/{mmi}/events"), gala.clone());
    assert_eq!((status, &made["event"]["ticketUrl"]), (201, &json!("https://helloasso.com/gala")), "{made}");
    let id = made["event"]["id"].as_i64().unwrap();
    // Its students get it.
    let (_, theirs) = ask(&bde, &Person::new("univ-rennes", "student"), Method::GET, &format!("/association?{MMI}"), Value::Null);
    assert_eq!(theirs["events"][0]["ticketUrl"], "https://helloasso.com/gala");
    // Refused when it isn't one; taken away with null or "".
    gala["ticketUrl"] = json!("javascript:alert(1)");
    assert_eq!(ask(&bde, &manager, Method::PUT, &format!("/admin/associations/{mmi}/events/{id}"), gala.clone()).0, 400);
    gala["ticketUrl"] = json!("");
    let (_, changed) = ask(&bde, &manager, Method::PUT, &format!("/admin/associations/{mmi}/events/{id}"), gala);
    assert_eq!(changed["event"]["ticketUrl"], Value::Null);
}
