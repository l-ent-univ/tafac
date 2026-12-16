// The planning's subscription: published for a session the gateway holds,
// from Tafac's own page; read by anyone with the address. What is kept is
// own/calendar_feed.rs's.

use super::*;

const FEED: &str = "/__ent_auth/calendar-feed";

#[test]
fn only_a_signed_in_student_publishes_and_anyone_with_the_address_reads() {
    let campus = campus();
    let data = std::env::temp_dir().join(format!("tafac-gateway-feed-{}", std::process::id()));
    let gateway = campus.gateway().with_calendar_feeds_in(&data);
    let token = "b".repeat(43);
    let body = format!(r#"{{"token":"{token}","ics":"BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n"}}"#);
    let file = format!("/__ent_auth/calendar/{token}.ics");

    assert_eq!(nobodys(&gateway, &POST, FEED, &NO_HEADERS, body.as_bytes(), None).0, 401);
    let mut other_site = HeaderMap::new();
    other_site.insert("sec-fetch-site", "cross-site".parse().unwrap());
    let refused = block_on(gateway.answer(&asked(&POST, FEED, &other_site, body.as_bytes()), || Some(campus.alive()), never)).unwrap();
    assert_eq!(refused.status(), 403);

    let published = block_on(gateway.answer(&asked(&POST, FEED, &NO_HEADERS, body.as_bytes()), || Some(campus.alive()), never)).unwrap();
    assert_eq!(published.status(), 200);
    let read = block_on(gateway.answer(&asked(&GET, &file, &NO_HEADERS, b""), || None, never)).unwrap();
    assert_eq!((read.status().as_u16(), read.body().starts_with(b"BEGIN:VCALENDAR")), (200, true));
    let _ = std::fs::remove_dir_all(data);
}
